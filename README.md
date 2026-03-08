# IoT No-Code Platform Demo

Proyecto full-stack de demostración para gestión IoT sin código, con backend API y frontend dashboard.

## Descripción

Esta demo permite:
- Registrar dispositivos IoT.
- Enviar eventos de telemetría.
- Visualizar un resumen en dashboard con métricas agregadas y último valor por dispositivo.
- Integrar opcionalmente envío de datos a FIWARE Orion Context Broker.

## Tecnologías usadas

- Backend: Python 3.10+, FastAPI, Uvicorn, Pydantic, HTTPX
- Frontend: React 18, Vite
- Integración opcional: FIWARE Orion (`/v2/op/update`)

## Estructura del proyecto

```txt
iot-nocode-platform-demo/
  backend/
    app/
      api.py
      config.py
      main.py
      models.py
      store.py
      services/fiware.py
    requirements.txt
    .env.example
  frontend/
    src/
      App.jsx
      api.js
      main.jsx
      styles.css
    index.html
    package.json
    vite.config.js
  .gitignore
  README.md
```

## Instalación y ejecución

### 1) Backend (FastAPI)

```bash
cd iot-nocode-platform-demo/backend
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

### 2) Frontend (React + Vite)

```bash
cd iot-nocode-platform-demo/frontend
npm install
npm run dev
```

Frontend disponible en: `http://localhost:5173`  
API disponible en: `http://localhost:8000`

## Ejemplos de uso

### Crear dispositivo

```bash
curl -X POST http://localhost:8000/api/devices \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Sensor Sala A\",\"type\":\"temperature\",\"location\":\"Planta 1\"}"
```

### Enviar telemetría

```bash
curl -X POST http://localhost:8000/api/telemetry \
  -H "Content-Type: application/json" \
  -d "{\"device_id\":\"<ID_DISPOSITIVO>\",\"metric\":\"temperature\",\"value\":22.5,\"unit\":\"C\",\"metadata\":{\"source\":\"manual\"}}"
```

### Ver resumen del dashboard

```bash
curl http://localhost:8000/api/dashboard/summary
```

## Variables de entorno

En `backend/.env`:

- `APP_NAME`: Nombre de la API.
- `APP_VERSION`: Versión de la API.
- `ALLOW_ORIGINS`: Orígenes permitidos para CORS.
- `FIWARE_ORION_URL`: URL de Orion (`http://localhost:1026`) si quieres publicar datos en FIWARE.

## Notas técnicas

- El almacenamiento de la demo es en memoria para simplicidad.
- El módulo `services/fiware.py` encapsula la integración para facilitar reemplazar mock/demo por una implementación productiva.
- Se añadieron comentarios en las partes críticas (adaptador FIWARE y flujo de telemetría).

