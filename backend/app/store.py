from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from .models import Device, DeviceCreate, Telemetry, TelemetryIn


class InMemoryStore:
    def __init__(self) -> None:
        self._devices: dict[str, Device] = {}
        self._telemetry: list[Telemetry] = []
        self._lock = Lock()

    def create_device(self, payload: DeviceCreate) -> Device:
        with self._lock:
            device = Device(
                id=str(uuid4()),
                name=payload.name,
                type=payload.type,
                location=payload.location,
                created_at=datetime.now(timezone.utc),
            )
            self._devices[device.id] = device
            return device

    def list_devices(self) -> list[Device]:
        return list(self._devices.values())

    def save_telemetry(self, payload: TelemetryIn) -> Telemetry:
        with self._lock:
            if payload.device_id not in self._devices:
                raise KeyError(payload.device_id)
            item = Telemetry(
                device_id=payload.device_id,
                metric=payload.metric,
                value=payload.value,
                unit=payload.unit,
                metadata=payload.metadata,
                created_at=datetime.now(timezone.utc),
            )
            self._telemetry.append(item)
            return item

    def list_telemetry(self, device_id: str | None = None) -> list[Telemetry]:
        if device_id is None:
            return list(self._telemetry)
        return [entry for entry in self._telemetry if entry.device_id == device_id]

    def latest_by_device(self) -> dict[str, Telemetry]:
        latest: dict[str, Telemetry] = {}
        for entry in self._telemetry:
            latest[entry.device_id] = entry
        return latest


store = InMemoryStore()

