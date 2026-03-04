# No-Code IoT Platform — Example Workflow

This repository includes a simple React UI styled with Bootstrap and a
backend API; the UI stores a login token in localStorage and provides basic
navigation among pages.  The same bundle can be built for production using
`npm run build`.

> **Development note:** when running the frontend with `npm start`, the
> React dev server listens on port 3000 while the FastAPI backend runs on
> port 8000.  The client library automatically points to
> `http://localhost:8000` in this environment.  You may also set the `REACT_APP_API_URL` environment variable (used by
> the proxy) or add a `proxy` entry to `frontend/package.json`.  The
> included `src/setupProxy.js` will forward `/auth`, `/datasets`, `/models`,
> `/preprocess`, and `/iot` to whatever URL is configured; when running in
> Docker the compose file sets this to `http://backend:8000` so the frontend
> container can reach the backend service.

> **CORS:** the backend is configured with permissive CORS middleware so
> that the UI can send requests from a different origin during development.
> In production, adjust `allow_origins` in `backend/app/main.py` as needed.

Quick start (development):

1. Backend dev:

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

2. Frontend dev:

```bash
cd frontend
npm install
npm start
```

3. Or with Docker Compose (Postgres + backend + frontend):

```bash
docker-compose up --build
```

> Tip: when building a production frontend bundle you can set
> `REACT_APP_API_URL` to the address of the API. That value is baked into the
> static files or passed through the nginx container if you use the
> `production` build stage.

Example workflow:
- Register a user via `POST /auth/register`.
- Upload a dataset at `POST /datasets/upload` (CSV/XLSX/TXT).
- Preview dataset: `GET /datasets/{id}/preview`.
- Analyze/preprocess via `GET /preprocess/{id}/analyze` and `POST /preprocess/preview`.
- Train a model at `POST /models/train` (classification/regression/clustering).
- Tune hyperparameters at `POST /models/tune`.
- Generate an Arduino NGSI v2 agent: `POST /iot/generate`.
- Send context to Orion: `POST /iot/send`.

---

## Docker deployment

To run the entire platform in containers, use the supplied compose file:

```bash
# at repository root
docker-compose up --build
```

This creates three services:
* **db** – PostgreSQL, port 5432
* **backend** – FastAPI API, port 8000
* **frontend** – React development server, port 3000 (Dockerfile now copies both `src` and `public` folders)

For production you can build the React app and serve its static files from the
backend or run it in its own nginx container. The frontend Dockerfile is now
a multi‑stage build: the default (last) stage is a development image that
starts the `react-scripts` dev server, while the `production` stage builds
static assets and serves them with nginx.

**Serve from backend** (previous instructions):

```bash
cd frontend && npm install && npm run build
# rebuild backend image so it includes the build output
cd ../backend && docker build -t no-code-backend .
# run just backend and database
docker-compose up --build backend db
```

**Or build a standalone frontend image**:

```bash
# build production frontend image (must supply API URL if not relative)
docker build --target production -t no-code-frontend:prod frontend
# run it on port 80, talking to the API at localhost:8000
docker run -p 80:80 -e REACT_APP_API_URL=http://host.docker.internal:8000 no-code-frontend:prod
```

You can also add a service entry in `docker-compose.yml` that sets
`target: production` if you prefer to orchestrate everything with compose.

Either way the build uses the `REACT_APP_API_URL` environment variable or
relative paths so the same bundle works in multiple environments.

Notes:
- The backend currently uses a simple token returned on login/register; integrate a full JWT middleware for production.
- Models are persisted under `models/` and dataset files under `backend/storage/`.
