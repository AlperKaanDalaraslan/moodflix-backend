const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const { writeHook, writeInsight } = require("./discoverCopyWriter");

const BANNED_REASON =
  /ortalama boşuna|damarını öne|vektör|güncel tempo|görsel dil olarak|net.? bir seçim|kontrast için|kopya değil|aynı cümleyi|izleme vektörü|sıcaklıkta duruyor|sinyalini birlikte|bu geceye bir yön arıyorsun|tam o hale giriyor|yazdıysan/i;

function looksLikeOverviewDump(movie, reason) {
  const raw = String(movie?.overview || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
  const text = String(reason || "");
  return Boolean(raw) && text.includes(raw);
}

function sanitizeReason(movie, reason, ctx, index, used) {
  let text = String(reason || "").trim();
  if (
    !text ||
    BANNED_REASON.test(text) ||
    used.has(text) ||
    looksLikeOverviewDump(movie, text)
  ) {
    text = writeHook(movie, ctx, index, used);
  } else {
    used.add(text);
  }
  return text;
}

function localRank(candidates, ctx) {
  const sorted = ctx.prompt
    ? [...candidates]
    : [...candidates].sort((a, b) => {
        const va = Number(b.voteAverage || 0) - Number(a.voteAverage || 0);
        if (va) {
          return va;
        }
        return Number(b.popularity || 0) - Number(a.popularity || 0);
      });
  const used = new Set();
  const picks = sorted.slice(0, 5).map((movie, i) => ({
    id: movie.id,
    percent: Math.max(72, 97 - i * 5 - Math.floor(Math.random() * 3)),
    reason: writeHook(movie, ctx, i, used),
  }));
  return {
    insight: writeInsight(ctx),
    picks,
    source: "local",
  };
}

function geminiKey() {
  return String(process.env.GEMINI_API_KEY || "").trim();
}

async function geminiGenerate(parts, options = {}) {
  const key = geminiKey();
  if (!key) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeout || 20000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: options.temperature ?? 0.2,
            maxOutputTokens: options.maxOutputTokens ?? 400,
            responseMimeType: "application/json",
          },
        }),
      },
    );
    if (!res.ok) {
      return null;
    }
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .map(part => part.text || "")
      .join("")
      .trim();
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(text) {
  if (!text || typeof text !== "string") {
    return null;
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return null;
  }
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function callGeminiRank(candidates, ctx) {
  if (!geminiKey()) {
    return null;
  }
  const lang = String(ctx.locale || "tr").startsWith("tr") ? "Turkish" : "English";
  const slim = candidates.slice(0, 8).map(c => ({
    id: c.id,
    title: c.title,
    year: c.year,
    genres: c.genres,
    hint: String(c.overview || "").slice(0, 180),
    fits: c.briefHits || [],
  }));
  const user = {
    mood: ctx.mood || null,
    userFeeling: ctx.prompt || null,
    language: lang,
    titles: slim,
  };
  try {
    const text = await geminiGenerate(
      [
        {
          text:
            "Copywriter for a movie and TV app Discover cards only — never write a plot synopsis. JSON only: {insight: one short sentence to the user, picks:[{id, percent 72-99, reason}]}. Pick up to 5 ids from titles. userFeeling is the real request: choose only titles whose hint shares that setting or emotion, and skip titles that do not. Never say a title matches the feeling if the hint does not. reason = exactly 1 or 2 complete sentences in the user's language about that fit. hint is private context; NEVER copy, quote, or continue the hint/overview. No ratings. Each reason starts differently.\n\n" +
            JSON.stringify(user),
        },
      ],
      { temperature: 0.4, maxOutputTokens: 700, timeout: 18000 },
    );
    const parsed = extractJson(text);
    if (!parsed || !Array.isArray(parsed.picks)) {
      return null;
    }
    const byId = new Map(candidates.map(c => [String(c.id), c]));
    const used = new Set();
    const picks = parsed.picks
      .map((p, i) => {
        const movie = byId.get(String(p.id));
        if (!movie) {
          return null;
        }
        return {
          id: String(p.id),
          percent: Math.max(72, Math.min(99, Number(p.percent) || 80)),
          reason: sanitizeReason(movie, p.reason, ctx, i, used),
        };
      })
      .filter(Boolean)
      .slice(0, 5);
    if (picks.length < 3) {
      return null;
    }
    const insight = String(parsed.insight || "").trim();
    return {
      insight: insight && !BANNED_REASON.test(insight) ? insight : writeInsight(ctx),
      picks,
      source: "gemini",
    };
  } catch {
    return null;
  }
}

async function rankDiscover(candidates, ctx) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { insight: writeInsight(ctx), picks: [], source: "empty" };
  }
  const ai = await callGeminiRank(candidates, ctx);
  if (ai) {
    return ai;
  }
  return localRank(candidates, ctx);
}

