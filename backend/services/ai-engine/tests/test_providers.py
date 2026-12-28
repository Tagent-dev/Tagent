"""Provider routing tests. No network: every HTTP call goes to httpx.MockTransport."""

import asyncio
import json

import httpx
import pytest

from app import model_runtime, provider_router
from app.providers import CloudProvider, VLLMProvider
from app.providers.registry import DIRECT_PROVIDERS, PLATFORMS, source_of


def run(coro):
    return asyncio.run(coro)


@pytest.fixture(autouse=True)
def reset_runtime():
    before = model_runtime.get()
    yield
    model_runtime.replace(before, persist=False)


def mock_client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.mark.parametrize("pid", [p["id"] for p in DIRECT_PROVIDERS if p["kind"] == "openai"])
def test_openai_compatible_providers_send_bearer_and_parse(pid):
    seen = {}

    def handler(request: httpx.Request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    p = CloudProvider(pid, "m", "sk-test", client=mock_client(handler))
    assert run(p.chat("hi", "sys")) == "OK"
    assert seen["url"].endswith("/chat/completions")
    assert seen["auth"] == "Bearer sk-test"
    assert seen["body"]["messages"][0] == {"role": "system", "content": "sys"}


def test_anthropic_uses_messages_api():
    def handler(request):
        assert request.headers["x-api-key"] == "k" and str(request.url).endswith("/v1/messages")
        return httpx.Response(200, json={"content": [{"type": "text", "text": "OK"}]})

    assert run(CloudProvider("anthropic", "claude", "k", client=mock_client(handler)).chat("hi")) == "OK"


def test_google_uses_system_instruction():
    def handler(request):
        body = json.loads(request.content)
        assert body["systemInstruction"]["parts"][0]["text"] == "sys"
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "OK"}]}}]})

    assert run(CloudProvider("google", "gemini-2.0-flash", "k", client=mock_client(handler)).chat("hi", "sys")) == "OK"


def test_list_models_reads_provider_api():
    def handler(request):
        return httpx.Response(200, json={"data": [{"id": "b"}, {"id": "a"}]})

    assert run(CloudProvider("mistral", "m", "k", client=mock_client(handler)).list_models()) == ["a", "b"]


def test_vllm_requires_endpoint(monkeypatch):
    monkeypatch.delenv("VLLM_ENDPOINT", raising=False)
    with pytest.raises(RuntimeError):
        run(provider_router.build_provider("vllm", "m"))


def test_vllm_chat(monkeypatch):
    def handler(request):
        assert str(request.url) == "http://vllm:8000/v1/chat/completions"
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    assert run(VLLMProvider("m", "http://vllm:8000", client=mock_client(handler)).chat("hi")) == "OK"


def test_direct_provider_without_key_names_provider(monkeypatch):
    async def no_key(_):
        return None

    monkeypatch.setattr(provider_router.cloud_secrets, "get_key", no_key)
    with pytest.raises(RuntimeError, match="DeepSeek"):
        run(provider_router.build_provider("deepseek", "deepseek-chat"))


def test_bedrock_requires_connected_account(monkeypatch):
    async def none(_):
        return None

    monkeypatch.setattr(provider_router.cloud_secrets, "get_aws_account", none)
    with pytest.raises(RuntimeError, match="not connected"):
        run(provider_router.build_provider("bedrock", "amazon.nova-lite-v1:0", "prod"))
    with pytest.raises(RuntimeError, match="Choose"):
        run(provider_router.build_provider("bedrock", "amazon.nova-lite-v1:0", ""))


def test_unavailable_platforms_are_marked():
    assert PLATFORMS["bedrock"]["available"] is True
    assert PLATFORMS["azure-foundry"]["available"] is True
    assert PLATFORMS["vertex"]["available"] is True
    for pid in ("oci-genai", "watsonx", "alibaba-model-studio"):
        assert PLATFORMS[pid]["available"] is False


def test_source_classification():
    assert source_of("ollama") == "local" and source_of("vllm") == "local"
    assert source_of("openai") == "direct_api"
    assert source_of("bedrock") == "cloud_platform"
    assert source_of("azure-foundry") == "cloud_platform"


def test_router_never_falls_back(monkeypatch):
    model_runtime.replace({"chat_provider": "openai", "chat_model": "gpt-4o-mini", "embedding_model": "nomic-embed-text", "version": 1}, persist=False)

    async def no_key(_):
        return None

    monkeypatch.setattr(provider_router.cloud_secrets, "get_key", no_key)
    with pytest.raises(RuntimeError, match="OpenAI"):
        run(provider_router.provider.chat("hi"))
    assert "openai" in provider_router.provider.unavailable_message()


