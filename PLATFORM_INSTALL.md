# Portable Platform Install (Any Machine)

This guide installs the platform on another computer without affecting your local development setup.

## 1. Prerequisites
- Docker Desktop (Windows/macOS) or Docker Engine + Compose plugin (Linux)
- At least 8 GB RAM recommended
- Ports available:
  - `3000` frontend
  - `8000` backend
  - `5433` postgres
  - Optional FIWARE: `1026`, `8668`, `3001`, `4200`, `5432`, `27017`

## 2. Copy project
1. Clone or copy this repository to the target machine.
2. Open terminal at repository root.

## 3. Create portable env file
Windows PowerShell:
```powershell
Copy-Item .env.platform.example .env.platform
```

Linux/macOS:
```bash
cp .env.platform.example .env.platform
```

If needed, edit `.env.platform` for custom ports/passwords.

## 4. Start platform (without FIWARE stack)
Windows:
```powershell
.\start-platform.ps1
```

Linux/macOS:
```bash
chmod +x start-platform.sh
./start-platform.sh
```

Open:
- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`

## 5. Start platform with FIWARE stack
Windows:
```powershell
.\start-platform.ps1 -WithFiware
```

Linux/macOS:
```bash
./start-platform.sh --with-fiware
```

Open:
- Orion: `http://localhost:1026/version`
- Grafana: `http://localhost:3001`

## 6. Stop / start / logs
Stop:
```bash
docker compose --env-file .env.platform -f docker-compose.platform.yml down
```

Start existing containers:
```bash
docker compose --env-file .env.platform -f docker-compose.platform.yml up -d
```

Logs:
```bash
docker compose --env-file .env.platform -f docker-compose.platform.yml logs -f
```

## 7. Keep local development unchanged
- Continue using your current `docker-compose.yml` for development.
- Portable install uses only:
  - `docker-compose.platform.yml`
  - `.env.platform`

Your existing local workflow remains intact.