const MOVIE_GENRE_IDS = new Set([
  28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 878, 53, 10752, 37,
]);
const TV_GENRE_IDS = new Set([
  10759, 16, 35, 80, 99, 18, 10762, 9648, 10763, 10764, 10765, 10766, 10767, 10768,
]);

function asIdList(value, allowed, limit) {
  if (!Array.isArray(value)) {
    return [];
  }
  const ids = [];
  for (const item of value) {
    const id = Number(item);
    if (allowed.has(id) && !ids.includes(id)) {
      ids.push(id);
    }
    if (ids.length >= limit) {
      break;
    }
  }
  return ids;
}

function asKeywordList(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  const out = [];
  for (const item of value) {
    const text = String(item || "").trim().replace(/\s+/g, " ");
    if (text.length >= 3 && text.length <= 40 && !out.includes(text)) {
      out.push(text);
    }
    if (out.length >= 4) {
      break;
    }
  }
  return out;
}

async function interpretPrompt(prompt) {
  const text = String(prompt || "").trim();
  if (!geminiKey() || text.length < 2) {
    return null;
  }
  try {
    const raw = await geminiGenerate(
      [
        {
          text:
            "Map any viewer sentence to TMDB discover filters. The sentence can be slang, a mood, a season, a scene, a craving, or a weird request. JSON only: {keywords: string[1-4] English topical tags, genres: movie genre ids[1-4], tvGenres: tv genre ids[1-3]}. Movie ids: 28 action, 12 adventure, 16 animation, 35 comedy, 80 crime, 99 documentary, 18 drama, 10751 family, 14 fantasy, 36 history, 27 horror, 10402 music, 9648 mystery, 10749 romance, 878 science fiction, 53 thriller, 10752 war. TV ids: 10759 action-adventure, 16 animation, 35 comedy, 80 crime, 99 documentary, 18 drama, 10762 kids, 9648 mystery, 10765 sci-fi-fantasy, 10768 war-politics. Always return at least one keyword and one movie genre. Keywords are database tags, not the user's whole sentence.\n\n" +
            text.slice(0, 280),
        },
      ],
      { temperature: 0.2, maxOutputTokens: 280, timeout: 12000 },
    );
    const parsed = extractJson(raw);
    if (!parsed) {
      return null;
    }
    const genres = asIdList(parsed.genres, MOVIE_GENRE_IDS, 4);
    const tvGenres = asIdList(parsed.tvGenres, TV_GENRE_IDS, 3);
    const keywords = asKeywordList(parsed.keywords);
    if (!genres.length && !keywords.length) {
      return null;
    }
    return { genres, tvGenres, keywords };
  } catch {
    return null;
  }
}

const PHOTO_LANGUAGE = {
  tr: "Turkish",
  en: "English",
  de: "German",
  fr: "French",
};

function photoLine(locale, lines) {
  const lang = String(locale || "tr").slice(0, 2).toLowerCase();
  return lines[lang] || lines.tr;
}

