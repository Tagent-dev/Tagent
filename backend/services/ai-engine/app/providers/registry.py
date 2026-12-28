"""Catalog of chat providers Tagent can route to.

Every provider here is opt-in. Ollama is the default and needs no key.
`kind` decides how a request is sent:
- openai:    OpenAI-compatible /chat/completions (Bearer key)
- anthropic: Anthropic Messages API
- google:    Google AI Studio generateContent
- bedrock:   Amazon Bedrock Converse through an assumed IAM role (no key)
- vllm:      self-hosted OpenAI-compatible server inside the cluster (no key)
"""

from __future__ import annotations

DIRECT_PROVIDERS: list[dict] = [
    {"id": "openai", "name": "OpenAI", "kind": "openai", "base_url": "https://api.openai.com/v1",
     "default_model": "gpt-4o-mini", "models": ["gpt-4o-mini", "gpt-4o"], "console": "https://platform.openai.com/api-keys"},
    {"id": "anthropic", "name": "Anthropic", "kind": "anthropic", "base_url": "https://api.anthropic.com/v1",
     "default_model": "claude-3-5-haiku-20241022", "models": ["claude-3-5-haiku-20241022", "claude-sonnet-4-20250514"], "console": "https://console.anthropic.com/settings/keys"},
    {"id": "google", "name": "Google AI Studio (Gemini)", "kind": "google", "base_url": "https://generativelanguage.googleapis.com/v1beta",
     # Aliases track Google's current release; pinned names (e.g. gemini-2.0-flash) get retired.
     "default_model": "gemini-2.5-flash", "models": ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-flash-latest"], "console": "https://aistudio.google.com/apikey"},
    {"id": "xai", "name": "xAI (Grok)", "kind": "openai", "base_url": "https://api.x.ai/v1",
     "default_model": "grok-3-mini", "models": ["grok-3-mini", "grok-3"], "console": "https://console.x.ai"},
    {"id": "mistral", "name": "Mistral AI", "kind": "openai", "base_url": "https://api.mistral.ai/v1",
     "default_model": "mistral-small-latest", "models": ["mistral-small-latest", "mistral-large-latest", "codestral-latest"], "console": "https://console.mistral.ai/api-keys"},
    {"id": "deepseek", "name": "DeepSeek", "kind": "openai", "base_url": "https://api.deepseek.com",
     "default_model": "deepseek-chat", "models": ["deepseek-chat", "deepseek-reasoner"], "console": "https://platform.deepseek.com/api_keys"},
    {"id": "cohere", "name": "Cohere", "kind": "openai", "base_url": "https://api.cohere.ai/compatibility/v1",
     "default_model": "command-r-plus", "models": ["command-r-plus", "command-r"], "console": "https://dashboard.cohere.com/api-keys"},
    {"id": "ai21", "name": "AI21 Labs (Jamba)", "kind": "openai", "base_url": "https://api.ai21.com/studio/v1",
     "default_model": "jamba-mini", "models": ["jamba-mini", "jamba-large"], "console": "https://studio.ai21.com/account/api-key"},
    {"id": "groq", "name": "Groq", "kind": "openai", "base_url": "https://api.groq.com/openai/v1",
     "default_model": "llama-3.1-8b-instant", "models": ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"], "console": "https://console.groq.com/keys"},
    {"id": "together", "name": "Together AI", "kind": "openai", "base_url": "https://api.together.xyz/v1",
     "default_model": "meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo",
     "models": ["meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo", "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo"], "console": "https://api.together.ai/settings/api-keys"},
]

# Cloud platforms. Only Bedrock is implemented; the others are listed so the UI
# can show them honestly as "not available yet".
CLOUD_PLATFORMS: list[dict] = [
    {"id": "bedrock", "name": "Amazon Bedrock", "cloud": "aws", "kind": "bedrock", "available": True,
     "default_model": "amazon.nova-lite-v1:0",
     "models": ["amazon.nova-lite-v1:0", "amazon.nova-pro-v1:0", "anthropic.claude-3-5-haiku-20241022-v1:0", "meta.llama3-1-8b-instruct-v1:0", "mistral.mistral-large-2407-v1:0"]},
    # Default model is set at connect time from what the project can actually call;
    # Google retires Gemini versions often, so none is hard-coded here.
    {"id": "vertex", "name": "Google Vertex AI", "cloud": "gcp", "kind": "vertex", "available": True,
     "default_model": "", "models": []},
    {"id": "azure-foundry", "name": "Microsoft Foundry (Azure OpenAI)", "cloud": "azure", "kind": "azure", "available": True,
     "default_model": "gpt-5.4-mini", "models": ["gpt-5.4-mini"]},
    {"id": "oci-genai", "name": "OCI Generative AI", "cloud": "oci", "kind": "oci", "available": False, "models": []},
    {"id": "watsonx", "name": "IBM watsonx.ai", "cloud": "ibm", "kind": "watsonx", "available": False, "models": []},
    {"id": "alibaba-model-studio", "name": "Alibaba Cloud Model Studio", "cloud": "alibaba", "kind": "openai", "available": False, "models": []},
]

DIRECT = {p["id"]: p for p in DIRECT_PROVIDERS}
PLATFORMS = {p["id"]: p for p in CLOUD_PLATFORMS}


def source_of(provider_id: str) -> str:
    if provider_id in ("ollama", "vllm"):
        return "local"
    if provider_id in PLATFORMS:
        return "cloud_platform"
    return "direct_api"
