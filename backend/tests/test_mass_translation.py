import json
from fastapi.testclient import TestClient
from backend.main import app
import backend.config as config


SAMPLE_PO = '''msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Save"
msgstr ""

msgid "Open"
msgstr ""

msgid "Close"
msgstr ""
'''


def _setup_provider(monkeypatch):
    import backend.routers.translation as tr

    class FakeProvider:
        def __init__(self):
            self.calls = []

        async def translate(self, system, user, model):
            self.calls.append(user)
            if '"Open"' in user and len([c for c in self.calls if '"Open"' in c]) == 1:
                raise RuntimeError("transient error")
            if '"Save"' in user:
                return "{'type': 'text', 'content': 'Simpan Berkas'}"
            if '"Open"' in user:
                return "Buka Berkas"
            return "Tutup Berkas"

        async def stream_translate(self, system, user, model):
            yield "Simpan"

    fake = FakeProvider()
    settings = {
        "source_lang": "en",
        "target_lang": "id",
        "tone": "formal",
        "active_provider": "p1",
        "providers": [{"id": "p1", "type": "custom", "name": "Fake", "model": "fake-1"}],
    }
    config.save_settings(settings)
    monkeypatch.setattr(tr, "_get_active_provider", lambda: (fake, settings, settings["providers"][0]))
    return fake


def test_mass_translate_parallel_retry_and_sanitize(isolated_data_dir, monkeypatch):
    _setup_provider(monkeypatch)
    client = TestClient(app)
    client.post("/api/files/upload", files={"file": ("app.po", SAMPLE_PO.encode(), "text/plain")})

    with client.stream(
        "POST",
        "/api/translate/mass/start",
        json={"filename": "app.po", "project": "app", "concurrency": 3, "retry_failed": True},
    ) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())

    assert '"done": true' in body
    session = client.get("/api/translate/mass/session/app").json()
    by_id = {e["msgid"]: e for e in session["entries"]}
    assert by_id["Save"]["msgstr"] == "Simpan Berkas"
    assert by_id["Open"]["msgstr"] == "Buka Berkas"
    assert by_id["Close"]["msgstr"] == "Tutup Berkas"


def test_replace_in_mass_updates_session_and_po(isolated_data_dir, monkeypatch):
    _setup_provider(monkeypatch)
    client = TestClient(app)
    client.post("/api/files/upload", files={"file": ("app.po", SAMPLE_PO.encode(), "text/plain")})

    with client.stream(
        "POST",
        "/api/translate/mass/start",
        json={"filename": "app.po", "project": "app", "concurrency": 2},
    ) as resp:
        list(resp.iter_lines())

    res = client.post(
        "/api/translate/replace",
        json={"filename": "app.po", "project": "app", "find": "Berkas", "replace": "Dokumen", "match_case": True},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["replaced_count"] == 3
    assert data["updated_entries"] == 3

    dl = client.get("/api/files/app.po/download")
    assert "Simpan Dokumen" in dl.text
    assert "Berkas" not in dl.text


def test_replace_rejects_empty_find(isolated_data_dir):
    client = TestClient(app)
    client.post("/api/files/upload", files={"file": ("app.po", SAMPLE_PO.encode(), "text/plain")})
    res = client.post(
        "/api/translate/replace",
        json={"filename": "app.po", "project": "app", "find": "", "replace": "X"},
    )
    assert res.status_code == 400
