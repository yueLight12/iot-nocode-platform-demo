# No-Code IoT Platform - Backend (FastAPI)

This directory contains a minimal FastAPI backend scaffold for the no-code IoT web platform.

All non-auth routes now require a Bearer token issued by `/auth/login` or
`/auth/register`. The frontend stores this token in `localStorage` and
includes it on every request.

Start the development server:

```bash
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Docker deployment

This project includes a `docker-compose.yml` that brings up the entire stack
(DB, backend API, and frontend development server). To run everything in
containers:

```bash
# build images and start all services
docker-compose up --build
```

The backend listens on port 8000 and the frontend dev server on port 3000
by default. The compose file also exposes Postgres on 5432 for direct access.

For a production-style setup you can build the React frontend and serve its
static files from the backend. Example (optional):

```bash
# produce optimized static assets
cd ../frontend && npm run build
# then rebuild backend image so it picks up `frontend/build`
cd ../backend && docker build -t no-code-backend .
# run only backend+db, no dev frontend
docker-compose up --build backend db
```

Modify `app/main.py` to mount `StaticFiles(directory="../frontend/build")`
if you want the backend to serve the built assets directly.  The Dockerfile
now includes a conditional step that only copies `../frontend/build` if the
folder exists, so you can build the backend image whether or not you have
already produced the frontend assets.

