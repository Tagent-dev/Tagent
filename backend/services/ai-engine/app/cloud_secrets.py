"""Namespaced Kubernetes Secret storage for optional BYOK credentials."""

from __future__ import annotations

import asyncio
import json
import os
import re

from kubernetes import client, config
from kubernetes.client.exceptions import ApiException

NAMESPACE = os.getenv("TAGENT_NAMESPACE", "tagent")
_NAME_PREFIX = os.getenv("LLM_SECRET_PREFIX", "tagent-llm-")
_api: client.CoreV1Api | None = None
_api_error: str | None = None
_lock = asyncio.Lock()


def _load_api() -> client.CoreV1Api:
    global _api, _api_error
    if _api is not None:
        return _api
    try:
        try:
            config.load_incluster_config()
        except config.ConfigException:
            config.load_kube_config()
        _api = client.CoreV1Api()
        return _api
    except Exception as exc:
        _api_error = type(exc).__name__
        raise RuntimeError("Kubernetes credential storage is unavailable") from exc


def availability() -> dict:
    try:
        _load_api()
        return {"available": True, "namespace": NAMESPACE, "error": None}
    except RuntimeError:
        return {"available": False, "namespace": NAMESPACE, "error": _api_error or "unavailable"}


def _name(provider_id: str) -> str:
    return f"{_NAME_PREFIX}{provider_id}"


async def _read(provider_id: str) -> client.V1Secret | None:
    api = _load_api()
    try:
        return await asyncio.to_thread(api.read_namespaced_secret, _name(provider_id), NAMESPACE)
    except ApiException as exc:
        if exc.status == 404:
            return None
        raise RuntimeError("Could not read provider credential") from exc


async def get_key(provider_id: str) -> str | None:
    secret = await _read(provider_id)
    if not secret or not secret.data or not secret.data.get("api-key"):
        return None
    import base64
    try:
        return base64.b64decode(secret.data["api-key"]).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return None


async def has_key(provider_id: str) -> bool:
    return await get_key(provider_id) is not None


_AWS_PREFIX = os.getenv("CLOUD_AWS_SECRET_PREFIX", "tagent-cloud-aws-")


async def get_aws_account(name: str) -> dict | None:
    """Read a connected AWS account (role ARN, External ID, region) written by the cloud service."""
    import base64
    api = _load_api()
    try:
        sec = await asyncio.to_thread(api.read_namespaced_secret, f"{_AWS_PREFIX}{name}", NAMESPACE)
    except ApiException as exc:
        if exc.status == 404:
            return None
        raise RuntimeError("Could not read cloud account") from exc
    data = {k: base64.b64decode(v).decode("utf-8") for k, v in (sec.data or {}).items()}
    if not data.get("role-arn") or not data.get("external-id"):
        return None
    return {"name": name, "role_arn": data["role-arn"], "external_id": data["external-id"], "region": data.get("region", "us-east-1")}


_AZURE_PREFIX = os.getenv("CLOUD_AZURE_SECRET_PREFIX", "tagent-cloud-azure-")
_AZURE_ENDPOINT = re.compile(r"^https://[a-z0-9][a-z0-9-]{1,62}\.(openai\.azure\.com|cognitiveservices\.azure\.com|services\.ai\.azure\.com)/openai/v1/?$")
_NAME = re.compile(r"^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$")
_DEPLOYMENT = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


def valid_azure(name: str, endpoint: str, deployment: str) -> str | None:
    """Return an error message, or None when the connection fields are valid."""
    if not _NAME.match(name):
        return "name must be 1-32 lowercase letters, digits or hyphens"
    if not _AZURE_ENDPOINT.match(endpoint):
        return "endpoint must look like https://<resource>.openai.azure.com/openai/v1/"
    if not _DEPLOYMENT.match(deployment):
        return "deployment name is invalid"
    return None


async def save_azure_account(name: str, endpoint: str, deployment: str, resource_group: str = "", subscription: str = "") -> None:
    """Store an Azure OpenAI connection. No key: access is by Entra identity."""
    api = _load_api()
    body = client.V1Secret(
        metadata=client.V1ObjectMeta(name=f"{_AZURE_PREFIX}{name}", namespace=NAMESPACE, labels={
            "app.kubernetes.io/managed-by": "tagent", "tagent.ai/component": "cloud-account", "tagent.ai/cloud": "azure"}),
        type="Opaque",
        string_data={"endpoint": endpoint, "deployment": deployment, "resource-group": resource_group, "subscription": subscription},
    )
    try:
        await asyncio.to_thread(api.create_namespaced_secret, NAMESPACE, body)
    except ApiException as exc:
        if exc.status == 409:
            raise RuntimeError(f"Azure connection '{name}' already exists") from exc
        raise RuntimeError("Could not store Azure connection") from exc


