import pytest


def test_save_and_load_session(isolated_data_dir):
    from backend.services.session_service import save_session, load_session
    data = {"entries": [{"msgid": "Hello", "msgstr": "Halo", "status": "approved"}]}
    save_session("myproject", data)
    loaded = load_session("myproject")
    assert loaded["entries"][0]["msgstr"] == "Halo"


def test_clear_session(isolated_data_dir):
    from backend.services.session_service import save_session, load_session, clear_session
    save_session("myproject", {"entries": []})
    clear_session("myproject")
    assert load_session("myproject") is None
