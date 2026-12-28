import asyncio

import httpx
import pytest
from fastapi import HTTPException

from app import model_runtime
from app.routers import models


@pytest.fixture(autouse=True)
def reset_runtime():
    before = model_runtime.get()
    yield
    model_runtime.replace(before, persist=False)


def run(coro):
    return asyncio.run(coro)


def test_switch_requires_exact_installed_model(monkeypatch):
    async def installed():
        return [{"name": "llama3.2:1b"}]

    async def persist(state):
        return True

    monkeypatch.setattr(models, "_installed", installed)
    monkeypatch.setattr(models.model_settings_store, "persist", persist)

    response = run(models.switch_active_model(models.SwitchModelRequest(model_id="llama3.2:1b", model_type="chat")))
    assert response["status"] == "switched"
    assert model_runtime.chat_model() == "llama3.2:1b"

    with pytest.raises(HTTPException) as exc:
        run(models.switch_active_model(models.SwitchModelRequest(model_id="llama3.2", model_type="chat")))
    assert exc.value.status_code == 409


def test_active_model_cannot_be_deleted():
    model_runtime.replace({"chat_provider": "ollama", "chat_model": "llama3.2:1b", "embedding_model": "nomic-embed-text", "version": 1}, persist=False)
    with pytest.raises(HTTPException) as exc:
        run(models.delete_model(models.DeleteModelRequest(model_id="llama3.2:1b")))
    assert exc.value.status_code == 409


def test_runtime_reports_loaded_models(monkeypatch):
    async def ollama_get(path, timeout=10.0):  # noqa: ASYNC109 - mirrors the real signature
        assert path == "/api/ps"
        return {"models": [{"name": "llama3.2:1b", "size": 123, "expires_at": "soon"}]}

    monkeypatch.setattr(models, "_ollama_get", ollama_get)
    response = run(models.get_runtime())
    assert response["available"] is True
    assert response["loaded_models"][0]["id"] == "llama3.2:1b"


def test_chat_model_test_sanitizes_provider_error(monkeypatch):
    async def fail(self, prompt, system=None):
        request = httpx.Request("POST", "http://ollama/api/generate")
        response = httpx.Response(500, request=request, text="secret upstream detail")
        raise httpx.HTTPStatusError("secret upstream detail", request=request, response=response)

    monkeypatch.setattr(models.OllamaProvider, "chat", fail)
    with pytest.raises(HTTPException) as exc:
        run(models.test_model(models.TestModelRequest(model_type="chat", provider_id="ollama", model_id="llama3.2:1b")))
    assert exc.value.status_code == 502
    assert "secret" not in str(exc.value.detail)
