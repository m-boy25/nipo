# Nipo — Your Roblox Studio Assistant

**Your non-blocking Roblox Studio AI co-builder.** Unlike browser generators that force you to export files or MCP plugins that hijack your viewport and tabs, Nipo works silently inside an isolated staging folder (`ServerStorage._NipoStaging`) while you keep scripting and building. Supports batched generation for Luau scripts, 3D assets, decals, and audio using your own free API keys or existing AI plans.

---

## Why Nipo?

Most AI Studio tools either make you leave Roblox Studio to generate assets or lock up your camera and script tabs while they run. **Nipo** stays out of your way:

* **Silent Staging Pipeline (`_NipoStaging`):** Builds scripts, parts, and models in the background with smart parenting—never moves your camera or switches your open tabs.
* **Canvex Viewport Annotator:** Snipping-tool style overlay right over your 3D viewport. Draw neon annotations while still orbiting your camera, capturing 3D raycast coordinates and viewport snapshots for spatial building.
* **Zero-Server Multi-Provider Support:** Connects straight from Roblox Studio to **OpenCode Zen**, **Groq**, **Cerebras**, **OpenRouter**, or **Mistral** with saved local settings.
* **Use Your Existing AI Plan (`NipoHelper.exe`):** Optional standalone Windows companion (no Python required) that runs **OpenCode CLI**, **Claude Code CLI**, or **OpenAI Codex CLI** silently in the background and migrates past Roblox Assistant chats into Nipo.
* **Docked Dashboard & Floating Pill Modes:** Switch between a full Mission Control dashboard (with 1-click Prompt Propositions, Accept, Discard, and Playtest) and a draggable borderless viewport pill.

---

## Quick Start

### Option A: Zero-Server Mode (Fastest — No Helper Required)
1. Download the `plugins/` folder files (or the compiled `NipoMain.rbxmx` from **Releases**) and save them into your Roblox Studio `Plugins` folder (`%LocalAppData%\Roblox\Plugins`).
2. Enable **HTTP Requests** in Roblox Studio (`game:GetService("HttpService").HttpEnabled = true` in the Command Bar).
3. Click **Plugins → Nipo** in Studio, open **Settings (`⚙`)**, choose a provider (**Groq**, **Cerebras**, **OpenCode Zen**, etc.), and paste your free API key.
4. Type a prompt, keep building your game while Nipo works, and click **Accept** or **▶ Test** when ready!

### Option B: Local CLI & Canvex Mode (`NipoHelper.exe` — No Python Needed)
Want to use **Canvex viewport capture**, **Migrate Roblox Assistant Chat**, or run **OpenCode / Claude Code / Codex CLI** using your existing subscription?
1. Go to the **[Releases](../../releases/latest)** page on the right sidebar and download **`NipoHelper.exe`**.
2. Double-click **`NipoHelper.exe`** *(if Windows SmartScreen appears, click **More info → Run anyway** — built transparently from `cli/nipo_cli.py` via GitHub Actions)*.
3. `NipoHelper.exe` opens a small status window and starts the local HTTP service on `http://localhost:8765`. Keep it running while using Canvex, voice, chat migration, or a supported coding CLI. Use **Tester la connexion** in the window to verify `/ping`.

---

## Supported Providers

| Provider | Mode | Key / Plan Needed | Best For |
| :--- | :--- | :--- | :--- |
| **OpenCode Zen** | Direct API | Free OpenCode Key | Free built-in coding models (`deepseek-v4-flash-free`, `big-pickle`) |
| **Groq Cloud** | Direct API | Free Groq Key | Ultra-fast Luau scripts & batched 3D builds (`openai/gpt-oss-120b`) |
| **Cerebras Cloud** | Direct API | Free Cerebras Key | 2,000+ tok/sec generation (`llama-3.3-70b`) |
| **OpenCode CLI** | `NipoHelper.exe` | None (Local CLI) | Key-free local coding via `opencode run` |
| **Claude Code CLI** | `NipoHelper.exe` | Claude Pro/Max | Using your existing Claude subscription silently |
| **OpenAI Codex CLI** | `NipoHelper.exe` | ChatGPT Plus/Pro | Using your existing ChatGPT subscription silently |

---

## Repository Structure

```text
nipo---your-Roblox-Studio-assistant/
├── .github/workflows/
│   └── build-helper.yml      # Automated PyInstaller build for NipoHelper.exe
├── cli/
│   ├── nipo_cli.py           # NipoHelper local server, GUI, Canvex capture & chat migrator
│   ├── nipo_green.ico        # Active status taskbar/window icon
│   ├── nipo_dark.ico         # Idle Dark Mode icon
│   └── nipo_light.ico        # Idle Light Mode icon
├── plugins/
│   ├── NipoMain.lua          # Main UI, Settings window, Onboarding & Heartbeat
│   ├── Canvex.lua            # Snipping-tool viewport annotator & 3D raycast engine
│   ├── Builder.lua           # Silent _NipoStaging builder & Accept/Discard handler
│   ├── Config.lua            # Multi-provider endpoints & helper URLs
│   └── Icons.lua             # Monochrome gray & tintable UI icon registry
├── LICENSE
└── README.md
```

---

## Roadmap

• [x] Silent background staging (ServerStorage._NipoStaging) with smart parenting
• [x] Zero-server multi-provider switcher + saved API keys
• [x] Standalone NipoHelper.exe with Windows Dark/Light theme & live 3-icon status
• [x] Canvex viewport annotation & 3D raycast spatial targeting
• [x] Automatic Roblox Studio Assistant chat migration
• [ ] Hugging Face integration for transparent 2D Decals & MusicGen audio assets

## Stop watching an AI take over your screen—let Nipo build quietly in the background while you actually make your game.
