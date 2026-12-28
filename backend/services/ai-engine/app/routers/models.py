"""Model management: local (Ollama, vLLM), direct API keys and cloud platforms.

The user decides which AI runs. Ollama is the default. Every credential lives in
a Kubernetes Secret and is never returned by these endpoints.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import time

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import cloud_secrets, model_runtime, model_settings_store
from app.provider_router import build_provider
from app.providers import OllamaProvider, VLLMProvider
from app.providers.registry import CLOUD_PLATFORMS, DIRECT, DIRECT_PROVIDERS, PLATFORMS, source_of

router = APIRouter()
OLLAMA_ENDPOINT = os.getenv("OLLAMA_ENDPOINT", "http://localhost:11434").rstrip("/")
MODEL_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$")

LOCAL_MODELS_CATALOG = [
    {"id": "llama3.2:1b", "name": "Llama 3.2 1B", "size": "1.3GB", "category": "small", "description": "Lightweight default for chat and incident summaries", "provider": "ollama", "default": True},
    {"id": "llama3.2:3b", "name": "Llama 3.2 3B", "size": "2.0GB", "category": "small", "description": "Compact model with stronger reasoning", "provider": "ollama"},
    {"id": "phi3:mini", "name": "Phi-3 Mini", "size": "2.3GB", "category": "small", "description": "Compact reasoning model", "provider": "ollama"},
    {"id": "gemma2:2b", "name": "Gemma 2 2B", "size": "1.6GB", "category": "small", "description": "Efficient small general model", "provider": "ollama"},
    {"id": "qwen2.5:3b", "name": "Qwen 2.5 3B", "size": "1.9GB", "category": "small", "description": "Small multilingual model", "provider": "ollama"},
    {"id": "llama3.1:8b", "name": "Llama 3.1 8B", "size": "4.7GB", "category": "medium", "description": "Balanced general-purpose model", "provider": "ollama"},
    {"id": "mistral:7b", "name": "Mistral 7B", "size": "4.1GB", "category": "medium", "description": "General reasoning and code model", "provider": "ollama"},
    {"id": "gemma2:9b", "name": "Gemma 2 9B", "size": "5.4GB", "category": "medium", "description": "Mid-size analysis model", "provider": "ollama"},
    {"id": "qwen2.5:7b", "name": "Qwen 2.5 7B", "size": "4.4GB", "category": "medium", "description": "Multilingual and coding model", "provider": "ollama"},
    {"id": "deepseek-coder:6.7b", "name": "DeepSeek Coder 6.7B", "size": "3.8GB", "category": "medium", "description": "Code-focused model", "provider": "ollama"},
    {"id": "phi3:medium", "name": "Phi-3 Medium", "size": "7.9GB", "category": "medium", "description": "Larger reasoning model", "provider": "ollama"},
    {"id": "llama3.1:70b", "name": "Llama 3.1 70B", "size": "40GB", "category": "large", "description": "Large general-purpose model (GPU recommended)", "provider": "ollama"},
    {"id": "qwen2.5:72b", "name": "Qwen 2.5 72B", "size": "41GB", "category": "large", "description": "Large multilingual model (GPU recommended)", "provider": "ollama"},
    {"id": "deepseek-coder:33b", "name": "DeepSeek Coder 33B", "size": "19GB", "category": "large", "description": "Large code-focused model", "provider": "ollama"},
    {"id": "mixtral:8x7b", "name": "Mixtral 8x7B", "size": "26GB", "category": "large", "description": "Mixture-of-experts model", "provider": "ollama"},
    {"id": "codellama:70b", "name": "Code Llama 70B", "size": "38GB", "category": "large", "description": "Large code model", "provider": "ollama"},
    {"id": "nomic-embed-text", "name": "Nomic Embed Text", "size": "274MB", "category": "embedding", "description": "Default local embedding model", "provider": "ollama", "default": True},
    {"id": "mxbai-embed-large", "name": "MXBai Embed Large", "size": "670MB", "category": "embedding", "description": "Higher-quality local embeddings", "provider": "ollama"},
    {"id": "all-minilm", "name": "All-MiniLM", "size": "45MB", "category": "embedding", "description": "Small local embedding model", "provider": "ollama"},
]

# Public view of direct providers (no internal fields, never keys).
CLOUD_PROVIDERS = [{k: v for k, v in p.items() if k not in ("kind", "base_url")} for p in DIRECT_PROVIDERS]
_pull_tasks: dict[str, dict] = {}


class PullModelRequest(BaseModel):
    model_id: str = Field(min_length=1, max_length=200)


class SwitchModelRequest(BaseModel):
    model_id: str = Field(min_length=1, max_length=200)
    model_type: str = "chat"
    provider_id: str = "ollama"
    account: str = Field(default="", max_length=32)


class CloudKeyRequest(BaseModel):
    provider_id: str
    api_key: str = Field(min_length=1, max_length=4096)


class DeleteModelRequest(BaseModel):
    model_id: str = Field(min_length=1, max_length=200)


class TestModelRequest(BaseModel):
    model_type: str = "chat"
    provider_id: str | None = None
    model_id: str | None = None
    account: str = Field(default="", max_length=32)


def _model_id(value: str) -> str:
    value = value.strip()
    if not MODEL_ID.fullmatch(value):
        raise HTTPException(status_code=400, detail="Invalid model identifier")
    return value


async def _ollama_get(path: str, timeout: float = 10.0) -> dict:  # noqa: ASYNC109 - passed to httpx, not asyncio
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.get(f"{OLLAMA_ENDPOINT}{path}")
        response.raise_for_status()
        return response.json()


async def _installed() -> list[dict]:
    return (await _ollama_get("/api/tags")).get("models", [])


def _exact_ids(models: list[dict]) -> set[str]:
    return {str(item.get("name", "")) for item in models if item.get("name")}


def _is_embedding(model_id: str) -> bool:
    item = next((item for item in LOCAL_MODELS_CATALOG if item["id"] == model_id), None)
    return bool(item and item["category"] == "embedding")


def _safe_error(exc: Exception) -> str:
    if isinstance(exc, httpx.HTTPStatusError):
        code = exc.response.status_code
        hints = {401: "credential rejected", 403: "identity lacks access (Azure: role assignments can take a few minutes)",
                 404: "model not found for this key", 429: "rate limit or quota reached",
                 503: "provider is overloaded, try again or pick another model"}
        return f"Provider returned HTTP {code}" + (f" ({hints[code]})" if code in hints else "")
    if isinstance(exc, httpx.TimeoutException):
        return "Provider request timed out"
    name = type(exc).__name__
    if name in ("ClientError", "NoCredentialsError", "AccessDeniedException"):
        return "Cloud provider rejected the request (check model access and the IAM role)"
    if name in ("ClientAuthenticationError", "CredentialUnavailableError"):
        return "No Microsoft Entra identity available (configure AKS workload identity, or az login for local testing)"
    return "Provider request failed"


async def _persist_or_rollback(before: dict, after: dict) -> dict:
    if await model_settings_store.persist(after):
        return after
    model_runtime.replace(before, persist=False)
    raise HTTPException(status_code=503, detail="Model selection could not be persisted")


async def _pull_model_background(model_id: str) -> None:
    _pull_tasks[model_id] = {"status": "pulling", "progress": 0, "error": None, "runtime_state": "process_local"}
    try:
        async with httpx.AsyncClient(timeout=3600.0) as client, \
                client.stream("POST", f"{OLLAMA_ENDPOINT}/api/pull", json={"name": model_id, "stream": True}) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line:
                        continue
                    try:
                        chunk = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    total, completed = chunk.get("total", 0), chunk.get("completed", 0)
                    if total:
                        _pull_tasks[model_id]["progress"] = min(100, int(completed * 100 / total))
                    if chunk.get("status") == "success":
                        break
        _pull_tasks[model_id] = {"status": "ready", "progress": 100, "error": None, "runtime_state": "process_local"}
    except Exception as exc:
        _pull_tasks[model_id] = {"status": "error", "progress": 0, "error": _safe_error(exc), "runtime_state": "process_local"}


@router.get("/catalog")
async def get_model_catalog():
    return {"local_models": LOCAL_MODELS_CATALOG, "cloud_providers": CLOUD_PROVIDERS}


@router.get("/installed")
async def get_installed_models():
    try:
        installed = []
        for item in await _installed():
            model_id = str(item.get("name", ""))
            installed.append({
                "id": model_id,
                "size": item.get("size", 0),
                "size_human": _format_bytes(item.get("size", 0)),
                "modified_at": item.get("modified_at", ""),
                "family": item.get("details", {}).get("family", ""),
                "parameter_size": item.get("details", {}).get("parameter_size", ""),
                "quantization": item.get("details", {}).get("quantization_level", ""),
                "model_type": "embedding" if _is_embedding(model_id) else "chat",
            })
        return {"models": installed, "total": len(installed)}
    except Exception as exc:
        raise HTTPException(status_code=503, detail=_safe_error(exc)) from exc


@router.get("/active")
async def get_active_model():
    state = model_runtime.get()
    return {**state, "source": source_of(state["chat_provider"]), "persistence": model_settings_store.status()}


@router.get("/runtime")
async def get_runtime():
    try:
        loaded = (await _ollama_get("/api/ps", timeout=5.0)).get("models", [])
        return {
            "available": True,
            "provider": model_runtime.chat_provider(),
            "loaded_models": [{"id": item.get("name", ""), "size": item.get("size", 0), "expires_at": item.get("expires_at", "")} for item in loaded],
            "pull_state": "process_local",
        }
    except Exception as exc:
        return {"available": False, "provider": model_runtime.chat_provider(), "loaded_models": [], "pull_state": "process_local", "error": _safe_error(exc)}


@router.post("/pull")
async def pull_model(request: PullModelRequest):
    model_id = _model_id(request.model_id)
    existing = _pull_tasks.get(model_id)
    if existing and existing["status"] == "pulling":
        return {"status": "already_pulling", "model_id": model_id, "progress": existing["progress"], "runtime_state": "process_local"}
    asyncio.create_task(_pull_model_background(model_id))
    return {"status": "pulling", "model_id": model_id, "runtime_state": "process_local"}


@router.get("/pull/status/{model_id:path}")
async def get_pull_status(model_id: str):
    model_id = _model_id(model_id)
    if model_id in _pull_tasks:
        return {"model_id": model_id, **_pull_tasks[model_id]}
    try:
        if model_id in _exact_ids(await _installed()):
            return {"model_id": model_id, "status": "ready", "progress": 100, "error": None, "runtime_state": "process_local"}
    except Exception:
        pass
    return {"model_id": model_id, "status": "unknown", "progress": 0, "error": None, "runtime_state": "process_local"}


@router.post("/switch")
async def switch_active_model(request: SwitchModelRequest):
    model_id = _model_id(request.model_id)
    if request.model_type not in {"chat", "embedding"}:
        raise HTTPException(status_code=400, detail="model_type must be chat or embedding")
    provider_id = request.provider_id.strip()
    if request.model_type == "embedding" and provider_id != "ollama":
        raise HTTPException(status_code=400, detail="Embeddings remain local through Ollama")
    if provider_id == "ollama":
        try:
            if model_id not in _exact_ids(await _installed()):
                raise HTTPException(status_code=409, detail="Install this exact model before activating it")
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=503, detail=_safe_error(exc)) from exc
        if request.model_type == "embedding" and not _is_embedding(model_id):
            raise HTTPException(status_code=400, detail="Choose an embedding model for embeddings")
        if request.model_type == "chat" and _is_embedding(model_id):
            raise HTTPException(status_code=400, detail="Choose a chat model for chat inference")
    else:
        if provider_id in PLATFORMS and not PLATFORMS[provider_id]["available"]:
            raise HTTPException(status_code=501, detail=f"{PLATFORMS[provider_id]['name']} is not available yet")
        if provider_id not in DIRECT and provider_id not in PLATFORMS and provider_id != "vllm":
            raise HTTPException(status_code=400, detail="Unknown provider")
        try:
            candidate = await build_provider(provider_id, model_id, request.account)
        except RuntimeError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        # Refuse a model the provider no longer offers (pinned names get retired),
        # so AI features don't break after activation. Skipped if the list call fails.
        lister = getattr(candidate, "list_models", None)
        if lister is not None:
            try:
                offered = await lister()
            except Exception:
                offered = []
            if offered and model_id not in offered:
                raise HTTPException(status_code=409, detail=f"{model_id} is not offered by {provider_id}. Load models and choose one from the list.")
    before = model_runtime.get()
    if request.model_type == "embedding":
        after = model_runtime.set_embedding(model_id)
    else:
        after = model_runtime.set_chat(provider_id, model_id, request.account if provider_id in PLATFORMS else "")
    await _persist_or_rollback(before, after)
    return {"status": "switched", "model_type": request.model_type, "provider_id": provider_id,
            "model_id": model_id, "source": source_of(provider_id)}


@router.delete("/delete")
async def delete_model(request: DeleteModelRequest):
    model_id = _model_id(request.model_id)
    active = model_runtime.get()
    if model_id in {active["chat_model"], active["embedding_model"]} and (active["chat_provider"] == "ollama" or model_id == active["embedding_model"]):
        raise HTTPException(status_code=409, detail="Active models cannot be deleted")
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.request("DELETE", f"{OLLAMA_ENDPOINT}/api/delete", json={"name": model_id})
            response.raise_for_status()
        _pull_tasks.pop(model_id, None)
        return {"status": "deleted", "model_id": model_id}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=_safe_error(exc)) from exc


@router.post("/test")
async def test_model(request: TestModelRequest):
    started = time.perf_counter()
    provider_id = request.provider_id or model_runtime.chat_provider()
    model_id = request.model_id or (model_runtime.embedding_model() if request.model_type == "embedding" else model_runtime.chat_model())
    try:
        if request.model_type == "embedding":
            if provider_id != "ollama":
                raise HTTPException(status_code=400, detail="Embeddings remain local through Ollama")
            vector = await OllamaProvider(embedding_model=model_id).embed("Tagent model health check")
            if not vector:
                raise RuntimeError("Empty embedding")
            output = {"dimensions": len(vector)}
        elif request.model_type == "chat":
            account = request.account or (model_runtime.cloud_account() if provider_id == model_runtime.chat_provider() else "")
            try:
                chat_provider = await build_provider(provider_id, model_id, account)
            except RuntimeError as exc:
                raise HTTPException(status_code=409, detail=str(exc)) from exc
            text = await chat_provider.chat("Reply with OK.", "This is a model connectivity test.")
            output = {"response_received": bool(text.strip())}
        else:
            raise HTTPException(status_code=400, detail="model_type must be chat or embedding")
        return {"status": "passed", "provider_id": provider_id, "model_id": model_id, "model_type": request.model_type,
                "latency_ms": round((time.perf_counter() - started) * 1000), **output}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=_safe_error(exc)) from exc


# ===== Provider choice: local, direct API, cloud platform =====

@router.get("/providers")
async def list_providers():
    """Every AI source the user can choose, with honest availability."""
    storage = cloud_secrets.availability()
    active = model_runtime.get()
    direct = []
    for p in DIRECT_PROVIDERS:
        has_key = False
        if storage["available"]:
            try:
                has_key = await cloud_secrets.has_key(p["id"])
            except RuntimeError:
                storage["available"] = False
        direct.append({"id": p["id"], "name": p["name"], "default_model": p["default_model"], "models": p["models"],
                       "console": p["console"], "has_key": has_key, "active": active["chat_provider"] == p["id"]})
    aws_accounts: list[str] = []
    if storage["available"]:
        try:
            aws_accounts = await cloud_secrets.list_aws_accounts()
        except RuntimeError:
            aws_accounts = []
    azure: list[dict] = []
    if storage["available"]:
        try:
            azure = await cloud_secrets.list_azure_accounts()
        except RuntimeError:
            azure = []
    gcp: list[dict] = []
    if storage["available"]:
        try:
            gcp = await cloud_secrets.list_gcp_accounts()
        except RuntimeError:
            gcp = []
    accounts_by_cloud = {"aws": aws_accounts, "azure": [a["name"] for a in azure], "gcp": [a["name"] for a in gcp]}
    platforms = [{"id": p["id"], "name": p["name"], "cloud": p["cloud"], "available": p["available"],
                  "default_model": p.get("default_model", ""), "models": p["models"],
                  "accounts": accounts_by_cloud.get(p["cloud"], []),
                  "active": active["chat_provider"] == p["id"]} for p in CLOUD_PLATFORMS]
    # Azure: the model is the deployment of each connection.
    for p in platforms:
        if p["id"] == "azure-foundry" and azure:
            p["models"] = sorted({a["deployment"] for a in azure})
            p["default_model"] = azure[0]["deployment"]
        if p["id"] == "vertex" and gcp:
            p["models"] = sorted({m for a in gcp for m in a["models"]})
            p["default_model"] = gcp[0]["model"]
    local = [{"id": "ollama", "name": "Ollama", "available": True, "active": active["chat_provider"] == "ollama"},
             {"id": "vllm", "name": "vLLM (GPU)", "available": VLLMProvider.configured(), "active": active["chat_provider"] == "vllm"}]
    return {"active": {**active, "source": source_of(active["chat_provider"])},
            "local": local, "direct": direct, "platforms": platforms, "storage": storage}


@router.get("/providers/{provider_id}/models")
async def provider_models(provider_id: str, account: str = ""):
    """Live model list from the provider's own API (requires a stored key or connected account)."""
    if provider_id == "ollama":
        try:
            return {"provider_id": provider_id, "models": sorted(_exact_ids(await _installed())), "source": "ollama"}
        except Exception as exc:
            raise HTTPException(status_code=503, detail=_safe_error(exc)) from exc
    if provider_id in PLATFORMS and not PLATFORMS[provider_id]["available"]:
        raise HTTPException(status_code=501, detail=f"{PLATFORMS[provider_id]['name']} is not available yet")
    if provider_id not in DIRECT and provider_id not in PLATFORMS and provider_id != "vllm":
        raise HTTPException(status_code=404, detail="Unknown provider")
    default = (PLATFORMS.get(provider_id) or DIRECT.get(provider_id) or {}).get("default_model") or "probe"
    try:
        p = await build_provider(provider_id, default, account)
        models = await p.list_models()  # type: ignore[attr-defined]
        return {"provider_id": provider_id, "models": models, "source": "provider_api"}
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=_safe_error(exc)) from exc


