const SUPABASE_URL = "https://" + "gwmkqldgfsrywaelsglz." + "supabase.co";
const SUPABASE_KEY = "sb_publishable_GVfOUGQ5n8ziJhVnFGwbMw_HZna1g4U";
const COOLDOWN_SECONDS = 10;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { mode, endpoint, apiKey, body, profileId, displayName } = req.body || {};

  // 1. Custom .nipoai Provider Add-on (User's own key/endpoint -> zero cooldown)
  if (mode === "addon" && endpoint) {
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

  // 2. Built-in Free Tier (Auto-creates profile account & enforces personal cooldown)
  const pid = (profileId || "guest:" + (req.headers["x-forwarded-for"] || "anon")).slice(0, 80);
  const pname = (displayName || pid).slice(0, 60);

  try {
    const checkRes = await fetch(
      `${SUPABASE_URL}/rest/v1/user_usage?profile_id=eq.${encodeURIComponent(pid)}`,
      { headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + SUPABASE_KEY } }
    );
    const rows = await checkRes.json();
    const now = Date.now();

    if (Array.isArray(rows) && rows.length > 0) {
      const lastMs = new Date(rows[0].last_request_at).getTime();
      const elapsed = Math.floor((now - lastMs) / 1000);
      if (elapsed < COOLDOWN_SECONDS) {
        return res.status(429).json({
          error: `Personal cooldown active: wait ${COOLDOWN_SECONDS - elapsed}s (or use a Provider Add-on for zero cooldown).`
        });
      }
    }

    // Auto-create or update the user's profile usage record
    await fetch(`${SUPABASE_URL}/rest/v1/user_usage`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + SUPABASE_KEY,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates"
      },
      body: JSON.stringify({
        profile_id: pid,
        display_name: pname,
        last_request_at: new Date(now).toISOString()
      })
    });
  } catch (e) {
    // Continue gracefully if DB check is momentarily unreachable
  }

  // 3. Rotate across free $0 keys (OpenRouter free router)
  const pool = (process.env.NIPO_FREE_KEYS || "").split(",").map(k => k.trim()).filter(Boolean);
  if (pool.length === 0) {
    return res.status(503).json({
      error: "Built-in free pool not configured yet. Add NIPO_FREE_KEYS in Vercel or select a Provider Add-on in Settings."
    });
  }

  const safeBody = {
    ...body,
    model: "openrouter/free" // Hard-locked to $0 free router so no paid model can ever run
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
