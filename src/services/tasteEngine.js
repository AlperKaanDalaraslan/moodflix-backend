/**
 * Profil verisinden tür skorları ve kişiselleştirilmiş feed / insight üretir.
 * İleride TMDB / gerçek öneri motoru buraya bağlanır.
 */

function addGenreWeights(map, genres, weight) {
  if (!Array.isArray(genres)) return;
  for (const g of genres) {
    if (typeof g !== "string") continue;
    const key = g.trim().toLowerCase();
    if (!key) continue;
    map.set(key, (map.get(key) || 0) + weight);
  }
}

function buildGenreScores(user) {
  const scores = new Map();

  addGenreWeights(scores, user.favoriteGenres, 3);

  for (const m of user.likedMovies || []) {
    addGenreWeights(scores, m.genres, 2);
  }

  for (const m of user.watchedMovies || []) {
    addGenreWeights(scores, m.genres, 1);
  }

  return scores;
}

function scoresToPercentages(scores) {
  const entries = [...scores.entries()].filter(([, v]) => v > 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total === 0) return [];

  return entries
    .map(([genre, value]) => ({
      genre,
      percent: Math.round((value / total) * 1000) / 10,
      score: value,
    }))
    .sort((a, b) => b.score - a.score);
}

function buildTasteSummary(user) {
  const scores = buildGenreScores(user);
  const breakdown = scoresToPercentages(scores);
  const top = breakdown[0] || null;

  return {
    topGenre: top ? top.genre : null,
    genreBreakdown: breakdown,
    likedCount: (user.likedMovies || []).length,
    watchedCount: (user.watchedMovies || []).length,
    favoriteGenresCount: (user.favoriteGenres || []).length,
  };
}

