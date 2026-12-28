"""Delete the Azure resources Tagent created, through Azure Resource Manager.

End-to-end delete removes the whole resource group the template was deployed
into. To avoid ever deleting a group Tagent didn't create, the group must
contain an Azure OpenAI account tagged managed-by=tagent whose endpoint matches
the connection. Auth uses the same Entra identity as inference (no keys).
"""

from __future__ import annotations

import re

import httpx

ARM = "https://management.azure.com"
ARM_SCOPE = "https://management.azure.com/.default"
_SUB = re.compile(r"^[0-9a-fA-F-]{36}$")
_RG = re.compile(r"^[-\w._()]{1,90}$")


class ArmError(RuntimeError):
    pass


async def _token(credential) -> str:
    if credential is None:
        from app.providers.azure_provider import _get_credential
        credential = _get_credential()
    return (await credential.get_token(ARM_SCOPE)).token


def _account_from_endpoint(endpoint: str) -> str:
    m = re.match(r"^https://([a-z0-9-]+)\.", endpoint)
    if not m:
        raise ArmError("connection endpoint is not an Azure OpenAI URL")
    return m.group(1)


async def delete_resource_group(subscription: str, resource_group: str, endpoint: str,
                                client: httpx.AsyncClient | None = None, credential=None) -> str:
    """Start deleting the resource group. Returns 'deleting' or 'not_found'."""
    if not _SUB.match(subscription or "") or not _RG.match(resource_group or ""):
        raise ArmError("this connection has no subscription/resource group recorded; delete it in the Azure portal")
    account = _account_from_endpoint(endpoint)
    http = client or httpx.AsyncClient(timeout=60.0)
    headers = {"Authorization": f"Bearer {await _token(credential)}"}
    base = f"{ARM}/subscriptions/{subscription}/resourceGroups/{resource_group}"

    r = await http.get(f"{base}/providers/Microsoft.CognitiveServices/accounts/{account}",
                       params={"api-version": "2024-10-01"}, headers=headers)
    if r.status_code == 404:
        return "not_found"
    if r.status_code == 403:
        raise ArmError("Tagent's identity can't read this resource group (template allowTagentDelete=false?)")
    r.raise_for_status()
    if (r.json().get("tags") or {}).get("managed-by") != "tagent":
        raise ArmError("refusing to delete: the Azure OpenAI resource is not tagged managed-by=tagent")

    r = await http.delete(base, params={"api-version": "2021-04-01"}, headers=headers)
    if r.status_code == 403:
        raise ArmError("Tagent's identity lacks Contributor on this resource group")
    if r.status_code == 404:
        return "not_found"
    r.raise_for_status()
    return "deleting"


# ===== Model catalog and deployments (install / remove a model) =====

_DEPLOY_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
API_ACCOUNTS = "2024-10-01"


def _account_base(subscription: str, resource_group: str, endpoint: str) -> str:
    if not _SUB.match(subscription or "") or not _RG.match(resource_group or ""):
        raise ArmError("this connection has no subscription/resource group recorded, so models can't be managed from Tagent")
    return (f"{ARM}/subscriptions/{subscription}/resourceGroups/{resource_group}"
            f"/providers/Microsoft.CognitiveServices/accounts/{_account_from_endpoint(endpoint)}")


def _check(r: httpx.Response) -> None:
    if r.status_code == 403:
        raise ArmError("Tagent's identity can't manage deployments here (needs Contributor on the resource group; deploy the template with allowTagentDelete=true)")
    if r.status_code == 404:
        raise ArmError("Azure resource not found")
    if r.status_code == 400 or r.status_code == 409:
        try:
            msg = r.json().get("error", {}).get("message", "")
        except Exception:
            msg = ""
        raise ArmError(msg[:300] or "Azure rejected the request")
    r.raise_for_status()


def _pick_sku(skus: list[dict]) -> tuple[str, int] | None:
    by_name = {s.get("name"): s for s in skus if s.get("name")}
    for name in ("GlobalStandard", "Standard", "DataZoneStandard"):
        if name in by_name:
            cap = (by_name[name].get("capacity") or {}).get("default") or 1
            return name, max(1, min(int(cap), 10))
    return None


