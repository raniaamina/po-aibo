import pytest
from importlib import reload


@pytest.fixture(autouse=True)
def isolated_data_dir(monkeypatch, tmp_path):
    monkeypatch.setenv("PO_AIBO_DATA_DIR", str(tmp_path))
    import backend.config as config
    reload(config)
    yield config
    reload(config)  # restore to env state after test
