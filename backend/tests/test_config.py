import os
from pathlib import Path
import pytest

def test_data_dir_defaults_to_home(monkeypatch, tmp_path):
    monkeypatch.setenv("PO_AIBO_DATA_DIR", str(tmp_path))
    from importlib import reload
    import backend.config as config
    reload(config)
    assert config.DATA_DIR == tmp_path

def test_settings_load_returns_defaults_when_missing(tmp_path, monkeypatch):
    monkeypatch.setenv("PO_AIBO_DATA_DIR", str(tmp_path))
    from importlib import reload
    import backend.config as config; reload(config)
    settings = config.load_settings()
    assert settings["source_lang"] == "en"
    assert settings["target_lang"] == "id"
    assert settings["tone"] == "formal"
    assert settings["providers"] == []
    assert settings["active_provider"] is None

def test_settings_save_and_load_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setenv("PO_AIBO_DATA_DIR", str(tmp_path))
    from importlib import reload
    import backend.config as config; reload(config)
    data = {"source_lang": "en", "target_lang": "id", "tone": "casual",
            "providers": [], "active_provider": None}
    config.save_settings(data)
    loaded = config.load_settings()
    assert loaded["tone"] == "casual"