async def get_azure_account(name: str) -> dict | None:
    import base64
    api = _load_api()
    try:
        sec = await asyncio.to_thread(api.read_namespaced_secret, f"{_AZURE_PREFIX}{name}", NAMESPACE)
    except ApiException as exc:
        if exc.status == 404:
            return None
        raise RuntimeError("Could not read Azure connection") from exc
    data = {k: base64.b64decode(v).decode("utf-8") for k, v in (sec.data or {}).items()}
    if not data.get("endpoint") or not data.get("deployment"):
        return None
    return {"name": name, "endpoint": data["endpoint"], "deployment": data["deployment"],
            "resource_group": data.get("resource-group", ""), "subscription": data.get("subscription", "")}


async def list_azure_accounts() -> list[dict]:
    api = _load_api()
    try:
        items = await asyncio.to_thread(api.list_namespaced_secret, NAMESPACE,
                                        label_selector="tagent.ai/component=cloud-account,tagent.ai/cloud=azure")
    except ApiException as exc:
        raise RuntimeError("Could not list Azure connections") from exc
    out = []
    for i in items.items:
        acct = await get_azure_account(i.metadata.name.removeprefix(_AZURE_PREFIX))
        if acct:
            out.append(acct)
    return sorted(out, key=lambda a: a["name"])


async def delete_azure_account(name: str) -> bool:
    if not _NAME.match(name):
        return False
    api = _load_api()
    secret_name = f"{_AZURE_PREFIX}{name}"
    try:
        # RBAC can't scope delete to a name prefix, so verify ownership here:
        # only a Secret Tagent created for an Azure connection may be removed.
        sec = await asyncio.to_thread(api.read_namespaced_secret, secret_name, NAMESPACE)
        labels = (sec.metadata.labels or {}) if sec.metadata else {}
        if labels.get("tagent.ai/component") != "cloud-account" or labels.get("tagent.ai/cloud") != "azure":
            raise RuntimeError("Refusing to delete a Secret not created by Tagent for Azure")
        await asyncio.to_thread(api.delete_namespaced_secret, secret_name, NAMESPACE)
        return True
    except ApiException as exc:
        if exc.status == 404:
            return False
        raise RuntimeError("Could not delete Azure connection") from exc


_GCP_PREFIX = os.getenv("CLOUD_GCP_SECRET_PREFIX", "tagent-cloud-gcp-")


async def save_gcp_account(name: str, project: str, location: str, model: str) -> None:
    """Store a Vertex AI connection. No key: access is by Google identity."""
    api = _load_api()
    body = client.V1Secret(
        metadata=client.V1ObjectMeta(name=f"{_GCP_PREFIX}{name}", namespace=NAMESPACE, labels={
            "app.kubernetes.io/managed-by": "tagent", "tagent.ai/component": "cloud-account", "tagent.ai/cloud": "gcp"}),
        type="Opaque",
        string_data={"project": project, "location": location, "model": model},
    )
    try:
        await asyncio.to_thread(api.create_namespaced_secret, NAMESPACE, body)
    except ApiException as exc:
        if exc.status == 409:
            raise RuntimeError(f"Google Cloud connection '{name}' already exists") from exc
        raise RuntimeError("Could not store Google Cloud connection") from exc


async def get_gcp_account(name: str) -> dict | None:
    import base64
    if not _NAME.match(name):
        return None
    api = _load_api()
    try:
        sec = await asyncio.to_thread(api.read_namespaced_secret, f"{_GCP_PREFIX}{name}", NAMESPACE)
    except ApiException as exc:
        if exc.status == 404:
            return None
        raise RuntimeError("Could not read Google Cloud connection") from exc
    data = {k: base64.b64decode(v).decode("utf-8") for k, v in (sec.data or {}).items()}
    if not data.get("project"):
        return None
    models: list[str] = []
    try:
        parsed = json.loads(data.get("models", "[]"))
        models = [m for m in parsed if isinstance(m, str)]
    except ValueError:
        models = []
    if data.get("model") and data["model"] not in models:
        models.insert(0, data["model"])  # keeps connections made before multi-model support
    return {"name": name, "project": data["project"], "location": data.get("location", "global"),
            "model": data.get("model", "") or (models[0] if models else ""), "models": models}


