const User = require("../models/User");
const {
  buildTasteSummary,
  moodTrendSummary,
  buildPersonalizedHome,
  buildRecommendations,
} = require("../services/tasteEngine");
const { createActivity } = require("../services/activityService");

function normalizeGenres(genres, limit = 30) {
  if (!Array.isArray(genres)) return [];
  const unique = new Set();
  for (const genre of genres) {
    const cleaned = String(genre).trim().toLowerCase();
    if (!cleaned) continue;
    unique.add(cleaned);
    if (unique.size >= limit) break;
  }
  return Array.from(unique);
}

function publicUser(user) {
  if (!user) return null;
  const o = user.toObject ? user.toObject() : { ...user };
  delete o.password;
  o.favoriteGenres = normalizeGenres(o.favoriteGenres);
  // Frontend'de farklı alan adı kullanılsa da veri kaybı olmaması için alias döndür.
  o.genres = o.favoriteGenres;
  return o;
}

async function getMe(req, res) {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    return res.json({ profile: publicUser(user) });
  } catch (error) {
    console.error("getMe:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function patchMe(req, res) {
  try {
    const { name, avatar, bio } = req.body;
    const favoriteGenresInput = req.body?.favoriteGenres ?? req.body?.genres;
    const updates = {};

    if (name !== undefined) {
      if (name !== null && typeof name !== "string") {
        return res.status(400).json({ message: "name metin olmalı." });
      }
      const trimmed = name === null ? "" : String(name).trim();
      if (trimmed.length > 80) {
        return res.status(400).json({ message: "name en fazla 80 karakter." });
      }
      updates.name = trimmed || undefined;
    }

    if (avatar !== undefined) {
      if (avatar !== null && typeof avatar !== "string") {
        return res.status(400).json({ message: "avatar URL metin olmalı." });
      }
      const a = avatar === null ? "" : String(avatar).trim();
      if (a.length > 2000) {
        return res.status(400).json({ message: "avatar URL çok uzun." });
      }
      updates.avatar = a || undefined;
    }

    if (bio !== undefined) {
      if (bio !== null && typeof bio !== "string") {
        return res.status(400).json({ message: "bio metin olmalı." });
      }
      const b = bio === null ? "" : String(bio).trim();
      if (b.length > 500) {
        return res.status(400).json({ message: "bio en fazla 500 karakter." });
      }
      updates.bio = b || undefined;
    }

    if (favoriteGenresInput !== undefined) {
      if (!Array.isArray(favoriteGenresInput)) {
        return res.status(400).json({ message: "favoriteGenres dizi olmalı." });
      }
      updates.favoriteGenres = normalizeGenres(favoriteGenresInput, 30);
    }

    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    return res.json({ profile: publicUser(user) });
  } catch (error) {
    if (error.name === "ValidationError") {
      const msg = Object.values(error.errors || {})
        .map((e) => e.message)
        .join(" ");
      return res.status(400).json({ message: msg || "Geçersiz veri." });
    }
    console.error("patchMe:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function addFavoriteMovie(req, res) {
  try {
    const { movieId, title } = req.body;
    if (!movieId || typeof movieId !== "string") {
      return res.status(400).json({ message: "movieId (metin) zorunlu." });
    }
    const mid = movieId.trim();
    if (!mid) {
      return res.status(400).json({ message: "movieId boş olamaz." });
    }
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    const exists = user.favoriteMovies.some((m) => m.movieId === mid);
    if (!exists) {
      user.favoriteMovies.push({
        movieId: mid,
        title: title ? String(title).trim().slice(0, 300) : undefined,
      });
      await user.save();
    }
    return res.status(201).json({ profile: publicUser(user) });
  } catch (error) {
    console.error("addFavoriteMovie:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function removeFavoriteMovie(req, res) {
  try {
    const movieId = String(req.params.movieId || "").trim();
    if (!movieId) {
      return res.status(400).json({ message: "movieId gerekli." });
    }
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    user.favoriteMovies = user.favoriteMovies.filter((m) => m.movieId !== movieId);
    await user.save();
    return res.json({ profile: publicUser(user) });
  } catch (error) {
    console.error("removeFavoriteMovie:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function addLikedMovie(req, res) {
  try {
    const { title, genres } = req.body || {};
    const rawMovieId = req.body?.movieId ?? req.body?.id;
    if (rawMovieId === undefined || rawMovieId === null) {
      return res.status(400).json({ message: "movieId zorunlu." });
    }
    const mid = String(rawMovieId).trim();
    if (!mid) {
      return res.status(400).json({ message: "movieId boş olamaz." });
    }
    const genreList = Array.isArray(genres)
      ? genres.map((g) => String(g).trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : [];

    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    const idx = user.likedMovies.findIndex((m) => m.movieId === mid);
    const entry = {
      movieId: mid,
      title: title ? String(title).trim().slice(0, 300) : undefined,
      genres: genreList,
      likedAt: new Date(),
    };
    if (idx >= 0) {
      user.likedMovies[idx] = entry;
    } else {
      user.likedMovies.push(entry);
    }
    await user.save();
    await createActivity({
      userId: user._id,
      type: "liked_movie",
      payload: {
        movieId: mid,
        title: entry.title,
        genres: entry.genres,
      },
    });
    return res.status(201).json({ profile: publicUser(user) });
  } catch (error) {
    console.error("addLikedMovie:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function removeLikedMovie(req, res) {
  try {
    const movieId = String(req.params.movieId || "").trim();
    if (!movieId) {
      return res.status(400).json({ message: "movieId gerekli." });
    }
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    user.likedMovies = user.likedMovies.filter((m) => m.movieId !== movieId);
    await user.save();
    return res.json({ profile: publicUser(user) });
  } catch (error) {
    console.error("removeLikedMovie:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function addWatchedMovie(req, res) {
  try {
    const { title, genres } = req.body || {};
    const rawMovieId = req.body?.movieId ?? req.body?.id;
    if (rawMovieId === undefined || rawMovieId === null) {
      return res.status(400).json({ message: "movieId zorunlu." });
    }
    const mid = String(rawMovieId).trim();
    if (!mid) {
      return res.status(400).json({ message: "movieId boş olamaz." });
    }
    const genreList = Array.isArray(genres)
      ? genres.map((g) => String(g).trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : [];

    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    const idx = user.watchedMovies.findIndex((m) => m.movieId === mid);
    const entry = {
      movieId: mid,
      title: title ? String(title).trim().slice(0, 300) : undefined,
      genres: genreList,
      watchedAt: new Date(),
    };
    if (idx >= 0) {
      user.watchedMovies[idx] = entry;
    } else {
      user.watchedMovies.push(entry);
    }
    const maxWatched = 2000;
    if (user.watchedMovies.length > maxWatched) {
      user.watchedMovies = user.watchedMovies.slice(-maxWatched);
    }
    await user.save();
    await createActivity({
      userId: user._id,
      type: "watched_movie",
      payload: {
        movieId: mid,
        title: entry.title,
        genres: entry.genres,
      },
    });
    return res.status(201).json({ profile: publicUser(user) });
  } catch (error) {
    console.error("addWatchedMovie:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function removeWatchedMovie(req, res) {
  try {
    const movieId = String(req.params.movieId || "").trim();
    if (!movieId) {
      return res.status(400).json({ message: "movieId gerekli." });
    }
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    user.watchedMovies = user.watchedMovies.filter((m) => m.movieId !== movieId);
    await user.save();
    return res.json({ profile: publicUser(user) });
  } catch (error) {
    console.error("removeWatchedMovie:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function logMood(req, res) {
  try {
    const { mood, context } = req.body;
    if (!mood || typeof mood !== "string") {
      return res.status(400).json({ message: "mood (metin) zorunlu." });
    }
    const m = mood.trim().toLowerCase().slice(0, 40);
    if (!m) {
      return res.status(400).json({ message: "mood boş olamaz." });
    }

    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    user.moodHistory.push({
      mood: m,
      recordedAt: new Date(),
      context:
        context && typeof context === "string"
          ? String(context).trim().slice(0, 120)
          : undefined,
    });
    const maxMoods = 500;
    if (user.moodHistory.length > maxMoods) {
      user.moodHistory = user.moodHistory.slice(-maxMoods);
    }
    await user.save();
    await createActivity({
      userId: user._id,
      type: "mood_logged",
      payload: {
        mood: m,
        context:
          context && typeof context === "string"
            ? String(context).trim().slice(0, 120)
            : undefined,
      },
    });
    return res.status(201).json({ profile: publicUser(user) });
  } catch (error) {
    console.error("logMood:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function logSearch(req, res) {
  try {
    const { query } = req.body;
    if (!query || typeof query !== "string") {
      return res.status(400).json({ message: "query (metin) zorunlu." });
    }
    const q = query.trim().slice(0, 200);
    if (!q) {
      return res.status(400).json({ message: "query boş olamaz." });
    }

    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    user.searchHistory.push({ query: q, searchedAt: new Date() });
    const maxSearch = 50;
    if (user.searchHistory.length > maxSearch) {
      user.searchHistory = user.searchHistory.slice(-maxSearch);
    }
    await user.save();
    return res.status(201).json({ profile: publicUser(user) });
  } catch (error) {
    console.error("logSearch:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function getInsights(req, res) {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    const taste = buildTasteSummary(user);
    const mood = moodTrendSummary(user);
    const topPercent = taste.genreBreakdown[0]?.percent ?? null;

    return res.json({
      insights: {
        mostRepresentedGenres: taste.genreBreakdown.slice(0, 5),
        headlineGenre: taste.topGenre,
        headlinePercent: topPercent,
        moodLast30Days: mood,
        totals: {
          watched: taste.watchedCount,
          liked: taste.likedCount,
          moodEntries: (user.moodHistory || []).length,
        },
      },
    });
  } catch (error) {
    console.error("getInsights:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

async function getPersonalizedFeed(req, res) {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }
    return res.json({ feed: buildPersonalizedHome(user) });
  } catch (error) {
    console.error("getPersonalizedFeed:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

function parseBooleanQuery(value, defaultValue = false) {
  if (value === undefined) return defaultValue;
  if (typeof value === "boolean") return value;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes"].includes(normalized)) return true;
  if (["false", "0", "no"].includes(normalized)) return false;
  const error = new Error("includeSeen true/false olmalı.");
  error.statusCode = 422;
  throw error;
}

function parseLimitQuery(value) {
  if (value === undefined) return 20;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 100) {
    const error = new Error("limit 1-100 arasında tam sayı olmalı.");
    error.statusCode = 422;
    throw error;
  }
  return n;
}

async function getRecommendations(req, res) {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "Kullanıcı bulunamadı." });
    }

    const limit = parseLimitQuery(req.query.limit);
    const includeSeen = parseBooleanQuery(req.query.includeSeen, false);
    const cursor = req.query.cursor ? String(req.query.cursor) : undefined;

    const recommendations = buildRecommendations(user, {
      limit,
      includeSeen,
      cursor,
    });

    return res.json({
      data: {
        items: recommendations.items,
        nextCursor: recommendations.nextCursor,
      },
      meta: {
        modelVersion: recommendations.modelVersion,
        generatedAt: recommendations.generatedAt,
      },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("getRecommendations:", error);
    return res.status(500).json({ message: "Sunucu hatası." });
  }
}

module.exports = {
  getMe,
  patchMe,
  addFavoriteMovie,
  removeFavoriteMovie,
  addLikedMovie,
  removeLikedMovie,
  addWatchedMovie,
  removeWatchedMovie,
  logMood,
  logSearch,
  getInsights,
  getPersonalizedFeed,
  getRecommendations,
};
