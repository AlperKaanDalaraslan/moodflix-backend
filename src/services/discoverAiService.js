const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const { writeHook, writeInsight } = require("./discoverCopyWriter");

const BANNED_REASON =
  /ortalama boşuna|damarını öne|vektör|güncel tempo|görsel dil olarak|net.? bir seçim|kontrast için|kopya değil|aynı cümleyi|izleme vektörü|sıcaklıkta duruyor|sinyalini birlikte/i;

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
  const sorted = [...candidates].sort((a, b) => {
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

async function callOpenAi(candidates, ctx) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return null;
  }
  const lang = String(ctx.locale || "tr").startsWith("tr") ? "Turkish" : "English";
  const slim = candidates.slice(0, 8).map(c => ({
    id: c.id,
    title: c.title,
    year: c.year,
    genres: c.genres,
    hint: String(c.overview || "").slice(0, 90),
  }));
  const user = {
    mood: ctx.mood || null,
    userFeeling: ctx.prompt || null,
    language: lang,
    films: slim,
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(OPENAI_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.9,
        max_tokens: 500,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Copywriter for a movie app Discover cards only — never write a plot synopsis. JSON only: {insight: one short sentence to the user, picks:[{id, percent 72-99, reason}]}. Pick 5 ids. reason = exactly 1 or 2 complete sentences in the user's language. Mix their mood + optional prompt + genre flavor. hint is private context; NEVER copy, quote, or continue the hint/overview. No ratings. Each reason starts differently. Sound like a friend pulling them in tonight.",
          },
          { role: "user", content: JSON.stringify(user) },
        ],
      }),
    });
    if (!res.ok) {
      return null;
    }
    const data = await res.json();
    const parsed = extractJson(data?.choices?.[0]?.message?.content);
    if (!parsed || !Array.isArray(parsed.picks)) {
      return null;
    }
    const byId = new Map(candidates.map(c => [Number(c.id), c]));
    const used = new Set();
    const picks = parsed.picks
      .map((p, i) => {
        const movie = byId.get(Number(p.id));
        if (!movie) {
          return null;
        }
        return {
          id: Number(p.id),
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
      source: "openai",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function rankDiscover(candidates, ctx) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { insight: writeInsight(ctx), picks: [], source: "empty" };
  }
  const ai = await callOpenAi(candidates, ctx);
  if (ai) {
    return ai;
  }
  return localRank(candidates, ctx);
}

module.exports = { rankDiscover };
