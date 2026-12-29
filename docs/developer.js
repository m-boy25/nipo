const SUPABASE_URL = "https://" + "gwmkqldgfsrywaelsglz." + "supabase.co";
const SUPABASE_KEY = "sb_publishable_GVfOUGQ5n8ziJhVnFGwbMw_HZna1g4U";
const GH_API = "https://" + "api." + "github.com";

const DEV_PROVIDERS = [
  {
    id: "nipo-free",
    shortName: "Nipo Free",
    name: "Nipo Free (Built-in)",
    badge: "FREE • NO KEY NEEDED",
    desc: "Plug-and-play free tier powered by Nipo's rotated free model pool with a personal per-profile cooldown.",
    endpoint: "/api/ai",
    model: "openrouter/free",
    needsKey: false,
    isBuiltIn: true,
    placeholder: "No API key required — uses your profile quota!"
  },
  {
    id: "openrouter",
    shortName: "OpenRouter",
    name: "OpenRouter (Personal Key)",
    badge: "ZERO COOLDOWN",
    desc: "Use your own OpenRouter key (openrouter/free or any slug) for instant, unthrottled builds.",
    endpoint: "https://" + "openrouter." + "ai/api/v1/chat/completions",
    model: "openrouter/free",
    needsKey: true,
    isBuiltIn: false,
    placeholder: "Paste OpenRouter API key (sk-or-v1-...)..."
  }
];

let sb = null;
let ghToken = "";
let ghUser = null;

let savedProv = localStorage.getItem("nipo_dev_provider");
let activeProviderId = DEV_PROVIDERS.some(p => p.id === savedProv) ? savedProv : "nipo-free";
let operatorEffort = localStorage.getItem("nipo_dev_effort") || "Med";
let autoApproveEdits = (localStorage.getItem("nipo_dev_auto_approve") === "true");

let providerKeys = JSON.parse(localStorage.getItem("nipo_dev_prov_keys") || "{}");
let customOrModel = localStorage.getItem("nipo_dev_or_model") || "openrouter/free";
let defaultVis = localStorage.getItem("nipo_dev_default_vis") || "public";
let autoCopyRepo = (localStorage.getItem("nipo_dev_auto_copy") !== "false");

let userAddonRepos = [];
let aiMode = "plan";
let lastPlanText = "";
let activeFile = "manifest.json";
let pendingEditsMap = {};
let pendingCounter = 0;

let files = {
  "manifest.json": "",
  "plugin.luau": "",
  "helper.py": ""
};

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(() => t.style.display = "none", 3400);
}

function getActiveProvider() {
  return DEV_PROVIDERS.find(p => p.id === activeProviderId) || DEV_PROVIDERS[0];
}

function syncCauldronPopoverUI() {
  const prov = getActiveProvider();
  const trig = document.getElementById("modelTriggerBtn");
  if (trig) trig.textContent = `${prov.shortName} • ${operatorEffort} ⌄`;

  DEV_PROVIDERS.forEach(p => {
    const btn = document.getElementById("popProv-" + p.id);
    if (btn) btn.classList.toggle("active", p.id === activeProviderId);
  });

  ["Low", "Med", "High"].forEach(lvl => {
    const btn = document.getElementById("popEff-" + lvl);
    if (btn) btn.classList.toggle("active", lvl === operatorEffort);
  });

  const onBtn = document.getElementById("popAuto-on");
  const offBtn = document.getElementById("popAuto-off");
  if (onBtn) onBtn.classList.toggle("active", autoApproveEdits);
  if (offBtn) offBtn.classList.toggle("active", !autoApproveEdits);
}

function toggleCauldronPopover(e) {
  e.stopPropagation();
  syncCauldronPopoverUI();
  document.getElementById("cauldronPopover").classList.toggle("open");
}

function setPopProvider(id) {
  activeProviderId = id;
  localStorage.setItem("nipo_dev_provider", id);
  syncCauldronPopoverUI();
  renderProviderCards();
}

function setPopEffort(lvl) {
  operatorEffort = lvl;
  localStorage.setItem("nipo_dev_effort", lvl);
  syncCauldronPopoverUI();
}

function setAutoApprove(val) {
  autoApproveEdits = val;
  localStorage.setItem("nipo_dev_auto_approve", String(val));
  syncCauldronPopoverUI();
}

