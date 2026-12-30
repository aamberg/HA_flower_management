"""AskAI service adapter (HA native ai_task.generate_data + direct API fallback).

Security & runtime guarantees:
- API keys are read exclusively from ConfigEntry.options and redacted from all logs/errors.
- Direct HTTP calls enforce timeouts, response body size caps, and allow_redirects=False
  so Authorization / API key headers are never forwarded across redirects.
- Allows https:// for any endpoint and http:// for local/LAN endpoints (e.g. Ollama).
- Strictly validates and clamps structured AI JSON outputs before persisting or returning.
"""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .ai_errors import (
    AI_HTTP_TIMEOUT_SECONDS,
    AI_LOCAL_HTTP_TIMEOUT_SECONDS,
    AI_MAX_RESPONSE_BYTES,
    AI_MODELS_TIMEOUT_SECONDS,
    DEFAULT_GEMINI_BASE_URL,
    AiNotConfiguredError,
    AiServiceError,
    clamp_ai_timeout_seconds,
    diagnose_ai_error,
    format_request_error,
    overloaded_message,
    redact_secret,
    resolve_openai_chat_completions_url,
    resolve_openai_models_url,
    validate_ai_base_url,
)
from .ai_parsing import (
    AI_TASK_STRUCTURE,
    build_plant_prompt,
    parse_and_clamp_ai_result,
)
from .ai_parsing import (
    GEMINI_RESPONSE_SCHEMA as _GEMINI_RESPONSE_SCHEMA,
)
from .ai_providers import (
    AI_VISION_MAX_SIDE_PX,
    call_gemini_direct,
    call_ha_ai_task,
    call_openai_compatible_direct,
    read_bounded_json,
)
from .const import (
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_HA_TASK,
    AI_PROVIDER_OPENAI,
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    CONF_AI_IS_LOCAL,
    CONF_AI_MODEL,
    CONF_AI_PROVIDER,
    CONF_AI_TASK_ENTITY_ID,
    CONF_AI_TIMEOUT_SECONDS,
    DEFAULT_AI_TIMEOUT_SECONDS,
    DEFAULT_GEMINI_MODEL,
    DEFAULT_OPENAI_MODEL,
)

__all__ = [
    "AI_HTTP_TIMEOUT_SECONDS",
    "AI_LOCAL_HTTP_TIMEOUT_SECONDS",
    "AI_MAX_RESPONSE_BYTES",
    "AI_MODELS_TIMEOUT_SECONDS",
    "AI_TASK_STRUCTURE",
    "AI_VISION_MAX_SIDE_PX",
    "DEFAULT_GEMINI_BASE_URL",
    "_GEMINI_RESPONSE_SCHEMA",
    "AiNotConfiguredError",
    "AiServiceError",
    "async_generate_plant_advice",
    "async_list_openai_models",
    "async_test_ai_connection",
    "build_plant_prompt",
    "clamp_ai_timeout_seconds",
    "diagnose_ai_error",
    "parse_and_clamp_ai_result",
    "redact_secret",
    "resolve_openai_chat_completions_url",
    "resolve_openai_models_url",
    "validate_ai_base_url",
]


def _not_configured_message(language: str) -> str:
    """Return a localized guidance message when no AI backend is configured."""
    if language == "de":
        return (
            "AskAI ist nicht konfiguriert. Richte entweder eine Home-Assistant-KI-Integration "
            "(ai_task) ein oder hinterlege einen API-Schlüssel in den Optionen von Flower Management."
        )
    return (
        "AskAI is not configured. Please set up a Home Assistant AI integration (ai_task) "
        "or configure a direct API key in Flower Management's Options."
    )


async def async_generate_plant_advice(  # noqa: PLR0913 - keyword-only hint args keep existing callers backwards compatible
    hass: HomeAssistant,
    *,
    options: dict[str, Any],
    flower: dict[str, Any],
    room_name: str | None,
    language: str = "en",
    photo_path: Path | None = None,
    photo_bytes: bytes | None = None,
    hint_name: str | None = None,
    hint_species: str | None = None,
) -> dict[str, Any]:
    """Run AskAI using configured direct provider override or HA ai_task.generate_data."""
    lang = "de" if language == "de" else "en"
    has_photo = bool(photo_bytes) or (
        photo_path is not None and await hass.async_add_executor_job(photo_path.is_file)
    )
    prompt = build_plant_prompt(
        flower=flower,
        room_name=room_name,
        language=lang,
        has_photo=has_photo,
        hint_name=hint_name,
        hint_species=hint_species,
    )

    provider = str(options.get(CONF_AI_PROVIDER) or AI_PROVIDER_HA_TASK)
    api_key = str(options.get(CONF_AI_API_KEY) or "").strip()
    base_url = str(options.get(CONF_AI_BASE_URL) or "").strip() or None
    model = str(options.get(CONF_AI_MODEL) or "").strip()
    ai_task_entity_id = str(options.get(CONF_AI_TASK_ENTITY_ID) or "").strip() or None
    raw_timeout = options.get(CONF_AI_TIMEOUT_SECONDS)
    timeout_override = clamp_ai_timeout_seconds(raw_timeout) if raw_timeout is not None else None

    # 1. Direct provider override when configured in Options Flow
    if provider == AI_PROVIDER_GEMINI and api_key:
        # ai_base_url is exclusively for OpenAI-compatible endpoints; never forward
        # Gemini credentials to a leftover OpenAI/local URL.
        try:
            return await call_gemini_direct(
                hass,
                prompt=prompt,
                api_key=api_key,
                model=model or DEFAULT_GEMINI_MODEL,
                base_url=None,
                photo_bytes=photo_bytes,
            )
        except AiServiceError as err:
            if err.status_code == 503:
                raise AiServiceError(overloaded_message(lang), status_code=503) from err
            raise

    if provider == AI_PROVIDER_OPENAI and api_key:
        try:
            return await call_openai_compatible_direct(
                hass,
                prompt=prompt,
                api_key=api_key,
                model=model or DEFAULT_OPENAI_MODEL,
                base_url=base_url,
                photo_bytes=photo_bytes,
                timeout_seconds_override=timeout_override,
            )
        except AiServiceError as err:
            if err.status_code == 503:
                raise AiServiceError(overloaded_message(lang), status_code=503) from err
            raise

    # 2. Primary HA native ai_task.generate_data
    if hass.services.has_service("ai_task", "generate_data"):
        return await call_ha_ai_task(
            hass,
            prompt=prompt,
            ai_task_entity_id=ai_task_entity_id,
            photo_path=photo_path,
        )

    # 3. Neither configured
    raise AiNotConfiguredError(_not_configured_message(lang))


