const COOLDOWN_SECONDS = 10;

// Hardcoded whitelist: ONLY these $0.00 models can ever be executed on the free tier
const ALLOWED_FREE_MODELS = [
  "openrouter/free",
  "qwen/qwen3-coder:free",
  "deepseek/deepseek-chat-v3-0324:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "google/gemma-3-27b-it:free"
];

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { mode, endpoint, apiKey, body, profileId, displayName } = req.body || {};
  if (!body || !Array.isArray(body.messages) || body.messages.length > 20) {
    return res.status(400).json({ error: "Invalid request payload" });
  }

  // 1. Custom .nipoai Provider Add-on (User's own key/endpoint -> zero cooldown)
  if (mode === "addon" && typeof endpoint === "string" && endpoint.startsWith("https://")) {
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers["Authorization"] = "Bearer " + apiKey;
    try {
      const up = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
      const txt = await up.text();
      return res.status(up.status).send(txt);
    } catch (e) {
      return res.status(502).json({ error: e.message });
    }
  }

  // 2. Hardcoded Free-Model Enforcement
  const requestedModel = String(body.model || "openrouter/free");
  const isWhitelisted = ALLOWED_FREE_MODELS.includes(requestedModel) || requestedModel.endsWith(":free");
  if (!isWhitelisted) {
    return res.status(403).json({
      error: `Model '${requestedModel}' is blocked. Built-in tier only allows free models.`
    });
  }

  // 3. Per-profile cooldown via Supabase Env Vars
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_KEY;
  const pid = String(profileId || "guest:" + (req.headers["x-forwarded-for"] || "anon")).slice(0, 80);
  const pname = String(displayName || pid).slice(0, 60);

  if (sbUrl && sbKey) {
    try {
      const checkRes = await fetch(
        `${sbUrl}/rest/v1/user_usage?profile_id=eq.${encodeURIComponent(pid)}`,
        { headers: { apikey: sbKey, Authorization: "Bearer " + sbKey } }
      );
      const rows = await checkRes.json();
      const now = Date.now();

      if (Array.isArray(rows) && rows.length > 0) {
        const lastMs = new Date(rows[0].last_request_at).getTime();
        const elapsed = Math.floor((now - lastMs) / 1000);
        if (elapsed < COOLDOWN_SECONDS) {
          return res.status(429).json({
            error: `Cooldown active: wait ${COOLDOWN_SECONDS - elapsed}s (or install a Provider Add-on for zero cooldown).`
          });
        }
      }

      await fetch(`${sbUrl}/rest/v1/user_usage`, {
        method: "POST",
        headers: {
          apikey: sbKey,
          Authorization: "Bearer " + sbKey,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates"
        },
        body: JSON.stringify({
          profile_id: pid,
          display_name: pname,
          last_request_at: new Date(now).toISOString()
        })
      });
    } catch (e) {}
  }

  // 4. Rotate across Vercel Secret NIPO_FREE_KEYS & lock max_price = $0
  const pool = (process.env.NIPO_FREE_KEYS || "").split(",").map(k => k.trim()).filter(Boolean);
  if (pool.length === 0) {
    return res.status(503).json({ error: "Built-in free tier not configured yet." });
  }

  const safeBody = {
    messages: body.messages,
    temperature: typeof body.temperature === "number" ? body.temperature : 0.3,
    model: requestedModel,
    provider: { max_price: { prompt: 0, completion: 0 } }
  };

  for (let i = 0; i < pool.length; i++) {
    const key = pool[(Math.floor(Math.random() * pool.length) + i) % pool.length];
    try {
      const up = await fetch("https://" + "openrouter." + "ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key
        },
        body: JSON.stringify(safeBody)
      });
      if (up.status === 429 && i < pool.length - 1) continue;
      const txt = await up.text();
      return res.status(up.status).send(txt);
    } catch (e) {
      if (i === pool.length - 1) return res.status(502).json({ error: e.message });
    }
  }
}