function moodTrendSummary(user, limitDays = 30) {
  const since = Date.now() - limitDays * 24 * 60 * 60 * 1000;
  const moods = (user.moodHistory || []).filter(
    (e) => e.recordedAt && new Date(e.recordedAt).getTime() >= since
  );
  const counts = new Map();
  for (const e of moods) {
    const k = String(e.mood || "").trim().toLowerCase();
    if (!k) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const sorted = [...counts.entries()]
    .map(([mood, count]) => ({ mood, count }))
    .sort((a, b) => b.count - a.count);
  return { windowDays: limitDays, moodCounts: sorted, entriesInWindow: moods.length };
}

function buildPersonalizedHome(user) {
  const taste = buildTasteSummary(user);
  const mood = moodTrendSummary(user);

  const focusGenres = taste.genreBreakdown.slice(0, 5).map((g) => g.genre);

  return {
    kind: "personalized_home_v1",
    generatedAt: new Date().toISOString(),
    focusGenres,
    tasteSummary: {
      topGenre: taste.topGenre,
      genreBreakdown: taste.genreBreakdown,
    },
    moodTrend: mood,
    hints: {
      fetchByGenres: focusGenres,
      message:
        focusGenres.length > 0
          ? "Öncelikli türler profile göre sıralandı; film listesi client veya TMDB ile doldurulabilir."
          : "Profil zenginleştikçe (tür, izleme, beğeni) feed kişiselleşir.",
    },
  };
}

function clamp(num, min, max) {
  return Math.min(max, Math.max(min, num));
}

function toBase64Url(value) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function fromBase64Url(value) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function parseCursor(cursor) {
  if (!cursor) return 0;
  try {
    const parsed = JSON.parse(fromBase64Url(cursor));
    const offset = Number(parsed?.offset);
    if (!Number.isInteger(offset) || offset < 0) {
      throw new Error("Invalid offset.");
    }
    return offset;
  } catch (error) {
    const e = new Error("cursor geçersiz.");
    e.statusCode = 422;
    throw e;
  }
}

function buildNextCursor(offset) {
  return toBase64Url(JSON.stringify({ offset }));
}

function recencyBoost(dateValue) {
  if (!dateValue) return 0;
  const ageInDays = (Date.now() - new Date(dateValue).getTime()) / (1000 * 60 * 60 * 24);
  if (Number.isNaN(ageInDays)) return 0;
  if (ageInDays <= 14) return 1;
  if (ageInDays <= 30) return 0.75;
  if (ageInDays <= 90) return 0.45;
  if (ageInDays <= 180) return 0.2;
  return 0.08;
}

function createMoviePool(user) {
  const pool = new Map();

  for (const movie of user.watchedMovies || []) {
    const movieId = String(movie.movieId || "").trim();
    if (!movieId) continue;
    const existing = pool.get(movieId) || {
      movieId,
      genres: [],
      title: undefined,
      watchedAt: null,
      likedAt: null,
      seen: false,
      interactions: 0,
    };

    existing.seen = true;
    existing.interactions += 1;
    existing.watchedAt = movie.watchedAt || existing.watchedAt;
    existing.title = movie.title || existing.title;
    existing.genres = Array.isArray(movie.genres) ? movie.genres : existing.genres;
    pool.set(movieId, existing);
  }

  for (const movie of user.likedMovies || []) {
    const movieId = String(movie.movieId || "").trim();
    if (!movieId) continue;
    const existing = pool.get(movieId) || {
      movieId,
      genres: [],
      title: undefined,
      watchedAt: null,
      likedAt: null,
      seen: false,
      interactions: 0,
    };

    existing.seen = true;
    existing.interactions += 2;
    existing.likedAt = movie.likedAt || existing.likedAt;
    existing.title = movie.title || existing.title;
    existing.genres = Array.isArray(movie.genres) ? movie.genres : existing.genres;
    pool.set(movieId, existing);
  }

  for (const movie of user.favoriteMovies || []) {
    const movieId = String(movie.movieId || "").trim();
    if (!movieId) continue;
    const existing = pool.get(movieId) || {
      movieId,
      genres: [],
      title: undefined,
      watchedAt: null,
      likedAt: null,
      seen: false,
      interactions: 0,
    };
    existing.interactions += 2;
    existing.title = movie.title || existing.title;
    pool.set(movieId, existing);
  }

  return pool;
}

function genreAffinityForMovie(genreScoreMap, movieGenres) {
  if (!Array.isArray(movieGenres) || movieGenres.length === 0) return 0;
  const total = movieGenres.reduce((sum, genre) => sum + (genreScoreMap.get(genre) || 0), 0);
  const average = total / movieGenres.length;
  return clamp(average / 10, 0, 1);
}

function topReasonsFromSignals(signals) {
  const candidates = [
    { type: "taste_match", weight: signals.tasteMatch, value: signals.topGenre || "profile" },
    { type: "collaborative_like", weight: signals.collaborative, value: "watch_like_history" },
    { type: "popularity_proxy", weight: signals.popularity, value: "interaction_volume" },
    { type: "freshness_boost", weight: signals.freshness, value: "recent_activity" },
    { type: "diversity_boost", weight: signals.diversity, value: "genre_balance" },
  ];
  return candidates
    .filter((reason) => reason.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((reason) => ({
      type: reason.type,
      weight: Math.round(reason.weight * 1000) / 1000,
      value: reason.value,
    }));
}

function scoreMovie(movie, genreScoreMap, topGenres) {
  const genres = Array.isArray(movie.genres) ? movie.genres : [];
  const primaryGenre = genres[0] || "unknown";
  const tasteMatch = genreAffinityForMovie(genreScoreMap, genres);
  const collaborative = clamp((movie.interactions || 0) / 10, 0, 1);
  const popularity = clamp((movie.interactions || 0) / 15, 0, 1);
  const freshness = Math.max(recencyBoost(movie.likedAt), recencyBoost(movie.watchedAt));
  const diversity = topGenres.includes(primaryGenre) ? 0.35 : 0.9;

  const score =
    0.4 * tasteMatch +
    0.25 * collaborative +
    0.15 * popularity +
    0.1 * freshness +
    0.1 * diversity;

  return {
    movieId: movie.movieId,
    title: movie.title,
    genres,
    score: Math.round(clamp(score, 0, 1) * 1000) / 1000,
    reasons: topReasonsFromSignals({
      tasteMatch: 0.4 * tasteMatch,
      collaborative: 0.25 * collaborative,
      popularity: 0.15 * popularity,
      freshness: 0.1 * freshness,
      diversity: 0.1 * diversity,
      topGenre: primaryGenre,
    }),
    seen: !!movie.seen,
  };
}

function buildRecommendations(user, options = {}) {
  const limit = clamp(Number(options.limit) || 20, 1, 100);
  const includeSeen = Boolean(options.includeSeen);
  const offset = parseCursor(options.cursor);
  const modelVersion = "rec-v1.0.0";

  const genreScores = buildGenreScores(user);
  const topGenres = [...genreScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([genre]) => genre);

  const moviePool = createMoviePool(user);
  const recommendations = [...moviePool.values()]
    .filter((movie) => includeSeen || !movie.seen)
    .map((movie) => scoreMovie(movie, genreScores, topGenres))
    .sort((a, b) => b.score - a.score);

  const pagedItems = recommendations.slice(offset, offset + limit);
  const nextOffset = offset + pagedItems.length;
  const nextCursor = nextOffset < recommendations.length ? buildNextCursor(nextOffset) : null;

  return {
    items: pagedItems.map((item) => ({
      movieId: item.movieId,
      score: item.score,
      reasons: item.reasons,
      title: item.title,
      genres: item.genres,
    })),
    nextCursor,
    modelVersion,
    generatedAt: new Date().toISOString(),
    totalCandidateCount: recommendations.length,
  };
}

module.exports = {
  buildGenreScores,
  buildTasteSummary,
  moodTrendSummary,
  buildPersonalizedHome,
  buildRecommendations,
};