async def set_gcp_models(name: str, models: list[str]) -> None:
    """Replace the list of enabled Vertex models for a connection."""
    if not _NAME.match(name):
        raise RuntimeError("Invalid connection name")
    api = _load_api()
    try:
        sec = await asyncio.to_thread(api.read_namespaced_secret, f"{_GCP_PREFIX}{name}", NAMESPACE)
        labels = (sec.metadata.labels or {}) if sec.metadata else {}
        if labels.get("tagent.ai/cloud") != "gcp" or labels.get("tagent.ai/component") != "cloud-account":
            raise RuntimeError("Refusing to edit a Secret not created by Tagent for Google Cloud")
        await asyncio.to_thread(api.patch_namespaced_secret, f"{_GCP_PREFIX}{name}", NAMESPACE,
                                {"stringData": {"models": json.dumps(models), "model": models[0] if models else ""}})
    except ApiException as exc:
        raise RuntimeError("Could not update Google Cloud connection") from exc


async def list_gcp_accounts() -> list[dict]:
    api = _load_api()
    try:
        items = await asyncio.to_thread(api.list_namespaced_secret, NAMESPACE,
                                        label_selector="tagent.ai/component=cloud-account,tagent.ai/cloud=gcp")
    except ApiException as exc:
        raise RuntimeError("Could not list Google Cloud connections") from exc
    out = []
    for i in items.items:
        acct = await get_gcp_account(i.metadata.name.removeprefix(_GCP_PREFIX))
        if acct:
            out.append(acct)
    return sorted(out, key=lambda a: a["name"])


async def delete_gcp_account(name: str) -> bool:
    if not _NAME.match(name):
        return False
    api = _load_api()
    secret_name = f"{_GCP_PREFIX}{name}"
    try:
        sec = await asyncio.to_thread(api.read_namespaced_secret, secret_name, NAMESPACE)
        labels = (sec.metadata.labels or {}) if sec.metadata else {}
        if labels.get("tagent.ai/component") != "cloud-account" or labels.get("tagent.ai/cloud") != "gcp":
            raise RuntimeError("Refusing to delete a Secret not created by Tagent for Google Cloud")
        await asyncio.to_thread(api.delete_namespaced_secret, secret_name, NAMESPACE)
        return True
    except ApiException as exc:
        if exc.status == 404:
            return False
        raise RuntimeError("Could not delete Google Cloud connection") from exc


async def list_aws_accounts() -> list[str]:
    api = _load_api()
    try:
        items = await asyncio.to_thread(api.list_namespaced_secret, NAMESPACE,
                                        label_selector="tagent.ai/component=cloud-account,tagent.ai/cloud=aws")
    except ApiException as exc:
        raise RuntimeError("Could not list cloud accounts") from exc
    return sorted(i.metadata.name.removeprefix(_AWS_PREFIX) for i in items.items)


async def store_key(provider_id: str, api_key: str) -> None:
    import base64
    body = client.V1Secret(
        metadata=client.V1ObjectMeta(
            name=_name(provider_id),
            namespace=NAMESPACE,
            labels={"app.kubernetes.io/managed-by": "tagent", "tagent.ai/credential": "llm"},
        ),
        type="Opaque",
        data={"api-key": base64.b64encode(api_key.encode("utf-8")).decode("ascii")},
    )
    api = _load_api()
    async with _lock:
        existing = await _read(provider_id)
        try:
            if existing:
                body.metadata.resource_version = existing.metadata.resource_version
                await asyncio.to_thread(api.replace_namespaced_secret, _name(provider_id), NAMESPACE, body)
            else:
                await asyncio.to_thread(api.create_namespaced_secret, NAMESPACE, body)
        except ApiException as exc:
            raise RuntimeError("Could not store provider credential") from exc


async def delete_key(provider_id: str) -> bool:
    api = _load_api()
    try:
        await asyncio.to_thread(api.delete_namespaced_secret, _name(provider_id), NAMESPACE)
        return True
    except ApiException as exc:
        if exc.status == 404:
            return False
        raise RuntimeError("Could not remove provider credential") from exc