# ===== Direct API keys (stored in Kubernetes Secrets) =====

@router.post("/cloud/key")
async def store_cloud_key(request: CloudKeyRequest):
    if request.provider_id not in DIRECT:
        raise HTTPException(status_code=404, detail="Unknown provider")
    try:
        await cloud_secrets.store_key(request.provider_id, request.api_key.strip())
        return {"status": "stored", "provider": request.provider_id}
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/cloud/keys")
async def list_cloud_keys():
    availability = cloud_secrets.availability()
    providers = []
    for item in CLOUD_PROVIDERS:
        has_key = False
        if availability["available"]:
            try:
                has_key = await cloud_secrets.has_key(item["id"])
            except RuntimeError:
                availability["available"] = False
        providers.append({**item, "has_key": has_key, "active": model_runtime.chat_provider() == item["id"], "inference_supported": True})
    return {"providers": providers, "storage": availability}


@router.delete("/cloud/key/{provider_id}")
async def delete_cloud_key(provider_id: str):
    if provider_id not in DIRECT:
        raise HTTPException(status_code=404, detail="Unknown provider")
    if model_runtime.chat_provider() == provider_id:
        raise HTTPException(status_code=409, detail="Switch to a local model before removing the active provider key")
    try:
        deleted = await cloud_secrets.delete_key(provider_id)
        return {"status": "deleted" if deleted else "not_found", "provider": provider_id}
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _format_bytes(size_bytes: int) -> str:
    if not size_bytes:
        return "0B"
    units = ["B", "KB", "MB", "GB", "TB"]
    size = float(size_bytes)
    index = 0
    while size >= 1024 and index < len(units) - 1:
        size /= 1024
        index += 1
    return f"{size:.1f}{units[index]}"


