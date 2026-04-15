import pytest
from unittest.mock import AsyncMock, patch, MagicMock

def test_base_provider_interface():
    from backend.services.providers.base import BaseLLMProvider
    assert hasattr(BaseLLMProvider, "translate")
    assert hasattr(BaseLLMProvider, "stream_translate")
    assert hasattr(BaseLLMProvider, "list_models")

@pytest.mark.asyncio
async def test_lmstudio_list_models_parses_response():
    from backend.services.providers.lmstudio import LMStudioProvider
    provider = LMStudioProvider(base_url="http://localhost:1234", api_key="")
    mock_response = MagicMock()
    mock_response.json.return_value = {"data": [{"id": "llama-3"}, {"id": "mistral"}]}
    mock_response.raise_for_status = MagicMock()
    with patch("httpx.AsyncClient.get", new=AsyncMock(return_value=mock_response)):
        models = await provider.list_models()
    assert "llama-3" in models
    assert "mistral" in models

@pytest.mark.asyncio
async def test_ollama_list_models_parses_response():
    from backend.services.providers.ollama import OllamaProvider
    provider = OllamaProvider(base_url="http://localhost:11434")
    mock_response = MagicMock()
    mock_response.json.return_value = {"models": [{"name": "llama3:8b"}, {"name": "phi3"}]}
    mock_response.raise_for_status = MagicMock()
    with patch("httpx.AsyncClient.get", new=AsyncMock(return_value=mock_response)):
        models = await provider.list_models()
    assert "llama3:8b" in models
    assert "phi3" in models
