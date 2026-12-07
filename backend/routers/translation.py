import asyncio
import json
import re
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
from backend.services.text_cleaner import clean_translation_text

router = APIRouter(prefix="/translate", tags=["translation"])


def _uploads_dir() -> Path:
    return config.DATA_DIR / "uploads"


def _safe_source_path(filename: str) -> tuple[str, Path]:
    safe_name = Path(filename).name
    source_path = (_uploads_dir() / safe_name).resolve()
    if not source_path.is_relative_to(_uploads_dir().resolve()):
        raise HTTPException(400, "Invalid filename")
    return safe_name, source_path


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


def _build_prompt(settings: dict, project: str, overrides: dict | None = None) -> str:
    src = (overrides or {}).get("source_lang") or settings.get("source_lang", "en")
    tgt = (overrides or {}).get("target_lang") or settings.get("target_lang", "id")
    global_glossary = load_glossary("global")
    project_glossary = load_glossary(project)
    glossary = merge_glossaries(global_glossary, project_glossary)
    global_rules = load_rules("global")
    project_rules = load_rules(project)
    return build_system_prompt(
        source_lang=src,
        target_lang=tgt,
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
    comment: str = ""
    occurrences: list = []
    model: str = ""
    source_lang: str | None = None
    target_lang: str | None = None


class MassRequest(BaseModel):
    filename: str
    project: str
    model: str = ""
    fresh: bool = False
    concurrency: int = 4
    retry_failed: bool = True
    source_lang: str | None = None
    target_lang: str | None = None


class SaveRequest(BaseModel):
    filename: str
    entries: list[dict]


class ApproveRequest(BaseModel):
    filename: str
    msgid: str
    msgstr: str
    fuzzy: bool = False


class ReplaceRequest(BaseModel):
    filename: str
    project: str
    find: str
    replace: str
    match_case: bool = False


@router.get("/live/entries")
def get_entries(filename: str):
    safe_name, source_path = _safe_source_path(filename)
    if not source_path.exists():
        raise HTTPException(404, "File not found")
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    load_path = out_path if out_path.exists() else source_path
    return parse_po_file(load_path)


@router.patch("/live/approve")
def approve_entry(req: ApproveRequest):
    """Write a single approved translation directly to the output file."""
    safe_name, source_path = _safe_source_path(req.filename)
    if not source_path.exists():
        raise HTTPException(404, "File not found")
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    base_path = out_path if out_path.exists() else source_path
    cleaned_msgstr = clean_translation_text(req.msgstr)
    save_po_file(
        base_path,
        [{"msgid": req.msgid, "msgstr": cleaned_msgstr, "fuzzy": req.fuzzy}],
        out_path,
    )
    return {"saved": out_name, "msgstr": cleaned_msgstr, "fuzzy": req.fuzzy}


@router.post("/live/stream")
async def live_stream(req: LiveRequest):
    """Stream translation for a single entry via SSE."""
    provider, settings, provider_cfg = _get_active_provider()
    system_prompt = _build_prompt(
        settings,
        req.project,
        {"source_lang": req.source_lang, "target_lang": req.target_lang},
    )
    model = req.model or provider_cfg.get("model", "")

    async def event_stream():
        try:
            async for token in provider.stream_translate(
                system_prompt,
                build_user_message(
                    req.msgid,
                    req.msgid_plural,
                    comment=req.comment,
                    occurrences=req.occurrences,
                ),
                model,
            ):
                data = json.dumps({"token": token})
                yield f"data: {data}\n\n"
            yield 'data: {"done": true}\n\n'
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


# In-memory control flags per project
_stop_flags: dict[str, bool] = {}
_pause_flags: dict[str, bool] = {}


@router.post("/mass/pause/{project}")
def pause_mass_translate(project: str):
    _pause_flags[project] = True
    return {"paused": True, "project": project}


@router.post("/mass/resume/{project}")
def resume_mass_translate(project: str):
    _pause_flags[project] = False
    return {"paused": False, "project": project}


@router.post("/mass/stop/{project}")
def stop_mass_translate(project: str):
    _stop_flags[project] = True
    _pause_flags[project] = False
    return {"stopped": project}


@router.post("/mass/start")
async def mass_translate(req: MassRequest):
    """Translate pending entries in parallel, streaming SSE progress events."""
    provider, settings, provider_cfg = _get_active_provider()
    system_prompt = _build_prompt(
        settings,
        req.project,
        {"source_lang": req.source_lang, "target_lang": req.target_lang},
    )
    model = req.model or provider_cfg.get("model", "")

    safe_name, source_path = _safe_source_path(req.filename)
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
            e.pop("status", None)
            e.pop("error", None)
    else:
        for e in entries:
            if e.get("translated"):
                e["status"] = "skipped_already_translated"

    _stop_flags[req.project] = False
    _pause_flags[req.project] = False

    concurrency = max(1, min(16, req.concurrency))
    SAVE_EVERY = 3

    def _persist(current_entries: list[dict]) -> None:
        save_session(req.project, {"filename": req.filename, "entries": current_entries})
        translated_only = [e for e in current_entries if (e.get("msgstr") or "").strip()]
        if translated_only:
            save_po_file(source_path, translated_only, out_path)

    async def event_stream():
        total = len(entries)
        yield f"data: {json.dumps({'total': total, 'entries': entries})}\n\n"

        pending_indices = [i for i, e in enumerate(entries) if not e.get("translated")]
        done_count = total - len(pending_indices)
        since_save = 0
        persist_lock = asyncio.Lock()
        event_queue: asyncio.Queue = asyncio.Queue()

        work_queue: asyncio.Queue[int] = asyncio.Queue()
        for idx in pending_indices:
            work_queue.put_nowait(idx)

        async def _wait_if_paused() -> bool:
            while _pause_flags.get(req.project):
                if _stop_flags.get(req.project):
                    return True
                await asyncio.sleep(0.25)
            return bool(_stop_flags.get(req.project))

        async def _translate_one(idx: int) -> None:
            nonlocal done_count, since_save
            entry = entries[idx]
            try:
                translated = await provider.translate(
                    system_prompt,
                    build_user_message(
                        entry["msgid"],
                        entry.get("msgid_plural", ""),
                        comment=entry.get("comment", ""),
                        occurrences=entry.get("occurrences"),
                    ),
                    model,
                )
                cleaned = clean_translation_text(translated)
                async with persist_lock:
                    entry["msgstr"] = cleaned
                    entry["translated"] = bool(cleaned.strip())
                    entry["status"] = "translated" if entry["translated"] else "failed"
                    if entry["translated"]:
                        entry.pop("error", None)
                    else:
                        entry["error"] = "Empty translation returned"
            except Exception as exc:
                async with persist_lock:
                    entry["status"] = "failed"
                    entry["error"] = str(exc)

            async with persist_lock:
                done_count += 1
                since_save += 1
                if since_save >= SAVE_EVERY:
                    _persist(entries)
                    since_save = 0
                current_done = done_count

            await event_queue.put({
                "index": idx,
                "doneCount": current_done,
                "total": total,
                "entry": dict(entry),
            })

        async def worker(q: asyncio.Queue):
            while not q.empty():
                if await _wait_if_paused():
                    break
                try:
                    idx = q.get_nowait()
                except asyncio.QueueEmpty:
                    break
                try:
                    await _translate_one(idx)
                finally:
                    q.task_done()

        async def run_pipeline():
            nonlocal done_count
            try:
                workers = [asyncio.create_task(worker(work_queue)) for _ in range(concurrency)]
                await asyncio.gather(*workers, return_exceptions=True)

                # Auto-retry failed/empty entries once (unless stopped)
                if req.retry_failed and not _stop_flags.get(req.project):
                    failed_indices = [
                        i for i, e in enumerate(entries)
                        if e.get("status") == "failed" or not (e.get("msgstr") or "").strip()
                    ]
                    if failed_indices:
                        retry_q: asyncio.Queue[int] = asyncio.Queue()
                        for idx in failed_indices:
                            retry_q.put_nowait(idx)
                        async with persist_lock:
                            done_count = max(0, done_count - len(failed_indices))
                        retry_workers = [asyncio.create_task(worker(retry_q)) for _ in range(concurrency)]
                        await asyncio.gather(*retry_workers, return_exceptions=True)
            finally:
                await event_queue.put(None)

        pipeline_task = asyncio.create_task(run_pipeline())

        try:
            while True:
                item = await event_queue.get()
                if item is None:
                    break
                yield f"data: {json.dumps(item)}\n\n"

            _persist(entries)
            if _stop_flags.get(req.project):
                yield f"data: {json.dumps({'stopped': True, 'done': True, 'total': total})}\n\n"
            else:
                yield f"data: {json.dumps({'done': True, 'total': total})}\n\n"
        finally:
            if not pipeline_task.done():
                pipeline_task.cancel()
            if entries:
                _persist(entries)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.get("/mass/session/{project}")
def get_session(project: str):
    session = load_session(project)
    if not session:
        raise HTTPException(404, "No session found for this project")
    return session


@router.post("/replace")
def replace_in_mass(req: ReplaceRequest):
    """Find and replace across all translated entries in a session/output file."""
    if not req.find:
        raise HTTPException(400, "Find text cannot be empty")
    safe_name, source_path = _safe_source_path(req.filename)
    if not source_path.exists():
        raise HTTPException(404, "PO file not found")

    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name

    session = load_session(req.project)
    if session and isinstance(session.get("entries"), list):
        entries = session["entries"]
    else:
        load_path = out_path if out_path.exists() else source_path
        entries = parse_po_file(load_path)

    flags = 0 if req.match_case else re.IGNORECASE
    pattern = re.compile(re.escape(req.find), flags)

    replaced_count = 0
    updated_entries = 0
    for entry in entries:
        text = entry.get("msgstr") or ""
        if pattern.search(text):
            new_text, n = pattern.subn(req.replace, text)
            if n > 0:
                entry["msgstr"] = new_text
                entry["translated"] = bool(new_text.strip())
                if entry["translated"]:
                    entry["status"] = "translated"
                replaced_count += n
                updated_entries += 1

    if replaced_count > 0:
        save_session(req.project, {"filename": req.filename, "entries": entries})
        translated_only = [e for e in entries if (e.get("msgstr") or "").strip()]
        if translated_only:
            save_po_file(source_path, translated_only, out_path)

    return {
        "replaced_count": replaced_count,
        "updated_entries": updated_entries,
        "entries": entries,
    }


@router.post("/export")
def export_translated(req: SaveRequest):
    safe_name, source_path = _safe_source_path(req.filename)
    if not source_path.exists():
        raise HTTPException(404, "PO file not found")
    out_name = safe_name.replace(".po", "-translated.po")
    out_path = _uploads_dir() / out_name
    cleaned_entries = [{**e, "msgstr": clean_translation_text(e.get("msgstr", ""))} for e in req.entries]
    save_po_file(source_path, cleaned_entries, out_path)
    return {"filename": out_name}
