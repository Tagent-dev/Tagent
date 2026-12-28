"""Direct API providers (bring your own key). Embeddings stay local."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

import httpx

from app.providers.base import LLMProvider
from app.providers.registry import DIRECT

RETRYABLE = {429, 500, 502, 503, 504}
RETRIES = 3
BACKOFF_SECONDS = 1.0


class CloudProvider(LLMProvider):
    def __init__(self, provider_id: str, model: str, api_key: str, client: httpx.AsyncClient | None = None):
        if provider_id not in DIRECT:
            raise ValueError(f"Unknown provider {provider_id}")
        self.provider_id = provider_id
        self.spec = DIRECT[provider_id]
        self.model = model
        self.embedding_model = ""
        self._key = api_key
        self._client = client or httpx.AsyncClient(timeout=120.0)

    async def chat(self, prompt: str, system: str | None = None) -> str:
        kind = self.spec["kind"]
        call = self._anthropic if kind == "anthropic" else self._google if kind == "google" else self._openai_compatible
        # Hosted providers return 429/5xx when briefly overloaded; retry a few times
        # with backoff. Auth and not-found errors fail immediately.
        for attempt in range(RETRIES + 1):
            try:
                return await call(prompt, system)
            except httpx.HTTPStatusError as exc:
                if exc.response.status_code not in RETRYABLE or attempt == RETRIES:
                    raise
            except httpx.TransportError:
                if attempt == RETRIES:
                    raise
            await asyncio.sleep(BACKOFF_SECONDS * (2 ** attempt))
        raise RuntimeError("unreachable")

    async def chat_stream(self, prompt: str, system: str | None = None) -> AsyncIterator[str]:
        yield await self.chat(prompt, system)

    async def embed(self, text: str) -> list[float]:
        raise RuntimeError("Embeddings stay local through Ollama")

    async def health(self) -> bool:
        try:
            return bool((await self.chat("Reply with OK.", "Connectivity test.")).strip())
        except Exception:
            return False

    async def list_models(self) -> list[str]:
        """Model IDs from the provider's own model-list API."""
        kind = self.spec["kind"]
        base = self.spec["base_url"]
        if kind == "anthropic":
            r = await self._client.get(f"{base}/models", headers=self._anthropic_headers())
            r.raise_for_status()
            return sorted(m["id"] for m in r.json().get("data", []))
        if kind == "google":
            r = await self._client.get(f"{base}/models", headers={"x-goog-api-key": self._key})
            r.raise_for_status()
            return sorted(m["name"].removeprefix("models/") for m in r.json().get("models", [])
                          if "generateContent" in m.get("supportedGenerationMethods", []))
        r = await self._client.get(f"{base}/models", headers={"Authorization": f"Bearer {self._key}"})
        r.raise_for_status()
        body = r.json()
        items = body.get("data", body.get("models", [])) if isinstance(body, dict) else body
        return sorted(str(m.get("id") or m.get("name")) for m in items if isinstance(m, dict) and (m.get("id") or m.get("name")))

    def _anthropic_headers(self) -> dict:
        return {"x-api-key": self._key, "anthropic-version": "2023-06-01"}

    async def _openai_compatible(self, prompt: str, system: str | None) -> str:
        messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
        r = await self._client.post(
            f"{self.spec['base_url']}/chat/completions",
            headers={"Authorization": f"Bearer {self._key}"},
            json={"model": self.model, "messages": messages, "stream": False},
        )
        r.raise_for_status()
        return str(r.json()["choices"][0]["message"]["content"] or "")

    async def _anthropic(self, prompt: str, system: str | None) -> str:
        payload = {"model": self.model, "max_tokens": 2048, "messages": [{"role": "user", "content": prompt}]}
        if system:
            payload["system"] = system
        r = await self._client.post(f"{self.spec['base_url']}/messages", headers=self._anthropic_headers(), json=payload)
        r.raise_for_status()
        return "".join(str(i.get("text", "")) for i in r.json().get("content", []) if i.get("type") == "text")

    async def _google(self, prompt: str, system: str | None) -> str:
        payload: dict = {"contents": [{"role": "user", "parts": [{"text": prompt}]}]}
        if system:
            payload["systemInstruction"] = {"parts": [{"text": system}]}
        r = await self._client.post(
            f"{self.spec['base_url']}/models/{self.model}:generateContent",
            headers={"x-goog-api-key": self._key}, json=payload,
        )
        r.raise_for_status()
        candidates = r.json().get("candidates", [])
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        return "".join(str(p.get("text", "")) for p in parts)
