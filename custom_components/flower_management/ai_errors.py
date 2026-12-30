"""AskAI exceptions, URL/endpoint helpers, secret redaction, and error hints."""

from __future__ import annotations

import ipaddress
import re
from typing import Any
from urllib.parse import urlparse

from .const import (
    AI_PROVIDER_GEMINI,
    DEFAULT_AI_TIMEOUT_SECONDS,
    DEFAULT_GEMINI_MODEL,
    DEFAULT_OPENAI_BASE_URL,
    MAX_AI_TIMEOUT_SECONDS,
    MIN_AI_TIMEOUT_SECONDS,
)

AI_HTTP_TIMEOUT_SECONDS = DEFAULT_AI_TIMEOUT_SECONDS
AI_LOCAL_HTTP_TIMEOUT_SECONDS = 300
AI_MODELS_TIMEOUT_SECONDS = 15
AI_MAX_RESPONSE_BYTES = 1 * 1024 * 1024  # 1 MB cap on upstream AI JSON responses
DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"

_BEARER_RE = re.compile(r"Bearer\s+[A-Za-z0-9._\-]+")
_GENERIC_KEY_RE = re.compile(
    r"(?:AIza[0-9A-Za-z\-_]{20,}|\bsk-(?:proj-|live-|test-)?[0-9A-Za-z\-_]{16,})"
)


class AiServiceError(Exception):
    """Raised when an AskAI request fails or returns unusable data."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        """Initialize error with optional upstream HTTP status code."""
        super().__init__(message)
        self.status_code = status_code


def overloaded_message(language: str) -> str:
    """Return a localized message when the AI provider is temporarily overloaded (HTTP 503)."""
    if language == "de":
        return (
            "Der KI-Dienst ist derzeit ausgelastet oder vorübergehend nicht verfügbar "
            "(HTTP 503). Bitte versuche es in einem Moment erneut."
        )
    return (
        "The AI service is currently experiencing high demand or is temporarily unavailable "
        "(HTTP 503). Please try again in a moment."
    )


class AiNotConfiguredError(AiServiceError):
    """Raised when neither HA ai_task nor a direct AI provider is configured."""


def is_local_ai_endpoint(url: str) -> bool:
    """Return True for local/LAN AI endpoints (e.g. LM Studio, Ollama, vLLM)."""
    parsed = urlparse(url)
    if parsed.scheme == "http":
        return True
    host = (parsed.hostname or "").strip().lower()
    if not host:
        return False
    if host in ("localhost", "host.docker.internal") or host.endswith(
        (".local", ".lan", ".internal")
    ):
        return True
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_private or ip.is_link_local


def timeout_for_endpoint(url: str) -> int:
    """Return 5 minutes for local/LAN models, default timeout for remote cloud APIs."""
    return AI_LOCAL_HTTP_TIMEOUT_SECONDS if is_local_ai_endpoint(url) else AI_HTTP_TIMEOUT_SECONDS


def clamp_ai_timeout_seconds(value: Any, *, default: int = DEFAULT_AI_TIMEOUT_SECONDS) -> int:
    """Clamp configured AI timeout to [MIN_AI_TIMEOUT_SECONDS, MAX_AI_TIMEOUT_SECONDS]."""
    if value is None or isinstance(value, bool):
        return default
    try:
        parsed = round(float(value))
    except (TypeError, ValueError):
        return default
    return max(MIN_AI_TIMEOUT_SECONDS, min(MAX_AI_TIMEOUT_SECONDS, parsed))


def validate_ai_base_url(url: str) -> str:
    """Validate that an AI base URL uses http:// or https:// with a host."""
    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise AiServiceError("Invalid AI base URL; expected http:// or https://")
    return cleaned


