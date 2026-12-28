"""vLLM provider: a self-hosted, OpenAI-compatible server in the cluster.

Used for GPU nodes (Helm `vllm.enabled`) and for Red Hat OpenShift AI / KServe
endpoints, which expose the same API. Traffic stays inside the cluster.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator

import httpx

from app.providers.base import LLMProvider


class VLLMProvider(LLMProvider):
    def __init__(self, model: str, endpoint: str | None = None, client: httpx.AsyncClient | None = None):
        self.endpoint = (endpoint or os.getenv("VLLM_ENDPOINT", "")).rstrip("/")
        self.model = model
        self.embedding_model = ""
        self._client = client or httpx.AsyncClient(timeout=180.0)

    @staticmethod
    def configured() -> bool:
        return bool(os.getenv("VLLM_ENDPOINT", "").strip())

    async def chat(self, prompt: str, system: str | None = None) -> str:
        if not self.endpoint:
            raise RuntimeError("vLLM is not deployed (set vllm.enabled in Helm values)")
        messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
        r = await self._client.post(f"{self.endpoint}/v1/chat/completions", json={"model": self.model, "messages": messages})
        r.raise_for_status()
        return str(r.json()["choices"][0]["message"]["content"] or "")

    async def chat_stream(self, prompt: str, system: str | None = None) -> AsyncIterator[str]:
        yield await self.chat(prompt, system)

    async def embed(self, text: str) -> list[float]:
        raise RuntimeError("Embeddings stay local through Ollama")

    async def list_models(self) -> list[str]:
        r = await self._client.get(f"{self.endpoint}/v1/models", timeout=5.0)
        r.raise_for_status()
        return [m["id"] for m in r.json().get("data", [])]

    async def health(self) -> bool:
        if not self.endpoint:
            return False
        try:
            return bool(await self.list_models())
        except Exception:
            return False
