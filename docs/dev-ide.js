const NIPO_SKILL_MD = `# Nipo .nipoai Add-on Specification (SKILL.md)

You are building a compiled \`.nipoai\` add-on package for Nipo (Roblox Studio AI Co-Builder).
A \`.nipoai\` file is a single JSON bundle with \`"format": "nipoai-package"\` containing:
- \`manifest\`: \`{ id, name, category ("provider"|"skill"|"software"|"service"), version, author, visibility ("public"|"private"), icon_id, icon_data, description, config }\`
- \`files\`: \`{ "plugin.luau": "-- Luau hook", "helper.py": "# Desktop bridge" }\`

## Provider Config Example (with Rate Limit Plan Link)
\`\`\`json
{
  "format": "nipoai-package",
  "manifest": {
    "id": "my-custom-provider",
    "name": "My Custom Provider",
    "category": "provider",
    "version": "1.0.0",
    "author": "creator",
    "visibility": "public",
    "icon_id": "rbxassetid://6034287594",
    "description": "Custom OpenAI-compatible endpoint with rate-limit upgrade link.",
    "config": {
      "endpoint": "https://openai.com",
      "model": "gpt-4o-mini",
      "needs_key": true,
      "temperature": 0.4,
      "rate_limit_url": "https://openai.com",
      "rate_limit_label": "Upgrade Plan ↗"
    }
  },
  "files": {
    "plugin.luau": "-- Optional Studio hook",
    "helper.py": "def run_addon_task(payload):\\n    return {'ok': True}"
  }
}
\`\`\``;

let currentAddonId = "";
let currentIconData = "";
let activeFile = "manifest.json";
let draggedPanel = null;
let files = {
  "manifest.json": "",
  "plugin.luau": "",
  "helper.py": ""
};

document.addEventListener("DOMContentLoaded", () => {
  const preview = document.getElementById("skillDocPreview");
  if (preview) preview.textContent = NIPO_SKILL_MD;

  const editor = document.getElementById("codeEditor");
  if (editor) {
    editor.addEventListener("input", () => {
      files[activeFile] = editor.value;
      renderDynamicProperties();
    });
  }
  initModularPanels();
});

function toggleAddPanelMenu(e) {
  e.stopPropagation();
  document.getElementById("addPanelMenu").classList.toggle("open");
}

function rebuildBoardResizers() {
  const board = document.getElementById("cauldronBoard");
  if (!board) return;
  board.querySelectorAll(".panel-resizer").forEach(r => r.remove());

  const visiblePanels = Array.from(board.querySelectorAll(".cauldron-panel:not(.hidden-panel)"));
  for (let i = 0; i < visiblePanels.length - 1; i++) {
    const leftPanel = visiblePanels[i];
    const rightPanel = visiblePanels[i + 1];
    const handle = document.createElement("div");
    handle.className = "panel-resizer";
    handle.title = "Drag to resize panels";
    board.insertBefore(handle, rightPanel);

    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      handle.classList.add("resizing");
      const startX = e.clientX;
      const startLeftW = leftPanel.getBoundingClientRect().width;
      const startRightW = rightPanel.getBoundingClientRect().width;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const nextLeft = Math.max(200, startLeftW + dx);
        const nextRight = Math.max(200, startRightW - dx);
        leftPanel.style.flex = `0 0 ${nextLeft}px`;
        rightPanel.style.flex = `0 0 ${nextRight}px`;
      };

      const onUp = () => {
        handle.classList.remove("resizing");
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      };

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  }
}

function closeModularPanel(panelId) {
  const el = document.getElementById(panelId);
  if (el) el.classList.add("hidden-panel");
  rebuildBoardResizers();
}

function openModularPanel(panelId) {
  const el = document.getElementById(panelId);
  if (el) {
    el.classList.remove("hidden-panel");
    document.getElementById("cauldronBoard").appendChild(el);
  }
  document.getElementById("addPanelMenu").classList.remove("open");
  rebuildBoardResizers();
}

