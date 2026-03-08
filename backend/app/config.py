from __future__ import annotations

import os

APP_NAME = os.getenv("APP_NAME", "IoT No-Code Platform Demo API")
APP_VERSION = os.getenv("APP_VERSION", "1.0.0")
ALLOW_ORIGINS = [item.strip() for item in os.getenv("ALLOW_ORIGINS", "http://localhost:5173").split(",")]
FIWARE_ORION_URL = os.getenv("FIWARE_ORION_URL", "").strip()

