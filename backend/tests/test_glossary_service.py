import json, csv, io
import pytest
from pathlib import Path

def test_load_glossary_empty_when_missing(isolated_data_dir):
    from backend.services.glossary_service import load_glossary
    assert load_glossary("global") == []

def test_save_and_load_glossary(isolated_data_dir):
    from backend.services.glossary_service import load_glossary, save_glossary
    entries = [{"source": "Submit", "target": "Kirim"}]
    save_glossary("global", entries)
    loaded = load_glossary("global")
    assert loaded == entries

def test_merge_glossaries_project_wins(isolated_data_dir):
    from backend.services.glossary_service import merge_glossaries
    global_g = [{"source": "Submit", "target": "Kirim"}, {"source": "Cancel", "target": "Batal"}]
    project_g = [{"source": "Submit", "target": "Simpan"}]
    merged = merge_glossaries(global_g, project_g)
    submit = next(e for e in merged if e["source"] == "Submit")
    assert submit["target"] == "Simpan"  # project wins
    assert any(e["source"] == "Cancel" for e in merged)

def test_to_csv_roundtrip():
    from backend.services.glossary_service import to_csv, from_csv
    entries = [{"source": "Hello", "target": "Halo"}, {"source": "Submit", "target": "Kirim"}]
    csv_text = to_csv(entries)
    parsed = from_csv(csv_text)
    assert parsed == entries

def test_from_csv_rejects_missing_header():
    from backend.services.glossary_service import from_csv
    with pytest.raises(ValueError, match="header"):
        from_csv("Hello,Halo\nSubmit,Kirim")
