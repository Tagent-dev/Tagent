"""Google Vertex AI through Google identity. No API keys.

Credentials come from Application Default Credentials (google-auth):
  1. GKE Workload Identity Federation: the pod's Kubernetes ServiceAccount is
     granted roles/aiplatform.user on the project (production path)
  2. Workload Identity Federation from EKS/AKS/self-hosted Kubernetes via a
     credential config file (GOOGLE_APPLICATION_CREDENTIALS, no key inside)
  3. gcloud auth application-default login (local development only)
Tokens are short-lived OAuth access tokens; nothing long-lived is stored.

Uses Vertex AI's OpenAI-compatible Chat Completions endpoint, so the request
shape matches the other providers.
"""

from __future__ import annotations

import asyncio
import re
import time
from collections.abc import AsyncIterator

import httpx

from app.providers.base import LLMProvider

SCOPES = ["https://www.googleapis.com/auth/cloud-platform"]
PROJECT_RE = re.compile(r"^[a-z][a-z0-9-]{4,28}[a-z0-9]$")
LOCATION_RE = re.compile(r"^(global|[a-z]+-[a-z]+[0-9])$")


def valid_target(project: str, location: str) -> str | None:
    if not PROJECT_RE.match(project or ""):
        return "project must be a Google Cloud project ID (6-30 lowercase letters, digits, hyphens)"
    if not LOCATION_RE.match(location or ""):
        return "location must be 'global' or a region such as us-central1"
    return None


def _host(location: str) -> str:
    return "aiplatform.googleapis.com" if location == "global" else f"{location}-aiplatform.googleapis.com"


class VertexProvider(LLMProvider):
    def __init__(self, project: str, location: str, model: str, client: httpx.AsyncClient | None = None, credentials=None):
        err = valid_target(project, location)
        if err:
            raise ValueError(err)
        self.project, self.location = project, location
        self.model = model
        self.embedding_model = ""
        self._client = client or httpx.AsyncClient(timeout=120.0)
        self._credentials = credentials
        self._token, self._expires = "", 0.0

    def _refresh_sync(self) -> tuple[str, float]:
        import google.auth
        import google.auth.transport.requests

        creds = self._credentials
        if creds is None:
            creds, _ = google.auth.default(scopes=SCOPES)
            self._credentials = creds
        creds.refresh(google.auth.transport.requests.Request())
        exp = creds.expiry.timestamp() if getattr(creds, "expiry", None) else time.time() + 3000
        return creds.token, exp

    async def _bearer(self) -> str:
        if self._token and time.time() < self._expires - 120:
            return self._token
        self._token, self._expires = await asyncio.to_thread(self._refresh_sync)
        return self._token

    @property
    def base(self) -> str:
        return f"https://{_host(self.location)}/v1/projects/{self.project}/locations/{self.location}/endpoints/openapi"

    async def chat(self, prompt: str, system: str | None = None) -> str:
        messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
        # The OpenAI-compatible endpoint wants publisher-qualified IDs: google/gemini-2.5-flash
        model = self.model if "/" in self.model else f"google/{self.model}"
        r = await self._client.post(f"{self.base}/chat/completions",
                                    headers={"Authorization": f"Bearer {await self._bearer()}"},
                                    json={"model": model, "messages": messages})
        r.raise_for_status()
        return str(r.json()["choices"][0]["message"]["content"] or "")

    async def chat_stream(self, prompt: str, system: str | None = None) -> AsyncIterator[str]:
        yield await self.chat(prompt, system)

    async def embed(self, text: str) -> list[float]:
        raise RuntimeError("Embeddings stay local through Ollama")

    async def list_models(self) -> list[str]:
        # Vertex has no project-scoped "list available Gemini models" call that
        # covers every region; report the configured model.
        return [self.model]

    async def health(self) -> bool:
        try:
            return bool((await self.chat("Reply with OK.", "Connectivity test.")).strip())
        except Exception:
            return False
