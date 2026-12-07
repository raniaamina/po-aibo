import json
from pathlib import Path
import backend.config as config
from backend.services.text_cleaner import clean_translation_text


def _session_path(project: str) -> Path:
    d = config.DATA_DIR / "sessions"
    d.mkdir(parents=True, exist_ok=True)
    safe = project.replace("/", "_")
    return d / f"{safe}.json"


def load_session(project: str) -> dict | None:
    path = _session_path(project)
    if not path.exists():
        return None
    try:
        with path.open() as f:
            data = json.load(f)
    except json.JSONDecodeError:
        return None

    if data and isinstance(data.get("entries"), list):
        modified = False
        for entry in data["entries"]:
            trans = entry.get("msgstr")
            if trans and isinstance(trans, (str, dict, list)):
                cleaned = clean_translation_text(trans)
                if cleaned != trans:
                    entry["msgstr"] = cleaned
                    modified = True
        if modified:
            save_session(project, data)

    return data


def save_session(project: str, data: dict) -> None:
    with _session_path(project).open("w") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def clear_session(project: str) -> None:
    path = _session_path(project)
    if path.exists():
        path.unlink()
