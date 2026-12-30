"""Hardened HTTP & Home Assistant ai_task transport adapters for AskAI."""

from __future__ import annotations

import base64
import io
import json
from pathlib import Path
from typing import Any

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from PIL import Image

from .ai_errors import (
    AI_HTTP_TIMEOUT_SECONDS,
    AI_MAX_RESPONSE_BYTES,
    DEFAULT_GEMINI_BASE_URL,
    AiServiceError,
    clamp_ai_timeout_seconds,
    format_request_error,
    redact_secret,
    resolve_openai_chat_completions_url,
    timeout_for_endpoint,
    validate_ai_base_url,
)
from .ai_parsing import (
    AI_TASK_STRUCTURE,
    GEMINI_RESPONSE_SCHEMA,
    parse_and_clamp_ai_result,
)

AI_VISION_MAX_SIDE_PX = 768


async def read_bounded_json(
    response: Any,
    *,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Read an aiohttp response body up to AI_MAX_RESPONSE_BYTES and parse JSON.

    Loops until EOF because aiohttp.StreamReader.read(n) with n > 0 may return
    a partial chunk rather than the full response body.
    """
    chunks: list[bytes] = []
    total = 0
    limit = AI_MAX_RESPONSE_BYTES + 1
    while total < limit:
        chunk = await response.content.read(min(65536, limit - total))
        if not chunk:
            break
        chunks.append(chunk)
        total += len(chunk)
    raw = b"".join(chunks)
    if len(raw) > AI_MAX_RESPONSE_BYTES:
        raise AiServiceError("AI provider response exceeded maximum allowed size")

    text = raw.decode("utf-8", errors="replace")
    if response.status >= 400:
        safe_excerpt = redact_secret(text[:300], api_key)
        raise AiServiceError(
            f"AI provider returned HTTP {response.status}: {safe_excerpt}",
            status_code=response.status,
        )

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as err:
        raise AiServiceError("AI provider returned non-JSON response") from err
    if not isinstance(parsed, dict):
        raise AiServiceError("AI provider returned unexpected JSON payload")
    return parsed


async def call_ha_ai_task(
    hass: HomeAssistant,
    *,
    prompt: str,
    ai_task_entity_id: str | None,
    photo_path: Path | None,
) -> dict[str, Any]:
    """Invoke Home Assistant's native ai_task.generate_data service."""
    service_data: dict[str, Any] = {
        "task_name": "flower_management_plant_care",
        "instructions": prompt,
        "structure": AI_TASK_STRUCTURE,
    }
    if ai_task_entity_id:
        service_data["entity_id"] = ai_task_entity_id
    if photo_path is not None and await hass.async_add_executor_job(photo_path.is_file):
        service_data["attachments"] = [
            {
                "path": str(photo_path),
                "mime_type": "image/webp",
            }
        ]

    try:
        response = await hass.services.async_call(
            "ai_task",
            "generate_data",
            service_data,
            blocking=True,
            return_response=True,
        )
    except Exception as err:
        raise AiServiceError(
            f"Home Assistant ai_task.generate_data failed: {redact_secret(str(err))}"
        ) from err

    if isinstance(response, dict) and "data" in response:
        return parse_and_clamp_ai_result(response["data"])
    return parse_and_clamp_ai_result(response)


async def call_gemini_direct(
    hass: HomeAssistant,
    *,
    prompt: str,
    api_key: str,
    model: str,
    base_url: str | None,
    photo_bytes: bytes | None,
) -> dict[str, Any]:
    """Call Google Gemini generateContent API directly with hardened HTTP settings."""
    root_url = validate_ai_base_url(base_url or DEFAULT_GEMINI_BASE_URL)
    endpoint = f"{root_url}/models/{model}:generateContent"

    parts: list[dict[str, Any]] = [{"text": prompt}]
    if photo_bytes:
        parts.append(
            {
                "inline_data": {
                    "mime_type": "image/webp",
                    "data": base64.b64encode(photo_bytes).decode("ascii"),
                }
            }
        )

    body = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": GEMINI_RESPONSE_SCHEMA,
        },
    }
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }

    session = async_get_clientsession(hass)
    timeout = aiohttp.ClientTimeout(total=AI_HTTP_TIMEOUT_SECONDS)
    try:
        async with session.post(
            endpoint,
            json=body,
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
        raise AiServiceError(format_request_error("Gemini", err, api_key)) from err

    try:
        candidates = data.get("candidates") or []
        content_parts = candidates[0]["content"]["parts"]
        text_out = content_parts[0]["text"]
    except (IndexError, KeyError, TypeError) as err:
        raise AiServiceError("Gemini returned an unexpected response structure") from err

    return parse_and_clamp_ai_result(text_out)


def _photo_bytes_to_jpeg_data_url(photo_bytes: bytes) -> str:
    """Re-encode stored WebP photo bytes as JPEG for OpenAI-compatible vision APIs.

    Many OpenAI-compatible servers (e.g. LM Studio) only accept JPEG/PNG in
    `image_url.url` data URIs and reject `image/webp`.
    """
    with Image.open(io.BytesIO(photo_bytes)) as img:
        if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
            rgba = img.convert("RGBA")
            background = Image.new("RGB", rgba.size, (255, 255, 255))
            background.paste(rgba, mask=rgba.getchannel("A"))
            rgb = background
        else:
            rgb = img.convert("RGB")
        rgb.thumbnail((AI_VISION_MAX_SIDE_PX, AI_VISION_MAX_SIDE_PX))
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=85)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