async def list_catalog(subscription: str, resource_group: str, endpoint: str,
                       client: httpx.AsyncClient | None = None, credential=None) -> list[dict]:
    """Chat-capable models this Azure resource can deploy, plus what is already deployed."""
    base = _account_base(subscription, resource_group, endpoint)
    http = client or httpx.AsyncClient(timeout=60.0)
    headers = {"Authorization": f"Bearer {await _token(credential)}"}
    params = {"api-version": API_ACCOUNTS}
    mr = await http.get(f"{base}/models", params=params, headers=headers)
    _check(mr)
    dr = await http.get(f"{base}/deployments", params=params, headers=headers)
    _check(dr)
    deployed: dict[tuple[str, str], str] = {}
    for d in dr.json().get("value", []):
        m = (d.get("properties") or {}).get("model") or {}
        deployed[(m.get("name", ""), m.get("version", ""))] = d.get("name", "")
    out = []
    for m in mr.json().get("value", []):
        caps = m.get("capabilities") or {}
        if str(caps.get("chatCompletion", "")).lower() != "true":
            continue
        life = m.get("lifecycleStatus", "")
        key = (m.get("name", ""), m.get("version", ""))
        if life in ("Deprecated", "Retired") and key not in deployed:
            continue
        sku = _pick_sku(m.get("skus") or [])
        out.append({"id": m.get("name", ""), "name": m.get("name", ""), "version": m.get("version", ""),
                    "publisher": m.get("format", ""), "lifecycle": life,
                    "state": "deployed" if key in deployed else "available",
                    "invoke_id": deployed.get(key, ""),
                    "installable": sku is not None and key not in deployed and life not in ("Deprecating", "Deprecated", "Retired"),
                    "notes": "" if sku else "No deployable SKU for this resource/region"})
    return sorted(out, key=lambda x: (x["state"] != "deployed", x["name"], x["version"]))


async def create_deployment(subscription: str, resource_group: str, endpoint: str, model: str, version: str,
                            deployment_name: str = "", client: httpx.AsyncClient | None = None, credential=None) -> str:
    """Deploy a catalog model. Returns the deployment name."""
    base = _account_base(subscription, resource_group, endpoint)
    name = deployment_name or model
    if not _DEPLOY_NAME.match(name):
        raise ArmError("invalid deployment name")
    http = client or httpx.AsyncClient(timeout=120.0)
    headers = {"Authorization": f"Bearer {await _token(credential)}"}
    params = {"api-version": API_ACCOUNTS}
    mr = await http.get(f"{base}/models", params=params, headers=headers)
    _check(mr)
    entry = next((m for m in mr.json().get("value", []) if m.get("name") == model and m.get("version") == version
                  and str((m.get("capabilities") or {}).get("chatCompletion", "")).lower() == "true"), None)
    if not entry:
        raise ArmError("that model/version is not in this resource's catalog")
    if entry.get("lifecycleStatus") in ("Deprecating", "Deprecated", "Retired"):
        raise ArmError(f"{model} is {entry.get('lifecycleStatus').lower()} and can't be deployed")
    sku = _pick_sku(entry.get("skus") or [])
    if not sku:
        raise ArmError("no deployable SKU for this model in this region")
    body = {"sku": {"name": sku[0], "capacity": sku[1]},
            "properties": {"model": {"format": entry.get("format", "OpenAI"), "name": model, "version": version}}}
    r = await http.put(f"{base}/deployments/{name}", params=params, headers=headers, json=body)
    _check(r)
    return name


async def delete_deployment(subscription: str, resource_group: str, endpoint: str, name: str,
                            client: httpx.AsyncClient | None = None, credential=None) -> str:
    base = _account_base(subscription, resource_group, endpoint)
    if not _DEPLOY_NAME.match(name):
        raise ArmError("invalid deployment name")
    http = client or httpx.AsyncClient(timeout=60.0)
    headers = {"Authorization": f"Bearer {await _token(credential)}"}
    r = await http.delete(f"{base}/deployments/{name}", params={"api-version": API_ACCOUNTS}, headers=headers)
    if r.status_code == 404:
        return "not_found"
    _check(r)
    return "deleted"
