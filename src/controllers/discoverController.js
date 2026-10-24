const { rankDiscover, interpretPrompt, readPhotoMood } = require("../services/discoverAiService");

async function postDiscoverAi(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const candidates = Array.isArray(body.candidates) ? body.candidates : [];
  const ctx = {
    mood: body.mood || null,
    prompt: typeof body.prompt === "string" ? body.prompt.trim().slice(0, 280) : "",
    locale: body.locale || "tr-TR",
    minYear: body.minYear,
    maxYear: body.maxYear,
    minVote: body.minVote,
  };
  try {
    const result = await rankDiscover(candidates, ctx);
    res.json({
      ok: true,
      insight: result.insight,
      picks: result.picks,
      source: result.source,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : "DISCOVER_AI_FAILED",
    });
  }
}

async function postDiscoverInterpret(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 280) : "";
  try {
    const plan = await interpretPrompt(prompt);
    res.json({ ok: true, plan });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : "DISCOVER_AI_FAILED",
    });
  }
}

async function postDiscoverPhoto(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const image = typeof body.image === "string" ? body.image : "";
  const locale = typeof body.locale === "string" ? body.locale : "tr-TR";
  try {
    const plan = await readPhotoMood(image, locale);
    res.json({
      ok: true,
      sentence: plan?.sentence || null,
      plan,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : "PHOTO_READ_FAILED",
    });
  }
}

module.exports = { postDiscoverAi, postDiscoverInterpret, postDiscoverPhoto };
