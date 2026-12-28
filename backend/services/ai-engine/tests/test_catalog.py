import asyncio

import httpx
import pytest

from app import azure_arm
from app.providers.bedrock_provider import BedrockProvider

SUB = "9e678ea6-2b05-4aa6-9d08-949ba1ed5e23"
ENDPOINT = "https://acme-ai.openai.azure.com/openai/v1/"


class FakeCred:
    async def get_token(self, scope):
        class T:
            token = "t"
        return T()


MODELS = {"value": [
    {"name": "gpt-5.4-mini", "version": "2026-03-17", "format": "OpenAI", "lifecycleStatus": "GenerallyAvailable",
     "capabilities": {"chatCompletion": "true"}, "skus": [{"name": "GlobalStandard", "capacity": {"default": 50}}]},
    {"name": "gpt-4o-mini", "version": "2024-07-18", "format": "OpenAI", "lifecycleStatus": "Deprecating",
     "capabilities": {"chatCompletion": "true"}, "skus": [{"name": "GlobalStandard", "capacity": {"default": 50}}]},
    {"name": "text-embedding-3-small", "version": "1", "format": "OpenAI", "lifecycleStatus": "GenerallyAvailable",
     "capabilities": {"embeddings": "true"}, "skus": [{"name": "Standard"}]},
    {"name": "old-model", "version": "1", "format": "OpenAI", "lifecycleStatus": "Deprecated",
     "capabilities": {"chatCompletion": "true"}, "skus": [{"name": "Standard"}]},
]}
DEPLOYMENTS = {"value": [{"name": "chat", "properties": {"model": {"name": "gpt-5.4-mini", "version": "2026-03-17"}}}]}


def _client(calls):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path, request.content))
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json=MODELS)
        if request.url.path.endswith("/deployments") and request.method == "GET":
            return httpx.Response(200, json=DEPLOYMENTS)
        return httpx.Response(200, json={})
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_azure_catalog_lists_chat_models_with_state():
    calls = []
    items = asyncio.run(azure_arm.list_catalog(SUB, "rg", ENDPOINT, client=_client(calls), credential=FakeCred()))
    by = {m["id"]: m for m in items}
    assert set(by) == {"gpt-5.4-mini", "gpt-4o-mini"}  # no embeddings, no retired
    assert by["gpt-5.4-mini"]["state"] == "deployed" and by["gpt-5.4-mini"]["invoke_id"] == "chat"
    assert by["gpt-4o-mini"]["installable"] is False  # deprecating can't be deployed


def test_azure_install_creates_deployment_and_refuses_deprecating():
    calls = []
    name = asyncio.run(azure_arm.create_deployment(SUB, "rg", ENDPOINT, "gpt-5.4-mini", "2026-03-17", "second",
                                                   client=_client(calls), credential=FakeCred()))
    assert name == "second"
    assert any(m == "PUT" and p.endswith("/deployments/second") for m, p, _ in calls)
    with pytest.raises(azure_arm.ArmError):
        asyncio.run(azure_arm.create_deployment(SUB, "rg", ENDPOINT, "gpt-4o-mini", "2024-07-18",
                                                client=_client([]), credential=FakeCred()))


def test_azure_requires_recorded_resource_group():
    with pytest.raises(azure_arm.ArmError):
        asyncio.run(azure_arm.list_catalog("", "", ENDPOINT, client=_client([]), credential=FakeCred()))


def test_bedrock_catalog_maps_inference_profiles_and_hides_eol(monkeypatch):
    class Control:
        def list_foundation_models(self, **kw):
            return {"modelSummaries": [
                {"modelId": "amazon.nova-lite-v1:0", "modelName": "Nova Lite", "providerName": "Amazon",
                 "inferenceTypesSupported": ["ON_DEMAND"], "modelLifecycle": {"status": "ACTIVE"}},
                {"modelId": "anthropic.claude-x", "modelName": "Claude X", "providerName": "Anthropic",
                 "inferenceTypesSupported": ["INFERENCE_PROFILE"], "modelLifecycle": {"status": "ACTIVE"}},
                {"modelId": "old.model", "modelName": "Old", "providerName": "Old",
                 "inferenceTypesSupported": ["ON_DEMAND"], "modelLifecycle": {"status": "EOL"}},
            ]}

        def list_inference_profiles(self, **kw):
            return {"inferenceProfileSummaries": [{"inferenceProfileId": "us.anthropic.claude-x",
                                                   "models": [{"modelArn": "arn:aws:bedrock:us::foundation-model/anthropic.claude-x"}]}]}

    p = BedrockProvider("m", "arn:aws:iam::1:role/r", "x", "us-east-1")
    monkeypatch.setattr(p, "_clients", lambda: (None, Control()))
    by = {m["id"]: m for m in p._catalog()}
    assert "old.model" not in by
    assert by["amazon.nova-lite-v1:0"]["invoke_id"] == "amazon.nova-lite-v1:0"
    assert by["anthropic.claude-x"]["invoke_id"] == "us.anthropic.claude-x"


def test_azure_chat_retries_deployment_route_when_v1_lags():
    from app.providers.azure_provider import AzureOpenAIProvider
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("/openai/v1/chat/completions"):
            return httpx.Response(404, json={"error": {"code": "DeploymentNotFound"}})
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    class Cred:
        async def get_token(self, scope):
            class T:
                token, expires_on = "t", 9e12
            return T()

    p = AzureOpenAIProvider(ENDPOINT, "chat", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)), credential=Cred())
    assert asyncio.run(p.chat("hi")) == "OK"
    assert seen == ["/openai/v1/chat/completions", "/openai/deployments/chat/chat/completions"]


def test_azure_chat_does_not_retry_other_404s():
    from app.providers.azure_provider import AzureOpenAIProvider

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"error": {"code": "ResourceNotFound"}})

    class Cred:
        async def get_token(self, scope):
            class T:
                token, expires_on = "t", 9e12
            return T()

    p = AzureOpenAIProvider(ENDPOINT, "chat", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)), credential=Cred())
    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(p.chat("hi"))
