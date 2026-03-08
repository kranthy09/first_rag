import re
from dataclasses import dataclass

import httpx

from app.config import settings

BASE = "https://api.agentset.ai/v1"


@dataclass
class Chunk:
    text: str
    score: float
    metadata: dict


def _slug(doc_id: int) -> str:
    """Produce a valid namespace slug from a doc id."""
    return re.sub(r"[^a-z0-9-]", "-", f"doc-{doc_id}").strip("-")


class AgentsetClient:
    def __init__(self) -> None:
        self._headers = {
            "Authorization": f"Bearer {settings.AGENTSET_API_KEY}",
        }

    async def create_namespace(self, doc_id: int) -> str:
        """POST /v1/namespace — returns namespace id."""
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"{BASE}/namespace",
                headers=self._headers,
                json={
                    "name": f"doc_{doc_id}",
                    "slug": _slug(doc_id),
                },
                timeout=30,
            )
            resp.raise_for_status()
            return resp.json()["data"]["id"]

    async def ingest_file(
        self,
        namespace_id: str,
        file_bytes: bytes,
        filename: str,
        content_type: str = "application/octet-stream",
    ) -> str:
        """
        3-step upload:
          1. POST /v1/namespace/{id}/uploads  -> presigned URL + key
          2. PUT  presigned URL               -> upload bytes
          3. POST /v1/namespace/{id}/ingest-jobs -> returns job_id
        Returns ingest job id.
        """
        async with httpx.AsyncClient() as client:
            # Step 1 — get presigned URL
            resp = await client.post(
                f"{BASE}/namespace/{namespace_id}/uploads",
                headers=self._headers,
                json={
                    "fileName": filename,
                    "contentType": content_type,
                    "fileSize": len(file_bytes),
                },
                timeout=30,
            )
            resp.raise_for_status()
            upload_data = resp.json()["data"]
            presigned_url: str = upload_data["url"]
            file_key: str = upload_data["key"]

            # Step 2 — PUT file to presigned URL (no auth header)
            put_resp = await client.put(
                presigned_url,
                content=file_bytes,
                headers={"Content-Type": content_type},
                timeout=120,
            )
            put_resp.raise_for_status()

            # Step 3 — create ingest job
            # Field name is "key" per Agentset API spec (not "fileKey")
            resp = await client.post(
                f"{BASE}/namespace/{namespace_id}/ingest-jobs",
                headers=self._headers,
                json={
                    "payload": {
                        "type": "MANAGED_FILE",
                        "key": file_key,
                        "fileName": filename,
                    }
                },
                timeout=30,
            )
            resp.raise_for_status()
            return resp.json()["data"]["id"]

    async def get_ingest_job_status(
        self, namespace_id: str, job_id: str
    ) -> str:
        """GET /v1/namespace/{id}/ingest-jobs/{job_id} -> status string."""
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"{BASE}/namespace/{namespace_id}"
                f"/ingest-jobs/{job_id}",
                headers=self._headers,
                timeout=30,
            )
            resp.raise_for_status()
            return resp.json()["data"]["status"]

    async def retrieve(
        self, namespace_id: str, query: str, top_k: int = 5
    ) -> list[Chunk]:
        """POST /v1/namespace/{id}/search -> list[Chunk]."""
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                f"{BASE}/namespace/{namespace_id}/search",
                headers=self._headers,
                json={"query": query, "topK": top_k},
                timeout=30,
            )
            resp.raise_for_status()
            return [
                Chunk(
                    text=item["text"],
                    score=item.get("score", 0.0),
                    metadata=item.get("metadata", {}),
                )
                for item in resp.json().get("data", [])
            ]

    async def delete_namespace(self, namespace_id: str) -> None:
        """DELETE /v1/namespace/{id}."""
        async with httpx.AsyncClient() as client:
            resp = await client.delete(
                f"{BASE}/namespace/{namespace_id}",
                headers=self._headers,
                timeout=30,
            )
            resp.raise_for_status()


agentset_client = AgentsetClient()
