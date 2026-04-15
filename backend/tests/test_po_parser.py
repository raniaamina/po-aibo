import tempfile, os
from pathlib import Path
import pytest

SAMPLE_PO = """
msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Hello"
msgstr ""

msgid "Submit"
msgstr "Kirim"

msgid "Cancel"
msgstr ""
"""

def _write_po(content: str) -> Path:
    f = tempfile.NamedTemporaryFile(suffix=".po", mode="w", delete=False, encoding="utf-8")
    f.write(content)
    f.close()
    return Path(f.name)

def test_parse_returns_entries(tmp_path):
    path = _write_po(SAMPLE_PO)
    from backend.services.po_parser import parse_po_file
    entries = parse_po_file(path)
    msgids = [e["msgid"] for e in entries]
    assert "Hello" in msgids
    assert "Submit" in msgids

def test_parse_marks_translated(tmp_path):
    path = _write_po(SAMPLE_PO)
    from backend.services.po_parser import parse_po_file
    entries = parse_po_file(path)
    submit = next(e for e in entries if e["msgid"] == "Submit")
    assert submit["msgstr"] == "Kirim"
    assert submit["translated"] is True

def test_parse_marks_untranslated(tmp_path):
    path = _write_po(SAMPLE_PO)
    from backend.services.po_parser import parse_po_file
    entries = parse_po_file(path)
    hello = next(e for e in entries if e["msgid"] == "Hello")
    assert hello["translated"] is False

def test_save_po_updates_msgstr(tmp_path):
    path = _write_po(SAMPLE_PO)
    from backend.services.po_parser import parse_po_file, save_po_file
    entries = parse_po_file(path)
    for e in entries:
        if e["msgid"] == "Hello":
            e["msgstr"] = "Halo"
    out = tmp_path / "out.po"
    save_po_file(path, entries, out)
    reloaded = parse_po_file(out)
    hello = next(e for e in reloaded if e["msgid"] == "Hello")
    assert hello["msgstr"] == "Halo"
