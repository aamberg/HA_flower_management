"""Normalization helpers for plant care info, care history, and pest quarantine."""

from __future__ import annotations

import math
from copy import deepcopy
from typing import Any

from .const import (
    CARE_EVENT_TYPES,
    CARE_HUMIDITY_MAX_PCT,
    CARE_HUMIDITY_MIN_PCT,
    CARE_TEMP_MAX_LOWER_C,
    CARE_TEMP_MAX_UPPER_C,
    CARE_TEMP_MIN_LOWER_C,
    CARE_TEMP_MIN_UPPER_C,
    MAX_CARE_NOTE_LENGTH,
    MAX_QUARANTINE_NOTE_LENGTH,
    PLANT_LIGHT_LEVELS,
)
from .status import format_iso_utc, parse_iso_datetime

_VALID_LIGHT_LEVELS = frozenset(PLANT_LIGHT_LEVELS)


def _clamp_optional_float(value: Any, low: float, high: float, digits: int = 1) -> float | None:
    """Return a finite float clamped to [low, high], or None when absent/invalid."""
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    clamped = max(low, min(high, num))
    return round(clamped, digits) if digits > 0 else float(round(clamped))


def normalize_care_info(value: Any) -> dict[str, Any] | None:
    """Normalize optional PlantCareInfo including structured light/climate needs."""
    if not isinstance(value, dict):
        return None
    normalized = deepcopy(value)

    raw_light = normalized.get("light_level")
    if isinstance(raw_light, str):
        cleaned_light = raw_light.strip().lower().replace("-", "_").replace(" ", "_")
        if cleaned_light in _VALID_LIGHT_LEVELS:
            normalized["light_level"] = cleaned_light
        else:
            normalized.pop("light_level", None)
    else:
        normalized.pop("light_level", None)

    temp_min = _clamp_optional_float(
        normalized.get("temp_min_c"), CARE_TEMP_MIN_LOWER_C, CARE_TEMP_MIN_UPPER_C, digits=1
    )
    temp_max = _clamp_optional_float(
        normalized.get("temp_max_c"), CARE_TEMP_MAX_LOWER_C, CARE_TEMP_MAX_UPPER_C, digits=1
    )
    if temp_min is not None and temp_max is not None and temp_min > temp_max:
        temp_min, temp_max = temp_max, temp_min
    if temp_min is not None:
        normalized["temp_min_c"] = temp_min
    else:
        normalized.pop("temp_min_c", None)
    if temp_max is not None:
        normalized["temp_max_c"] = temp_max
    else:
        normalized.pop("temp_max_c", None)

    hum_min = _clamp_optional_float(
        normalized.get("humidity_min_pct"), CARE_HUMIDITY_MIN_PCT, CARE_HUMIDITY_MAX_PCT, digits=0
    )
    hum_max = _clamp_optional_float(
        normalized.get("humidity_max_pct"), CARE_HUMIDITY_MIN_PCT, CARE_HUMIDITY_MAX_PCT, digits=0
    )
    if hum_min is not None and hum_max is not None and hum_min > hum_max:
        hum_min, hum_max = hum_max, hum_min
    if hum_min is not None:
        normalized["humidity_min_pct"] = int(hum_min)
    else:
        normalized.pop("humidity_min_pct", None)
    if hum_max is not None:
        normalized["humidity_max_pct"] = int(hum_max)
    else:
        normalized.pop("humidity_max_pct", None)

    return normalized


def normalize_care_event(event: dict[str, Any]) -> dict[str, Any] | None:
    """Normalize a non-watering care history event."""
    raw_id = event.get("id")
    raw_type = event.get("type")
    ts_dt = parse_iso_datetime(event.get("timestamp"))
    if (
        not isinstance(raw_id, str)
        or not raw_id.strip()
        or not isinstance(raw_type, str)
        or raw_type not in CARE_EVENT_TYPES
        or ts_dt is None
    ):
        return None
    normalized: dict[str, Any] = {
        "id": raw_id.strip()[:64],
        "type": raw_type,
        "timestamp": format_iso_utc(ts_dt),
    }
    raw_note = event.get("note")
    if isinstance(raw_note, str):
        trimmed_note = raw_note.strip()[:MAX_CARE_NOTE_LENGTH]
        if trimmed_note:
            normalized["note"] = trimmed_note
    return normalized


def normalize_pest_quarantine(value: Any) -> dict[str, Any] | None:
    """Normalize optional PestQuarantine metadata."""
    if not isinstance(value, dict) or not bool(value.get("active", False)):
        return None
    normalized: dict[str, Any] = {"active": True}
    raw_note = value.get("note")
    if isinstance(raw_note, str):
        trimmed_note = raw_note.strip()[:MAX_QUARANTINE_NOTE_LENGTH]
        if trimmed_note:
            normalized["note"] = trimmed_note
    flagged_dt = parse_iso_datetime(value.get("flagged_at"))
    if flagged_dt is not None:
        normalized["flagged_at"] = format_iso_utc(flagged_dt)
    return normalized


def normalize_positive_interval(value: Any) -> float | None:
    """Normalize a positive finite interval in days (1..365), or None."""
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num) or num <= 0:
        return None
    return round(max(1.0, min(365.0, num)), 2)