def resolve_openai_models_url(base_url: str | None) -> str:
    """Resolve an OpenAI-compatible base URL into a /models endpoint.

    - None/empty -> https://api.openai.com/v1/models
    - Bare origin (e.g. http://localhost:1234) -> http://localhost:1234/v1/models
    - Ends with /chat/completions -> replace suffix with /models
    - Ends with /models -> unchanged
    - Custom path (e.g. http://localhost:1234/v1) -> <url>/models
    """
    root_url = validate_ai_base_url(base_url or DEFAULT_OPENAI_BASE_URL)
    path = urlparse(root_url).path.rstrip("/")
    if path.endswith("/models"):
        return root_url
    if path.endswith("/chat/completions"):
        return root_url[: -len("/chat/completions")] + "/models"
    if not path:
        return f"{root_url}/v1/models"
    return f"{root_url}/models"


def resolve_openai_chat_completions_url(base_url: str | None) -> str:
    """Resolve an OpenAI-compatible base URL into a /chat/completions endpoint.

    - None/empty -> DEFAULT_OPENAI_BASE_URL + /chat/completions
    - Bare origin (e.g. http://localhost:1234) -> <origin>/v1/chat/completions
    - Already ends with /chat/completions -> unchanged
    - Custom path (e.g. http://localhost:1234/v1, https://openrouter.ai/api/v1)
      -> <url>/chat/completions
    """
    root_url = validate_ai_base_url(base_url or DEFAULT_OPENAI_BASE_URL)
    path = urlparse(root_url).path.rstrip("/")
    if path.endswith("/chat/completions"):
        return root_url
    if not path:
        return f"{root_url}/v1/chat/completions"
    return f"{root_url}/chat/completions"


def redact_secret(message: str, secret: str | None = None) -> str:
    """Redact API keys and Bearer tokens from error messages and logs."""
    out = message
    if secret:
        stripped = secret.strip()
        if stripped:
            out = out.replace(stripped, "[REDACTED]")
    out = _BEARER_RE.sub("Bearer [REDACTED]", out)
    out = _GENERIC_KEY_RE.sub("[REDACTED]", out)
    return out


def format_request_error(
    provider_label: str,
    err: Exception,
    api_key: str | None = None,
    timeout_seconds: int = AI_HTTP_TIMEOUT_SECONDS,
) -> str:
    """Format an HTTP client exception into a non-empty, secret-redacted message."""
    if isinstance(err, TimeoutError):
        return f"{provider_label} request timed out after {timeout_seconds}s"
    detail = redact_secret(str(err).strip(), api_key)
    if not detail:
        detail = type(err).__name__
    return f"{provider_label} request failed: {detail}"


def _hint_not_found(*, de: bool, is_gemini: bool) -> str:
    if is_gemini:
        if de:
            return (
                "Tipp: Das gewählte Gemini-Modell ist nicht verfügbar oder existiert nicht. "
                f"Lasse den Modellnamen leer für den Standard ({DEFAULT_GEMINI_MODEL}) "
                "oder gib eine gültige Gemini-Modell-ID ein."
            )
        return (
            "Hint: The selected Gemini model is unavailable or not found. "
            f"Leave the model name blank for the default ({DEFAULT_GEMINI_MODEL}) "
            "or enter a valid Gemini model ID."
        )
    if de:
        return (
            "Tipp: Prüfe die API-Basis-URL. Bei LM Studio/Ollama sollte sie z. B. "
            "http://IP:1234/v1 oder http://IP:1234 lauten und der Modellname exakt übereinstimmen."
        )
    return (
        "Hint: Check the API base URL. For LM Studio/Ollama it should look like "
        "http://IP:1234/v1 or http://IP:1234, and the model name must match exactly."
    )


