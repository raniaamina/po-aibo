from backend.services.text_cleaner import clean_translation_text
from backend.services.session_service import save_session, load_session


def test_clean_dict_envelope():
    assert clean_translation_text({"type": "text", "content": "Simpan"}) == "Simpan"


def test_clean_stringified_python_dict():
    assert clean_translation_text("{'type': 'text', 'content': 'Cosine'}") == "Cosine"


def test_clean_fenced_json_wrapper():
    raw = '```json\n{"translation": "Buka Berkas"}\n```'
    assert clean_translation_text(raw) == "Buka Berkas"


def test_clean_nested_list_blocks():
    raw = '[{"type": "text", "text": "Halo"}, {"type": "text", "text": "Dunia"}]'
    assert clean_translation_text(raw) == "Halo Dunia"


def test_preserves_po_placeholders_and_prose():
    msg = "Ada {count} berkas di %s (lihat {value})"
    assert clean_translation_text(msg) == msg
    assert clean_translation_text("{x | x > 0}") == "{x | x > 0}"


def test_session_auto_heals_wrapped_msgstr(isolated_data_dir):
    save_session("proj", {
        "filename": "app.po",
        "entries": [
            {"msgid": "Save", "msgstr": "{'type': 'text', 'content': 'Simpan'}", "translated": True}
        ],
    })
    loaded = load_session("proj")
    assert loaded["entries"][0]["msgstr"] == "Simpan"