async def async_list_openai_models(
    hass: HomeAssistant,
    *,
    base_url: str | None,
    api_key: str = "",
) -> list[str]:
    """Fetch available model IDs from an OpenAI-compatible /models endpoint."""
    endpoint = resolve_openai_models_url(base_url)
    headers: dict[str, str] = {}
    if api_key.strip():
        headers["Authorization"] = f"Bearer {api_key.strip()}"

    session = async_get_clientsession(hass)
    timeout = aiohttp.ClientTimeout(total=AI_MODELS_TIMEOUT_SECONDS)
    try:
        async with session.get(
            endpoint,
            headers=headers,
            timeout=timeout,
            allow_redirects=False,
        ) as resp:
            if 300 <= resp.status < 400:
                raise AiServiceError(
                    "AI provider attempted an HTTP redirect (blocked for credential safety)"
                )
            data = await read_bounded_json(resp, api_key=api_key)
    except AiServiceError:
        raise
    except Exception as err:
        raise AiServiceError(
            format_request_error(
                "Model list",
                err,
                api_key,
                timeout_seconds=AI_MODELS_TIMEOUT_SECONDS,
            )
        ) from err

    raw_models = data.get("data")
    if not isinstance(raw_models, list):
        return []
    ids: list[str] = []
    seen: set[str] = set()
    for item in raw_models:
        if isinstance(item, dict) and isinstance(item.get("id"), str):
            model_id = item["id"].strip()
            if model_id and model_id not in seen:
                seen.add(model_id)
                ids.append(model_id)
    return sorted(ids)


async def async_test_ai_connection(
    hass: HomeAssistant,
    *,
    options: dict[str, Any],
    language: str = "en",
) -> dict[str, Any]:
    """Run a lightweight connectivity & JSON-output test against the configured AI provider."""
    lang = "de" if language == "de" else "en"
    provider = str(options.get(CONF_AI_PROVIDER) or AI_PROVIDER_HA_TASK)
    model = str(options.get(CONF_AI_MODEL) or "").strip()
    if not model:
        if provider == AI_PROVIDER_GEMINI:
            model = DEFAULT_GEMINI_MODEL
        elif provider == AI_PROVIDER_OPENAI:
            model = DEFAULT_OPENAI_MODEL
        else:
            model = str(options.get(CONF_AI_TASK_ENTITY_ID) or "ai_task").strip() or "ai_task"

    is_local = provider == AI_PROVIDER_OPENAI and bool(options.get(CONF_AI_IS_LOCAL, False))
    timeout_s = clamp_ai_timeout_seconds(
        options.get(CONF_AI_TIMEOUT_SECONDS),
        default=DEFAULT_AI_TIMEOUT_SECONDS,
    )
    sample_flower = {
        "name": "Connection Test Plant",
        "species": "Monstera deliciosa",
        "watering_interval_days": 7,
        "watering_history": [],
    }
    started = time.monotonic()
    try:
        result = await async_generate_plant_advice(
            hass,
            options=options,
            flower=sample_flower,
            room_name="Living Room",
            language=lang,
            photo_path=None,
            photo_bytes=None,
        )
    except AiServiceError as err:
        hint = diagnose_ai_error(
            str(err),
            language=lang,
            is_local=is_local,
            timeout_seconds=timeout_s,
            provider=provider,
        )
        raise AiServiceError(f"{err}\n\n{hint}") from err

    elapsed_ms = max(1, int((time.monotonic() - started) * 1000))
    return {
        "ok": True,
        "provider": provider,
        "model": model,
        "latency_ms": elapsed_ms,
        "summary_preview": str(result.get("care_summary", ""))[:120],
    }