# ===== Azure OpenAI connections (no keys: Microsoft Entra identity) =====

class AzureConnectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=32)
    endpoint: str = Field(min_length=1, max_length=200)
    deployment: str = Field(min_length=1, max_length=64)
    resource_group: str = Field(default="", max_length=90)
    subscription: str = Field(default="", max_length=64)


@router.get("/azure/connections")
async def list_azure_connections():
    try:
        return {"connections": await cloud_secrets.list_azure_accounts()}
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/azure/connections")
async def connect_azure(request: AzureConnectRequest):
    """Save an Azure OpenAI resource after proving Tagent's identity can call it."""
    endpoint = request.endpoint.strip()
    if not endpoint.endswith("/"):
        endpoint += "/"
    err = cloud_secrets.valid_azure(request.name, endpoint, request.deployment)
    if err:
        raise HTTPException(status_code=400, detail=err)
    from app.providers import AzureOpenAIProvider
    started = time.perf_counter()
    try:
        text = await AzureOpenAIProvider(endpoint, request.deployment).chat("Reply with OK.", "Connectivity test.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Tagent could not call this Azure OpenAI deployment: " + _safe_error(exc)) from exc
    try:
        await cloud_secrets.save_azure_account(request.name, endpoint, request.deployment, request.resource_group, request.subscription)
    except RuntimeError as exc:
        raise HTTPException(status_code=409 if "exists" in str(exc) else 503, detail=str(exc)) from exc
    return {"status": "connected", "name": request.name, "deployment": request.deployment,
            "verified": bool(text.strip()), "latency_ms": round((time.perf_counter() - started) * 1000)}


