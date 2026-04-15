import shutil
from pathlib import Path
from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
import backend.config as config

router = APIRouter(prefix="/files", tags=["files"])


def _uploads_dir() -> Path:
    d = config.DATA_DIR / "uploads"
    d.mkdir(parents=True, exist_ok=True)
    return d


@router.post("/upload")
async def upload_po(file: UploadFile = File(...)):
    if not file.filename.endswith(".po"):
        raise HTTPException(400, "Only .po files are accepted")
    # Strip any path components from the filename
    safe_name = Path(file.filename).name
    dest = (_uploads_dir() / safe_name).resolve()
    if not dest.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    with dest.open("wb") as f:
        shutil.copyfileobj(file.file, f)
    return {"filename": safe_name}


@router.get("/")
def list_files():
    return [f.name for f in _uploads_dir().glob("*.po") if not f.stem.endswith("-translated")]


@router.delete("/{filename}")
def delete_file(filename: str):
    path = (_uploads_dir() / filename).resolve()
    if not path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    if not path.exists():
        raise HTTPException(404, "File not found")
    path.unlink()
    return {"deleted": filename}


@router.get("/{filename}/raw")
def raw_file(filename: str):
    path = (_uploads_dir() / filename).resolve()
    if not path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    if not path.exists():
        raise HTTPException(404, "File not found")
    return {"content": path.read_text(encoding="utf-8")}


@router.get("/{filename}/download")
def download_file(filename: str):
    path = (_uploads_dir() / filename).resolve()
    if not path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    if not path.exists():
        raise HTTPException(404, "File not found")
    return FileResponse(path, filename=filename)
