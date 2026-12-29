// docs/nipo-auth.js — Single Unified Supabase Client (Auto Sign-In, GitHub OAuth, Email & 6-Digit Studio ID)
const NIPO_SB_URL = "https://" + "gwmkqldgfsrywaelsglz." + "supabase.co";
const NIPO_SB_KEY = "sb_publishable_GVfOUGQ5n8ziJhVnFGwbMw_HZna1g4U";

const GITHUB_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>`;

window.nipoAuth = {
  sb: null,
  user: null,
  profile: null,
  listeners: [],
  _initPromise: null,

  onReady(fn) {
    this.listeners.push(fn);
    if (this.sb) fn(this.user, this.profile);
  },

  _notify() {
    this.listeners.forEach(fn => {
      try { fn(this.user, this.profile); } catch (e) {}
    });
  },

  ensureClient() {
    if (this.sb) return Promise.resolve(this.sb);
    if (this._initPromise) return this._initPromise;

    this._initPromise = new Promise((resolve) => {
      const finish = () => {
        if (!this.sb && window.supabase) {
          this.sb = window.supabase.createClient(NIPO_SB_URL, NIPO_SB_KEY, {
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true
            }
          });
          this.sb.auth.onAuthStateChange((_event, session) => {
            this.user = session ? session.user : null;
            this._syncProfileAndNotify();
          });
        }
        resolve(this.sb);
      };
      if (window.supabase) return finish();

      const existingScript = document.querySelector('script[src*="supabase-js"]');
      if (existingScript) {
        existingScript.addEventListener("load", finish);
        return;
      }
      const s = document.createElement("script");
      s.src = "https://" + "cdn.jsdelivr." + "net/npm/@supabase/supabase-js@2";
      s.onload = finish;
      document.head.appendChild(s);
    });
    return this._initPromise;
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
      .na-pill-btn.nipo { border-color: rgba(68, 195, 118, 0.45); }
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
          Pair your Nipo Studio plugin with your 6-digit code, or sign in with GitHub or Email.
        </p>

        <button class="na-pill-btn nipo" onclick="window.nipoAuth.showStudioCodeBox()">
          <img src="nipo_light.png" alt="Nipo" style="width:19px; height:19px; object-fit:contain;" />
          <span>Nipo 6-Digit Studio ID</span>
        </button>

        <div id="naCodeStep" style="display:none; padding:12px; background:#0b0c10; border:1px solid #242833; border-radius:12px;">
          <label style="display:block; font-size:0.76rem; color:#8e8ea0; margin-bottom:6px; font-weight:600;">
            In Roblox Studio open <strong>Settings → Connection → Get Code</strong> and enter your 6-digit code:
          </label>
          <div style="display:flex; gap:6px;">
            <input class="na-input" id="naPairCodeInput" type="text" inputmode="numeric" maxlength="6" placeholder="000000" style="letter-spacing:4px; font-size:1.05rem; font-weight:800; text-align:center;" onkeydown="if(event.key==='Enter') window.nipoAuth.verifyStudioCode()" />
            <button class="na-pill-btn" style="width:96px; height:42px; background:#44c376; color:#0a0a0c; border:none;" onclick="window.nipoAuth.verifyStudioCode()">
              Pair
            </button>
          </div>
        </div>

        <button class="na-pill-btn" onclick="window.nipoAuth.signInOAuth('github')">
          ${GITHUB_SVG}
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

        <p id="naStatusMsg" style="font-size:0.8rem; color:#44c376; min-height:18px;"></p>
      </div>
    `;
    document.body.appendChild(wrap);
  },

  openModal(focusCode) {
    this.injectModal();
    document.getElementById("naStatusMsg").textContent = "";
    document.getElementById("naCodeStep").style.display = focusCode ? "block" : "none";
    document.getElementById("nipoAuthBackdrop").classList.add("open");
    if (focusCode) {
      setTimeout(() => document.getElementById("naPairCodeInput")?.focus(), 40);
    }
  },

  closeModal() {
    const el = document.getElementById("nipoAuthBackdrop");
    if (el) el.classList.remove("open");
  },

  showStudioCodeBox() {
    document.getElementById("naCodeStep").style.display = "block";
    document.getElementById("naPairCodeInput").focus();
  },

  async verifyStudioCode() {
    await this.ensureClient();
    const rawCode = document.getElementById("naPairCodeInput").value.replace(/\D/g, "");
    const statusEl = document.getElementById("naStatusMsg");
    if (rawCode.length !== 6) {
      statusEl.textContent = "Please enter the 6-digit code from Roblox Studio.";
      return;
    }

    statusEl.textContent = "Verifying 6-digit Studio ID...";
    const { data, error } = await this.sb
      .from("studio_link_codes")
      .select("*")
      .eq("code", rawCode)
      .maybeSingle();

    if (error) {
      statusEl.textContent = "DB Error: " + error.message;
      return;
    }
    if (!data) {
      statusEl.textContent = "Code not found or expired. Click 'Get Code' in Studio again.";
      return;
    }

    await this.sb.from("studio_link_codes").delete().eq("code", rawCode);

    const rbxInfo = {
      roblox_user_id: String(data.roblox_user_id),
      roblox_username: data.roblox_username
    };
    localStorage.setItem("nipo_linked_roblox", JSON.stringify(rbxInfo));

    if (this.user) {
      await this.sb.from("user_profiles").upsert({
        user_id: this.user.id,
        display_name: this.user.user_metadata?.user_name || this.user.email || rbxInfo.roblox_username,
        roblox_user_id: rbxInfo.roblox_user_id,
        roblox_username: rbxInfo.roblox_username,
        updated_at: new Date().toISOString()
      });
    }

    this.profile = { ...(this.profile || {}), ...rbxInfo };
    statusEl.textContent = `✔ Paired with @${rbxInfo.roblox_username}!`;
    this._notify();
    setTimeout(() => this.closeModal(), 900);
  },

  async signInOAuth(provider) {
    await this.ensureClient();
    const statusEl = document.getElementById("naStatusMsg");
    if (statusEl) statusEl.textContent = "Opening GitHub OAuth...";

    const cleanRedirect = window.location.origin + window.location.pathname;
    const { data, error } = await this.sb.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: cleanRedirect,
        skipBrowserRedirect: true
      }
    });

    if (error) {
      if (statusEl) statusEl.textContent = "OAuth Error: " + error.message;
      return;
    }
    if (data && data.url) {
      window.location.assign(data.url);
    }
  },

  async signInEmail() {
    await this.ensureClient();
    const email = document.getElementById("naEmailInput").value.trim();
    const statusEl = document.getElementById("naStatusMsg");
    if (!email) return;

    statusEl.textContent = "Sending magic link...";
    const { error } = await this.sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin + window.location.pathname }
    });
    statusEl.textContent = error
      ? "Email Error: " + error.message
      : "Magic sign-in link sent! Check your inbox.";
  },

  async syncAddonToRoblox(addonId) {
    await this.ensureClient();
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

  async _syncProfileAndNotify() {
    const localRbx = JSON.parse(localStorage.getItem("nipo_linked_roblox") || "null");
    this.profile = localRbx || {};

    if (this.user && this.sb) {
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
          display_name: this.user.user_metadata?.user_name || this.user.email || localRbx.roblox_username,
          roblox_user_id: localRbx.roblox_user_id,
          roblox_username: localRbx.roblox_username
        });
      }
    }
    this._notify();
  },

  async init() {
    await this.ensureClient();
    const { data: { session } } = await this.sb.auth.getSession();
    this.user = session ? session.user : null;
    await this._syncProfileAndNotify();
  }
};

window.nipoAuth.init();
