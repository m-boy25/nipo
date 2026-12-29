// docs/nipo-auth.js — Unified Sign-In Modal (Roblox, GitHub, Email) + Roblox Studio Sync
const NIPO_SB_URL = "https://" + "gwmkqldgfsrywaelsglz." + "supabase.co";
const NIPO_SB_KEY = "sb_publishable_GVfOUGQ5n8ziJhVnFGwbMw_HZna1g4U";

window.nipoAuth = {
  sb: null,
  user: null,
  profile: null,
  listeners: [],

  onReady(fn) {
    this.listeners.push(fn);
    if (this.sb) fn(this.user, this.profile);
  },

  injectModal() {
    if (document.getElementById("nipoAuthBackdrop")) return;
    const style = document.createElement("style");
    style.textContent = `
      .na-backdrop { position: fixed; inset: 0; background: rgba(5, 5, 8, 0.8); backdrop-filter: blur(8px); display: none; align-items: center; justify-content: center; padding: 16px; z-index: 200; }
      .na-backdrop.open { display: flex; }
      .na-box { width: 100%; max-width: 400px; background: #111318; border: 1px solid #242833; border-radius: 18px; padding: 24px; box-shadow: 0 24px 60px rgba(0,0,0,0.8); display: flex; flex-direction: column; gap: 12px; }
      .na-pill-btn { width: 100%; height: 46px; background: #1d222b; border: 1px solid #2b313e; border-radius: 11px; color: #f0f2f5; font-size: 0.92rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 10px; transition: 0.15s; }
      .na-pill-btn:hover { background: #252b36; border-color: #44c376; }
      .na-pill-btn.roblox { border-color: rgba(68, 195, 118, 0.45); }
      .na-input { width: 100%; height: 42px; background: #0b0c10; border: 1px solid #2b313e; border-radius: 10px; color: #f0f2f5; padding: 0 12px; font-size: 0.88rem; outline: none; }
      .na-input:focus { border-color: #44c376; }
    `;
    document.head.appendChild(style);

    const wrap = document.createElement("div");
    wrap.className = "na-backdrop";
    wrap.id = "nipoAuthBackdrop";
    wrap.onclick = () => this.closeModal();
    wrap.innerHTML = `
      <div class="na-box" onclick="event.stopPropagation()">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <strong style="font-size:1.1rem;">Connect Account</strong>
          <button style="background:transparent; border:none; color:#8e8ea0; font-size:1.2rem; cursor:pointer;" onclick="window.nipoAuth.closeModal()">×</button>
        </div>
        <p style="font-size:0.82rem; color:#8e8ea0; margin-bottom:4px;">
          Link your Roblox profile or sign in to sync add-ons directly to Roblox Studio.
        </p>

        <button class="na-pill-btn roblox" onclick="window.nipoAuth.showRobloxLinker()">
          <span style="display:inline-block; width:15px; height:15px; background:#fff; border-radius:3px; transform:rotate(12deg);"></span>
          <span>Connect with Roblox</span>
        </button>

        <button class="na-pill-btn" onclick="window.nipoAuth.signInOAuth('github')">
          <span>⚡</span>
          <span>GitHub</span>
        </button>

        <div style="display:flex; align-items:center; gap:8px; margin:2px 0; color:#646878; font-size:0.75rem;">
          <div style="flex:1; height:1px; background:#242833;"></div>
          <span>OR EMAIL</span>
          <div style="flex:1; height:1px; background:#242833;"></div>
        </div>

        <div style="display:flex; gap:6px;">
          <input class="na-input" id="naEmailInput" type="email" placeholder="you@example.com" />
          <button class="na-pill-btn" style="width:96px; height:42px; background:linear-gradient(135deg,#6ed782,#2daf69); color:#0a0a0c; border:none;" onclick="window.nipoAuth.signInEmail()">
            Send
          </button>
        </div>

        <div id="naRobloxStep" style="display:none; margin-top:6px; padding-top:12px; border-top:1px solid #242833;">
          <label style="display:block; font-size:0.78rem; color:#8e8ea0; margin-bottom:6px; font-weight:600;">Enter your Roblox Username to link Studio:</label>
          <div style="display:flex; gap:6px;">
            <input class="na-input" id="naRobloxUserInput" placeholder="e.g. Builderman" onkeydown="if(event.key==='Enter') window.nipoAuth.linkRobloxByUsername()" />
            <button class="na-pill-btn" style="width:96px; height:42px; background:#44c376; color:#0a0a0c; border:none;" onclick="window.nipoAuth.linkRobloxByUsername()">
              Link
            </button>
          </div>
        </div>

        <p id="naStatusMsg" style="font-size:0.8rem; color:#44c376; min-height:18px;"></p>
      </div>
    `;
    document.body.appendChild(wrap);
  },

  openModal(focusRoblox) {
    this.injectModal();
    document.getElementById("naStatusMsg").textContent = "";
    document.getElementById("naRobloxStep").style.display = focusRoblox ? "block" : "none";
    document.getElementById("nipoAuthBackdrop").classList.add("open");
  },

  closeModal() {
    const el = document.getElementById("nipoAuthBackdrop");
    if (el) el.classList.remove("open");
  },

  showRobloxLinker() {
    document.getElementById("naRobloxStep").style.display = "block";
    document.getElementById("naRobloxUserInput").focus();
  },

  async signInOAuth(provider) {
    const opts = { redirectTo: window.location.href.split("#")[0] };
    if (provider === "github") opts.scopes = "repo delete_repo";
    const { error } = await this.sb.auth.signInWithOAuth({ provider, options: opts });
    if (error) document.getElementById("naStatusMsg").textContent = error.message;
  },

  async signInEmail() {
    const email = document.getElementById("naEmailInput").value.trim();
    if (!email) return;
    const { error } = await this.sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.href.split("#")[0] }
    });
    document.getElementById("naStatusMsg").textContent = error
      ? error.message
      : "Magic sign-in link sent! Check your inbox.";
  },

  async linkRobloxByUsername() {
    const uname = document.getElementById("naRobloxUserInput").value.trim();
    const statusEl = document.getElementById("naStatusMsg");
    if (!uname) return;

    statusEl.textContent = "Looking up Roblox account...";
    try {
      const res = await fetch("https://" + "users.roproxy." + "com/v1/usernames/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usernames: [uname], excludeBannedUsers: false })
      });
      const json = await res.json();
      const match = json.data && json.data[0];
      if (!match) {
        statusEl.textContent = "Roblox username not found.";
        return;
      }

      const rbxInfo = { roblox_user_id: String(match.id), roblox_username: match.name };
      localStorage.setItem("nipo_linked_roblox", JSON.stringify(rbxInfo));

      if (this.user) {
        await this.sb.from("user_profiles").upsert({
          user_id: this.user.id,
          display_name: this.user.user_metadata?.user_name || this.user.email || match.name,
          roblox_user_id: rbxInfo.roblox_user_id,
          roblox_username: rbxInfo.roblox_username,
          updated_at: new Date().toISOString()
        });
      }

      this.profile = { ...(this.profile || {}), ...rbxInfo };
      statusEl.textContent = `✔ Linked @${match.name} (${match.id})!`;
      this.listeners.forEach(fn => fn(this.user, this.profile));
      setTimeout(() => this.closeModal(), 900);
    } catch (e) {
      statusEl.textContent = "Could not verify Roblox username right now.";
    }
  },

  async syncAddonToRoblox(addonId) {
    const rbxId = this.profile?.roblox_user_id;
    if (!rbxId) {
      this.openModal(true);
      return false;
    }
    const { error } = await this.sb.from("user_addons").upsert({
      roblox_user_id: rbxId,
      addon_id: addonId
    }, { onConflict: "roblox_user_id,addon_id" });
    return !error;
  },

  async init() {
    const load = () => {
      this.sb = window.supabase.createClient(NIPO_SB_URL, NIPO_SB_KEY);
      this.refreshSession();
    };
    if (window.supabase) return load();
    const s = document.createElement("script");
    s.src = "https://" + "cdn.jsdelivr." + "net/npm/@supabase/supabase-js@2";
    s.onload = load;
    document.head.appendChild(s);
  },

  async refreshSession() {
    const { data: { session } } = await this.sb.auth.getSession();
    this.user = session ? session.user : null;

    const localRbx = JSON.parse(localStorage.getItem("nipo_linked_roblox") || "null");
    this.profile = localRbx || {};

    if (this.user) {
      const { data } = await this.sb
        .from("user_profiles")
        .select("*")
        .eq("user_id", this.user.id)
        .maybeSingle();
      if (data) {
        this.profile = { ...this.profile, ...data };
      } else if (localRbx) {
        await this.sb.from("user_profiles").upsert({
          user_id: this.user.id,
          display_name: this.user.user_metadata?.user_name || this.user.email || "developer",
          roblox_user_id: localRbx.roblox_user_id,
          roblox_username: localRbx.roblox_username
        });
      }
    }
    this.listeners.forEach(fn => fn(this.user, this.profile));
  }
};

window.nipoAuth.init();
