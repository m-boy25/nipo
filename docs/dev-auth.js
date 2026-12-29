const SUPABASE_URL = "https://" + "gwmkqldgfsrywaelsglz." + "supabase.co";
const SUPABASE_KEY = "sb_publishable_GVfOUGQ5n8ziJhVnFGwbMw_HZna1g4U";

let sb = null;
let ghUser = null;
let defaultVis = localStorage.getItem("nipo_dev_default_vis") || "public";
let autoCopyRepo = (localStorage.getItem("nipo_dev_auto_copy") !== "false");
let userAddonRows = [];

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
    document.getElementById("profEmail").textContent = ghUser.email || "Nipo Verified Developer";
    document.getElementById("profAddonCount").textContent = String(userAddonRows.length);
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

async function signOutUser() {
  if (sb) await sb.auth.signOut();
  localStorage.removeItem("nipo_linked_roblox");
  ghUser = null;
  document.getElementById("navGuest").style.display = "flex";
  document.getElementById("navAuthed").style.display = "none";
  showView("landing");
}

async function deleteDeveloperAccount() {
  if (!confirm("GDPR Account Erasure: Permanently delete your Nipo store add-ons and sign out?")) return;
  if (sb && ghUser) {
    await sb.from("addons").delete().eq("author", ghUser.login);
    await sb.auth.signOut();
  }
  localStorage.clear();
  ghUser = null;
  document.getElementById("navGuest").style.display = "flex";
  document.getElementById("navAuthed").style.display = "none";
  showView("landing");
  showToast("Your Nipo developer data has been permanently erased.");
}

async function initAuthSession() {
  const { data: { session } } = await sb.auth.getSession();
  const localRbx = JSON.parse(localStorage.getItem("nipo_linked_roblox") || "null");

  if (!session && !localRbx?.roblox_username) return;

  if (session) {
    const meta = session.user.user_metadata || {};
    const fallbackName = (session.user.email || "developer").split("@")[0];
    ghUser = {
      login: meta.user_name || meta.preferred_username || localRbx?.roblox_username || fallbackName,
      email: session.user.email || "",
      avatar_url: meta.avatar_url || "nipo_light.png"
    };
  } else if (localRbx?.roblox_username) {
    ghUser = {
      login: localRbx.roblox_username,
      email: "Roblox Studio Linked Account",
      avatar_url: "nipo_light.png"
    };
  }

  document.getElementById("navGuest").style.display = "none";
  document.getElementById("navAuthed").style.display = "flex";
  document.getElementById("navAvatar").src = ghUser.avatar_url;
  document.getElementById("navUser").textContent = "@" + ghUser.login;

  showView("dashboard");
  await refreshMyAddons();
}

async function refreshMyAddons() {
  if (!ghUser || !sb) return;
  const container = document.getElementById("dashboardContent");
  container.innerHTML = `<p style="color:var(--text-dim);">Loading your add-ons...</p>`;

  const { data, error } = await sb
    .from("addons")
    .select("*")
    .eq("author", ghUser.login)
    .order("updated_at", { ascending: false });

  if (error) {
    container.innerHTML = `<p style="color:var(--danger);">Error loading add-ons: ${error.message}</p>`;
    return;
  }
  userAddonRows = data || [];
  renderDashboard();
}

function renderDashboard() {
  const container = document.getElementById("dashboardContent");
  if (userAddonRows.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:48px 24px;">
        <h3 style="margin-bottom:8px;">No .nipoai add-ons published yet</h3>
        <p style="margin-bottom:20px;">Create your first add-on package in the IDE and publish it directly to Nipo Store.</p>
        <button class="btn btn-primary" onclick="createNewAddonInIDE()">+ Create First Add-on</button>
      </div>`;
    return;
  }

  const grid = document.createElement("div");
  grid.className = "addon-list";
  userAddonRows.forEach((row, idx) => {
    const vis = row.visibility || "public";
    const isPub = (vis === "public");
    const item = document.createElement("div");
    item.className = "addon-item";
    item.innerHTML = `
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong style="font-size:1.05rem;">${row.name}</strong>
          <span class="vis-badge ${isPub ? "vis-public" : "vis-private"}">${vis}</span>
        </div>
        <p style="color:var(--text-dim); font-size:0.86rem; margin-bottom:6px;">${row.description || "No description"}</p>
        <span style="font-size:0.75rem; color:var(--accent); font-weight:700; text-transform:uppercase;">${row.category || "addon"} • ${row.id}</span>
      </div>
      <div class="item-actions">
        <button class="btn btn-primary" onclick="openRowInIDE(${idx})">Edit in IDE</button>
        <button class="btn" onclick="toggleAddonVisibility(${idx})">${isPub ? "Unpublish (Private)" : "Publish (Public)"}</button>
        <button class="btn btn-danger" onclick="deleteAddonRow(${idx})">Delete</button>
      </div>`;
    grid.appendChild(item);
  });
  container.innerHTML = "";
  container.appendChild(grid);
}

async function toggleAddonVisibility(idx) {
  const row = userAddonRows[idx];
  const nextVis = (row.visibility === "private") ? "public" : "private";
  const pkg = row.package_json || { format: "nipoai-package", manifest: { id: row.id, name: row.name } };
  if (pkg.manifest) pkg.manifest.visibility = nextVis;

  const { error } = await sb
    .from("addons")
    .update({ visibility: nextVis, package_json: pkg, updated_at: new Date().toISOString() })
    .eq("id", row.id);

  if (!error) {
    showToast(`Add-on is now ${nextVis.toUpperCase()}!`);
    await refreshMyAddons();
  } else {
    showToast("Update failed: " + error.message);
  }
}

async function deleteAddonRow(idx) {
  const row = userAddonRows[idx];
  if (!confirm(`Delete "${row.name}" permanently from Nipo Store?`)) return;

  const { error } = await sb.from("addons").delete().eq("id", row.id);
  if (!error) {
    showToast("Deleted add-on.");
    await refreshMyAddons();
  } else {
    showToast("Delete failed: " + error.message);
  }
}

window.loadSupabase(function() {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  initAuthSession();
  if (window.nipoAuth) {
    window.nipoAuth.onReady(() => initAuthSession());
  }
});
