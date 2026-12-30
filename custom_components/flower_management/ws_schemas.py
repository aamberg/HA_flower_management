"""Shared Voluptuous schemas, validators, and coordinator lookup for WebSocket API."""

from __future__ import annotations

import math
import re
from typing import Any

import voluptuous as vol
from homeassistant.core import HomeAssistant

from .const import (
    BLUEPRINT_VALID_ROTATIONS,
    CARE_HUMIDITY_MAX_PCT,
    CARE_HUMIDITY_MIN_PCT,
    CARE_TEMP_MAX_LOWER_C,
    CARE_TEMP_MAX_UPPER_C,
    CARE_TEMP_MIN_LOWER_C,
    CARE_TEMP_MIN_UPPER_C,
    DOMAIN,
    MAX_OPENINGS_PER_WALL,
    MAX_QUARANTINE_NOTE_LENGTH,
    PLANT_LIGHT_LEVELS,
    WALL_OPENING_HINGES,
    WALL_OPENING_KINDS,
    WALL_OPENING_SWING_SIDES,
)
from .coordinator import FlowerManagementCoordinator
from .storage import normalize_hex_color

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_ENTITY_ID_RE = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")

MAX_VERTICES = 2000
MAX_WALLS = 4000
MAX_ROOMS = 500
MAX_ROOM_POINTS = 500
MAX_ZONES = 500
MAX_ZONE_POINTS = 500


def _finite_float(min_val: float, max_val: float) -> Any:
    """Return a Voluptuous validator for bounded finite floats (rejects NaN/Inf)."""

    def _validate(value: Any) -> float:
        if isinstance(value, bool):
            raise vol.Invalid("Boolean is not a valid number")
        try:
            num = float(value)
        except (TypeError, ValueError) as err:
            raise vol.Invalid("Expected a number") from err
        if not math.isfinite(num):
            raise vol.Invalid("Number must be finite")
        if num < min_val or num > max_val:
            raise vol.Invalid(f"Number must be between {min_val} and {max_val}")
        return num

    return _validate


def _bounded_str(max_len: int, *, allow_empty: bool = False) -> Any:
    """Return a Voluptuous validator for strings with length bounds."""

    def _validate(value: Any) -> str:
        if not isinstance(value, str):
            raise vol.Invalid("Expected a string")
        if not allow_empty and not value.strip():
            raise vol.Invalid("String cannot be empty")
        if len(value) > max_len:
            raise vol.Invalid(f"String exceeds maximum length of {max_len}")
        return value

    return _validate