function showView(name) {
  document.getElementById("profileDropdown").classList.remove("open");
  const pop = document.getElementById("cauldronPopover");
  if (pop) pop.classList.remove("open");
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById("view-" + name).classList.add("active");
}

function toggleProfileMenu(e) {
  e.stopPropagation();
  document.getElementById("profileDropdown").classList.toggle("open");
}

document.addEventListener("click", () => {
  const menu = document.getElementById("profileDropdown");
  if (menu) menu.classList.remove("open");
  const pop = document.getElementById("cauldronPopover");
  if (pop) pop.classList.remove("open");
});

function openProfileView() {
  if (ghUser) {
    document.getElementById("profAvatar").src = ghUser.avatar_url;
    document.getElementById("profName").textContent = "@" + ghUser.login;
    document.getElementById("profEmail").textContent = ghUser.email || "GitHub OAuth Verified Developer";
    document.getElementById("profAddonCount").textContent = String(userAddonRepos.length);
    document.getElementById("profGhLink").href = "https://" + "github." + "com/" + ghUser.login;
  }
  showView("profile");
}

function switchSettingsTab(tabName) {
  document.querySelectorAll(".set-nav-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".set-tab-pane").forEach(p => p.classList.remove("active"));
  document.getElementById("snav-" + tabName).classList.add("active");
  document.getElementById("stab-" + tabName).classList.add("active");
}

function renderProviderCards() {
  const wrap = document.getElementById("providerCardsContainer");
  if (!wrap) return;
  wrap.innerHTML = "";

  DEV_PROVIDERS.forEach(p => {
    const isSel = (p.id === activeProviderId);
    const card = document.createElement("div");
    card.className = "prov-card" + (isSel ? " selected" : "");
    card.innerHTML = `
      <div class="prov-top">
        <div style="display:flex; align-items:center; gap:8px;">
          <strong style="font-size:0.96rem;">${p.name}</strong>
          <span class="prov-badge">${p.badge}</span>
        </div>
        <button class="btn ${isSel ? "btn-primary" : ""}" style="padding:5px 12px; font-size:0.78rem;" onclick="selectDevProvider('${p.id}')">
          ${isSel ? "Active" : "Select"}
        </button>
      </div>
      <p style="color:var(--text-dim); font-size:0.83rem; margin-bottom:${p.needsKey ? "10px" : "0"};">${p.desc}</p>
      ${p.needsKey ? `
        <input type="password" class="input" style="margin-bottom:8px;" placeholder="${p.placeholder}" value="${providerKeys[p.id] || ""}" oninput="providerKeys['${p.id}'] = this.value" />
        <input type="text" class="input" placeholder="Model slug (e.g. openrouter/free)" value="${customOrModel}" oninput="customOrModel = this.value" />
      ` : ""}
    `;
    wrap.appendChild(card);
  });

  const addMoreBox = document.createElement("div");
  addMoreBox.style.cssText = "display:flex; justify-content:space-between; align-items:center; padding:14px 16px; border:1px dashed var(--border-dim); border-radius:14px; margin-top:6px;";
  addMoreBox.innerHTML = `
    <span style="font-size:0.84rem; color:var(--text-dim);">Need more AI providers?</span>
    <a class="btn" href="index.html" style="padding:6px 12px; font-size:0.8rem;">Browse Add-ons ↗</a>
  `;
  wrap.appendChild(addMoreBox);
}

function selectDevProvider(id) {
  activeProviderId = id;
  localStorage.setItem("nipo_dev_provider", id);
  renderProviderCards();
  syncCauldronPopoverUI();
}

function openSettingsView(initialTab) {
  document.getElementById("setDefaultVis").value = defaultVis;
  document.getElementById("setAutoCopy").checked = autoCopyRepo;
  renderProviderCards();
  switchSettingsTab(initialTab || "general");
  showView("settings");
}

function saveAccountSettings() {
  defaultVis = document.getElementById("setDefaultVis").value;
  autoCopyRepo = document.getElementById("setAutoCopy").checked;

  localStorage.setItem("nipo_dev_provider", activeProviderId);
  localStorage.setItem("nipo_dev_prov_keys", JSON.stringify(providerKeys));
  localStorage.setItem("nipo_dev_or_model", customOrModel.trim() || "openrouter/free");
  localStorage.setItem("nipo_dev_default_vis", defaultVis);
  localStorage.setItem("nipo_dev_auto_copy", String(autoCopyRepo));
  syncCauldronPopoverUI();
  showToast("Saved Developer Settings!");
}

async function signInWithGitHub() {
  if (!sb) {
    showToast("Loading auth service, try again in 1 second...");
    return;
  }
  const redirectUrl = window.location.origin + "/developer.html";
  const { error } = await sb.auth.signInWithOAuth({
    provider: "github",
    options: {
      scopes: "repo delete_repo",
      redirectTo: redirectUrl
    }
  });
  if (error) showToast("OAuth Error: " + error.message);
}

async function signOutUser() {
  if (sb) await sb.auth.signOut();
  localStorage.removeItem("nipo_provider_tok");
  ghToken = "";
  ghUser = null;
  document.getElementById("navGuest").style.display = "flex";
  document.getElementById("navAuthed").style.display = "none";
  showView("landing");
}

async function deleteDeveloperAccount() {
  const firstConfirm = confirm(
    "GDPR Account Erasure: This will permanently delete all your add-on listings from Nipo's Store database, clear your browser credentials, and sign you out. Continue?"
  );
  if (!firstConfirm) return;

  if (sb && ghUser) {
    await sb.from("addons").delete().eq("author", ghUser.login);
    await sb.from("user_usage").delete().eq("profile_id", "github:@" + ghUser.login);
    await sb.auth.signOut();
  }

  localStorage.removeItem("nipo_dev_provider");
  localStorage.removeItem("nipo_dev_prov_keys");
  localStorage.removeItem("nipo_dev_or_model");
  localStorage.removeItem("nipo_provider_tok");
  localStorage.removeItem("nipo_dev_default_vis");
  localStorage.removeItem("nipo_dev_auto_copy");

  ghToken = "";
  ghUser = null;
  providerKeys = {};
  document.getElementById("navGuest").style.display = "flex";
  document.getElementById("navAuthed").style.display = "none";
  showView("landing");
  showToast("Your Nipo developer data and session have been permanently erased.");
}

async function initAuthSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;

  ghToken = session.provider_token || localStorage.getItem("nipo_provider_tok") || "";
  if (session.provider_token) {
    localStorage.setItem("nipo_provider_tok", session.provider_token);
  }

  const meta = session.user.user_metadata || {};
  const loginName = meta.user_name || meta.preferred_username || "developer";

  ghUser = {
    login: loginName,
    email: session.user.email || "",
    avatar_url: meta.avatar_url || "nipo_light.png"
  };

  document.getElementById("navGuest").style.display = "none";
  document.getElementById("navAuthed").style.display = "flex";
  document.getElementById("navAvatar").src = ghUser.avatar_url;
  document.getElementById("navUser").textContent = "@" + ghUser.login;

  showView("dashboard");
  await refreshMyAddons();
}