function palettePlan(imageBase64, locale) {
  let jpeg;
  try {
    jpeg = require("jpeg-js");
  } catch {
    return null;
  }
  let decoded;
  try {
    decoded = jpeg.decode(Buffer.from(imageBase64, "base64"), {
      useTArray: true,
      formatAsRGBA: true,
    });
  } catch {
    return null;
  }
  const data = decoded?.data;
  if (!data?.length) {
    return null;
  }
  const step = Math.max(16, Math.floor(data.length / 16000) * 4);
  let blue = 0;
  let sand = 0;
  let green = 0;
  let white = 0;
  let dark = 0;
  let warm = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += step) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    n += 1;
    const sum = r + g + b;
    if (sum < 150) {
      dark += 1;
    } else if (r > 210 && g > 210 && b > 210) {
      white += 1;
    } else if (b > r + 20 && b > g && b > 90) {
      blue += 1;
    } else if (g > r + 12 && g > b + 5) {
      green += 1;
    } else if (r > 150 && g > 120 && b < 180 && r >= g && r > b + 10) {
      sand += 1;
    } else if (r > g + 25 && r > b + 25 && r > 120) {
      warm += 1;
    }
  }
  if (!n) {
    return null;
  }
  const share = count => count / n;
  if (share(blue) > 0.22 && share(dark) < 0.3 && (share(sand) > 0.05 || share(blue) > 0.38)) {
    return {
      sentence: photoLine(locale, {
        tr: "Güneşli, ferah bir sahil",
        en: "A bright, open beach",
        de: "Ein heller, offener Strand",
        fr: "Une plage claire et ouverte",
      }),
      keywords: ["beach", "ocean", "summer", "tropical"],
      genres: [12, 35, 10749],
      tvGenres: [10759, 35],
    };
  }
  if (share(white) > 0.28 && share(dark) < 0.2 && share(blue) > 0.08) {
    return {
      sentence: photoLine(locale, {
        tr: "Karlı, soğuk bir gün",
        en: "A cold, snowy day",
        de: "Ein kalter, verschneiter Tag",
        fr: "Une journée froide et enneigée",
      }),
      keywords: ["snow", "winter", "christmas"],
      genres: [18, 10749],
      tvGenres: [18],
    };
  }
  if (share(green) > 0.32 && share(dark) < 0.35) {
    return {
      sentence: photoLine(locale, {
        tr: "Yeşil, sakin bir doğa",
        en: "A quiet green outdoors",
        de: "Ein ruhiges Grün draußen",
        fr: "Une nature verte et calme",
      }),
      keywords: ["forest", "nature", "wilderness"],
      genres: [12, 18],
      tvGenres: [10759, 18],
    };
  }
  if (share(dark) > 0.55) {
    return {
      sentence: photoLine(locale, {
        tr: "Karanlık, içe kapanık bir gece",
        en: "A dark, inward night",
        de: "Eine dunkle, in sich gekehrte Nacht",
        fr: "Une nuit sombre et repliée",
      }),
      keywords: ["night", "darkness", "noir"],
      genres: [53, 9648, 80],
      tvGenres: [80, 9648],
    };
  }
  if (share(warm) > 0.28 && share(dark) < 0.45) {
    return {
      sentence: photoLine(locale, {
        tr: "Sıcak, gün batımı bir hava",
        en: "A warm sunset mood",
        de: "Eine warme Sonnenuntergangsstimmung",
        fr: "Une humeur chaude de coucher de soleil",
      }),
      keywords: ["sunset", "summer", "romance"],
      genres: [10749, 18],
      tvGenres: [18],
    };
  }
  return null;
}

function cleanPhotoSentence(value) {
  const text = String(value || "")
    .replace(/^["“”']+|["“”']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length < 8 || text.length > 180) {
    return "";
  }
  if (!/\p{L}/u.test(text)) {
    return "";
  }
  return text;
}

async function readPhotoMood(imageBase64, locale) {
  const raw = String(imageBase64 || "")
    .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "")
    .replace(/\s/g, "");
  if (raw.length < 80 || raw.length > 2500000) {
    return null;
  }
  if (!geminiKey()) {
    return palettePlan(raw, locale);
  }
  const lang = PHOTO_LANGUAGE[String(locale || "tr").slice(0, 2).toLowerCase()] || "Turkish";
  try {
    const text = await geminiGenerate(
      [
        {
          text: `You choose movies from a photo. Name what is actually in the frame, then the filters that find those movies. Do not identify people or addresses. JSON only: {"sentence": one short ${lang} line, max 120 characters, the mood of this photo, "keywords": 3 or 4 English tags naming the place and light, "genres": 2 or 3 movie genre ids, "tvGenres": 1 or 2 tv genre ids}. Movie ids: 28 action, 12 adventure, 16 animation, 35 comedy, 80 crime, 18 drama, 10751 family, 14 fantasy, 27 horror, 9648 mystery, 10749 romance, 878 science fiction, 53 thriller. TV ids: 10759 action-adventure, 16 animation, 35 comedy, 80 crime, 18 drama, 9648 mystery, 10765 sci-fi-fantasy. A bright beach, palm, and sun must use keywords such as beach, ocean, summer, tropical and genres 12, 35, 10749. A snow scene uses snow, winter. A rainy night uses rain, night. Never assign crime, horror, or night to a sunny beach.`,
        },
        { inlineData: { mimeType: "image/jpeg", data: raw } },
      ],
      { temperature: 0.2, maxOutputTokens: 400, timeout: 25000 },
    );
    const parsed = extractJson(text);
    if (!parsed) {
      return palettePlan(raw, locale);
    }
    const sentence = cleanPhotoSentence(parsed.sentence);
    const keywords = asKeywordList(parsed.keywords);
    const genres = asIdList(parsed.genres, MOVIE_GENRE_IDS, 4);
    const tvGenres = asIdList(parsed.tvGenres, TV_GENRE_IDS, 3);
    if (!sentence && !keywords.length && !genres.length) {
      return palettePlan(raw, locale);
    }
    return { sentence: sentence || "", keywords, genres, tvGenres };
  } catch {
    return palettePlan(raw, locale);
  }
}

module.exports = { rankDiscover, interpretPrompt, readPhotoMood };
