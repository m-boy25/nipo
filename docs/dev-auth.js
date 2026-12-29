const SUPABASE_URL = "https://" + "gwmkqldgfsrywaelsglz." + "supabase.co";
const SUPABASE_KEY = "sb_publishable_GVfOUGQ5n8ziJhVnFGwbMw_HZna1g4U";
const GH_API = "https://" + "api." + "github.com";

let sb = null;
let ghToken = "";
let ghUser = null;
let defaultVis = localStorage.getItem("nipo_dev_default_vis") || "public";
let autoCopyRepo = (localStorage.getItem("nipo_dev_auto_copy") !== "false");
let userAddonRepos = [];

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.style.display = "block";
  setTimeout(() => t.style.display = "none", 3400);
}

function showView(name) {
  document.getElementById("profileDropdown").classList.remove("open");
  const addMenu = document.getElementById("addPanelMenu");
  if (addMenu) addMenu.classList.remove("open");
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById("view-" + name).classList.add("active");
}

function toggleProfileMenu(e) {
  e.stopPropagation();
  document.getElementById("profileDropdown").classList.toggle("open");
}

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

function openSettingsView(initialTab) {
  document.getElementById("setDefaultVis").value = defaultVis;
  document.getElementById("setAutoCopy").checked = autoCopyRepo;
  switchSettingsTab(initialTab || "general");
  showView("settings");
}

function saveAccountSettings() {
  defaultVis = document.getElementById("setDefaultVis").value;
  autoCopyRepo = document.getElementById("setAutoCopy").checked;
  localStorage.setItem("nipo_dev_default_vis", defaultVis);
  localStorage.setItem("nipo_dev_auto_copy", String(autoCopyRepo));
  showToast("Saved Developer Settings!");
}

async function signInWithGitHub() {
  if (!sb) return showToast("Loading auth service...");
  const { error } = await sb.auth.signInWithOAuth({
    provider: "github",
    options: { scopes: "repo delete_repo", redirectTo: window.location.origin + "/dev.html" }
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
  if (!confirm("GDPR Account Erasure: Permanently delete your Nipo store listings and sign out?")) return;
  if (sb && ghUser) {
    await sb.from("addons").delete().eq("author", ghUser.login);
    await sb.auth.signOut();
  }
  localStorage.clear();
  ghToken = "";
  ghUser = null;
  document.getElementById("navGuest").style.display = "flex";
  document.getElementById("navAuthed").style.display = "none";
  showView("landing");
  showToast("Your Nipo developer data has been permanently erased.");
}

async function initAuthSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;

  ghToken = session.provider_token || localStorage.getItem("nipo_provider_tok") || "";
  if (session.provider_token) localStorage.setItem("nipo_provider_tok", session.provider_token);

  const meta = session.user.user_metadata || {};
  ghUser = {
    login: meta.user_name || meta.preferred_username || "developer",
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
    container.innerHTML = `<p style="color:var(--warn);">Session token expired — sign out and sign in again.</p>`;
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
        <p style="margin-bottom:20px;">Create your first add-on package in the IDE and publish it to GitHub &amp; Nipo Store.</p>
        <button class="btn btn-primary" onclick="createNewAddonInIDE()">+ Create First Add-on</button>
      </div>`;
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
      </div>`;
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
    headers: { Authorization: "Bearer " + ghToken, "Content-Type": "application/json" },
    body: JSON.stringify({ message: `Set visibility to ${nextVis}`, content: contentB64, sha: entry.sha })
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
    showToast("Delete failed — re-authorize GitHub.");
  }
}

window.loadSupabase(function() {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  initAuthSession();
});
