const NIPO_SKILL_MD = `# Nipo .nipoai Add-on SDK Specification

You are building an add-on package for Nipo (a non-blocking Roblox Studio AI co-builder).
A compiled .nipoai file is a JSON bundle with this exact schema:

{
  "format": "nipoai-package",
  "manifest": {
    "manifest_version": 1,
    "id": "kebab-case-id",
    "name": "Display Name",
    "category": "provider | skill | software | service",
    "visibility": "public",
    "author": "github-username",
    "version": "1.0.0",
    "description": "Short summary of what this add-on does.",
    "icon_id": "rbxassetid://6034287594",
    "requires_helper": false,
    "config": {
      "endpoint": "https://example.com",
      "model": "model-slug",
      "needs_key": true,
      "system_prompt_addon": "Optional extra instructions injected into Nipo"
    }
  },
  "scripts": {
    "plugin.luau": "-- Runs inside Roblox Studio\\nlocal Addon = {}\\nfunction Addon.onPrompt(prompt) return prompt end\\nreturn Addon",
    "helper.py": "# Optional Python bridge for NipoHelper.exe\\ndef run_addon_task(payload):\\n    return {'ok': True}"
  }
}`;

let activeFile = "manifest.json";
let draggedPanel = null;
let files = { "manifest.json": "", "plugin.luau": "", "helper.py": "" };

function toggleAddPanelMenu(e) {
  e.stopPropagation();
  document.getElementById("addPanelMenu").classList.toggle("open");
}

document.addEventListener("click", () => {
  const menu = document.getElementById("profileDropdown");
  if (menu) menu.classList.remove("open");
  const addMenu = document.getElementById("addPanelMenu");
  if (addMenu) addMenu.classList.remove("open");
});

function closeModularPanel(panelId) {
  const el = document.getElementById(panelId);
  if (el) el.classList.add("hidden-panel");
}

function openModularPanel(panelId) {
  const el = document.getElementById(panelId);
  if (el) el.classList.remove("hidden-panel");
  document.getElementById("addPanelMenu").classList.remove("open");
}

function initDraggablePanels() {
  const board = document.getElementById("cauldronBoard");
  if (!board) return;

  board.querySelectorAll(".cauldron-panel").forEach(panel => {
    panel.addEventListener("dragstart", (e) => {
      if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT") return e.preventDefault();
      draggedPanel = panel;
      panel.style.opacity = "0.55";
    });
    panel.addEventListener("dragend", () => {
      panel.style.opacity = "1";
      board.querySelectorAll(".cauldron-panel").forEach(p => p.classList.remove("drag-over"));
      draggedPanel = null;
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
        const all = Array.from(board.children);
        if (all.indexOf(draggedPanel) < all.indexOf(panel)) {
          board.insertBefore(draggedPanel, panel.nextSibling);
        } else {
          board.insertBefore(draggedPanel, panel);
        }
      }
    });
  });
}

function copyNipoSkillPrompt() {
  navigator.clipboard.writeText(NIPO_SKILL_MD);
  showToast("Copied SKILL.md prompt for Claude / ChatGPT!");
}

function loadPackageIntoIDE(pkg, optionalUrl) {
  const m = pkg.manifest || {};
  files["manifest.json"] = JSON.stringify(m, null, 2);
  files["plugin.luau"] = pkg.scripts?.["plugin.luau"] || "";
  files["helper.py"] = pkg.scripts?.["helper.py"] || "";

  document.getElementById("ideName").value = m.name || "Untitled Add-on";
  document.getElementById("ideRepoName").value = optionalUrl || "";
  document.getElementById("ideCat").value = m.category || "provider";
  document.getElementById("ideVis").value = m.visibility || defaultVis;
  document.getElementById("ideDesc").value = m.description || "";
  document.getElementById("ideTitleDisplay").textContent = m.name || "Untitled Add-on";
  updateVisBadge(m.visibility || defaultVis);

  switchIdeFile("manifest.json");
  showView("ide");
}

function updateVisBadge(vis) {
  const b = document.getElementById("ideVisBadge");
  b.textContent = vis;
  b.className = "vis-badge " + (vis === "private" ? "vis-private" : "vis-public");
}

