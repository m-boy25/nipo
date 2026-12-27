local Config = {}

Config.HELPER_URL = "http://127.0.0." .. "1:8000"
Config.RELEASE_URL = "https://github." .. "com/m-boy25/nipo---your-Roblox-Studio-assistant/releases/latest"

Config.PROVIDERS = {
	{
		id = "OpenCodeZen",
		name = "OpenCode Zen (Free Built-in Models)",
		desc = "Official OpenCode gateway with free models like DeepSeek V4 Flash Free.",
		host = "https://opencode." .. "ai",
		path = "/zen/v1/chat/completions",
		model = "deepseek-v4-flash-free",
		mode = "api",
		needsKey = true
	},
	{
		id = "OpenCodeCLI",
		name = "OpenCode CLI (Local Helper — No Key)",
		desc = "Runs 'opencode run' silently in the background via NipoHelper.exe.",
		host = "http://127.0.0." .. "1:8000",
		path = "/cli/opencode",
		model = "opencode/deepseek-v4-flash-free",
		mode = "cli",
		needsKey = false
	},
	{
		id = "CodexCLI",
		name = "OpenAI Codex CLI (Existing Plan)",
		desc = "Runs 'codex' silently in the background via NipoHelper.exe.",
		host = "http://127.0.0." .. "1:8000",
		path = "/cli/codex",
		model = "codex-cli",
		mode = "cli",
		needsKey = false
	},
	{
		id = "ClaudeCLI",
		name = "Claude Code CLI (Existing Plan)",
		desc = "Runs 'claude' silently in the background via NipoHelper.exe.",
		host = "http://127.0.0." .. "1:8000",
		path = "/cli/claude",
		model = "claude-code",
		mode = "cli",
		needsKey = false
	},
	{
		id = "Groq",
		name = "Groq Cloud (Free Fast Tier)",
		desc = "Ultra-fast inference running openai/gpt-oss-120b with a free Groq key.",
		host = "https://api." .. "groq.com",
		path = "/openai/v1/chat/completions",
		model = "openai/gpt-oss-120b",
		mode = "api",
		needsKey = true
	},
	{
		id = "Cerebras",
		name = "Cerebras Cloud (Free Tier)",
		desc = "2,000+ tok/sec inference running Llama 3.3 70B with a free Cerebras key.",
		host = "https://api." .. "cerebras.ai",
		path = "/v1/chat/completions",
		model = "llama-3.3-70b",
		mode = "api",
		needsKey = true
	}
}

function Config.getFullUrl(prov)
	return prov.host .. prov.path
end

return Config