function initModularPanels() {
  const board = document.getElementById("cauldronBoard");
  if (!board) return;

  board.querySelectorAll(".cauldron-panel").forEach(panel => {
    panel.addEventListener("dragstart", (e) => {
      if (document.activeElement && ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        e.preventDefault();
        return;
      }
      draggedPanel = panel;
      panel.style.opacity = "0.55";
    });
    panel.addEventListener("dragend", () => {
      panel.style.opacity = "1";
      board.querySelectorAll(".cauldron-panel").forEach(p => p.classList.remove("drag-over"));
      draggedPanel = null;
      rebuildBoardResizers();
    });
    panel.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (draggedPanel && draggedPanel !== panel) panel.classList.add("drag-over");
    });
    panel.addEventListener("dragleave", () => panel.classList.remove("drag-over"));
    panel.addEventListener("drop", (e) => {
      e.preventDefault();
      panel.classList.remove("drag-over");
      if (draggedPanel && draggedPanel !== panel) {
        const all = Array.from(board.querySelectorAll(".cauldron-panel"));
        if (all.indexOf(draggedPanel) < all.indexOf(panel)) {
          board.insertBefore(draggedPanel, panel.nextSibling);
        } else {
          board.insertBefore(draggedPanel, panel);
        }
        rebuildBoardResizers();
      }
    });
  });

  rebuildBoardResizers();
}

document.addEventListener("click", () => {
  const pd = document.getElementById("profileDropdown");
  const am = document.getElementById("addPanelMenu");
  if (pd) pd.classList.remove("open");
  if (am) am.classList.remove("open");
});

function copyNipoSkillPrompt() {
  navigator.clipboard.writeText(NIPO_SKILL_MD);
  showToast("Copied SKILL.md! Paste it into Claude Code, ChatGPT, or Cursor.");
}

function slugify(str) {
  return String(str || "custom-addon").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom-addon";
}

function updateIconPreview(src) {
  const img = document.getElementById("ideIconPreview");
  if (img) img.src = src || "nipo_light.png";
}

function handleIconUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    currentIconData = ev.target.result;
    updateIconPreview(currentIconData);
    syncPropsToManifest();
    renderDynamicProperties();
    showToast("Add-on icon loaded!");
  };
  reader.readAsDataURL(file);
}

// =========================================================================
// CAULDRON-STYLE DYNAMIC INSPECTOR (Variables, Nested Config & Images)
// =========================================================================
function getDynamicHost() {
  const propsBody = document.querySelector("#panel-props .cauldron-panel-body");
  if (!propsBody) return null;
  let host = document.getElementById("dynamicPropsHost");
  if (!host) {
    host = document.createElement("div");
    host.id = "dynamicPropsHost";
    host.style.marginTop = "8px";
    host.style.paddingTop = "12px";
    host.style.borderTop = "1px solid var(--border-dim)";
    propsBody.appendChild(host);
  }
  return host;
}

