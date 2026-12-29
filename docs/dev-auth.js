let sb = null;
let ghUser = null;
let defaultVis = localStorage.getItem("nipo_dev_default_vis") || "public";
let autoCopyRepo = (localStorage.getItem("nipo_dev_auto_copy") !== "false");
let userAddonRows = [];
let managedIndex = -1;
let mgrPendingIconData = "";
let mgrPendingThumbData = "";
let mgrPendingIconId = "";
let mgrPendingThumbId = "";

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

async function applyDevAuthState(user, profile) {
  sb = window.nipoAuth.sb;
  const localRbx = profile || JSON.parse(localStorage.getItem("nipo_linked_roblox") || "null");

  if (!user && !localRbx?.roblox_username) {
    ghUser = null;
    document.getElementById("navGuest").style.display = "flex";
    document.getElementById("navAuthed").style.display = "none";
    return;
  }

  if (user) {
    const meta = user.user_metadata || {};
    const fallbackName = (user.email || "developer").split("@")[0];
    ghUser = {
      login: meta.user_name || meta.preferred_username || localRbx?.roblox_username || fallbackName,
      email: user.email || "",
      avatar_url: meta.avatar_url || "nipo_light.png"
    };
  } else {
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

  const activeView = document.querySelector(".view.active");
  if (!activeView || activeView.id === "view-landing") {
    showView("dashboard");
  }
  await refreshMyAddons();
}

async function refreshMyAddons() {
  if (!ghUser || !sb) return;
  const container = document.getElementById("dashboardContent");
  container.innerHTML = `<p style="color:var(--text-dim);">Loading your creations...</p>`;

  const { data, error } = await sb
    .from("addons")
    .select("*")
    .eq("author", ghUser.login)
    .order("updated_at", { ascending: false });

  if (error) {
    container.innerHTML = `<p style="color:var(--danger);">Error loading creations: ${error.message}</p>`;
    return;
  }
  userAddonRows = data || [];
  renderDashboard();
}

function getRowIcon(row) {
  if (row.icon_data && row.icon_data.startsWith("data:image")) return row.icon_data;
  const pkgIcon = row.package_json?.manifest?.icon_data;
  if (pkgIcon && pkgIcon.startsWith("data:image")) return pkgIcon;
  return "nipo_light.png";
}

// Returns ONLY an actual uploaded thumbnail (never falls back to icon or nipo_light.png!)
function getRowThumb(row) {
  if (row.thumbnail_data && row.thumbnail_data.startsWith("data:image")) return row.thumbnail_data;
  const pkgThumb = row.package_json?.manifest?.thumbnail_data;
  if (pkgThumb && pkgThumb.startsWith("data:image")) return pkgThumb;
  const numMatch = String(row.thumbnail_id || row.package_json?.manifest?.thumbnail_id || "").match(/(\d{5,})/);
  if (numMatch) {
    return "https://" + "www.roblox." + "com/asset-thumbnail/image?assetId=" + numMatch[1] + "&width=420&height=236&format=png";
  }
  return "";
}

async function uploadImageToRobloxDecal(dataUrl, label) {
  try {
    const res = await fetch("/api/upload-roblox-asset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl, displayName: label })
    });
    const data = await res.json();
    if (res.ok && data.rbxAssetId) {
      return data.rbxAssetId;
    }
  } catch (e) {}
  return "";
}

function syncMgrThumbUI(thumbUrl) {
  const img = document.getElementById("mgrEditThumbPreview");
  const emptyBox = document.getElementById("mgrThumbEmptyBox");
  const delBtn = document.getElementById("mgrDeleteThumbBtn");
  if (!img || !emptyBox || !delBtn) return;

  if (thumbUrl) {
    img.src = thumbUrl;
    img.style.display = "block";
    emptyBox.style.display = "none";
    delBtn.style.display = "inline-flex";
  } else {
    img.src = "";
    img.style.display = "none";
    emptyBox.style.display = "flex";
    delBtn.style.display = "none";
  }
}