@router.delete("/azure/connections/{name}")
async def disconnect_azure(name: str, delete_resources: bool = False):
    """Disconnect. With delete_resources=true, also delete the Azure resource group
    Tagent's template created (end-to-end removal)."""
    if model_runtime.chat_provider() == "azure-foundry" and model_runtime.cloud_account() == name:
        raise HTTPException(status_code=409, detail="Switch to another provider before disconnecting the active Azure resource")
    azure_status = "kept"
    if delete_resources:
        from app import azure_arm
        try:
            acct = await cloud_secrets.get_azure_account(name)
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        if not acct:
            raise HTTPException(status_code=404, detail="Azure connection not found")
        try:
            azure_status = await azure_arm.delete_resource_group(acct["subscription"], acct["resource_group"], acct["endpoint"])
        except azure_arm.ArmError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=502, detail="Azure Resource Manager: " + _safe_error(exc)) from exc
    try:
        deleted = await cloud_secrets.delete_azure_account(name)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "deleted" if deleted else "not_found", "name": name, "azure_resources": azure_status}


# ===== Google Vertex AI connections (no keys: Google identity) =====

class GcpConnectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=32)
    project: str = Field(min_length=6, max_length=30)
    location: str = Field(default="global", max_length=32)
    model: str = Field(min_length=1, max_length=100)


