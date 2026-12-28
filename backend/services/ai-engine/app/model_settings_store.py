"""Kubernetes-backed persistence for the active provider and model selection."""

from __future__ import annotations

import asyncio
import json
import os

from kubernetes import client, config
from kubernetes.client.exceptions import ApiException

from app import model_runtime

NAMESPACE = os.getenv("TAGENT_NAMESPACE", "tagent")
CONFIGMAP = os.getenv("MODEL_SETTINGS_CONFIGMAP", "").strip()
_api: client.CoreV1Api | None = None


def _client() -> client.CoreV1Api:
    global _api
    if _api is None:
        try:
            config.load_incluster_config()
        except config.ConfigException:
            config.load_kube_config()
        _api = client.CoreV1Api()
    return _api


async def load() -> dict:
    if not CONFIGMAP:
        return model_runtime.get()
    try:
        item = await asyncio.to_thread(_client().read_namespaced_config_map, CONFIGMAP, NAMESPACE)
        data = json.loads((item.data or {}).get("settings.json", "{}"))
        return model_runtime.replace(data, persist=False)
    except (ApiException, config.ConfigException, ValueError, TypeError, json.JSONDecodeError):
        return model_runtime.get()


async def persist(state: dict) -> bool:
    if not CONFIGMAP:
        return bool(model_runtime.persistence()["configured"])
    try:
        item = await asyncio.to_thread(_client().read_namespaced_config_map, CONFIGMAP, NAMESPACE)
        item.data = {"settings.json": json.dumps(state, separators=(",", ":"))}
        await asyncio.to_thread(_client().replace_namespaced_config_map, CONFIGMAP, NAMESPACE, item)
        return True
    except (ApiException, config.ConfigException):
        return False


def status() -> dict:
    if CONFIGMAP:
        return {"configured": True, "backend": "kubernetes_configmap", "name": CONFIGMAP}
    return model_runtime.persistence()
