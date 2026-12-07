import io
import zipfile
from fastapi.testclient import TestClient
from backend.main import app


SAMPLE_PO = '''msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\\n"

msgid "Save"
msgstr "Simpan"

msgid "Open"
msgstr ""
'''


def test_list_files_natural_sort_and_progress(isolated_data_dir):
    client = TestClient(app)
    for name in ["doc_10.po", "doc_2.po", "doc_1.po"]:
        r = client.post("/api/files/upload", files={"file": (name, SAMPLE_PO.encode(), "text/plain")})
        assert r.status_code == 200

    listed = client.get("/api/files/").json()
    assert [item["filename"] for item in listed] == ["doc_1.po", "doc_2.po", "doc_10.po"]
    assert listed[0]["total"] == 2
    assert listed[0]["translated"] == 1
    assert listed[0]["remaining"] == 1
    assert listed[0]["percent"] == 50.0


def test_multi_file_upload_and_delete_cleans_translated(isolated_data_dir):
    client = TestClient(app)
    r = client.post(
        "/api/files/upload",
        files=[
            ("files", ("a.po", SAMPLE_PO.encode(), "text/plain")),
            ("files", ("b.po", SAMPLE_PO.encode(), "text/plain")),
        ],
    )
    assert r.status_code == 200
    assert r.json()["filenames"] == ["a.po", "b.po"]

    # Create translated output and verify delete cleans both
    translated = isolated_data_dir.DATA_DIR / "uploads" / "a-translated.po"
    translated.write_text(SAMPLE_PO)
    del_res = client.delete("/api/files/a.po")
    assert del_res.status_code == 200
    assert not translated.exists()


def test_download_materializes_from_session_and_bulk_zip(isolated_data_dir):
    from backend.services.session_service import save_session

    client = TestClient(app)
    client.post("/api/files/upload", files={"file": ("app.po", SAMPLE_PO.encode(), "text/plain")})
    save_session("app", {
        "filename": "app.po",
        "entries": [
            {"msgid": "Save", "msgstr": "Simpan"},
            {"msgid": "Open", "msgstr": "Buka"},
        ],
    })

    dl = client.get("/api/files/app.po/download")
    assert dl.status_code == 200
    assert "Buka" in dl.text

    bulk = client.post("/api/files/bulk-download", json={"filenames": ["app.po"]})
    assert bulk.status_code == 200
    with zipfile.ZipFile(io.BytesIO(bulk.content)) as zf:
        names = zf.namelist()
        assert names == ["app-translated.po"]
        assert "Buka" in zf.read("app-translated.po").decode()


def test_bulk_download_rejects_empty_selection(isolated_data_dir):
    client = TestClient(app)
    r = client.post("/api/files/bulk-download", json={"filenames": []})
    assert r.status_code == 400