async def call_openai_compatible_direct(
    hass: HomeAssistant,
    *,
    prompt: str,
    api_key: str,
    model: str,
    base_url: str | None,
    photo_bytes: bytes | None,
    timeout_seconds_override: int | None = None,
) -> dict[str, Any]:
    """Call an OpenAI-compatible /chat/completions endpoint (including LM Studio / Ollama)."""
    endpoint = resolve_openai_chat_completions_url(base_url)

    if photo_bytes:
        image_data_url = await hass.async_add_executor_job(
            _photo_bytes_to_jpeg_data_url, photo_bytes
        )
        user_content: Any = [
            {"type": "text", "text": prompt},
            {
                "type": "image_url",
                "image_url": {"url": image_data_url},
            },
        ]
    else:
        user_content = prompt

    body: dict[str, Any] = {
        "model": model,
        "messages": [{"role": "user", "content": user_content}],
        "response_format": {"type": "json_object"},
    }
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
    }

    session = async_get_clientsession(hass)
    timeout_seconds = (
        clamp_ai_timeout_seconds(timeout_seconds_override)
        if timeout_seconds_override is not None
        else timeout_for_endpoint(endpoint)
    )
    timeout = aiohttp.ClientTimeout(total=timeout_seconds)

    async def _post(payload: dict[str, Any]) -> dict[str, Any]:
        try:
            async with session.post(
                endpoint,
                json=payload,
                headers=headers,
                timeout=timeout,
                allow_redirects=False,
            ) as resp:
                if 300 <= resp.status < 400:
                    raise AiServiceError(
                        "AI provider attempted an HTTP redirect (blocked for credential safety)"
                    )
                return await read_bounded_json(resp, api_key=api_key)
        except AiServiceError:
            raise
        except Exception as err:
            raise AiServiceError(
                format_request_error(
                    "OpenAI-compatible",
                    err,
                    api_key,
                    timeout_seconds=timeout_seconds,
                )
            ) from err

    try:
        data = await _post(body)
    except AiServiceError as err:
        err_lower = str(err).lower()
        if "http 400" in err_lower and (
            "response_format" in err_lower or "json_object" in err_lower
        ):
            fallback_body = {k: v for k, v in body.items() if k != "response_format"}
            data = await _post(fallback_body)
        else:
            raise

    try:
        choices = data.get("choices") or []
        message_content = choices[0]["message"]["content"]
    except (IndexError, KeyError, TypeError) as err:
        raise AiServiceError(
            "OpenAI-compatible provider returned an unexpected response structure"
        ) from err

    return parse_and_clamp_ai_result(message_content)
