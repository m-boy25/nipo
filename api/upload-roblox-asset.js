// api/upload-roblox-asset.js
// Uploads PNG/JPEG images from Nipo Developer Studio to Roblox Open Cloud & returns rbxassetid://
const ROBLOX_APIS_BASE = "https://" + "apis.roblox." + "com/assets/v1";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKey = process.env.ROBLOX_OPEN_CLOUD_KEY;
  const creatorUserId = process.env.ROBLOX_CREATOR_USER_ID;
  if (!apiKey || !creatorUserId) {
    return res.status(500).json({ error: "Missing ROBLOX_OPEN_CLOUD_KEY or ROBLOX_CREATOR_USER_ID on Vercel" });
  }

  try {
    const { dataUrl, displayName } = req.body || {};
    const match = String(dataUrl || "").match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ error: "Invalid image data URL" });
    }

    const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
    const ext = mimeType.split("/")[1];
    const buffer = Buffer.from(match[2], "base64");

    const form = new FormData();
    form.append("request", JSON.stringify({
      assetType: "Decal",
      displayName: String(displayName || "NipoAddonAsset").slice(0, 50),
      description: "Uploaded via Nipo Developer Studio",
      creationContext: {
        creator: { userId: String(creatorUserId) }
      }
    }));
    form.append("fileContent", new Blob([buffer], { type: mimeType }), `upload.${ext}`);

    const uploadRes = await fetch(ROBLOX_APIS_BASE + "/assets", {
      method: "POST",
      headers: { "x-api-key": apiKey },
      body: form
    });

    const uploadJson = await uploadRes.json();
    if (!uploadRes.ok) {
      return res.status(uploadRes.status).json({ error: uploadJson.message || "Roblox upload failed" });
    }

    // Poll operation until assetId is ready (usually 1-2 seconds)
    const opPath = uploadJson.path;
    let assetId = uploadJson.response?.assetId || "";
    for (let i = 0; i < 6 && !assetId && opPath; i++) {
      await new Promise(r => setTimeout(r, 1000));
      const opRes = await fetch(ROBLOX_APIS_BASE + "/" + opPath, {
        headers: { "x-api-key": apiKey }
      });
      if (opRes.ok) {
        const opData = await opRes.json();
        if (opData.done && opData.response?.assetId) {
          assetId = opData.response.assetId;
          break;
        }
      }
    }

    if (!assetId) {
      return res.status(202).json({ error: "Upload processing on Roblox—try again in a moment." });
    }

    return res.status(200).json({ rbxAssetId: `rbxassetid://${assetId}` });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