def test_switch_rejects_model_the_provider_no_longer_offers(monkeypatch):
    from fastapi import HTTPException

    from app.routers import models as models_router

    class Fake:
        async def list_models(self):
            return ["gemini-flash-latest", "gemini-2.5-flash"]

    async def fake_build(*_args, **_kwargs):
        return Fake()

    async def persist(_state):
        return True

    monkeypatch.setattr(models_router, "build_provider", fake_build)
    monkeypatch.setattr(models_router.model_settings_store, "persist", persist)
    with pytest.raises(HTTPException) as exc:
        run(models_router.switch_active_model(models_router.SwitchModelRequest(provider_id="google", model_id="gemini-2.0-flash")))
    assert exc.value.status_code == 409
    ok = run(models_router.switch_active_model(models_router.SwitchModelRequest(provider_id="google", model_id="gemini-flash-latest")))
    assert ok["status"] == "switched"


def test_retries_transient_503_then_succeeds(monkeypatch):
    from app.providers import cloud_provider
    monkeypatch.setattr(cloud_provider, "BACKOFF_SECONDS", 0)
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] < 3:
            return httpx.Response(503, json={"error": "overloaded"})
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    assert run(CloudProvider("openai", "m", "k", client=mock_client(handler)).chat("hi")) == "OK"
    assert calls["n"] == 3


def test_does_not_retry_auth_errors(monkeypatch):
    from app.providers import cloud_provider
    monkeypatch.setattr(cloud_provider, "BACKOFF_SECONDS", 0)
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        return httpx.Response(401, json={"error": "bad key"})

    with pytest.raises(httpx.HTTPStatusError):
        run(CloudProvider("openai", "m", "k", client=mock_client(handler)).chat("hi"))
    assert calls["n"] == 1