def _valid_blueprint_rotation(value: Any) -> int:
    """Validate blueprint quarter-turn rotation (0, 90, 180, or 270; rejects booleans)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise vol.Invalid("rotation_deg must be one of 0, 90, 180, 270")
    if value not in BLUEPRINT_VALID_ROTATIONS:
        raise vol.Invalid("rotation_deg must be one of 0, 90, 180, 270")
    return value


def _valid_id(value: Any) -> str:
    """Validate an identifier (1-64 chars, alphanumeric, underscore, or hyphen)."""
    if not isinstance(value, str) or not _ID_RE.match(value):
        raise vol.Invalid("Invalid identifier format")
    return value


def _optional_entity_id(value: Any) -> str | None:
    """Validate an optional Home Assistant entity_id."""
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 255 or not _ENTITY_ID_RE.match(value):
        raise vol.Invalid("Invalid Home Assistant entity_id")
    return value


def _optional_binary_sensor_entity_id(value: Any) -> str | None:
    """Validate an optional Home Assistant binary_sensor entity_id."""
    entity_id = _optional_entity_id(value)
    if entity_id is not None and not entity_id.startswith("binary_sensor."):
        raise vol.Invalid("Must be a binary_sensor entity_id")
    return entity_id


def _optional_hex_color(value: Any) -> str | None:
    """Validate and normalize an optional hex color (#RGB or #RRGGBB -> #rrggbb)."""
    if value is None:
        return None
    if isinstance(value, str) and value.strip() == "":
        return None
    normalized = normalize_hex_color(value)
    if normalized is None:
        raise vol.Invalid("Color must be a valid hex string (#RGB or #RRGGBB)")
    return normalized


def _bounded_dict(key_validator: Any, value_validator: Any, max_items: int) -> Any:
    """Validate a dict with key/value schemas and maximum entry count."""
    dict_schema = vol.Schema({key_validator: value_validator})

    def _validate(value: Any) -> dict[str, Any]:
        if not isinstance(value, dict):
            raise vol.Invalid("Expected an object")
        if len(value) > max_items:
            raise vol.Invalid(f"Too many items (max {max_items})")
        validated: dict[str, Any] = dict_schema(value)
        return validated

    return _validate


def _get_coordinator(hass: HomeAssistant) -> FlowerManagementCoordinator | None:
    """Return the active FlowerManagementCoordinator instance, if loaded."""
    domain_data = hass.data.get(DOMAIN)
    if not isinstance(domain_data, dict):
        return None
    for value in domain_data.values():
        if isinstance(value, FlowerManagementCoordinator):
            return value
    return None


VERTEX_SCHEMA = vol.Schema(
    {
        vol.Required("id"): _valid_id,
        vol.Required("x"): _finite_float(-1000.0, 1000.0),
        vol.Required("y"): _finite_float(-1000.0, 1000.0),
    }
)

WALL_OPENING_SCHEMA = vol.Schema(
    {
        vol.Required("id"): _valid_id,
        vol.Required("kind"): vol.In(WALL_OPENING_KINDS),
        vol.Required("offset_m"): _finite_float(0.0, 1000.0),
        vol.Required("width_m"): _finite_float(0.1, 20.0),
        vol.Optional("height_m"): vol.Any(None, _finite_float(0.1, 10.0)),
        vol.Optional("sill_height_m"): vol.Any(None, _finite_float(0.0, 10.0)),
        vol.Optional("swing_side"): vol.Any(None, vol.In(WALL_OPENING_SWING_SIDES)),
        vol.Optional("hinge"): vol.Any(None, vol.In(WALL_OPENING_HINGES)),
        vol.Optional("contact_entity_id"): _optional_binary_sensor_entity_id,
    }
)

WALL_SCHEMA = vol.Schema(
    {
        vol.Required("id"): _valid_id,
        vol.Required("start_vertex_id"): _valid_id,
        vol.Required("end_vertex_id"): _valid_id,
        vol.Optional("thickness_m"): vol.Any(None, _finite_float(0.02, 2.0)),
        vol.Optional("color"): _optional_hex_color,
        vol.Optional("openings"): vol.All(
            [WALL_OPENING_SCHEMA], vol.Length(max=MAX_OPENINGS_PER_WALL)
        ),
    }
)

ROOM_SCHEMA = vol.Schema(
    {
        vol.Required("id"): _valid_id,
        vol.Required("name"): _bounded_str(120),
        vol.Required("vertex_ids"): vol.All([_valid_id], vol.Length(min=3, max=MAX_ROOM_POINTS)),
        vol.Required("wall_ids"): vol.All([_valid_id], vol.Length(max=MAX_ROOM_POINTS)),
        vol.Optional("floor_color"): _optional_hex_color,
        vol.Optional("temperature_entity_id"): _optional_entity_id,
        vol.Optional("humidity_entity_id"): _optional_entity_id,
    }
)

ZONE_POINT_SCHEMA = vol.Schema(
    {
        vol.Required("x"): _finite_float(-1000.0, 1000.0),
        vol.Required("y"): _finite_float(-1000.0, 1000.0),
    }
)

ZONE_SCHEMA = vol.Schema(
    {
        vol.Required("id"): _valid_id,
        vol.Required("name"): _bounded_str(120),
        vol.Required("points"): vol.All(
            [ZONE_POINT_SCHEMA], vol.Length(min=3, max=MAX_ZONE_POINTS)
        ),
        vol.Optional("floor_color"): _optional_hex_color,
        vol.Optional("temperature_entity_id"): _optional_entity_id,
        vol.Optional("humidity_entity_id"): _optional_entity_id,
    }
)

CARE_INFO_SCHEMA = vol.Schema(
    {
        vol.Required("summary"): _bounded_str(2000),
        vol.Optional("light_needs"): vol.Any(None, _bounded_str(500, allow_empty=True)),
        vol.Optional("light_level"): vol.Any(None, vol.In(list(PLANT_LIGHT_LEVELS))),
        vol.Optional("temp_min_c"): vol.Any(
            None, _finite_float(CARE_TEMP_MIN_LOWER_C, CARE_TEMP_MIN_UPPER_C)
        ),
        vol.Optional("temp_max_c"): vol.Any(
            None, _finite_float(CARE_TEMP_MAX_LOWER_C, CARE_TEMP_MAX_UPPER_C)
        ),
        vol.Optional("humidity_min_pct"): vol.Any(
            None, _finite_float(CARE_HUMIDITY_MIN_PCT, CARE_HUMIDITY_MAX_PCT)
        ),
        vol.Optional("humidity_max_pct"): vol.Any(
            None, _finite_float(CARE_HUMIDITY_MIN_PCT, CARE_HUMIDITY_MAX_PCT)
        ),
        vol.Optional("watering_notes"): vol.Any(None, _bounded_str(500, allow_empty=True)),
        vol.Optional("soil_needs"): vol.Any(None, _bounded_str(500, allow_empty=True)),
        vol.Optional("suggested_watering_interval_days"): vol.Any(None, _finite_float(0.1, 365.0)),
        vol.Required("language"): vol.In(["en", "de"]),
        vol.Required("updated_at"): _bounded_str(64),
        vol.Required("source"): vol.In(["ai", "manual"]),
    }
)

PEST_QUARANTINE_SCHEMA = vol.Schema(
    {
        vol.Required("active"): bool,
        vol.Optional("note"): vol.Any(
            None, _bounded_str(MAX_QUARANTINE_NOTE_LENGTH, allow_empty=True)
        ),
        vol.Optional("flagged_at"): vol.Any(None, _bounded_str(64, allow_empty=True)),
    }
)

SUNLIGHT_ESTIMATE_SCHEMA = vol.Schema(
    {
        vol.Required("spring_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Required("summer_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Required("autumn_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Required("winter_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Optional("spring_indirect_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Optional("summer_indirect_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Optional("autumn_indirect_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Optional("winter_indirect_min"): vol.All(vol.Coerce(int), vol.Range(min=0, max=1440)),
        vol.Optional("light_level"): vol.In(list(PLANT_LIGHT_LEVELS)),
        vol.Required("computed_at"): _bounded_str(64, allow_empty=True),
    }
)
