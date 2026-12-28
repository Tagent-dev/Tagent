"""Amazon Bedrock through the role Tagent created with CloudFormation.

No API key. The AI Engine pod uses its own AWS identity (EKS IRSA) to assume the
`tagent-bedrock-access` role with the account's External ID, then calls the
Bedrock Converse API. Temporary credentials expire after one hour and are
refreshed automatically by botocore.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator

from app.providers.base import LLMProvider


class BedrockProvider(LLMProvider):
    def __init__(self, model: str, role_arn: str, external_id: str, region: str, session=None):
        self.model = model
        self.embedding_model = ""
        self._role_arn = role_arn
        self._external_id = external_id
        self._region = region
        self._session = session
        self._runtime = None
        self._control = None

    def _clients(self):
        if self._runtime is None:
            import boto3
            from botocore.credentials import RefreshableCredentials
            from botocore.session import get_session

            base = self._session or boto3.Session(region_name=self._region)
            sts = base.client("sts", region_name=self._region)

            def refresh():
                c = sts.assume_role(RoleArn=self._role_arn, RoleSessionName="tagent-ai-engine",
                                    ExternalId=self._external_id, DurationSeconds=3600)["Credentials"]
                return {"access_key": c["AccessKeyId"], "secret_key": c["SecretAccessKey"],
                        "token": c["SessionToken"], "expiry_time": c["Expiration"].isoformat()}

            bc = get_session()
            bc._credentials = RefreshableCredentials.create_from_metadata(
                metadata=refresh(), refresh_using=refresh, method="sts-assume-role")
            assumed = boto3.Session(botocore_session=bc, region_name=self._region)
            self._runtime = assumed.client("bedrock-runtime")
            self._control = assumed.client("bedrock")
        return self._runtime, self._control

    def _converse(self, prompt: str, system: str | None) -> str:
        runtime, _ = self._clients()
        kwargs = {"modelId": self.model, "messages": [{"role": "user", "content": [{"text": prompt}]}],
                  "inferenceConfig": {"maxTokens": 2048}}
        if system:
            kwargs["system"] = [{"text": system}]
        out = runtime.converse(**kwargs)
        return "".join(b.get("text", "") for b in out["output"]["message"]["content"])

    async def chat(self, prompt: str, system: str | None = None) -> str:
        return await asyncio.to_thread(self._converse, prompt, system)

    async def chat_stream(self, prompt: str, system: str | None = None) -> AsyncIterator[str]:
        yield await self.chat(prompt, system)

    async def embed(self, text: str) -> list[float]:
        raise RuntimeError("Embeddings stay local through Ollama")

    def _list(self) -> list[str]:
        _, control = self._clients()
        out = control.list_foundation_models(byOutputModality="TEXT", byInferenceType="ON_DEMAND")
        return sorted(m["modelId"] for m in out.get("modelSummaries", []))

    def _catalog(self) -> list[dict]:
        _, control = self._clients()
        models = control.list_foundation_models(byOutputModality="TEXT").get("modelSummaries", [])
        by_base = {m["modelId"]: m for m in models}
        profiles: dict[str, str] = {}
        try:
            for p in control.list_inference_profiles(typeEquals="SYSTEM_DEFINED").get("inferenceProfileSummaries", []):
                for mod in p.get("models", []):
                    base = mod.get("modelArn", "").split("/")[-1]
                    profiles.setdefault(base, p["inferenceProfileId"])
        except Exception:  # profiles need an extra IAM permission; fall back to base IDs
            pass
        out = []
        for mid, m in by_base.items():
            life = (m.get("modelLifecycle") or {}).get("status", "ACTIVE")
            if life == "EOL":
                continue
            types = m.get("inferenceTypesSupported", [])
            invoke = mid if "ON_DEMAND" in types else profiles.get(mid, "")
            out.append({"id": mid, "name": m.get("modelName", mid), "version": "", "publisher": m.get("providerName", ""),
                        "lifecycle": "Legacy" if life == "LEGACY" else "GenerallyAvailable",
                        "state": "enabled" if invoke else "available", "invoke_id": invoke,
                        "installable": False,
                        "notes": "" if invoke else "Needs provisioned throughput, not available on demand"})
        return sorted(out, key=lambda x: (x["publisher"], x["name"]))

    async def catalog(self) -> list[dict]:
        return await asyncio.to_thread(self._catalog)

    async def list_models(self) -> list[str]:
        return await asyncio.to_thread(self._list)

    async def health(self) -> bool:
        try:
            return bool(await self.list_models())
        except Exception:
            return False