async function refreshMyAddons() {
  if (!ghUser) return;
  const container = document.getElementById("dashboardContent");
  container.innerHTML = `<p style="color:var(--text-dim);">Loading your add-ons...</p>`;

  if (!ghToken) {
    container.innerHTML = `<p style="color:var(--warn);">Session token expired — sign out and click <strong>Continue with GitHub</strong> again to manage repositories.</p>`;
    return;
  }

  try {
    const res = await fetch(`${GH_API}/user/repos?per_page=100&sort=updated`, {
      headers: { Authorization: "Bearer " + ghToken }
    });
    const repos = await res.json();
    userAddonRepos = [];

    for (const repo of repos) {
      const pkgRes = await fetch(`${GH_API}/repos/${repo.full_name}/contents/addon.nipoai`, {
        headers: { Authorization: "Bearer " + ghToken }
      });
      if (pkgRes.ok) {
        const fileData = await pkgRes.json();
        const decoded = JSON.parse(decodeURIComponent(escape(atob(fileData.content))));
        userAddonRepos.push({ repo: repo, sha: fileData.sha, pkg: decoded });
      }
    }
    renderDashboard();
  } catch (e) {
    container.innerHTML = `<p style="color:var(--danger);">Could not fetch GitHub repositories.</p>`;
  }
}

