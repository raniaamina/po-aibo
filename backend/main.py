import sys
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import backend.config as config
from backend.routers import files as files_router
from backend.routers import providers as providers_router
from backend.routers import glossary as glossary_router
from backend.routers import rules as rules_router
from backend.routers import translation as translation_router

app = FastAPI(title="po-aibo", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(files_router.router, prefix="/api")
app.include_router(providers_router.router, prefix="/api")
app.include_router(glossary_router.router, prefix="/api")
app.include_router(rules_router.router, prefix="/api")
app.include_router(translation_router.router, prefix="/api")


def _frontend_dist() -> Path | None:
    # Bundled (PyInstaller) — sys._MEIPASS points at the extracted resource dir
    base = Path(getattr(sys, "_MEIPASS", "")) if hasattr(sys, "_MEIPASS") else None
    candidates = [
        base / "frontend_dist" if base else None,
        Path(__file__).resolve().parent.parent / "frontend" / "dist",
    ]
    for c in candidates:
        if c and c.is_dir() and (c / "index.html").exists():
            return c
    return None


class SettingsUpdate(BaseModel):
    source_lang: str = "en"
    target_lang: str = "id"
    tone: str = "formal"


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/settings")
def get_settings():
    return config.load_settings()


@app.post("/api/settings")
def update_settings(body: SettingsUpdate):
    settings = config.load_settings()
    settings.update(body.model_dump())
    config.save_settings(settings)
    return settings


_dist = _frontend_dist()
if _dist is not None:
    app.mount("/", StaticFiles(directory=str(_dist), html=True), name="frontend")
