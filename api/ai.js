// api/ai.js — Nipo Free AI Proxy (OpenRouter / Groq fallback + 429 rate-limit headers)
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

    const orKey = process.env.OPENROUTER_API_KEY;
    const groqKey = process.env.GROQ_API_KEY;

    let endpoint = "";
    let apiKey = "";
    let model = inner.model || "openrouter/free";

    if (orKey) {
      endpoint = "https://" + "openrouter." + "ai/api/v1/chat/completions";
      apiKey = orKey;
    } else if (groqKey) {
      endpoint = "https://" + "api.groq." + "com/openai/v1/chat/completions";
      apiKey = groqKey;
      model = "llama-3.3-70b-versatile";
    } else {
      return res.status(500).json({ error: "Missing OPENROUTER_API_KEY or GROQ_API_KEY in Vercel Environment Variables." });
    }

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

    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) res.setHeader("Retry-After", retryAfter);

    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader("Content-Type", "application/json");
    return res.send(text);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
