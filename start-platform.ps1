param(
  [switch]$WithFiware
)

$ErrorActionPreference = "Stop"

if (!(Test-Path ".env.platform")) {
  Copy-Item ".env.platform.example" ".env.platform"
  Write-Host "Created .env.platform from template."
}

if ($WithFiware) {
  $env:ORION_URL = "http://orion:1026/v2/entities"
  docker compose --env-file .env.platform -f docker-compose.platform.yml --profile fiware up -d --build
} else {
  docker compose --env-file .env.platform -f docker-compose.platform.yml up -d --build
}

Write-Host "Platform started."
Write-Host "Frontend: http://localhost:3000"
Write-Host "Backend:  http://localhost:8000"
if ($WithFiware) {
  Write-Host "Orion:    http://localhost:1026"
  Write-Host "Grafana:  http://localhost:3001"
}
