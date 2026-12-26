local Config = {}

-- Remote JSON URL (Optional: host providers.json in your GitHub repo to auto-update models!)
Config.REMOTE_MANIFEST_URL = "" 

Config.PROVIDERS = {
	{
		id = "OpenCode",
		name = "OpenCode (Free — No Key Needed)",
		desc = "Uses free open models via OpenCode without needing an API key.",
		host = "https://openrouter.ai",
		path = "/api/v1/chat/completions",
		model = "deepseek/deepseek-chat-v3-0324:free",
		mode = "opencode_free",
		needsKey = false
	},
	{
		id = "CodexCLI",
		name = "OpenAI Codex CLI (Existing Plan)",
		desc = "Runs 'codex' silently in the background via your ChatGPT Plus/Pro plan.",
		host = "http://127.0.0.1:8000",
		path = "/cli/codex",
		model = "codex-cli",
		mode = "cli",
		needsKey = false
	},
	{
		id = "ClaudeCLI",
		name = "Claude Code CLI (Existing Plan)",
		desc = "Runs 'claude' silently in the background via your Claude Pro/Max plan.",
		host = "http://127.0.0.1:8000",
		path = "/cli/claude",
		model = "claude-code",
		mode = "cli",
		needsKey = false
	},
	{
		id = "Groq",
		name = "Groq Cloud (BYOK Free Tier)",
		desc = "Ultra-fast inference running openai/gpt-oss-120b with your own Groq key.",
		host = "https://groq.com",
		path = "/openai/v1/chat/completions",
		model = "openai/gpt-oss-120b",
		mode = "api",
		needsKey = true
	},
	{
		id = "Cerebras",
		name = "Cerebras Cloud (BYOK Free Tier)",
		desc = "2,000+ tok/sec inference running Llama 3.3 70B with your own Cerebras key.",
		host = "https://cerebras.ai",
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
