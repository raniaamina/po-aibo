import time
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
import backend.config as config
from backend.services.providers import build_provider

router = APIRouter(prefix="/providers", tags=["providers"])


class ProviderConfig(BaseModel):
    id: str
    type: str
    label: str
    base_url: str = ""
    api_key: str = ""
    model: str = ""


def _normalize_active(settings: dict) -> bool:
    """If active_provider is null/invalid and there's exactly one provider with a model, promote it. Returns True if changed."""
    providers = settings.get("providers", [])
    active = settings.get("active_provider")
    valid = active and any(p["id"] == active for p in providers)
    if valid:
        return False
    with_model = [p for p in providers if p.get("model")]
    if len(with_model) == 1:
        settings["active_provider"] = with_model[0]["id"]
        return True
    if not providers and active:
        settings["active_provider"] = None
        return True
    return False


@router.get("/")
def list_providers():
    settings = config.load_settings()
    if _normalize_active(settings):
        config.save_settings(settings)
    return settings.get("providers", [])


@router.post("/")
def save_provider(provider: ProviderConfig):
    settings = config.load_settings()
    providers = settings.get("providers", [])
    existing = next((i for i, p in enumerate(providers) if p["id"] == provider.id), None)
    if existing is not None:
        providers[existing] = provider.model_dump()
    else:
        providers.append(provider.model_dump())
    settings["providers"] = providers
    if not settings.get("active_provider") and provider.model:
        settings["active_provider"] = provider.id
    config.save_settings(settings)
    return provider


@router.delete("/{provider_id}")
def delete_provider(provider_id: str):
    settings = config.load_settings()
    remaining = [p for p in settings.get("providers", []) if p["id"] != provider_id]
    settings["providers"] = remaining
    if settings.get("active_provider") == provider_id:
        settings["active_provider"] = remaining[0]["id"] if remaining else None
    config.save_settings(settings)
    return {"deleted": provider_id, "active_provider": settings.get("active_provider")}


@router.get("/{provider_id}/health")
async def get_health(provider_id: str):
    settings = config.load_settings()
    provider_cfg = next((p for p in settings.get("providers", []) if p["id"] == provider_id), None)
    if not provider_cfg:
        raise HTTPException(404, "Provider not found")
    started = time.perf_counter()
    try:
        provider = build_provider(provider_cfg)
        online = await provider.health_check()
    except Exception:
        online = False
    latency_ms = int((time.perf_counter() - started) * 1000)
    return {"online": online, "latency_ms": latency_ms}


@router.get("/{provider_id}/models")
async def get_models(provider_id: str):
    settings = config.load_settings()
    provider_cfg = next((p for p in settings.get("providers", []) if p["id"] == provider_id), None)
    if not provider_cfg:
        raise HTTPException(404, "Provider not found")
    try:
        provider = build_provider(provider_cfg)
        models = await provider.list_models()
        return {"models": models}
    except Exception as e:
        raise HTTPException(503, f"Could not reach provider: {e}")


@router.patch("/{provider_id}/model")
def set_provider_model(provider_id: str, body: dict):
    model = body.get("model", "")
    settings = config.load_settings()
    for p in settings.get("providers", []):
        if p["id"] == provider_id:
            p["model"] = model
            break
    else:
        raise HTTPException(404, "Provider not found")
    if model and not settings.get("active_provider"):
        settings["active_provider"] = provider_id
    config.save_settings(settings)
    return {"model": model, "active_provider": settings.get("active_provider")}


@router.post("/active/{provider_id}")
def set_active_provider(provider_id: str):
    settings = config.load_settings()
    provider_cfg = next((p for p in settings.get("providers", []) if p["id"] == provider_id), None)
    if not provider_cfg:
        raise HTTPException(404, "Provider not found")
    if not provider_cfg.get("model"):
        raise HTTPException(400, "Provider has no model selected. Pick a model before setting as default.")
    settings["active_provider"] = provider_id
    config.save_settings(settings)
    return {"active_provider": provider_id}
