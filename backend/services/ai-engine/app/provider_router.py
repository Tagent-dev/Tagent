"""Route every AI call to the provider the user activated.

The user decides: local (Ollama or vLLM), a direct API key, or a cloud platform.
Tagent never falls back to another provider on its own; if the active one fails,
the error names it. Embeddings stay on local Ollama.
"""

from __future__ import annotations

from collections.abc import AsyncIterator

from app import cloud_secrets, model_runtime
from app.providers import AzureOpenAIProvider, BedrockProvider, CloudProvider, LLMProvider, OllamaProvider, VertexProvider, VLLMProvider
from app.providers.registry import DIRECT, source_of


async def build_provider(provider_id: str, model: str, account: str = "") -> LLMProvider:
    """Create a provider instance. Raises RuntimeError with a user-facing message."""
    if provider_id == "ollama":
        return OllamaProvider(model=model)
    if provider_id == "vllm":
        if not VLLMProvider.configured():
            raise RuntimeError("vLLM is not deployed. Set vllm.enabled=true in Helm values.")
        return VLLMProvider(model)
    if provider_id == "bedrock":
        if not account:
            raise RuntimeError("Choose a connected AWS account for Amazon Bedrock")
        acct = await cloud_secrets.get_aws_account(account)
        if not acct:
            raise RuntimeError(f"AWS account '{account}' is not connected")
        return BedrockProvider(model, acct["role_arn"], acct["external_id"], acct["region"])
    if provider_id == "azure-foundry":
        if not account:
            raise RuntimeError("Choose a connected Azure OpenAI resource")
        acct = await cloud_secrets.get_azure_account(account)
        if not acct:
            raise RuntimeError(f"Azure connection '{account}' is not connected")
        # The deployment name is the model on Azure; the UI selection must match it.
        return AzureOpenAIProvider(acct["endpoint"], model or acct["deployment"])
    if provider_id == "vertex":
        if not account:
            raise RuntimeError("Choose a connected Google Cloud project for Vertex AI")
        acct = await cloud_secrets.get_gcp_account(account)
        if not acct:
            raise RuntimeError(f"Google Cloud connection '{account}' is not connected")
        return VertexProvider(acct["project"], acct["location"], model or acct["model"])
    if provider_id in DIRECT:
        key = await cloud_secrets.get_key(provider_id)
        if not key:
            raise RuntimeError(f"No API key is stored for {DIRECT[provider_id]['name']}")
        return CloudProvider(provider_id, model, key)
    raise RuntimeError(f"Provider '{provider_id}' is not available")


class RoutedProvider(LLMProvider):
    @property
    def model(self) -> str:
        return model_runtime.chat_model()

    @property
    def embedding_model(self) -> str:
        return model_runtime.embedding_model()

    @property
    def provider_id(self) -> str:
        return model_runtime.chat_provider()

    @property
    def source(self) -> str:
        return source_of(self.provider_id)

    async def _chat_provider(self) -> LLMProvider:
        return await build_provider(self.provider_id, self.model, model_runtime.cloud_account())

    async def chat(self, prompt: str, system: str | None = None) -> str:
        provider = await self._chat_provider()
        return await provider.chat(prompt, system)

    async def chat_stream(self, prompt: str, system: str | None = None) -> AsyncIterator[str]:
        provider = await self._chat_provider()
        async for chunk in provider.chat_stream(prompt, system):
            yield chunk

    async def embed(self, text: str) -> list[float]:
        return await OllamaProvider().embed(text)

    async def health(self) -> bool:
        try:
            provider = await self._chat_provider()
            return await provider.health()
        except Exception:
            return False

    def unavailable_message(self) -> str:
        return (f"The active AI provider ({self.provider_id} / {self.model}) is not reachable. "
                "Check it on the AI Models page or switch to another provider.")


provider = RoutedProvider()