function createNewAddonInIDE() {
  loadPackageIntoIDE({
    format: "nipoai-package",
    manifest: {
      manifest_version: 1,
      id: "my-custom-addon",
      name: "My Custom Add-on",
      category: "provider",
      visibility: defaultVis,
      author: ghUser ? ghUser.login : "community",
      version: "1.0.0",
      description: "Extends Nipo with custom capabilities.",
      icon_id: "rbxassetid://6034287594",
      requires_helper: false,
      config: { endpoint: "", model: "", needs_key: true, system_prompt_addon: "" }
    },
    scripts: {
      "plugin.luau": "-- Runs in Roblox Studio\nlocal Addon = {}\nfunction Addon.onPrompt(prompt) return prompt end\nreturn Addon",
      "helper.py": "# Runs in NipoHelper.exe\ndef run_addon_task(payload):\n    return {'ok': True}"
    }
  }, "");
}

function openRowInIDE(idx) {
  const row = userAddonRows[idx];
  const pkg = row.package_json || {
    format: "nipoai-package",
    manifest: {
      manifest_version: 1,
      id: row.id,
      name: row.name,
      category: row.category,
      visibility: row.visibility,
      author: row.author,
      description: row.description
    },
    scripts: { "plugin.luau": "", "helper.py": "" }
  };
  loadPackageIntoIDE(pkg, row.repo_url || "");
}

function switchIdeFile(fname) {
  activeFile = fname;
  document.getElementById("codeEditor").value = files[fname] || "";
  document.querySelectorAll(".file-row").forEach(r => r.classList.remove("active"));
  document.getElementById("f-" + fname).classList.add("active");
  const ind = document.getElementById("activeFileIndicator");
  if (ind) ind.textContent = fname;
}

function syncPropsToManifest() {
  try {
    const m = JSON.parse(files["manifest.json"]);
    const name = document.getElementById("ideName").value.trim() || "Untitled";
    m.name = name;
    m.id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    m.category = document.getElementById("ideCat").value;
    m.visibility = document.getElementById("ideVis").value;
    m.description = document.getElementById("ideDesc").value.trim();
    if (ghUser) m.author = ghUser.login;

    document.getElementById("ideTitleDisplay").textContent = name;
    updateVisBadge(m.visibility);
    files["manifest.json"] = JSON.stringify(m, null, 2);
    if (activeFile === "manifest.json") document.getElementById("codeEditor").value = files["manifest.json"];
  } catch (e) {}
}

function getCompiledObject() {
  try {
    return {
      format: "nipoai-package",
      compiled_at: new Date().toISOString(),
      manifest: JSON.parse(files["manifest.json"]),
      scripts: { "plugin.luau": files["plugin.luau"], "helper.py": files["helper.py"] }
    };
  } catch (e) {
    showToast("Invalid JSON in manifest.json!");
    return null;
  }
}

function downloadCompiledNipoai() {
  const pkg = getCompiledObject();
  if (!pkg) return;
  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (pkg.manifest.id || "addon") + ".nipoai";
  a.click();
}

function unpackLocalFile(e) {
  const f = e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      loadPackageIntoIDE(JSON.parse(ev.target.result), "");
      showToast("Opened " + f.name);
    } catch (err) {
      showToast("Invalid .nipoai file.");
    }
  };
  reader.readAsText(f);
}

async function publishCurrentProject() {
  if (!ghUser) return signInWithGitHub();
  const pkg = getCompiledObject();
  if (!pkg) return;

  const m = pkg.manifest;
  m.author = ghUser.login;
  const optionalUrl = document.getElementById("ideRepoName").value.trim();

  showToast("Publishing to Nipo Store...");
  const { error } = await sb.from("addons").upsert({
    id: m.id,
    name: m.name,
    category: m.category || "provider",
    description: m.description || "",
    author: ghUser.login,
    repo_url: optionalUrl || `supabase://addons/${m.id}`,
    icon_id: m.icon_id || "rbxassetid://6034287594",
    visibility: m.visibility || "public",
    package_json: pkg,
    updated_at: new Date().toISOString()
  });

  if (!error) {
    if (autoCopyRepo) {
      navigator.clipboard.writeText(m.id);
      showToast("Published! Add-on ID copied to clipboard.");
    } else {
      showToast("Published directly to Nipo Store!");
    }
    await refreshMyAddons();
  } else {
    showToast("Publish failed: " + error.message);
  }
}

document.getElementById("skillDocPreview").textContent = NIPO_SKILL_MD;
initDraggablePanels();