def test_provider_failure_returns_clean_502_naming_provider(monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import app

    model_runtime.replace({"chat_provider": "openai", "chat_model": "gpt-4o-mini", "embedding_model": "nomic-embed-text", "version": 1}, persist=False)

    class Failing:
        async def health(self):
            return True  # healthy at check time, then fails mid-request (the real-world case)

        async def chat(self, *_a, **_k):
            req = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")
            raise httpx.HTTPStatusError("x", request=req, response=httpx.Response(503, request=req, text="secret upstream body"))

    async def build(*_a, **_k):
        return Failing()

    monkeypatch.setattr(provider_router, "build_provider", build)

    async def no_cache(*_a, **_k):
        return None

    async def context():
        return "test cluster context"

    from app.routers import chat as chat_router
    monkeypatch.setattr(chat_router.redis_cache, "get_cached_context", no_cache)
    monkeypatch.setattr(chat_router.redis_cache, "set_cached_context", no_cache)
    monkeypatch.setattr(chat_router.redis_cache, "get_cached_chat", no_cache)
    monkeypatch.setattr(chat_router, "fetch_cluster_context", context)
    r = TestClient(app).post("/api/v1/ai/chat", json={"message": "hi"})
    assert r.status_code == 502
    body = r.json()
    assert "openai" in body["detail"] and "503" in body["detail"]
    assert "secret upstream body" not in r.text


# ===== Azure OpenAI =====

class _Tok:
    def __init__(self, token, exp):
        self.token, self.expires_on = token, exp


class _Cred:
    def __init__(self):
        self.calls = 0

    async def get_token(self, scope):
        assert scope in ("https://cognitiveservices.azure.com/.default", "https://management.azure.com/.default")
        self.calls += 1
        import time as _t
        return _Tok(f"entra-{self.calls}", _t.time() + 3600)


def test_azure_uses_entra_bearer_and_v1_api():
    from app.providers import AzureOpenAIProvider
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["api_key"] = request.headers.get("api-key")
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    cred = _Cred()
    p = AzureOpenAIProvider("https://tagent-aoai-x.openai.azure.com/openai/v1/", "gpt-4o-mini",
                            client=mock_client(handler), credential=cred)
    assert run(p.chat("hi")) == "OK" and run(p.chat("again")) == "OK"
    assert seen["url"] == "https://tagent-aoai-x.openai.azure.com/openai/v1/chat/completions"
    assert seen["auth"] == "Bearer entra-1"       # Entra token, reused until near expiry
    assert seen["api_key"] is None                 # never an API key
    assert seen["body"]["model"] == "gpt-4o-mini"  # deployment name
    assert cred.calls == 1


def test_azure_requires_connection(monkeypatch):
    async def none(_):
        return None

    monkeypatch.setattr(provider_router.cloud_secrets, "get_azure_account", none)
    with pytest.raises(RuntimeError, match="Choose"):
        run(provider_router.build_provider("azure-foundry", "gpt-4o-mini", ""))
    with pytest.raises(RuntimeError, match="not connected"):
        run(provider_router.build_provider("azure-foundry", "gpt-4o-mini", "prod"))


@pytest.mark.parametrize("endpoint,ok", [
    ("https://tagent-aoai-abc.openai.azure.com/openai/v1/", True),
    ("https://my-res.cognitiveservices.azure.com/openai/v1/", True),
    ("https://evil.example.com/openai/v1/", False),
    ("http://tagent-aoai-abc.openai.azure.com/openai/v1/", False),
    ("https://tagent-aoai-abc.openai.azure.com.evil.io/openai/v1/", False),
])
def test_azure_endpoint_validation_blocks_ssrf(endpoint, ok):
    from app import cloud_secrets
    assert (cloud_secrets.valid_azure("prod", endpoint, "gpt-4o-mini") is None) is ok


def test_azure_delete_refuses_secrets_tagent_did_not_create(monkeypatch):
    from types import SimpleNamespace

    from app import cloud_secrets
    deleted = []

    class Api:
        def __init__(self, labels):
            self.labels = labels

        def read_namespaced_secret(self, name, ns):
            return SimpleNamespace(metadata=SimpleNamespace(labels=self.labels))

        def delete_namespaced_secret(self, name, ns):
            deleted.append(name)

    monkeypatch.setattr(cloud_secrets, "_load_api", lambda: Api({"app": "someone-else"}))
    with pytest.raises(RuntimeError, match="Refusing"):
        run(cloud_secrets.delete_azure_account("prod"))
    assert deleted == []

    monkeypatch.setattr(cloud_secrets, "_load_api", lambda: Api({"tagent.ai/component": "cloud-account", "tagent.ai/cloud": "azure"}))
    assert run(cloud_secrets.delete_azure_account("prod")) is True
    assert deleted == ["tagent-cloud-azure-prod"]
    assert run(cloud_secrets.delete_azure_account("../kube-system")) is False


def test_azure_group_delete_only_when_tagged():
    from app import azure_arm
    calls = []

    def make(tag):
        def handler(request):
            calls.append((request.method, request.url.path))
            if request.method == "GET":
                return httpx.Response(200, json={"tags": {"managed-by": tag} if tag else {}})
            return httpx.Response(202)
        return handler

    sub = "00000000-1111-2222-3333-444444444444"
    ep = "https://tagent-aoai-abc.openai.azure.com/openai/v1/"
    assert run(azure_arm.delete_resource_group(sub, "rg-ai", ep, client=mock_client(make("tagent")), credential=_Cred())) == "deleting"
    assert calls[-1] == ("DELETE", f"/subscriptions/{sub}/resourceGroups/rg-ai")

    calls.clear()
    with pytest.raises(azure_arm.ArmError, match="not tagged"):
        run(azure_arm.delete_resource_group(sub, "rg-ai", ep, client=mock_client(make("someone")), credential=_Cred()))
    assert all(m != "DELETE" for m, _ in calls)

    with pytest.raises(azure_arm.ArmError, match="no subscription"):
        run(azure_arm.delete_resource_group("", "rg-ai", ep, client=mock_client(make("tagent")), credential=_Cred()))


# ===== Google Vertex AI =====

class _GCreds:
    def __init__(self):
        self.refreshes = 0
        self.token = None
        self.expiry = None

    def refresh(self, _request):
        import datetime as _dt
        self.refreshes += 1
        self.token = f"ya29.test-{self.refreshes}"
        self.expiry = _dt.datetime.now(_dt.UTC) + _dt.timedelta(hours=1)


def test_vertex_uses_google_bearer_and_openai_compatible_endpoint():
    from app.providers import VertexProvider
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    creds = _GCreds()
    p = VertexProvider("my-proj-123", "global", "gemini-x", client=mock_client(handler), credentials=creds)
    assert run(p.chat("hi")) == "OK" and run(p.chat("again")) == "OK"
    assert seen["url"] == "https://aiplatform.googleapis.com/v1/projects/my-proj-123/locations/global/endpoints/openapi/chat/completions"
    assert seen["auth"] == "Bearer ya29.test-1" and creds.refreshes == 1
    assert seen["body"]["model"] == "google/gemini-x"


def test_vertex_regional_host():
    from app.providers import VertexProvider
    p = VertexProvider("my-proj-123", "us-central1", "m", credentials=_GCreds())
    assert p.base.startswith("https://us-central1-aiplatform.googleapis.com/")


@pytest.mark.parametrize("project,location,ok", [
    ("my-proj-123", "global", True), ("my-proj-123", "us-central1", True),
    ("../etc", "global", False), ("my-proj-123", "evil.com/x", False), ("ab", "global", False),
])
def test_vertex_target_validation(project, location, ok):
    from app.providers.vertex_provider import valid_target
    assert (valid_target(project, location) is None) is ok


def test_vertex_requires_connection(monkeypatch):
    async def none(_):
        return None

    monkeypatch.setattr(provider_router.cloud_secrets, "get_gcp_account", none)
    with pytest.raises(RuntimeError, match="Choose"):
        run(provider_router.build_provider("vertex", "m", ""))
    with pytest.raises(RuntimeError, match="not connected"):
        run(provider_router.build_provider("vertex", "m", "prod"))