function renderDynamicProperties() {
  const host = getDynamicHost();
  if (!host) return;
  host.innerHTML = "";

  const header = document.createElement("div");
  header.className = "pane-label";
  header.style.marginBottom = "10px";
  header.textContent = "Detected Variables & Assets";
  host.appendChild(header);

  let foundCount = 0;

  // 1. Recursively inspect manifest.json -> config keys (unfolds nested provider objects)
  function inspectConfigTree(obj, pathArr) {
    if (!obj || typeof obj !== "object") return;
    Object.entries(obj).forEach(([key, val]) => {
      const nextPath = [...pathArr, key];
      if (val !== null && typeof val === "object" && !Array.isArray(val)) {
        inspectConfigTree(val, nextPath);
      } else if (!Array.isArray(val)) {
        foundCount++;
        const displayLabel = nextPath.join(" › ");
        appendControlRow(host, displayLabel, val, (newVal) => {
          try {
            const latest = JSON.parse(files["manifest.json"]);
            let cursor = latest.config;
            for (let i = 0; i < nextPath.length - 1; i++) {
              cursor = cursor[nextPath[i]];
            }
            cursor[nextPath[nextPath.length - 1]] = newVal;
            files["manifest.json"] = JSON.stringify(latest, null, 2);
            if (activeFile === "manifest.json") {
              document.getElementById("codeEditor").value = files["manifest.json"];
            }
          } catch (e) {}
        });
      }
    });
  }

  try {
    const manifestObj = JSON.parse(files["manifest.json"] || "{}");
    inspectConfigTree(manifestObj.config, []);
  } catch (e) {}

  // 2. Scan plugin.luau & helper.py for top-level editable variables
  ["plugin.luau", "helper.py"].forEach(fname => {
    const src = files[fname] || "";
    const lines = src.split("\n");
    lines.forEach((line, idx) => {
      const m = line.match(/^\s*(?:local\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/);
      if (!m) return;
      const varName = m[1];
      const rawExpr = m[2].replace(/--.*$/, "").replace(/#.*$/, "").trim();

      let parsedVal = null;
      if (/^-?\d+(\.\d+)?$/.test(rawExpr)) {
        parsedVal = parseFloat(rawExpr);
      } else if (rawExpr === "true" || rawExpr === "True") {
        parsedVal = true;
      } else if (rawExpr === "false" || rawExpr === "False") {
        parsedVal = false;
      } else if ((rawExpr.startsWith('"') && rawExpr.endsWith('"')) || (rawExpr.startsWith("'") && rawExpr.endsWith("'"))) {
        parsedVal = rawExpr.slice(1, -1);
      } else {
        return;
      }

      foundCount++;
      appendControlRow(host, `${varName} (${fname})`, parsedVal, (newVal) => {
        const updatedLines = (files[fname] || "").split("\n");
        if (!updatedLines[idx]) return;
        let formatted = String(newVal);
        if (typeof newVal === "boolean") {
          formatted = fname.endsWith(".py") ? (newVal ? "True" : "False") : (newVal ? "true" : "false");
        } else if (typeof newVal === "string") {
          formatted = JSON.stringify(newVal);
        }
        updatedLines[idx] = updatedLines[idx].replace(/=\s*.+$/, "= " + formatted);
        files[fname] = updatedLines.join("\n");
        if (activeFile === fname) {
          document.getElementById("codeEditor").value = files[fname];
        }
      });
    });
  });

  // 3. Detect embedded image data URLs or rbxassetid textures in code
  const combined = `${files["manifest.json"]}\n${files["plugin.luau"]}\n${files["helper.py"]}`;
  const imgMatch = combined.match(/(data:image\/[a-zA-Z]+;base64,[A-Za-z0-9+/=]+|rbxassetid:\/\/\d+)/);
  if (imgMatch || currentIconData) {
    foundCount++;
    const imgCard = document.createElement("div");
    imgCard.className = "field";
    imgCard.style.background = "var(--bg-input)";
    imgCard.style.padding = "8px";
    imgCard.style.borderRadius = "9px";
    imgCard.style.border = "1px solid var(--border-dim)";
    const previewSrc = currentIconData || (imgMatch && imgMatch[1].startsWith("data:image") ? imgMatch[1] : "nipo_light.png");
    imgCard.innerHTML = `
      <label style="color:var(--accent);">Detected Image Asset</label>
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <img src="${previewSrc}" style="width:36px; height:36px; border-radius:7px; object-fit:cover; border:1px solid var(--border-dim);" />
        <button class="btn" style="padding:4px 10px; font-size:0.74rem;" onclick="document.getElementById('ideIconUpload').click()">Replace Image</button>
      </div>
    `;
    host.appendChild(imgCard);
  }

  if (foundCount === 0) {
    const empty = document.createElement("p");
    empty.style.fontSize = "0.75rem";
    empty.style.color = "var(--text-dim)";
    empty.textContent = "Add variables in code (e.g. local SPEED = 16) or config keys in manifest.json to auto-generate sliders and inputs here.";
    host.appendChild(empty);
  }
}

function appendControlRow(host, labelText, val, onChange) {
  const row = document.createElement("div");
  row.className = "field";

  if (typeof val === "number") {
    const isFloat = !Number.isInteger(val) || (val >= 0 && val <= 2);
    const min = val < 0 ? val * 2 : 0;
    const max = isFloat ? Math.max(2, val * 2) : Math.max(100, val * 2);
    const step = isFloat ? 0.05 : 1;

    row.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <label style="margin:0;">${labelText}</label>
        <span style="font-size:0.75rem; color:var(--accent); font-weight:700;">${val}</span>
      </div>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${val}" style="width:100%; accent-color:var(--accent);" />
    `;
    const slider = row.querySelector("input");
    const badge = row.querySelector("span");
    slider.addEventListener("input", () => {
      const next = parseFloat(slider.value);
      badge.textContent = next;
      onChange(next);
    });
  } else if (typeof val === "boolean") {
    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.justifyContent = "space-between";
    row.innerHTML = `
      <label style="margin:0; color:var(--text-main);">${labelText}</label>
      <input type="checkbox" ${val ? "checked" : ""} style="width:16px; height:16px; accent-color:var(--accent);" />
    `;
    const chk = row.querySelector("input");
    chk.addEventListener("change", () => onChange(chk.checked));
  } else {
    row.innerHTML = `<label>${labelText}</label><input class="input" type="text" />`;
    const inp = row.querySelector("input");
    inp.value = String(val ?? "");
    inp.addEventListener("input", () => onChange(inp.value));
  }

  host.appendChild(row);
}

function createNewAddonInIDE() {
  const author = ghUser ? ghUser.login : "community";
  currentAddonId = "custom-addon-" + Math.floor(100 + Math.random() * 900);
  currentIconData = "";
  updateIconPreview("nipo_light.png");

  document.getElementById("ideName").value = "My Custom Add-on";
  document.getElementById("ideRepoName").value = "";
  document.getElementById("ideIconId").value = "rbxassetid://6034287594";
  document.getElementById("ideCat").value = "provider";
  document.getElementById("ideVis").value = defaultVis;
  document.getElementById("ideDesc").value = "Custom AI provider or Luau skill for Nipo";
  document.getElementById("ideTitleDisplay").textContent = "My Custom Add-on";

  files["manifest.json"] = JSON.stringify({
    id: currentAddonId,
    name: "My Custom Add-on",
    category: "provider",
    version: "1.0.0",
    author: author,
    visibility: defaultVis,
    icon_id: "rbxassetid://6034287594",
    description: "Custom AI provider or Luau skill for Nipo",
    config: {
      endpoint: "https://openai.com",
      model: "gpt-4o-mini",
      needs_key: true,
      temperature: 0.4,
      rate_limit_url: "https://openai.com",
      rate_limit_label: "Billing ↗"
    }
  }, null, 2);

  files["plugin.luau"] = `-- Nipo Studio Hook (Editable variables appear automatically in Properties!)
local MAX_PARTS = 25
local AUTO_ANCHOR = true

local Hook = {}
function Hook.onPrompt(promptText)
    return promptText
end
return Hook`;

  files["helper.py"] = `# NipoHelper Desktop Bridge
def run_addon_task(payload: dict):
    return {"ok": True, "message": "Executed from .nipoai helper"}`;

  switchIdeFile("manifest.json");
  syncPropsToManifest();
  renderDynamicProperties();
  showView("ide");
  setTimeout(rebuildBoardResizers, 30);
}

function openRowInIDE(idx) {
  const row = userAddonRows[idx];
  const pkg = row.package_json || {};
  const m = pkg.manifest || {};
  const f = pkg.files || {};

  currentAddonId = row.id;
  currentIconData = row.icon_data || m.icon_data || "";
  updateIconPreview(currentIconData || "nipo_light.png");

  document.getElementById("ideName").value = row.name || "";
  document.getElementById("ideRepoName").value = row.repo_url || "";
  document.getElementById("ideIconId").value = row.icon_id || m.icon_id || "";
  document.getElementById("ideCat").value = row.category || "provider";
  document.getElementById("ideVis").value = row.visibility || "public";
  document.getElementById("ideDesc").value = row.description || "";
  document.getElementById("ideTitleDisplay").textContent = row.name || row.id;

  files["manifest.json"] = JSON.stringify(m.id ? m : {
    id: row.id,
    name: row.name,
    category: row.category,
    author: row.author,
    visibility: row.visibility || "public",
    icon_id: row.icon_id || "",
    description: row.description
  }, null, 2);
  files["plugin.luau"] = f["plugin.luau"] || "-- Nipo Studio Hook\nreturn {}";
  files["helper.py"] = f["helper.py"] || "# NipoHelper Bridge\ndef run_addon_task(payload):\n    return {'ok': True}";

  switchIdeFile("manifest.json");
  syncPropsToManifest();
  renderDynamicProperties();
  showView("ide");
  setTimeout(rebuildBoardResizers, 30);
}

function switchIdeFile(fname) {
  activeFile = fname;
  document.querySelectorAll(".file-row").forEach(el => el.classList.remove("active"));
  document.getElementById("f-" + fname).classList.add("active");
  document.getElementById("activeFileIndicator").textContent = fname;
  document.getElementById("codeEditor").value = files[fname];
}

function syncPropsToManifest() {
  const name = document.getElementById("ideName").value.trim() || "Custom Add-on";
  const vis = document.getElementById("ideVis").value;
  const iconId = document.getElementById("ideIconId").value.trim();

  document.getElementById("ideTitleDisplay").textContent = name;
  const badge = document.getElementById("ideVisBadge");
  badge.textContent = vis;
  badge.className = "vis-badge " + (vis === "public" ? "vis-public" : "vis-private");

  try {
    const obj = JSON.parse(files["manifest.json"]);
    obj.name = name;
    obj.category = document.getElementById("ideCat").value;
    obj.visibility = vis;
    obj.icon_id = iconId;
    if (currentIconData) obj.icon_data = currentIconData;
    obj.description = document.getElementById("ideDesc").value;
    if (ghUser) obj.author = ghUser.login;
    files["manifest.json"] = JSON.stringify(obj, null, 2);
    if (activeFile === "manifest.json") {
      document.getElementById("codeEditor").value = files["manifest.json"];
    }
  } catch (e) {}
}

function buildCompiledBundle() {
  let manifestObj = {};
  try {
    manifestObj = JSON.parse(files["manifest.json"]);
  } catch (e) {
    throw new Error("manifest.json contains invalid JSON syntax.");
  }
  const id = manifestObj.id || currentAddonId || slugify(manifestObj.name);
  manifestObj.id = id;
  if (currentIconData) manifestObj.icon_data = currentIconData;

  return {
    format: "nipoai-package",
    spec_version: 1,
    compiled_at: new Date().toISOString(),
    manifest: manifestObj,
    files: {
      "plugin.luau": files["plugin.luau"],
      "helper.py": files["helper.py"]
    }
  };
}

function downloadCompiledNipoai() {
  try {
    const bundle = buildCompiledBundle();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = bundle.manifest.id + ".nipoai";
    a.click();
    showToast("Compiled " + bundle.manifest.id + ".nipoai!");
  } catch (err) {
    showToast(err.message);
  }
}

function unpackLocalFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    try {
      const parsed = JSON.parse(ev.target.result);
      const m = parsed.manifest || parsed;
      const f = parsed.files || {};

      currentAddonId = m.id || slugify(file.name.replace(/\.nipoai$/i, ""));
      currentIconData = m.icon_data || "";
      updateIconPreview(currentIconData || "nipo_light.png");

      document.getElementById("ideName").value = m.name || currentAddonId;
      document.getElementById("ideIconId").value = m.icon_id || "";
      document.getElementById("ideCat").value = m.category || "provider";
      document.getElementById("ideVis").value = m.visibility || "public";
      document.getElementById("ideDesc").value = m.description || "";

      files["manifest.json"] = JSON.stringify(m, null, 2);
      files["plugin.luau"] = f["plugin.luau"] || "-- Nipo Studio Hook\nreturn {}";
      files["helper.py"] = f["helper.py"] || "# NipoHelper Bridge\ndef run_addon_task(payload):\n    return {'ok': True}";
      switchIdeFile("manifest.json");
      syncPropsToManifest();
      renderDynamicProperties();
      showToast("Unpacked " + file.name + " into IDE!");
    } catch (err) {
      showToast("Invalid .nipoai file format.");
    }
  };
  reader.readAsText(file);
}

async function publishCurrentProject() {
  if (!ghUser) {
    window.nipoAuth.openModal(false);
    return;
  }
  let bundle;
  try {
    bundle = buildCompiledBundle();
  } catch (err) {
    showToast(err.message);
    return;
  }

  const m = bundle.manifest;
  const repoUrlInput = document.getElementById("ideRepoName").value.trim();

  showToast("Publishing " + m.id + " to Nipo Store...");
  const { error } = await sb.from("addons").upsert({
    id: m.id,
    name: m.name,
    category: m.category || "provider",
    description: m.description || "",
    author: ghUser.login,
    visibility: m.visibility || "public",
    icon_id: m.icon_id || "",
    icon_data: currentIconData || "",
    repo_url: repoUrlInput || ("https://github.com" + ghUser.login),
    package_json: bundle,
    updated_at: new Date().toISOString()
  }, { onConflict: "id" });

  if (error) {
    showToast("Publish error: " + error.message);
    return;
  }

  if (autoCopyRepo) {
    navigator.clipboard.writeText(m.id);
  }

  showToast(m.visibility === "private"
    ? "Saved as PRIVATE draft!"
    : "Published! Live on Nipo Store & Studio Plugin.");
  await refreshMyAddons();
  showView("dashboard");
}
