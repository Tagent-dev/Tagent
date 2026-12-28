"""Shared, persisted model routing state for every AI request."""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path

_lock = threading.RLock()
_path = os.getenv("MODEL_SETTINGS_FILE", "").strip()
_defaults = {
    "chat_provider": "ollama",
    "chat_model": os.getenv("OLLAMA_MODEL", "llama3.2:1b"),
    "embedding_model": os.getenv("OLLAMA_EMBEDDING_MODEL", "nomic-embed-text"),
    # Connected cloud account used by cloud-platform providers (e.g. Bedrock).
    "cloud_account": "",
    "version": 1,
}
_state = dict(_defaults)


def _valid(data: dict) -> dict:
    result = dict(_defaults)
    provider = str(data.get("chat_provider", "ollama")).strip()
    result["chat_provider"] = provider or "ollama"
    for key in ("chat_model", "embedding_model"):
        value = str(data.get(key, result[key])).strip()
        if value:
            result[key] = value
    result["cloud_account"] = str(data.get("cloud_account", "") or "").strip()
    result["version"] = max(1, int(data.get("version", 1)))
    return result


def _load_file() -> None:
    if not _path:
        return
    try:
        replace(json.loads(Path(_path).read_text(encoding="utf-8")), persist=False)
    except (FileNotFoundError, OSError, ValueError, TypeError, json.JSONDecodeError):
        pass


def _persist_file() -> None:
    if not _path:
        return
    target = Path(_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(target.suffix + ".tmp")
    temporary.write_text(json.dumps(_state, indent=2), encoding="utf-8")
    temporary.replace(target)


def get() -> dict:
    with _lock:
        return dict(_state)


def chat_provider() -> str:
    with _lock:
        return str(_state["chat_provider"])


def chat_model() -> str:
    with _lock:
        return str(_state["chat_model"])


def embedding_model() -> str:
    with _lock:
        return str(_state["embedding_model"])


def replace(data: dict, *, persist: bool = True) -> dict:
    global _state
    with _lock:
        _state = _valid(data)
        if persist:
            _persist_file()
        return dict(_state)


def cloud_account() -> str:
    with _lock:
        return str(_state.get("cloud_account", ""))


def set_chat(provider: str, model_id: str, account: str = "") -> dict:
    provider = provider.strip()
    model_id = model_id.strip()
    if not provider or not model_id or len(provider) > 32 or len(model_id) > 200:
        raise ValueError("provider and model_id are required")
    with _lock:
        _state["chat_provider"] = provider
        _state["chat_model"] = model_id
        _state["cloud_account"] = account.strip()
        _state["version"] = int(_state["version"]) + 1
        _persist_file()
        return dict(_state)


def set_embedding(model_id: str) -> dict:
    model_id = model_id.strip()
    if not model_id or len(model_id) > 200:
        raise ValueError("model_id is required")
    with _lock:
        _state["embedding_model"] = model_id
        _state["version"] = int(_state["version"]) + 1
        _persist_file()
        return dict(_state)


def persistence() -> dict:
    return {
        "configured": bool(_path),
        "backend": "file" if _path else "process",
        "path": _path or None,
    }


_load_file()
