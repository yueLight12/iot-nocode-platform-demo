from __future__ import annotations

import httpx


async def publish_to_orion(orion_url: str, telemetry_payload: dict) -> bool:
    if not orion_url:
        return False

    # This adapter is intentionally isolated so replacing mock mode with
    # a real FIWARE payload mapping does not affect API routes.
    async with httpx.AsyncClient(timeout=5) as client:
        response = await client.post(f"{orion_url.rstrip('/')}/v2/op/update", json=telemetry_payload)
        response.raise_for_status()
    return True