@router.get("/gcp/connections")
async def list_gcp_connections():
    try:
        return {"connections": await cloud_secrets.list_gcp_accounts()}
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.post("/gcp/connections")
async def connect_gcp(request: GcpConnectRequest):
    """Save a Vertex AI project after proving Tagent's identity can call the model."""
    from app.providers.vertex_provider import VertexProvider, valid_target
    if not cloud_secrets._NAME.match(request.name):
        raise HTTPException(status_code=400, detail="name must be 1-32 lowercase letters, digits or hyphens")
    err = valid_target(request.project, request.location)
    if err:
        raise HTTPException(status_code=400, detail=err)
    if not MODEL_ID.fullmatch(request.model):
        raise HTTPException(status_code=400, detail="Invalid model identifier")
    started = time.perf_counter()
    try:
        text = await VertexProvider(request.project, request.location, request.model).chat("Reply with OK.", "Connectivity test.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Tagent could not call this Vertex AI model: " + _safe_error(exc)) from exc
    try:
        await cloud_secrets.save_gcp_account(request.name, request.project, request.location, request.model)
    except RuntimeError as exc:
        raise HTTPException(status_code=409 if "exists" in str(exc) else 503, detail=str(exc)) from exc
    return {"status": "connected", "name": request.name, "model": request.model,
            "verified": bool(text.strip()), "latency_ms": round((time.perf_counter() - started) * 1000)}


