from typing import AsyncIterator
import google.generativeai as genai
from .base import BaseLLMProvider

class GoogleAIProvider(BaseLLMProvider):
    def __init__(self, api_key: str, model: str = "gemini-1.5-pro"):
        self.api_key = api_key
        self.default_model = model
        genai.configure(api_key=api_key)

    async def list_models(self) -> list[str]:
        return ["gemini-1.5-pro", "gemini-1.5-flash", "gemini-2.0-flash"]

    async def translate(self, system_prompt: str, text: str, model: str) -> str:
        m = genai.GenerativeModel(
            model_name=model or self.default_model,
            system_instruction=system_prompt,
        )
        response = await m.generate_content_async(text)
        return response.text

    async def stream_translate(
        self, system_prompt: str, text: str, model: str
    ) -> AsyncIterator[str]:
        m = genai.GenerativeModel(
            model_name=model or self.default_model,
            system_instruction=system_prompt,
        )
        async for chunk in await m.generate_content_async(text, stream=True):
            if chunk.text:
                yield chunk.text
