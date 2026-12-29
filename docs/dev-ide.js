// docs/dev-ide.js — Cauldron Modular Workbench & .nipoai Compiler
const NIPO_SKILL_MD = `# Nipo .nipoai Add-on Specification (SKILL.md)
Build a single JSON bundle with "format": "nipoai-package", "manifest": { id, name, category, version, author, visibility, description, config }, and "files": { "plugin.luau": "...", "helper.py": "..." }.`;

let currentAddonId = "";
let currentIconData = "";
let currentThumbData = "";
let currentIconId = "";
let currentThumbId = "";
let activeFile = "manifest.json";
let draggedPanel = null;
let files = { "manifest.json": "", "plugin.luau": "", "helper.py": "" };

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
    board.insertBefore(handle, rightPanel);

    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      handle.classList.add("resizing");
      const startX = e.clientX;
      const startLeftW = leftPanel.getBoundingClientRect().width;
      const startRightW = rightPanel.getBoundingClientRect().width;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        leftPanel.style.flex = `0 0 ${Math.max(200, startLeftW + dx)}px`;
        rightPanel.style.flex = `0 0 ${Math.max(200, startRightW - dx)}px`;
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
        if (all.indexOf(draggedPanel) < all.indexOf(panel)) board.insertBefore(draggedPanel, panel.nextSibling);
        else board.insertBefore(draggedPanel, panel);
        rebuildBoardResizers();
      }
    });
  });
  rebuildBoardResizers();
}

document.addEventListener("click", () => {
  document.getElementById("profileDropdown")?.classList.remove("open");
  document.getElementById("addPanelMenu")?.classList.remove("open");
});

function copyNipoSkillPrompt() {
  navigator.clipboard.writeText(NIPO_SKILL_MD);
  showToast("Copied SKILL.md prompt!");
}

function slugify(str) {
  return String(str || "custom-addon").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "custom-addon";
}

function handleIconUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    currentIconData = ev.target.result;
    updateIconPreview(currentIconData);
    syncPropsToManifest();
    showToast("Uploading icon to Roblox...");
    const rbxId = await uploadImageToRobloxDecal(currentIconData, "NipoIcon");
    if (rbxId) {
      currentIconId = rbxId;
      syncPropsToManifest();
      showToast("Icon synced to Roblox (" + rbxId + ")!");
    }
  };
  reader.readAsDataURL(file);
}

function handleThumbUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    currentThumbData = ev.target.result;
    syncIdeThumbUI(currentThumbData);
    syncPropsToManifest();
    showToast("Uploading thumbnail to Roblox...");
    const rbxId = await uploadImageToRobloxDecal(currentThumbData, "NipoThumb");
    if (rbxId) {
      currentThumbId = rbxId;
      syncPropsToManifest();
      showToast("Thumbnail synced to Roblox (" + rbxId + ")!");
    }
  };
  reader.readAsDataURL(file);
}

function deleteIdeThumbnail() {
  currentThumbData = "";
  currentThumbId = "";
  const inp = document.getElementById("ideThumbUpload");
  if (inp) inp.value = "";
  syncIdeThumbUI("");
  syncPropsToManifest();
  showToast("Thumbnail removed.");
}

