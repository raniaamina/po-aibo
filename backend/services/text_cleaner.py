import ast
import json
from typing import Any

_WRAPPER_TYPES = {"text", "output", "message"}
_WRAPPER_KEYS = ("translation", "translated", "result", "content", "text", "value")


def clean_translation_text(val: Any) -> str:
    """Extract pure translation text from wrapped LLM dicts, lists, or code fences.

    Preserves legitimate PO placeholders (e.g. ``{name}``, ``{0}``) and
    surrounding prose when the response is not a wrapper envelope.
    """
    if val is None:
        return ""
    if isinstance(val, (int, float)):
        return str(val)

    if isinstance(val, dict):
        if val.get("type") in _WRAPPER_TYPES:
            for k in ("content", "text", "value"):
                if k in val and val[k] is not None:
                    return clean_translation_text(val[k])
        for k in _WRAPPER_KEYS:
            if k in val and val[k] is not None:
                return clean_translation_text(val[k])
        return str(val)

    if isinstance(val, list):
        if len(val) == 1:
            return clean_translation_text(val[0])
        items = [clean_translation_text(x) for x in val if x is not None]
        return " ".join(item for item in items if item)

    if isinstance(val, str):
        s = val.strip()

        if s.startswith("```"):
            lines = s.split("\n")
            if len(lines) >= 3 and lines[-1].strip() == "```":
                s = "\n".join(lines[1:-1]).strip()
            elif len(lines) >= 2 and lines[0].startswith("```"):
                s = "\n".join(lines[1:]).strip()

        if (s.startswith("{") and s.endswith("}")) or (s.startswith("[") and s.endswith("]")):
            parsed = None
            try:
                parsed = json.loads(s)
            except Exception:
                try:
                    parsed = ast.literal_eval(s)
                except Exception:
                    parsed = None

            if isinstance(parsed, dict):
                has_wrapper = (
                    parsed.get("type") in _WRAPPER_TYPES
                    or any(k in parsed for k in _WRAPPER_KEYS)
                )
                if has_wrapper:
                    cleaned = clean_translation_text(parsed)
                    if cleaned:
                        return cleaned
            elif isinstance(parsed, list) and all(
                isinstance(item, dict) and (
                    item.get("type") in _WRAPPER_TYPES or any(k in item for k in _WRAPPER_KEYS)
                )
                for item in parsed
            ):
                cleaned = clean_translation_text(parsed)
                if cleaned:
                    return cleaned

        return val if val.strip() == s and not val.startswith("```") else s

    return str(val).strip()
