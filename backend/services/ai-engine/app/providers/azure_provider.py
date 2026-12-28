"""Azure OpenAI (Microsoft Foundry) through Microsoft Entra ID. No API keys.

Credential order (azure-identity DefaultAzureCredential):
  1. AKS workload identity (the production path: the pod's ServiceAccount is
     federated to an Entra identity, which holds "Cognitive Services OpenAI User"
     on the Azure OpenAI resource created by Tagent's template)
  2. managed identity
  3. Azure CLI login (local development only)
The template creates the resource with API keys disabled, so a key could not be
used even if one leaked. Tokens are short-lived and refreshed automatically.
"""

from __future__ import annotations

import time
from collections.abc import AsyncIterator

import httpx

from app.providers.base import LLMProvider

SCOPE = "https://cognitiveservices.azure.com/.default"
LEGACY_API_VERSION = "2024-10-21"  # GA data-plane version for /deployments/{name}/...

_credential = None


def _get_credential():
    global _credential
    if _credential is None:
        from azure.identity.aio import DefaultAzureCredential

        # Interactive and shared-cache options are never valid on a server.
        _credential = DefaultAzureCredential(exclude_interactive_browser_credential=True,
                                             exclude_shared_token_cache_credential=True)
    return _credential


class AzureOpenAIProvider(LLMProvider):
    def __init__(self, endpoint: str, deployment: str, client: httpx.AsyncClient | None = None, credential=None):
        # endpoint is the v1 base URL, e.g. https://<name>.openai.azure.com/openai/v1/
        self.endpoint = endpoint.rstrip("/")
        self.model = deployment
        self.embedding_model = ""
        self._client = client or httpx.AsyncClient(timeout=120.0)
        self._credential = credential
        self._token: str = ""
        self._expires: float = 0.0

    async def _bearer(self) -> str:
        if self._token and time.time() < self._expires - 120:
            return self._token
        cred = self._credential or _get_credential()
        tok = await cred.get_token(SCOPE)
        self._token, self._expires = tok.token, float(tok.expires_on)
        return self._token

    async def chat(self, prompt: str, system: str | None = None) -> str:
        messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
        headers = {"Authorization": f"Bearer {await self._bearer()}"}
        r = await self._client.post(f"{self.endpoint}/chat/completions", headers=headers,
                                    json={"model": self.model, "messages": messages})
        if r.status_code == 404 and self._deployment_not_found(r):
            # On new resources the v1 route can lag the deployment by many minutes
            # while the per-deployment route already serves it. Same resource,
            # same identity, same deployment: not a fallback to another provider.
            r = await self._client.post(
                f"{self.endpoint.removesuffix('/v1')}/deployments/{self.model}/chat/completions",
                params={"api-version": LEGACY_API_VERSION}, headers=headers, json={"messages": messages})
        r.raise_for_status()
        return str(r.json()["choices"][0]["message"]["content"] or "")

    @staticmethod
    def _deployment_not_found(r: httpx.Response) -> bool:
        try:
            return (r.json().get("error") or {}).get("code") == "DeploymentNotFound"
        except ValueError:
            return False

    async def chat_stream(self, prompt: str, system: str | None = None) -> AsyncIterator[str]:
        yield await self.chat(prompt, system)

    async def embed(self, text: str) -> list[float]:
        raise RuntimeError("Embeddings stay local through Ollama")

    async def list_models(self) -> list[str]:
        # In Azure, the "model" field is the deployment name. The template
        # creates one deployment; the data plane can't list deployments, so the
        # configured one is reported.
        return [self.model]

    async def health(self) -> bool:
        try:
            return bool((await self.chat("Reply with OK.", "Connectivity test.")).strip())
        except Exception:
            return False