function createNewAddonInIDE() {
  const author = ghUser ? ghUser.login : "community";
  currentAddonId = "custom-addon-" + Math.floor(100 + Math.random() * 900);
  currentIconData = "";
  currentThumbData = "";
  currentIconId = "";
  currentThumbId = "";
  updateIconPreview("nipo_light.png");
  syncIdeThumbUI("");

  document.getElementById("ideName").value = "My Custom Add-on";
  document.getElementById("ideRepoName").value = "";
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
    description: "Custom AI provider or Luau skill for Nipo",
    config: { endpoint: "https://openai.com", model: "gpt-4o-mini", needs_key: true, temperature: 0.4 }
  }, null, 2);
  files["plugin.luau"] = "-- Nipo Studio Hook\nlocal MAX_PARTS = 25\nlocal AUTO_ANCHOR = true\nreturn {}";
  files["helper.py"] = "# NipoHelper Desktop Bridge\ndef run_addon_task(payload: dict):\n    return {'ok': True}";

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
  currentThumbData = row.thumbnail_data || m.thumbnail_data || "";
  currentIconId = row.icon_id || m.icon_id || "";
  currentThumbId = row.thumbnail_id || m.thumbnail_id || "";

  updateIconPreview(currentIconData || "nipo_light.png");
  syncIdeThumbUI(getRowThumb(row));

  document.getElementById("ideName").value = row.name || "";
  document.getElementById("ideRepoName").value = row.repo_url || "";
  document.getElementById("ideCat").value = row.category || "provider";
  document.getElementById("ideVis").value = row.visibility || "public";
  document.getElementById("ideDesc").value = row.description || "";
  document.getElementById("ideTitleDisplay").textContent = row.name || row.id;

  files["manifest.json"] = JSON.stringify(m.id ? m : {
    id: row.id, name: row.name, category: row.category, author: row.author,
    visibility: row.visibility || "public", description: row.description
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

  document.getElementById("ideTitleDisplay").textContent = name;
  const badge = document.getElementById("ideVisBadge");
  badge.textContent = vis;
  badge.className = "vis-badge " + (vis === "public" ? "vis-public" : "vis-private");

  try {
    const obj = JSON.parse(files["manifest.json"]);
    obj.name = name;
    obj.category = document.getElementById("ideCat").value;
    obj.visibility = vis;
    if (currentIconId) obj.icon_id = currentIconId; else delete obj.icon_id;
    if (currentThumbId) obj.thumbnail_id = currentThumbId; else delete obj.thumbnail_id;
    if (currentIconData) obj.icon_data = currentIconData; else delete obj.icon_data;
    if (currentThumbData) obj.thumbnail_data = currentThumbData; else delete obj.thumbnail_data;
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
  manifestObj.id = manifestObj.id || currentAddonId || slugify(manifestObj.name);
  if (currentIconId) manifestObj.icon_id = currentIconId;
  if (currentThumbId) manifestObj.thumbnail_id = currentThumbId;
  if (currentIconData) manifestObj.icon_data = currentIconData;
  if (currentThumbData) manifestObj.thumbnail_data = currentThumbData;

  return {
    format: "nipoai-package",
    spec_version: 1,
    compiled_at: new Date().toISOString(),
    manifest: manifestObj,
    files: { "plugin.luau": files["plugin.luau"], "helper.py": files["helper.py"] }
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
  reader.onload = (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      const m = parsed.manifest || parsed;
      const f = parsed.files || {};

      currentAddonId = m.id || slugify(file.name.replace(/\.nipoai$/i, ""));
      currentIconData = m.icon_data || "";
      currentThumbData = m.thumbnail_data || "";
      currentIconId = m.icon_id || "";
      currentThumbId = m.thumbnail_id || "";
      updateIconPreview(currentIconData || "nipo_light.png");
      syncIdeThumbUI(currentThumbData);

      document.getElementById("ideName").value = m.name || currentAddonId;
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
    icon_id: currentIconId || "",
    thumbnail_id: currentThumbId || "",
    icon_data: currentIconData || "",
    thumbnail_data: currentThumbData || "",
    repo_url: repoUrlInput || ("https://" + "github." + "com/" + ghUser.login),
    package_json: bundle,
    updated_at: new Date().toISOString()
  }, { onConflict: "id" });

  if (error) {
    showToast("Publish error: " + error.message);
    return;
  }
  if (autoCopyRepo) navigator.clipboard.writeText(m.id);

  showToast(m.visibility === "private" ? "Saved as PRIVATE draft!" : "Published to Nipo Store!");
  await refreshMyAddons();
  showView("dashboard");
}