function renderDashboard() {
  const container = document.getElementById("dashboardContent");
  if (userAddonRepos.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:48px 24px;">
        <h3 style="margin-bottom:8px;">No .nipoai add-ons found yet</h3>
        <p style="margin-bottom:20px;">Create your first add-on package in the IDE and publish it straight to GitHub &amp; Nipo Store.</p>
        <button class="btn btn-primary" onclick="createNewAddonInIDE()">+ Create First Add-on</button>
      </div>
    `;
    return;
  }

  const grid = document.createElement("div");
  grid.className = "addon-list";

  userAddonRepos.forEach((entry, idx) => {
    const m = entry.pkg.manifest || {};
    const vis = m.visibility || "public";
    const isPub = (vis === "public");

    const item = document.createElement("div");
    item.className = "addon-item";
    item.innerHTML = `
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong style="font-size:1.05rem;">${m.name || entry.repo.name}</strong>
          <span class="vis-badge ${isPub ? "vis-public" : "vis-private"}">${vis}</span>
        </div>
        <p style="color:var(--text-dim); font-size:0.86rem; margin-bottom:6px;">${m.description || "No description"}</p>
        <span style="font-size:0.75rem; color:var(--accent); font-weight:700; text-transform:uppercase;">${m.category || "addon"} • ${entry.repo.name}</span>
      </div>
      <div class="item-actions">
        <button class="btn btn-primary" onclick="openRepoInIDE(${idx})">Edit in IDE</button>
        <button class="btn" onclick="toggleAddonVisibility(${idx})">${isPub ? "Unpublish (Private)" : "Publish (Public)"}</button>
        <button class="btn btn-danger" onclick="deleteAddonRepo(${idx})">Delete</button>
      </div>
    `;
    grid.appendChild(item);
  });

  container.innerHTML = "";
  container.appendChild(grid);
}

async function syncAddonRowToSupabase(manifestObj, repoHtmlUrl) {
  if (!sb) return;
  await sb.from("addons").upsert({
    id: manifestObj.id,
    name: manifestObj.name,
    category: manifestObj.category || "provider",
    description: manifestObj.description || "",
    author: ghUser ? ghUser.login : (manifestObj.author || "community"),
    repo_url: repoHtmlUrl,
    icon_id: manifestObj.icon_id || "rbxassetid://6034287594",
    visibility: manifestObj.visibility || "public",
    updated_at: new Date().toISOString()
  });
}

async function toggleAddonVisibility(idx) {
  const entry = userAddonRepos[idx];
  const m = entry.pkg.manifest;
  const nextVis = (m.visibility === "private") ? "public" : "private";
  m.visibility = nextVis;

  showToast(`Setting visibility to ${nextVis}...`);
  const contentB64 = btoa(unescape(encodeURIComponent(JSON.stringify(entry.pkg, null, 2))));

  const putRes = await fetch(`${GH_API}/repos/${entry.repo.full_name}/contents/addon.nipoai`, {
    method: "PUT",
    headers: {
      Authorization: "Bearer " + ghToken,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: `Set visibility to ${nextVis}`,
      content: contentB64,
      sha: entry.sha
    })
  });

  if (putRes.ok) {
    await syncAddonRowToSupabase(m, entry.repo.html_url);
    showToast(`Add-on is now ${nextVis.toUpperCase()}!`);
    await refreshMyAddons();
  } else {
    showToast("Failed to update GitHub repository.");
  }
}

async function deleteAddonRepo(idx) {
  const entry = userAddonRepos[idx];
  if (!confirm(`Delete "${entry.repo.full_name}" permanently from GitHub & Nipo Store?`)) return;

  const delRes = await fetch(`${GH_API}/repos/${entry.repo.full_name}`, {
    method: "DELETE",
    headers: { Authorization: "Bearer " + ghToken }
  });

  if (delRes.ok || delRes.status === 204) {
    if (sb && entry.pkg?.manifest?.id) {
      await sb.from("addons").delete().eq("id", entry.pkg.manifest.id);
    }
    showToast("Deleted add-on repository.");
    await refreshMyAddons();
  } else {
    showToast("Delete failed — re-authorize GitHub with delete_repo permission.");
  }
}

function loadPackageIntoIDE(pkg, repoName) {
  const m = pkg.manifest || {};
  files["manifest.json"] = JSON.stringify(m, null, 2);
  files["plugin.luau"] = pkg.scripts?.["plugin.luau"] || "";
  files["helper.py"] = pkg.scripts?.["helper.py"] || "";

  document.getElementById("ideName").value = m.name || "Untitled Add-on";
  document.getElementById("ideRepoName").value = repoName || ("nipo-addon-" + (m.id || "custom"));
  document.getElementById("ideCat").value = m.category || "provider";
  document.getElementById("ideVis").value = m.visibility || defaultVis;
  document.getElementById("ideDesc").value = m.description || "";
  document.getElementById("ideTitleDisplay").textContent = m.name || "Untitled Add-on";
  updateVisBadge(m.visibility || defaultVis);
  syncCauldronPopoverUI();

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

function openRepoInIDE(idx) {
  const entry = userAddonRepos[idx];
  loadPackageIntoIDE(entry.pkg, entry.repo.name);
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
    if (activeFile === "manifest.json") {
      document.getElementById("codeEditor").value = files["manifest.json"];
    }
  } catch (e) {}
}

function getCompiledObject() {
  let m = {};
  try {
    m = JSON.parse(files["manifest.json"]);
  } catch (e) {
    showToast("Invalid JSON in manifest.json!");
    return null;
  }
  return {
    format: "nipoai-package",
    compiled_at: new Date().toISOString(),
    manifest: m,
    scripts: {
      "plugin.luau": files["plugin.luau"],
      "helper.py": files["helper.py"]
    }
  };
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
      const parsed = JSON.parse(ev.target.result);
      loadPackageIntoIDE(parsed, "");
      showToast("Opened " + f.name);
    } catch (err) {
      showToast("Invalid .nipoai file.");
    }
  };
  reader.readAsText(f);
}

async function publishCurrentProject() {
  if (!ghUser || !ghToken) {
    signInWithGitHub();
    return;
  }
  const pkg = getCompiledObject();
  if (!pkg) return;

  const repoName = (document.getElementById("ideRepoName").value.trim() || ("nipo-addon-" + pkg.manifest.id))
    .replace(/[^a-zA-Z0-9-_]/g, "-");
  const fullName = `${ghUser.login}/${repoName}`;
  const htmlUrl = "https://" + "github." + "com/" + fullName;

  showToast("Publishing to GitHub & Nipo Store...");

  await fetch(GH_API + "/user/repos", {
    method: "POST",
    headers: { Authorization: "Bearer " + ghToken, "Content-Type": "application/json" },
    body: JSON.stringify({ name: repoName, description: pkg.manifest.description, auto_init: true })
  });

  await new Promise(r => setTimeout(r, 1200));

  let sha = undefined;
  const chk = await fetch(`${GH_API}/repos/${fullName}/contents/addon.nipoai`, {
    headers: { Authorization: "Bearer " + ghToken }
  });
  if (chk.ok) sha = (await chk.json()).sha;

  const put = await fetch(`${GH_API}/repos/${fullName}/contents/addon.nipoai`, {
    method: "PUT",
    headers: { Authorization: "Bearer " + ghToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: "Publish addon.nipoai via Nipo Developer Studio",
      content: btoa(unescape(encodeURIComponent(JSON.stringify(pkg, null, 2)))),
      sha: sha
    })
  });

  if (put.ok) {
    await syncAddonRowToSupabase(pkg.manifest, htmlUrl);
    if (autoCopyRepo) {
      navigator.clipboard.writeText(htmlUrl);
      showToast("Published! Repo URL copied to clipboard.");
    } else {
      showToast("Published to GitHub & Nipo Store!");
    }
    await refreshMyAddons();
  } else {
    showToast("Failed to push addon.nipoai to GitHub.");
  }
}

// =========================================================================
// CAULDRON OPERATOR: LIVE ACTIVITY TRACE, EDIT CONFIRMATION & PLAN / ACT
// =========================================================================
function setAiMode(mode) {
  aiMode = mode;
  document.getElementById("modePlanBtn").classList.toggle("active", mode === "plan");
  document.getElementById("modeActBtn").classList.toggle("active", mode === "act");
}

function setOpStatus(statusText) {
  const lbl = document.getElementById("opStatusLabel");
  if (lbl) lbl.textContent = statusText;
}

function clearOperatorFeed() {
  document.getElementById("aiFeed").innerHTML = `
    <div class="bubble-ai" style="color:var(--text-dim);">
      Operator ready. Every fetch, plan, and file edit is tracked live.
    </div>`;
  setOpStatus("Idle");
}

function pushTrace(feed, text) {
  const pill = document.createElement("div");
  pill.className = "trace-pill";
  pill.innerHTML = `<span class="trace-dot"></span><span>${text}</span>`;
  feed.appendChild(pill);
  feed.scrollTop = feed.scrollHeight;
  return pill;
}

function completeTrace(pill, doneText) {
  if (!pill) return;
  pill.classList.add("done");
  if (doneText) pill.querySelector("span:last-child").textContent = doneText;
}

function cleanAiText(raw) {
  const fence = String.fromCharCode(96, 96, 96);
  return raw
    .split(fence + "json").join("")
    .split(fence).join("")
    .replace(/#{1,6}\s*/g, "")
    .replace(/\*\*/g, "")
    .trim();
}

function extractFirstJson(raw) {
  const cleaned = cleanAiText(raw);
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("No JSON object returned");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function applyStagedEdit(editId) {
  const gen = pendingEditsMap[editId];
  if (!gen) return;
  loadPackageIntoIDE({
    manifest: gen.manifest,
    scripts: { "plugin.luau": gen.plugin_luau || "", "helper.py": gen.helper_py || "" }
  }, document.getElementById("ideRepoName").value);

  const box = document.getElementById("confirm-" + editId);
  if (box) {
    box.innerHTML = `<div class="confirm-title"><span>✔ Applied Edits to Package</span><span>Done</span></div>`;
  }
  delete pendingEditsMap[editId];
  setOpStatus("Idle");
}

function rejectStagedEdit(editId) {
  const box = document.getElementById("confirm-" + editId);
  if (box) {
    box.style.borderColor = "var(--border-dim)";
    box.innerHTML = `<div class="confirm-title" style="color:var(--text-dim);"><span>✕ Rejected File Edits</span></div>`;
  }
  delete pendingEditsMap[editId];
  setOpStatus("Idle");
}

async function callDevProvider(prov, key, payload) {
  const tempByEffort = { Low: 0.15, Med: 0.3, High: 0.55 };
  const finalPayload = {
    ...payload,
    temperature: tempByEffort[operatorEffort] ?? 0.3
  };

  if (prov.isBuiltIn) {
    const pid = ghUser ? ("github:@" + ghUser.login) : "guest:web";
    const pname = ghUser ? ("@" + ghUser.login) : "Web Guest";
    return fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "free",
        profileId: pid,
        displayName: pname,
        body: finalPayload
      })
    });
  }

  const headers = { "Content-Type": "application/json" };
  if (key) headers["Authorization"] = "Bearer " + key;
  return fetch(prov.endpoint, {
    method: "POST",
    headers: headers,
    body: JSON.stringify({
      ...finalPayload,
      model: customOrModel || prov.model
    })
  });
}

async function runIdeAi(overridePrompt) {
  const box = document.getElementById("aiPromptBox");
  const userText = overridePrompt || box.value.trim();
  if (!userText) return;

  const prov = getActiveProvider();
  const key = (providerKeys[prov.id] || "").trim();

  if (prov.needsKey && !key) {
    showToast(`Add your ${prov.name} key in Settings → AI Providers!`);
    openSettingsView("providers");
    return;
  }

  const feed = document.getElementById("aiFeed");
  feed.innerHTML += `<div class="bubble-user">${userText}</div>`;
  if (!overridePrompt) box.value = "";
  feed.scrollTop = feed.scrollHeight;

  const schemaContext = `Nipo .nipoai add-ons have 3 files: 1) manifest.json with fields {manifest_version: 1, id, name, category ("provider"|"skill"|"software"|"service"), visibility ("public"|"private"), author, version, description, icon_id, requires_helper, config: {endpoint, model, needs_key, system_prompt_addon}}, 2) plugin.luau (Roblox Studio Lua hooks), 3) helper.py (optional local Python bridge for NipoHelper.exe).`;

  if (aiMode === "plan") {
    setOpStatus("Planning...");
    const trace = pushTrace(feed, `Fetching ${prov.shortName} (${operatorEffort} effort) • Planning...`);

    const sys = `You are Nipo's concise Add-on Architect. ${schemaContext} Reply in 3 short, plain-text sentences explaining what you will configure in manifest.json, plugin.luau, and helper.py. Do NOT write code blocks, JSON, hashtags, or bold asterisks.`;
    try {
      const res = await callDevProvider(prov, key, {
        model: prov.model,
        messages: [{ role: "system", content: sys }, { role: "user", content: userText }]
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));

      completeTrace(trace, `Planned architecture via ${prov.shortName}`);
      setOpStatus("Idle");

      lastPlanText = cleanAiText(data.choices[0].message.content);
      const div = document.createElement("div");
      div.className = "bubble-ai";
      div.innerHTML = `${lastPlanText}<div style="margin-top:10px;"><button class="btn btn-primary" style="padding:5px 12px; font-size:0.76rem; border-radius:8px;" onclick="executeLastPlan()">Build Add-on →</button></div>`;
      feed.appendChild(div);
      feed.scrollTop = feed.scrollHeight;
    } catch (e) {
      completeTrace(trace, `Failed (${e.message})`);
      setOpStatus("Error");
      feed.innerHTML += `<div class="bubble-ai" style="color:var(--danger);">${e.message}</div>`;
    }
  } else {
    setOpStatus("Generating Edits...");
    const trace = pushTrace(feed, `Fetching ${prov.shortName} • Generating file edits...`);

    const sys = `You are Nipo Add-on Builder in ACT mode. ${schemaContext} Return ONLY a single valid JSON object with keys: "manifest" (object), "plugin_luau" (string), and "helper_py" (string).`;
    try {
      const res = await callDevProvider(prov, key, {
        model: prov.model,
        messages: [{ role: "system", content: sys }, { role: "user", content: userText }]
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));

      const gen = extractFirstJson(data.choices[0].message.content);
      const editId = "edit_" + (++pendingCounter);
      pendingEditsMap[editId] = gen;

      if (autoApproveEdits) {
        completeTrace(trace, `Edited manifest.json, plugin.luau, helper.py`);
        applyStagedEdit(editId);
        feed.innerHTML += `<div class="bubble-ai" style="color:var(--text-dim);">✔ Auto-applied changes to ${gen.manifest?.name || "add-on"}.</div>`;
      } else {
        completeTrace(trace, `Staged edits for confirmation`);
        setOpStatus("Awaiting Approval");

        const card = document.createElement("div");
        card.className = "confirm-card";
        card.id = "confirm-" + editId;
        card.innerHTML = `
          <div class="confirm-title">
            <span>✎ Confirm File Edits</span>
            <span>${gen.manifest?.name || "Add-on"}</span>
          </div>
          <div class="confirm-files">
            • manifest.json (${gen.manifest?.category || "provider"})<br>
            • plugin.luau (${(gen.plugin_luau || "").split("\n").length} lines)<br>
            • helper.py (${(gen.helper_py || "").split("\n").length} lines)
          </div>
          <div class="confirm-btns">
            <button class="btn" style="padding:5px 10px; font-size:0.75rem;" onclick="rejectStagedEdit('${editId}')">Reject</button>
            <button class="btn btn-primary" style="padding:5px 11px; font-size:0.75rem;" onclick="applyStagedEdit('${editId}')">Approve &amp; Apply</button>
          </div>
        `;
        feed.appendChild(card);
      }
      feed.scrollTop = feed.scrollHeight;
    } catch (e) {
      completeTrace(trace, `Failed (${e.message})`);
      setOpStatus("Error");
      feed.innerHTML += `<div class="bubble-ai" style="color:var(--danger);">${e.message}</div>`;
    }
  }
}

function executeLastPlan() {
  setAiMode("act");
  runIdeAi("Implement this exact architecture plan:\n" + lastPlanText);
}

syncCauldronPopoverUI();
window.loadSupabase(function() {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  initAuthSession();
});
