import json
from pathlib import Path
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import backend.config as config
from backend.services.po_parser import parse_po_file, save_po_file
from backend.services.prompt_builder import build_system_prompt, build_user_message
from backend.services.glossary_service import load_glossary, merge_glossaries
from backend.services.rules_service import load_rules
from backend.services.session_service import load_session, save_session, clear_session
from backend.services.providers import build_provider

router = APIRouter(prefix="/translate", tags=["translation"])


def _uploads_dir() -> Path:
    return config.DATA_DIR / "uploads"


def _get_active_provider():
    settings = config.load_settings()
    active_id = settings.get("active_provider")
    if not active_id:
        raise HTTPException(400, "No active provider configured")
    provider_cfg = next(
        (p for p in settings.get("providers", []) if p["id"] == active_id), None
    )
    if not provider_cfg:
        raise HTTPException(400, f"Active provider '{active_id}' not found in settings")
    return build_provider(provider_cfg), settings, provider_cfg


def _build_prompt(settings: dict, project: str) -> str:
    global_glossary = load_glossary("global")
    project_glossary = load_glossary(project)
    glossary = merge_glossaries(global_glossary, project_glossary)
    global_rules = load_rules("global")
    project_rules = load_rules(project)
    return build_system_prompt(
        source_lang=settings.get("source_lang", "en"),
        target_lang=settings.get("target_lang", "id"),
        tone=settings.get("tone", "formal"),
        global_rules=global_rules,
        project_rules=project_rules,
        glossary=glossary,
    )


class LiveRequest(BaseModel):
    filename: str
    project: str
    msgid: str
    msgid_plural: str = ""
    model: str = ""


class MassRequest(BaseModel):
    filename: str
    project: str
    model: str = ""
    fresh: bool = False


class SaveRequest(BaseModel):
    filename: str
    entries: list[dict]


class ApproveRequest(BaseModel):
    filename: str
    msgid: str
    msgstr: str


@router.get("/live/entries")
def get_entries(filename: str):
    safe_name = Path(filename).name
    source_path = (_uploads_dir() / safe_name).resolve()
    if not source_path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    if not source_path.exists():
        raise HTTPException(404, "File not found")
    # If a translated output already exists, load entries from it so previous
    # translations are preserved and shown to the user
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    load_path = out_path if out_path.exists() else source_path
    return parse_po_file(load_path)


@router.patch("/live/approve")
def approve_entry(req: ApproveRequest):
    """Write a single approved translation directly to the output file."""
    safe_name = Path(req.filename).name
    source_path = (_uploads_dir() / safe_name).resolve()
    if not source_path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    if not source_path.exists():
        raise HTTPException(404, "File not found")
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    # Read from output if it exists (incremental), otherwise from source
    base_path = out_path if out_path.exists() else source_path
    save_po_file(base_path, [{"msgid": req.msgid, "msgstr": req.msgstr}], out_path)
    return {"saved": out_name}


@router.post("/live/stream")
async def live_stream(req: LiveRequest):
    """Stream translation for a single entry via SSE."""
    provider, settings, provider_cfg = _get_active_provider()
    system_prompt = _build_prompt(settings, req.project)
    model = req.model or provider_cfg.get("model", "")

    async def event_stream():
        try:
            async for token in provider.stream_translate(system_prompt, build_user_message(req.msgid, req.msgid_plural), model):
                data = json.dumps({"token": token})
                yield f"data: {data}\n\n"
            yield 'data: {"done": true}\n\n'
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


# In-memory stop flags per project
_stop_flags: dict[str, bool] = {}


@router.post("/mass/stop/{project}")
def stop_mass_translate(project: str):
    _stop_flags[project] = True
    return {"stopped": project}


@router.post("/mass/start")
async def mass_translate(req: MassRequest):
    """Translate all entries, streaming SSE progress events."""
    provider, settings, provider_cfg = _get_active_provider()
    system_prompt = _build_prompt(settings, req.project)
    model = req.model or provider_cfg.get("model", "")

    safe_name = Path(req.filename).name
    source_path = (_uploads_dir() / safe_name).resolve()
    if not source_path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    if not source_path.exists():
        raise HTTPException(404, "PO file not found")
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    if req.fresh:
        if out_path.exists():
            out_path.unlink()
        clear_session(req.project)
        load_path = source_path
    else:
        load_path = out_path if out_path.exists() else source_path

    entries = parse_po_file(load_path)
    if req.fresh:
        for e in entries:
            e["msgstr"] = ""
            e["translated"] = False
    _stop_flags[req.project] = False

    SAVE_EVERY = 5  # persist progress every N entries so a disconnect/stop loses ≤ N entries

    def _persist(results: list[dict]) -> None:
        save_session(req.project, {"filename": req.filename, "entries": results})
        translated_only = [e for e in results if e.get("msgstr")]
        if translated_only:
            save_po_file(source_path, translated_only, out_path)

    async def event_stream():
        results: list[dict] = []
        total = len(entries)
        yield f"data: {json.dumps({'total': total})}\n\n"

        try:
            for i, entry in enumerate(entries):
                if _stop_flags.get(req.project):
                    _persist(results)
                    yield f"data: {json.dumps({'stopped': True, 'done': True})}\n\n"
                    return

                if entry["translated"]:
                    entry["status"] = "skipped_already_translated"
                    results.append(entry)
                else:
                    try:
                        translated = await provider.translate(
                            system_prompt,
                            build_user_message(entry["msgid"], entry.get("msgid_plural", "")),
                            model,
                        )
                        entry["msgstr"] = translated
                        entry["status"] = "translated"
                    except Exception as e:
                        entry["status"] = "failed"
                        entry["error"] = str(e)
                    results.append(entry)

                if (i + 1) % SAVE_EVERY == 0:
                    _persist(results)

                yield f"data: {json.dumps({'index': i, 'total': total, 'entry': entry})}\n\n"

            _persist(results)
            yield f"data: {json.dumps({'done': True, 'total': total})}\n\n"
        finally:
            # Client may have disconnected mid-stream (Back button, refresh).
            # Make sure whatever we got is on disk before the generator dies.
            if results:
                _persist(results)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.get("/mass/session/{project}")
def get_session(project: str):
    session = load_session(project)
    if not session:
        raise HTTPException(404, "No session found for this project")
    return session


@router.post("/export")
def export_translated(req: SaveRequest):
    safe_name = Path(req.filename).name
    source_path = (_uploads_dir() / safe_name).resolve()
    if not source_path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    save_po_file(source_path, req.entries, out_path)
    return {"filename": out_name}
