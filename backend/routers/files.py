import os
import re
import shutil
import tempfile
import zipfile
from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
import polib
import backend.config as config
from backend.services.po_parser import parse_po_file, save_po_file
from backend.services.session_service import clear_session, load_session

router = APIRouter(prefix="/files", tags=["files"])

_progress_cache: dict[str, tuple[int, int, int, int]] = {}


def _uploads_dir() -> Path:
    d = config.DATA_DIR / "uploads"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _safe_path(filename: str) -> Path:
    safe_name = Path(filename).name
    dest = (_uploads_dir() / safe_name).resolve()
    if not dest.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    return dest


def _natural_key(text: str):
    return [int(c) if c.isdigit() else c.lower() for c in re.split(r"(\d+)", text)]


def _translated_name(filename: str) -> str:
    stem = Path(filename).stem
    return f"{stem}-translated.po"


def _file_progress(source_path: Path) -> dict:
    safe_name = source_path.name
    out_path = _uploads_dir() / _translated_name(safe_name)
    load_path = out_path if out_path.exists() else source_path
    try:
        st = load_path.stat()
        cached = _progress_cache.get(str(load_path))
        if cached and cached[0] == st.st_mtime_ns and cached[1] == st.st_size:
            total, translated = cached[2], cached[3]
        else:
            entries = parse_po_file(load_path)
            total = len(entries)
            translated = sum(1 for e in entries if e.get("translated"))
            _progress_cache[str(load_path)] = (st.st_mtime_ns, st.st_size, total, translated)
    except Exception:
        total, translated = 0, 0

    remaining = max(0, total - translated)
    percent = round((translated / total * 100), 1) if total > 0 else 0
    return {
        "filename": safe_name,
        "total": total,
        "translated": translated,
        "remaining": remaining,
        "percent": percent,
        "has_translated": out_path.exists(),
    }


def _materialize_translated(source_path: Path) -> Path:
    """Ensure the freshest translated .po exists on disk, or return source_path."""
    out_path = _uploads_dir() / _translated_name(source_path.name)
    if out_path.exists():
        return out_path
    session = load_session(source_path.stem)
    if session and session.get("entries"):
        translated_only = [e for e in session["entries"] if e.get("msgstr")]
        if translated_only:
            save_po_file(source_path, translated_only, out_path)
            return out_path
    return source_path


class BulkDownloadRequest(BaseModel):
    filenames: list[str]


@router.post("/upload")
async def upload_po(
    file: UploadFile | None = File(None),
    files: list[UploadFile] | None = File(None),
):
    target_files: list[UploadFile] = []
    if file:
        target_files.append(file)
    if files:
        target_files.extend(files)
    if not target_files:
        raise HTTPException(400, "No file provided")

    uploaded: list[str] = []
    for f in target_files:
        if not f.filename or not f.filename.lower().endswith(".po"):
            continue
        safe_name = Path(f.filename).name
        dest = (_uploads_dir() / safe_name).resolve()
        if not dest.is_relative_to(_uploads_dir().resolve()):
            continue
        with dest.open("wb") as out:
            shutil.copyfileobj(f.file, out)
        uploaded.append(safe_name)

    if not uploaded:
        raise HTTPException(400, "Only .po files are accepted")
    return {"filename": uploaded[0], "filenames": uploaded}


@router.get("/")
def list_files():
    file_paths = [
        f for f in _uploads_dir().glob("*.po")
        if not f.stem.endswith("-translated")
    ]
    sorted_paths = sorted(file_paths, key=lambda f: _natural_key(f.name))
    return [_file_progress(p) for p in sorted_paths]


@router.delete("/{filename}")
def delete_file(filename: str):
    path = _safe_path(filename)
    if not path.exists():
        raise HTTPException(404, "File not found")
    path.unlink()
    out_path = _uploads_dir() / _translated_name(path.name)
    if out_path.exists():
        out_path.unlink()
    clear_session(path.stem)
    return {"deleted": filename}


@router.get("/{filename}/raw")
def raw_file(filename: str):
    path = _safe_path(filename)
    if not path.exists():
        raise HTTPException(404, "File not found")
    return {"content": path.read_text(encoding="utf-8")}


@router.post("/{filename}/clear-translations")
def clear_translations(filename: str):
    """Wipe all msgstr values from the file, keeping structure intact."""
    path = _safe_path(filename)
    if not path.exists():
        raise HTTPException(404, "File not found")
    po = polib.pofile(str(path))
    for entry in po:
        if not entry.msgid:
            continue
        if entry.msgid_plural:
            entry.msgstr_plural = {k: "" for k in entry.msgstr_plural}
        else:
            entry.msgstr = ""
        if "fuzzy" in entry.flags:
            entry.flags.remove("fuzzy")
    po.save(str(path))
    stem = path.stem[:-11] if path.stem.endswith("-translated") else path.stem
    clear_session(stem)
    return {"cleared": path.name}


@router.get("/{filename}/download")
def download_file(filename: str):
    path = _safe_path(filename)
    if path.exists() and path.stem.endswith("-translated"):
        return FileResponse(path, filename=path.name)

    if path.exists():
        serve_path = _materialize_translated(path)
        return FileResponse(serve_path, filename=_translated_name(path.name))

    # If client passed `foo-translated.po` directly before it was materialized,
    # look up `foo.po` and materialize on demand.
    if filename.endswith("-translated.po"):
        source_candidate = _safe_path(filename[:-14] + ".po")
        if source_candidate.exists():
            serve_path = _materialize_translated(source_candidate)
            return FileResponse(serve_path, filename=Path(filename).name)

    raise HTTPException(404, "File not found")


@router.post("/bulk-download")
def bulk_download(req: BulkDownloadRequest, background_tasks: BackgroundTasks):
    if not req.filenames:
        raise HTTPException(400, "No files selected")

    tmp_fd, tmp_zip_path = tempfile.mkstemp(suffix=".zip")
    os.close(tmp_fd)
    Path(tmp_zip_path).unlink(missing_ok=True)
    added = 0

    try:
        with zipfile.ZipFile(tmp_zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for fname in req.filenames:
                src = _safe_path(fname)
                if not src.exists():
                    continue
                serve_path = _materialize_translated(src)
                zf.write(serve_path, arcname=_translated_name(src.name))
                added += 1
    except Exception:
        Path(tmp_zip_path).unlink(missing_ok=True)
        raise

    if added == 0:
        Path(tmp_zip_path).unlink(missing_ok=True)
        raise HTTPException(404, "None of the selected files exist")

    background_tasks.add_task(lambda p: Path(p).unlink(missing_ok=True), tmp_zip_path)
    return FileResponse(
        tmp_zip_path,
        media_type="application/zip",
        filename="po-translations.zip",
    )
