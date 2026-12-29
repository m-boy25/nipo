  async verifyStudioCode() {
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
      statusEl.textContent = "Code '" + rawCode + "' not found in database. Reload plugin & click Get Code.";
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
    this.listeners.forEach(fn => fn(this.user, this.profile));
    setTimeout(() => this.closeModal(), 900);
  },
