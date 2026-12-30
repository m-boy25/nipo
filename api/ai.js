// api/ai.js — Nipo Free AI Proxy (reads NIPO_FREE_KEYS pool with automatic key rotation)
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const payload = req.body || {};
    const inner = payload.body || payload;
    const messages = inner.messages || [];
    const temperature = typeof inner.temperature === "number" ? inner.temperature : 0.4;

    // Parse comma- or newline-separated keys from NIPO_FREE_KEYS
    const rawPool = process.env.NIPO_FREE_KEYS || process.env.OPENROUTER_API_KEY || process.env.GROQ_API_KEY || "";
    const keys = rawPool.split(/[\r\n,]+/).map(k => k.trim()).filter(Boolean);

    if (keys.length === 0) {
      return res.status(500).json({ error: "No API keys found in NIPO_FREE_KEYS." });
    }

    // Shuffle keys so traffic distributes evenly across your pool
    const shuffled = [...keys].sort(() => Math.random() - 0.5);

    let lastStatus = 500;
    let lastText = "";
    let lastRetryAfter = "";

    for (const apiKey of shuffled) {
      const isGroq = apiKey.startsWith("gsk_");
      const endpoint = isGroq
        ? ("https://" + "api.groq." + "com/openai/v1/chat/completions")
        : ("https://" + "openrouter." + "ai/api/v1/chat/completions");

      const model = isGroq
        ? "llama-3.3-70b-versatile"
        : (inner.model || "openrouter/free");

      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + apiKey,
          "HTTP-Referer": "https://" + "github." + "com/m-boy25/nipo",
          "X-Title": "Nipo Studio Co-Builder"
        },
        body: JSON.stringify({ model, messages, temperature })
      });

      lastStatus = upstream.status;
      lastText = await upstream.text();
      lastRetryAfter = upstream.headers.get("retry-after") || "";

      // If this key succeeded or failed with a non-rate-limit error, return immediately
      if (upstream.ok || (upstream.status !== 429 && upstream.status !== 402)) {
        break;
      }
    }

    if (lastRetryAfter) res.setHeader("Retry-After", lastRetryAfter);
    res.status(lastStatus);
    res.setHeader("Content-Type", "application/json");
    return res.send(lastText);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
