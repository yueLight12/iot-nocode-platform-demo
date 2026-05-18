# IoT No-Code Platform Demo

Full-stack demo platform for no-code dataset workflows, machine-learning model training, and IoT/FIWARE integration.

## Technical Work Sample

For a concise reviewer-friendly overview, see:

- [OpenClaw IoT No-Code Platform Code Sample PDF](OpenClaw_IoT_NoCode_Platform_Code_Sample.pdf)
- [Portable install guide](PLATFORM_INSTALL.md)
- [Detailed workflow notes](README.no-code-iot.md)

## What It Includes

- React frontend with pages for login, datasets, preprocessing, training, validation, realtime data, and IoT workflows.
- FastAPI backend with routes for auth, dataset upload, preprocessing, model training, and IoT agent generation.
- PostgreSQL persistence.
- Docker Compose development setup.
- Portable Docker Compose setup with optional FIWARE services.
- Sample datasets for classification, regression, and clustering demos.

## Quick Start

```powershell
Copy-Item .env.platform.example .env.platform
.\start-platform.ps1
```

Open:

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`

To include FIWARE services:

```powershell
.\start-platform.ps1 -WithFiware
```

