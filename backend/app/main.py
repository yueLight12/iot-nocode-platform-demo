from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.core.config import settings
from app.db import engine, Base
from app.api import auth, datasets, models, iot, preprocess

app = FastAPI(title="No-Code IoT Platform")

# CORS configuration: allow the React dev server (and any other origin)
# to access the API. In production you may want to restrict this list.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] ,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# create tables (dev only)
Base.metadata.create_all(bind=engine)

app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(datasets.router, prefix="/datasets", tags=["datasets"])
app.include_router(models.router, prefix="/models", tags=["models"])
app.include_router(iot.router, prefix="/iot", tags=["iot"])
app.include_router(preprocess.router, prefix="/preprocess", tags=["preprocess"])

# serve built frontend if available
try:
    app.mount("/", StaticFiles(directory="frontend_build", html=True), name="frontend")
except Exception:
    pass


@app.get("/")
def root():
    return {"message": "No-Code IoT Platform backend running"}