function renderDashboard() {
  const container = document.getElementById("dashboardContent");
  if (userAddonRows.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:48px 24px;">
        <h3 style="margin-bottom:8px;">No .nipoai add-ons created yet</h3>
        <p style="margin-bottom:20px;">Create your first add-on package in the IDE and manage it in your Creator Dashboard.</p>
        <button class="btn btn-primary" onclick="createNewAddonInIDE()">+ Create First Add-on</button>
      </div>`;
    return;
  }

  const grid = document.createElement("div");
  grid.className = "addon-list";
  userAddonRows.forEach((row, idx) => {
    const vis = row.visibility || "public";
    const isPub = (vis === "public");
    const iconUrl = getRowIcon(row);
    const item = document.createElement("div");
    item.className = "addon-item";
    item.onclick = () => openCreatorDashboard(idx);
    item.innerHTML = `
      <div>
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
          <img src="${iconUrl}" alt="Icon" style="width:44px; height:44px; border-radius:10px; object-fit:cover; background:var(--bg-input);" />
          <div style="flex:1; min-width:0;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="font-size:1rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${row.name}</strong>
              <span class="vis-badge ${isPub ? "vis-public" : "vis-private"}">${vis}</span>
            </div>
            <span style="font-size:0.74rem; color:var(--accent); font-weight:700; text-transform:uppercase;">${row.category || "addon"}</span>
          </div>
        </div>
        <p style="color:var(--text-dim); font-size:0.84rem;">${row.description || "No description"}</p>
      </div>
      <div class="item-actions">
        <button class="btn btn-primary" onclick="event.stopPropagation(); openCreatorDashboard(${idx})">Manage</button>
        <button class="btn" onclick="event.stopPropagation(); openRowInIDE(${idx})">Edit in IDE</button>
      </div>`;
    grid.appendChild(item);
  });
  container.innerHTML = "";
  container.appendChild(grid);
}

async function openCreatorDashboard(idx) {
  managedIndex = idx;
  const row = userAddonRows[idx];
  if (!row) return;

  const pkg = row.package_json || {};
  const m = pkg.manifest || {};
  const cfg = m.config || {};
  const iconUrl = getRowIcon(row);
  const thumbUrl = getRowThumb(row);

  mgrPendingIconData = row.icon_data || m.icon_data || "";
  mgrPendingThumbData = row.thumbnail_data || m.thumbnail_data || "";
  mgrPendingIconId = row.icon_id || m.icon_id || "";
  mgrPendingThumbId = row.thumbnail_id || m.thumbnail_id || "";

  const visLabel = (row.visibility === "private") ? "Private" : "Public";
  const updatedDate = row.updated_at ? new Date(row.updated_at).toLocaleString() : "Just now";

  document.getElementById("mgrSideIcon").src = iconUrl;
  document.getElementById("mgrSideTitle").textContent = row.name;
  document.getElementById("mgrCrumbName").textContent = row.name;

  document.getElementById("mgrHeroIcon").src = thumbUrl || iconUrl;
  document.getElementById("mgrHeroTitle").textContent = row.name;
  document.getElementById("mgrHeroAccess").textContent = visLabel;
  document.getElementById("mgrHeroCat").textContent = row.category || "addon";
  document.getElementById("mgrHeroId").textContent = row.id;
  document.getElementById("mgrHeroUpdated").textContent = updatedDate;
  document.getElementById("mgrHeroVer").textContent = m.version || "1.0.0";
  document.getElementById("mgrMetricVis").textContent = visLabel;
  document.getElementById("mgrMetricVis").style.color = (visLabel === "Public") ? "var(--accent)" : "var(--warn)";

  document.getElementById("mgrEditName").value = row.name || "";
  document.getElementById("mgrEditDesc").value = row.description || "";
  document.getElementById("mgrEditCat").value = row.category || "provider";
  document.getElementById("mgrEditIconPreview").src = iconUrl;
  syncMgrThumbUI(thumbUrl);
  document.getElementById("mgrEditVis").value = row.visibility || "public";

  const prompts = Array.isArray(cfg.example_prompts) ? cfg.example_prompts : [];
  document.getElementById("mgrPrompt1").value = prompts[0] || "";
  document.getElementById("mgrPrompt2").value = prompts[1] || "";
  document.getElementById("mgrPrompt3").value = prompts[2] || "";

  const cfgHost = document.getElementById("mgrConfigFields");
  cfgHost.innerHTML = "";
  const flatEntries = [];
  function walkCfg(obj, prefix) {
    if (!obj || typeof obj !== "object") return;
    Object.entries(obj).forEach(([k, v]) => {
      if (k === "example_prompts") return;
      const p = prefix ? `${prefix}.${k}` : k;
      if (v !== null && typeof v === "object" && !Array.isArray(v)) {
        walkCfg(v, p);
      } else if (!Array.isArray(v)) {
        flatEntries.push({ path: p, value: v });
      }
    });
  }
  walkCfg(cfg, "");

  if (flatEntries.length === 0) {
    cfgHost.innerHTML = `<p style="color:var(--text-dim); font-size:0.84rem; margin-bottom:10px;">No config keys defined yet. Open in IDE to add custom provider endpoints or variables.</p>`;
  } else {
    flatEntries.forEach(entry => {
      const f = document.createElement("div");
      f.className = "field";
      f.innerHTML = `<label>${entry.path}</label><input class="input mgr-cfg-inp" data-path="${entry.path}" data-type="${typeof entry.value}" type="text" />`;
      f.querySelector("input").value = String(entry.value ?? "");
      cfgHost.appendChild(f);
    });
  }

  switchCreatorTab("overview");
  showView("manage");

  if (sb) {
    const { count } = await sb
      .from("user_addons")
      .select("*", { count: "exact", head: true })
      .eq("addon_id", row.id);
    const totalSyncs = count || 0;
    document.getElementById("mgrHeroSyncs").textContent = String(totalSyncs);
    document.getElementById("mgrMetricSyncs").textContent = String(totalSyncs);
  }
}

function handleMgrIconUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    mgrPendingIconData = ev.target.result;
    document.getElementById("mgrEditIconPreview").src = mgrPendingIconData;
    showToast("Uploading icon to Roblox...");
    const rbxId = await uploadImageToRobloxDecal(mgrPendingIconData, "NipoIcon");
    if (rbxId) {
      mgrPendingIconId = rbxId;
      showToast("Icon synced to Roblox (" + rbxId + ")!");
    }
  };
  reader.readAsDataURL(file);
}

function handleMgrThumbUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (ev) => {
    mgrPendingThumbData = ev.target.result;
    syncMgrThumbUI(mgrPendingThumbData);
    showToast("Uploading thumbnail to Roblox...");
    const rbxId = await uploadImageToRobloxDecal(mgrPendingThumbData, "NipoThumb");
    if (rbxId) {
      mgrPendingThumbId = rbxId;
      showToast("Thumbnail synced to Roblox (" + rbxId + ")!");
    }
  };
  reader.readAsDataURL(file);
}

function deleteMgrThumbnail() {
  mgrPendingThumbData = "";
  mgrPendingThumbId = "";
  const inp = document.getElementById("mgrThumbInput");
  if (inp) inp.value = "";
  syncMgrThumbUI("");
  showToast("Thumbnail deleted — click Save Changes to apply.");
}

function switchCreatorTab(tabName) {
  const labels = {
    overview: "Overview",
    basic: "Basic Info & Media",
    access: "Access & Visibility",
    config: "Config & Endpoints",
    prompts: "Example Prompts"
  };
  document.querySelectorAll(".c-nav-btn").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".c-tab-pane").forEach(p => p.classList.remove("active"));
  const nav = document.getElementById("cnav-" + tabName);
  const pane = document.getElementById("ctab-" + tabName);
  if (nav) nav.classList.add("active");
  if (pane) pane.classList.add("active");
  document.getElementById("mgrCrumbTab").textContent = labels[tabName] || "Overview";
}

function editManagedInIDE() {
  if (managedIndex >= 0) openRowInIDE(managedIndex);
}

function copyManagedShareLink() {
  const row = userAddonRows[managedIndex];
  if (!row) return;
  const shareUrl = window.location.origin + window.location.pathname.replace("dev.html", "index.html");
  navigator.clipboard.writeText(shareUrl);
  showToast("Copied Store link for " + row.name + "!");
}

function exportManagedNipoai() {
  const row = userAddonRows[managedIndex];
  if (!row) return;
  const bundle = row.package_json || { format: "nipoai-package", manifest: { id: row.id, name: row.name } };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = row.id + ".nipoai";
  a.click();
  showToast("Exported " + row.id + ".nipoai!");
}

async function saveManagedBasicInfo() {
  const row = userAddonRows[managedIndex];
  if (!row || !sb) return;
  const nextName = document.getElementById("mgrEditName").value.trim() || row.name;
  const nextDesc = document.getElementById("mgrEditDesc").value.trim();
  const nextCat = document.getElementById("mgrEditCat").value;

  const pkg = row.package_json || { format: "nipoai-package", manifest: {} };
  pkg.manifest = {
    ...(pkg.manifest || {}),
    name: nextName,
    description: nextDesc,
    category: nextCat,
    icon_id: mgrPendingIconId,
    thumbnail_id: mgrPendingThumbId,
    icon_data: mgrPendingIconData,
    thumbnail_data: mgrPendingThumbData
  };

  const { error } = await sb.from("addons").update({
    name: nextName,
    description: nextDesc,
    category: nextCat,
    icon_id: mgrPendingIconId,
    thumbnail_id: mgrPendingThumbId,
    icon_data: mgrPendingIconData,
    thumbnail_data: mgrPendingThumbData,
    package_json: pkg,
    updated_at: new Date().toISOString()
  }).eq("id", row.id);

  if (!error) {
    showToast("Saved Basic Info & Media!");
    await refreshMyAddons();
    openCreatorDashboard(managedIndex);
  } else {
    showToast("Save error: " + error.message);
  }
}

async function saveManagedAccess() {
  const row = userAddonRows[managedIndex];
  if (!row || !sb) return;
  const nextVis = document.getElementById("mgrEditVis").value;
  const pkg = row.package_json || { format: "nipoai-package", manifest: {} };
  if (pkg.manifest) pkg.manifest.visibility = nextVis;

  const { error } = await sb.from("addons").update({
    visibility: nextVis,
    package_json: pkg,
    updated_at: new Date().toISOString()
  }).eq("id", row.id);

  if (!error) {
    showToast("Visibility set to " + nextVis.toUpperCase() + "!");
    await refreshMyAddons();
    openCreatorDashboard(managedIndex);
  } else {
    showToast("Update failed: " + error.message);
  }
}

async function saveManagedConfig() {
  const row = userAddonRows[managedIndex];
  if (!row || !sb) return;
  const pkg = row.package_json || { format: "nipoai-package", manifest: { config: {} } };
  pkg.manifest = pkg.manifest || {};
  pkg.manifest.config = pkg.manifest.config || {};

  document.querySelectorAll(".mgr-cfg-inp").forEach(inp => {
    const parts = inp.dataset.path.split(".");
    const origType = inp.dataset.type;
    let parsed = inp.value;
    if (origType === "number") parsed = parseFloat(inp.value) || 0;
    else if (origType === "boolean") parsed = (inp.value.toLowerCase() === "true");

    let cur = pkg.manifest.config;
    for (let i = 0; i < parts.length - 1; i++) {
      cur[parts[i]] = cur[parts[i]] || {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = parsed;
  });

  const { error } = await sb.from("addons").update({
    package_json: pkg,
    updated_at: new Date().toISOString()
  }).eq("id", row.id);

  if (!error) {
    showToast("Saved Config & Endpoints!");
    await refreshMyAddons();
    openCreatorDashboard(managedIndex);
  } else {
    showToast("Save failed: " + error.message);
  }
}

async function saveManagedPrompts() {
  const row = userAddonRows[managedIndex];
  if (!row || !sb) return;
  const prompts = [
    document.getElementById("mgrPrompt1").value.trim(),
    document.getElementById("mgrPrompt2").value.trim(),
    document.getElementById("mgrPrompt3").value.trim()
  ].filter(Boolean);

  const pkg = row.package_json || { format: "nipoai-package", manifest: { config: {} } };
  pkg.manifest = pkg.manifest || {};
  pkg.manifest.config = pkg.manifest.config || {};
  pkg.manifest.config.example_prompts = prompts;

  const { error } = await sb.from("addons").update({
    package_json: pkg,
    updated_at: new Date().toISOString()
  }).eq("id", row.id);

  if (!error) {
    showToast("Saved Storefront Example Prompts!");
    await refreshMyAddons();
    openCreatorDashboard(managedIndex);
  } else {
    showToast("Save failed: " + error.message);
  }
}

async function deleteManagedAddon() {
  if (managedIndex >= 0) {
    await deleteAddonRow(managedIndex);
    showView("dashboard");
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

window.nipoAuth.onReady((user, profile) => {
  applyDevAuthState(user, profile);
});
