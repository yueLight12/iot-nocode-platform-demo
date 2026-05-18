from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class DeviceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    type: str = Field(min_length=2, max_length=50, description="Sensor, actuator, camera, etc.")
    location: str = Field(min_length=2, max_length=100)


class Device(BaseModel):
    id: str
    name: str
    type: str
    location: str
    created_at: datetime


class TelemetryIn(BaseModel):
    device_id: str
    metric: str = Field(min_length=2, max_length=50)
    value: float
    unit: str = Field(min_length=1, max_length=20)
    metadata: dict[str, Any] = Field(default_factory=dict)


class Telemetry(TelemetryIn):
    created_at: datetime


class DashboardSummary(BaseModel):
    devices_total: int
    telemetry_total: int
    latest_by_device: dict[str, Telemetry]