@router.delete("/gcp/connections/{name}")
async def disconnect_gcp(name: str):
    if model_runtime.chat_provider() == "vertex" and model_runtime.cloud_account() == name:
        raise HTTPException(status_code=409, detail="Switch to another provider before disconnecting the active Google Cloud project")
    try:
        deleted = await cloud_secrets.delete_gcp_account(name)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "deleted" if deleted else "not_found", "name": name}


# ===== Live model catalog: see what each cloud offers, then install / enable =====

class AzureDeployRequest(BaseModel):
    model: str = Field(min_length=1, max_length=100)
    version: str = Field(min_length=1, max_length=40)
    deployment_name: str = Field(default="", max_length=64)


class GcpModelRequest(BaseModel):
    model: str = Field(min_length=1, max_length=100)


async def _vertex_catalog(acct: dict) -> list[dict]:
    """Gemini models from the Vertex Model Garden publisher list (live)."""
    from app.providers.vertex_provider import VertexProvider, _host
    probe = VertexProvider(acct["project"], acct["location"], "probe")
    headers = {"Authorization": f"Bearer {await probe._bearer()}"}
    enabled = set(acct.get("models", []))
    out, token = [], ""
    async with httpx.AsyncClient(timeout=30.0) as http:
        for _ in range(5):
            params = {"pageSize": "100", "listAllVersions": "false"}
            if token:
                params["pageToken"] = token
            r = await http.get(f"https://{_host('global')}/v1beta1/publishers/google/models", params=params, headers=headers)
            r.raise_for_status()
            body = r.json()
            for m in body.get("publisherModels", []):
                mid = str(m.get("name", "")).split("/")[-1]
                if not mid.startswith("gemini"):
                    continue
                out.append({"id": mid, "name": mid, "version": m.get("versionId", ""), "publisher": "Google",
                            "lifecycle": m.get("launchStage", "") or "GenerallyAvailable",
                            "state": "enabled" if mid in enabled else "available", "invoke_id": mid,
                            "installable": mid not in enabled, "notes": ""})
            token = body.get("nextPageToken", "")
            if not token:
                break
    return sorted(out, key=lambda x: x["name"])


