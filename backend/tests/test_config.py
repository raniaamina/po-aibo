import pytest


def test_data_dir_defaults_to_home(isolated_data_dir, tmp_path):
    assert isolated_data_dir.DATA_DIR == tmp_path


def test_settings_load_returns_defaults_when_missing(isolated_data_dir):
    settings = isolated_data_dir.load_settings()
    assert settings["source_lang"] == "en"
    assert settings["target_lang"] == "id"
    assert settings["tone"] == "formal"
    assert settings["providers"] == []
    assert settings["active_provider"] is None


def test_settings_save_and_load_roundtrip(isolated_data_dir):
    data = {"source_lang": "en", "target_lang": "id", "tone": "casual",
            "providers": [], "active_provider": None}
    isolated_data_dir.save_settings(data)
    loaded = isolated_data_dir.load_settings()
    assert loaded["tone"] == "casual"
