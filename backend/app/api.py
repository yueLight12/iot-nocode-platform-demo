from __future__ import annotations

from fastapi import APIRouter, HTTPException

from .config import FIWARE_ORION_URL
from .models import DashboardSummary, Device, DeviceCreate, Telemetry, TelemetryIn
from .services.fiware import publish_to_orion
from .store import store

router = APIRouter(prefix="/api", tags=["iot"])


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/devices", response_model=Device, status_code=201)
def create_device(payload: DeviceCreate) -> Device:
    return store.create_device(payload)


@router.get("/devices", response_model=list[Device])
def list_devices() -> list[Device]:
    return store.list_devices()


@router.post("/telemetry", response_model=Telemetry, status_code=201)
async def create_telemetry(payload: TelemetryIn) -> Telemetry:
    try:
        telemetry = store.save_telemetry(payload)
    except KeyError:
        raise HTTPException(status_code=404, detail="Device not found") from None

    # FIWARE integration is optional and non-blocking for local demo use.
    try:
        await publish_to_orion(FIWARE_ORION_URL, telemetry.model_dump(mode="json"))
    except Exception:
        pass
    return telemetry


@router.get("/telemetry/{device_id}", response_model=list[Telemetry])
def get_device_telemetry(device_id: str) -> list[Telemetry]:
    return store.list_telemetry(device_id=device_id)


@router.get("/dashboard/summary", response_model=DashboardSummary)
def dashboard_summary() -> DashboardSummary:
    telemetry = store.list_telemetry()
    return DashboardSummary(
        devices_total=len(store.list_devices()),
        telemetry_total=len(telemetry),
        latest_by_device=store.latest_by_device(),
    )