@router.get("/providers/{provider_id}/catalog")
async def provider_catalog(provider_id: str, account: str = ""):
    """Models the cloud offers right now, with state: available, enabled or deployed."""
    if provider_id not in {"bedrock", "azure-foundry", "vertex"}:
        raise HTTPException(status_code=404, detail="This provider has no cloud catalog; use the model list")
    if not account:
        raise HTTPException(status_code=400, detail="Choose a connected account")
    try:
        if provider_id == "bedrock":
            p = await build_provider("bedrock", "probe", account)
            models = await p.catalog()  # type: ignore[attr-defined]
        elif provider_id == "azure-foundry":
            from app import azure_arm
            acct = await cloud_secrets.get_azure_account(account)
            if not acct:
                raise HTTPException(status_code=404, detail="Azure connection not found")
            models = await azure_arm.list_catalog(acct["subscription"], acct["resource_group"], acct["endpoint"])
        else:
            acct = await cloud_secrets.get_gcp_account(account)
            if not acct:
                raise HTTPException(status_code=404, detail="Google Cloud connection not found")
            models = await _vertex_catalog(acct)
        return {"provider_id": provider_id, "account": account, "models": models}
    except HTTPException:
        raise
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        if type(exc).__name__ == "ArmError":
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        raise HTTPException(status_code=502, detail="Could not read the model catalog: " + _safe_error(exc)) from exc