def _hint_connection(*, de: bool, is_gemini: bool, is_local: bool) -> str:
    if is_gemini:
        if de:
            return "Tipp: Verbindung zur Gemini-API fehlgeschlagen. Prüfe Netzwerkzugang und DNS."
        return "Hint: Could not connect to the Gemini API. Verify network access and DNS."
    if de:
        if is_local:
            return (
                "Tipp: Lokaler Server nicht erreichbar. Prüfe, ob LM Studio/Ollama läuft, "
                "auf 0.0.0.0 (LAN) lauscht und von Home Assistant aus erreichbar ist."
            )
        return "Tipp: Verbindung fehlgeschlagen. Prüfe Netzwerk, DNS und die Basis-URL."
    if is_local:
        return (
            "Hint: Local server unreachable. Verify LM Studio/Ollama is running, "
            "bound to 0.0.0.0 (LAN), and reachable from Home Assistant."
        )
    return "Hint: Connection failed. Verify network access, DNS, and the base URL."


def diagnose_ai_error(
    message: str,
    *,
    language: str = "en",
    is_local: bool = False,
    timeout_seconds: int = DEFAULT_AI_TIMEOUT_SECONDS,
    provider: str | None = None,
) -> str:
    """Return an actionable troubleshooting hint for common AI errors."""
    lower = message.lower()
    de = language == "de"
    is_gemini = provider == AI_PROVIDER_GEMINI

    if "timed out" in lower or "timeout" in lower:
        suggested = min(MAX_AI_TIMEOUT_SECONDS, max(120, timeout_seconds * 2))
        if de:
            return (
                f"Tipp: Die Antwort dauerte länger als {timeout_seconds} s. "
                f"Erhöhe das Timeout auf z. B. {suggested} s oder wähle ein kleineres/schnelleres Modell."
            )
        return (
            f"Hint: The model took longer than {timeout_seconds}s. "
            f"Try raising the timeout to {suggested}s or switching to a smaller/faster model."
        )

    if "http 503" in lower or "high demand" in lower or "overloaded" in lower:
        if de:
            return (
                "Tipp: Hohe Auslastung ist meist vorübergehend. Warte kurz und versuche es erneut."
            )
        return "Hint: High demand spikes are usually temporary. Wait a moment and try again."

    if "unexpected endpoint" in lower or "http 404" in lower:
        return _hint_not_found(de=de, is_gemini=is_gemini)

    if "http 401" in lower or "http 403" in lower or "unauthorized" in lower:
        if de:
            return (
                "Tipp: API-Schlüssel ungültig oder fehlend. Bei lokalen Servern ohne Auth "
                "kann meist ein Platzhalter wie 'lm-studio' verwendet werden."
            )
        return (
            "Hint: Invalid or missing API key. Local servers without authentication "
            "usually accept a placeholder such as 'lm-studio'."
        )

    if "non-json" in lower or "not valid json" in lower or "care_summary" in lower:
        if de:
            return (
                "Tipp: Das Modell hat keine gültige JSON-Antwort geliefert (oder sie wurde abgeschnitten). "
                "Wechsle auf ein anderes Modell oder prüfe die Server-Logs."
            )
        return (
            "Hint: The model did not return valid JSON (or the response was truncated). "
            "Try a different model or check the server logs."
        )

    if "url" in lower and ("base64" in lower or "image" in lower):
        if de:
            return (
                "Tipp: Das gewählte Modell/der Server hat das Bildformat abgelehnt. "
                "Stelle sicher, dass ein Vision-fähiges Modell geladen ist."
            )
        return "Hint: The provider rejected the image payload. Make sure a vision-capable model is loaded."

    if (
        "cannot connect" in lower
        or "connection" in lower
        or "refused" in lower
        or "name or service" in lower
    ):
        return _hint_connection(de=de, is_gemini=is_gemini, is_local=is_local)

    if "not configured" in lower or "nicht konfiguriert" in lower:
        if de:
            return "Tipp: Wähle einen KI-Anbieter und trage API-Schlüssel / Entität ein."
        return "Hint: Select an AI provider and configure its API key or entity."

    if de:
        return "Tipp: Prüfe Anbieter, Basis-URL, Modellname und die Server-Logs."
    return "Hint: Check your provider, base URL, model name, and server logs."
