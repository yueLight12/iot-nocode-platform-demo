#!/usr/bin/env bash
set -euo pipefail

WITH_FIWARE="${1:-}"

if [[ ! -f ".env.platform" ]]; then
  cp .env.platform.example .env.platform
  echo "Created .env.platform from template."
fi

if [[ "${WITH_FIWARE}" == "--with-fiware" ]]; then
  ORION_URL="http://orion:1026/v2/entities" \
    docker compose --env-file .env.platform -f docker-compose.platform.yml --profile fiware up -d --build
else
  docker compose --env-file .env.platform -f docker-compose.platform.yml up -d --build
fi

echo "Platform started."
echo "Frontend: http://localhost:3000"
echo "Backend:  http://localhost:8000"
if [[ "${WITH_FIWARE}" == "--with-fiware" ]]; then
  echo "Orion:    http://localhost:1026"
  echo "Grafana:  http://localhost:3001"
fi