@router.post("/azure/connections/{name}/deployments")
async def azure_install_model(name: str, request: AzureDeployRequest):
    from app import azure_arm
    acct = await cloud_secrets.get_azure_account(name)
    if not acct:
        raise HTTPException(status_code=404, detail="Azure connection not found")
    try:
        deployment = await azure_arm.create_deployment(acct["subscription"], acct["resource_group"], acct["endpoint"],
                                                       request.model, request.version, request.deployment_name.strip())
    except azure_arm.ArmError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Azure Resource Manager: " + _safe_error(exc)) from exc
    return {"status": "deploying", "deployment": deployment, "note": "Azure finishes provisioning in about a minute. Use Test to confirm."}


@router.delete("/azure/connections/{name}/deployments/{deployment}")
async def azure_remove_model(name: str, deployment: str):
    from app import azure_arm
    acct = await cloud_secrets.get_azure_account(name)
    if not acct:
        raise HTTPException(status_code=404, detail="Azure connection not found")
    if model_runtime.chat_provider() == "azure-foundry" and model_runtime.cloud_account() == name and model_runtime.chat_model() == deployment:
        raise HTTPException(status_code=409, detail="This model is in use. Switch to another model first")
    try:
        status = await azure_arm.delete_deployment(acct["subscription"], acct["resource_group"], acct["endpoint"], deployment)
    except azure_arm.ArmError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Azure Resource Manager: " + _safe_error(exc)) from exc
    return {"status": status, "deployment": deployment}


@router.post("/gcp/connections/{name}/models")
async def gcp_enable_model(name: str, request: GcpModelRequest):
    """Enable a Vertex model for this connection after proving it answers."""
    from app.providers.vertex_provider import VertexProvider
    if not MODEL_ID.fullmatch(request.model):
        raise HTTPException(status_code=400, detail="Invalid model identifier")
    acct = await cloud_secrets.get_gcp_account(name)
    if not acct:
        raise HTTPException(status_code=404, detail="Google Cloud connection not found")
    try:
        text = await VertexProvider(acct["project"], acct["location"], request.model).chat("Reply with OK.", "Connectivity test.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Tagent could not call this model: " + _safe_error(exc)) from exc
    models = list(dict.fromkeys([*acct["models"], request.model]))
    try:
        await cloud_secrets.set_gcp_models(name, models)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "enabled", "model": request.model, "verified": bool(text.strip())}


@router.delete("/gcp/connections/{name}/models/{model:path}")
async def gcp_disable_model(name: str, model: str):
    acct = await cloud_secrets.get_gcp_account(name)
    if not acct:
        raise HTTPException(status_code=404, detail="Google Cloud connection not found")
    if model_runtime.chat_provider() == "vertex" and model_runtime.cloud_account() == name and model_runtime.chat_model() == model:
        raise HTTPException(status_code=409, detail="This model is in use. Switch to another model first")
    try:
        await cloud_secrets.set_gcp_models(name, [m for m in acct["models"] if m != model])
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {"status": "disabled", "model": model}
