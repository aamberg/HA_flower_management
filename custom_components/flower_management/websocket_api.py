"""WebSocket API commands for Flower Management."""

from __future__ import annotations

import math
import re
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .ai_service import AiNotConfiguredError, AiServiceError
from .const import (
    BLUEPRINT_MAX_METERS_PER_PX,
    BLUEPRINT_MAX_OFFSET_M,
    BLUEPRINT_MAX_OPACITY,
    BLUEPRINT_MIN_METERS_PER_PX,
    BLUEPRINT_MIN_OFFSET_M,
    BLUEPRINT_MIN_OPACITY,
    BLUEPRINT_VALID_ROTATIONS,
    CARE_HUMIDITY_MAX_PCT,
    CARE_HUMIDITY_MIN_PCT,
    CARE_TEMP_MAX_LOWER_C,
    CARE_TEMP_MAX_UPPER_C,
    CARE_TEMP_MIN_LOWER_C,
    CARE_TEMP_MIN_UPPER_C,
    DOMAIN,
    MAX_BATCH_WATER_SIZE,
    MAX_FLOWER_HEIGHT_M,
    MAX_MILESTONE_LABEL_LENGTH,
    MAX_NFC_TAG_ID_LENGTH,
    MAX_OPENINGS_PER_WALL,
    MAX_SNOOZE_DAYS,
    MIN_FLOWER_HEIGHT_M,
    PLACEABLE_KINDS,
    PLANT_LIGHT_LEVELS,
    SIGNAL_STATE_UPDATED,
    WALL_OPENING_HINGES,
    WALL_OPENING_KINDS,
    WALL_OPENING_SWING_SIDES,
)
from .coordinator import FlowerManagementCoordinator
from .storage import normalize_hex_color

_WS_REGISTERED_KEY = f"{DOMAIN}_ws_registered"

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


def _get_coordinator(hass: HomeAssistant) -> FlowerManagementCoordinator | None:
    """Return the active FlowerManagementCoordinator instance, if loaded."""
    domain_data = hass.data.get(DOMAIN)
    if not isinstance(domain_data, dict):
        return None
    for value in domain_data.values():
        if isinstance(value, FlowerManagementCoordinator):
            return value
    return None


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/get_state",
    }
)
@callback
def ws_get_state(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the full Flower Management state payload."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return
    connection.send_result(msg["id"], coordinator.get_state_payload())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/subscribe",
    }
)
@callback
def ws_subscribe(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Subscribe to live state-change push events (survives config-entry reloads)."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    @callback
    def _on_state_updated() -> None:
        active_coordinator = _get_coordinator(hass)
        if active_coordinator is None:
            return
        connection.send_message(
            websocket_api.event_message(msg["id"], active_coordinator.get_state_payload())
        )

    unsub = async_dispatcher_connect(hass, SIGNAL_STATE_UPDATED, _on_state_updated)
    connection.subscriptions[msg["id"]] = unsub
    connection.send_result(msg["id"], coordinator.get_state_payload())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/save_floorplan",
        vol.Required("floor_id"): _valid_id,
        vol.Required("vertices"): _bounded_dict(_valid_id, VERTEX_SCHEMA, MAX_VERTICES),
        vol.Required("walls"): _bounded_dict(_valid_id, WALL_SCHEMA, MAX_WALLS),
        vol.Required("rooms"): _bounded_dict(_valid_id, ROOM_SCHEMA, MAX_ROOMS),
        vol.Optional("zones"): _bounded_dict(_valid_id, ZONE_SCHEMA, MAX_ZONES),
        vol.Optional("north_angle_deg"): vol.Any(None, _finite_float(-360.0, 360.0)),
    }
)
@websocket_api.async_response
async def ws_save_floorplan(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Save floorplan geometry, recompute room/zone assignments, and return updated state."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        state = await coordinator.async_save_floorplan(
            floor_id=msg["floor_id"],
            vertices=msg["vertices"],
            walls=msg["walls"],
            rooms=msg["rooms"],
            zones=msg.get("zones"),
            north_angle_deg=msg.get("north_angle_deg"),
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(msg["id"], state)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/floor/upsert",
        vol.Optional("floor_id"): _valid_id,
        vol.Required("name"): _bounded_str(120),
        vol.Optional("order"): vol.All(vol.Coerce(int), vol.Range(min=-100, max=100)),
        vol.Optional("wall_height_m"): _finite_float(0.5, 20.0),
        vol.Optional("wall_thickness_m"): _finite_float(0.02, 2.0),
        vol.Optional("north_angle_deg"): vol.Any(None, _finite_float(-360.0, 360.0)),
    }
)
@websocket_api.async_response
async def ws_floor_upsert(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create or update a floor."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        state = await coordinator.async_upsert_floor(
            floor_id=msg.get("floor_id"),
            name=msg["name"],
            order=msg.get("order"),
            wall_height_m=msg.get("wall_height_m"),
            wall_thickness_m=msg.get("wall_thickness_m"),
            north_angle_deg=msg.get("north_angle_deg"),
        )
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(msg["id"], state)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/floor/delete",
        vol.Required("floor_id"): _valid_id,
    }
)
@websocket_api.async_response
async def ws_floor_delete(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Delete a floor (refuses if last remaining floor)."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        state = await coordinator.async_delete_floor(msg["floor_id"])
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_operation", str(err))
        return

    connection.send_result(msg["id"], state)


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/upsert",
        vol.Optional("flower_id"): _valid_id,
        vol.Required("floor_id"): _valid_id,
        vol.Required("name"): _bounded_str(120),
        vol.Optional("species"): vol.Any(None, _bounded_str(120, allow_empty=True)),
        vol.Required("x"): _finite_float(-1000.0, 1000.0),
        vol.Required("y"): _finite_float(-1000.0, 1000.0),
        vol.Optional("z"): vol.Any(None, _finite_float(0.0, 20.0)),
        vol.Required("diameter_m"): _finite_float(0.05, 10.0),
        vol.Optional("height_m"): vol.Any(
            None, _finite_float(MIN_FLOWER_HEIGHT_M, MAX_FLOWER_HEIGHT_M)
        ),
        vol.Optional("watering_interval_days"): vol.Any(None, _finite_float(0.1, 365.0)),
        vol.Optional("adaptive_watering_enabled"): bool,
        vol.Optional("auto_water_detection_enabled"): bool,
        vol.Optional("due_soon_hours"): vol.Any(None, _finite_float(0.0, 720.0)),
        vol.Optional("moisture_entity_id"): _optional_entity_id,
        vol.Optional("moisture_low_threshold"): vol.Any(None, _finite_float(0.0, 100.0)),
        vol.Optional("care_info"): vol.Any(None, CARE_INFO_SCHEMA),
        vol.Optional("sunlight_estimate"): vol.Any(None, SUNLIGHT_ESTIMATE_SCHEMA),
        vol.Optional("nfc_tag_id"): vol.Any(
            None, _bounded_str(MAX_NFC_TAG_ID_LENGTH, allow_empty=True)
        ),
    }
)
@websocket_api.async_response
async def ws_flower_upsert(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create or update a flower and return the flower plus updated state."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    payload: dict[str, Any] = {k: v for k, v in msg.items() if k not in ("id", "type", "flower_id")}
    if msg.get("flower_id"):
        payload["id"] = msg["flower_id"]

    try:
        flower = await coordinator.async_upsert_flower(payload)
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(
        msg["id"],
        {"flower": flower, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/delete",
        vol.Required("flower_id"): _valid_id,
    }
)
@websocket_api.async_response
async def ws_flower_delete(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Delete a flower and return updated state."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        await coordinator.async_delete_flower(msg["flower_id"])
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return

    connection.send_result(msg["id"], coordinator.get_state_payload())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/water",
        vol.Required("flower_id"): _valid_id,
        vol.Optional("timestamp"): vol.Any(None, _bounded_str(64)),
        vol.Optional("note"): vol.Any(None, _bounded_str(500, allow_empty=True)),
    }
)
@websocket_api.async_response
async def ws_flower_water(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Record a watering event for a flower."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        event = await coordinator.async_water_flower(
            flower_id=msg["flower_id"],
            timestamp=msg.get("timestamp"),
            note=msg.get("note"),
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return

    connection.send_result(
        msg["id"],
        {"event": event, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/unwater",
        vol.Required("flower_id"): _valid_id,
        vol.Required("event_id"): _valid_id,
    }
)
@websocket_api.async_response
async def ws_flower_unwater(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Remove a watering event (undo accidental watering)."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        await coordinator.async_unwater_flower(
            flower_id=msg["flower_id"],
            event_id=msg["event_id"],
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return

    connection.send_result(msg["id"], coordinator.get_state_payload())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/snooze",
        vol.Required("flower_id"): _valid_id,
        vol.Optional("days"): vol.Any(
            None, vol.All(vol.Coerce(int), vol.Range(min=1, max=MAX_SNOOZE_DAYS))
        ),
        vol.Optional("clear", default=False): bool,
    }
)
@websocket_api.async_response
async def ws_flower_snooze(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Set or clear snoozed_until for a flower."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        flower = await coordinator.async_snooze_flower(
            flower_id=msg["flower_id"],
            days=msg.get("days"),
            clear=bool(msg.get("clear", False)),
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(
        msg["id"],
        {"flower": flower, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/water_batch",
        vol.Required("flower_ids"): vol.All(
            [_valid_id], vol.Length(min=1, max=MAX_BATCH_WATER_SIZE)
        ),
        vol.Optional("timestamp"): vol.Any(None, _bounded_str(64)),
        vol.Optional("note"): vol.Any(None, _bounded_str(500, allow_empty=True)),
    }
)
@websocket_api.async_response
async def ws_flower_water_batch(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Record watering events for multiple flowers atomically."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    watered = await coordinator.async_water_flowers_batch(
        flower_ids=msg["flower_ids"],
        timestamp=msg.get("timestamp"),
        note=msg.get("note"),
    )
    connection.send_result(
        msg["id"],
        {"watered": watered, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/unwater_batch",
        vol.Required("events"): vol.All(
            [
                vol.Schema(
                    {
                        vol.Required("flower_id"): _valid_id,
                        vol.Required("event_id"): _valid_id,
                    }
                )
            ],
            vol.Length(min=1, max=MAX_BATCH_WATER_SIZE),
        ),
    }
)
@websocket_api.async_response
async def ws_flower_unwater_batch(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Remove multiple watering events atomically (undo batch watering)."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    removed_count = await coordinator.async_unwater_flowers_batch(
        events=msg["events"],
    )
    connection.send_result(
        msg["id"],
        {"removed_count": removed_count, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/placeable/upsert",
        vol.Optional("placeable_id"): _valid_id,
        vol.Optional("kind", default="furniture"): vol.In(PLACEABLE_KINDS),
        vol.Required("floor_id"): _valid_id,
        vol.Optional("catalog_id"): vol.Any(None, _valid_id),
        vol.Required("x"): _finite_float(-1000.0, 1000.0),
        vol.Required("y"): _finite_float(-1000.0, 1000.0),
        vol.Optional("z"): vol.Any(None, _finite_float(0.0, 20.0)),
        vol.Optional("rotation_rad"): vol.Any(None, _finite_float(-math.tau * 2, math.tau * 2)),
        vol.Optional("width_m"): vol.Any(None, _finite_float(0.05, 20.0)),
        vol.Optional("depth_m"): vol.Any(None, _finite_float(0.05, 20.0)),
        vol.Optional("height_m"): vol.Any(None, _finite_float(0.01, 10.0)),
        vol.Optional("color"): _optional_hex_color,
        vol.Optional("can_place_flowers"): vol.Any(None, bool),
        vol.Optional("can_wall_mount"): vol.Any(None, bool),
        vol.Optional("label"): vol.Any(None, _bounded_str(120, allow_empty=True)),
        vol.Optional("metadata"): vol.Any(None, dict),
    }
)
@websocket_api.async_response
async def ws_placeable_upsert(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Create or update a placeable item and return it plus updated state."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    payload: dict[str, Any] = {
        k: v for k, v in msg.items() if k not in ("id", "type", "placeable_id")
    }
    if msg.get("placeable_id"):
        payload["id"] = msg["placeable_id"]

    try:
        placeable = await coordinator.async_upsert_placeable(payload)
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(
        msg["id"],
        {"placeable": placeable, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/placeable/delete",
        vol.Required("placeable_id"): _valid_id,
    }
)
@websocket_api.async_response
async def ws_placeable_delete(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Delete a placeable item and return updated state."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        await coordinator.async_delete_placeable(msg["placeable_id"])
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return

    connection.send_result(msg["id"], coordinator.get_state_payload())


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/photo/update",
        vol.Required("photo_id"): _valid_id,
        vol.Optional("is_milestone"): bool,
        vol.Optional("milestone_label"): vol.Any(
            None, _bounded_str(MAX_MILESTONE_LABEL_LENGTH, allow_empty=True)
        ),
    }
)
@websocket_api.async_response
async def ws_photo_update(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Update a photo's milestone pin flag and optional label."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    kwargs: dict[str, Any] = {}
    if "is_milestone" in msg:
        kwargs["is_milestone"] = msg["is_milestone"]
    if "milestone_label" in msg:
        kwargs["milestone_label"] = msg["milestone_label"]

    try:
        photo = await coordinator.async_update_photo(
            photo_id=msg["photo_id"],
            **kwargs,
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(
        msg["id"],
        {"photo": photo, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/update_blueprint",
        vol.Required("floor_id"): _valid_id,
        vol.Optional("meters_per_px"): _finite_float(
            BLUEPRINT_MIN_METERS_PER_PX, BLUEPRINT_MAX_METERS_PER_PX
        ),
        vol.Optional("offset_x_m"): _finite_float(BLUEPRINT_MIN_OFFSET_M, BLUEPRINT_MAX_OFFSET_M),
        vol.Optional("offset_y_m"): _finite_float(BLUEPRINT_MIN_OFFSET_M, BLUEPRINT_MAX_OFFSET_M),
        vol.Optional("rotation_deg"): _valid_blueprint_rotation,
        vol.Optional("opacity"): _finite_float(BLUEPRINT_MIN_OPACITY, BLUEPRINT_MAX_OPACITY),
        vol.Optional("visible"): bool,
        vol.Optional("locked"): bool,
        vol.Optional("calibrated"): bool,
    }
)
@websocket_api.async_response
async def ws_update_blueprint(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Update a floor's blueprint transform/display settings and broadcast state."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    kwargs: dict[str, Any] = {}
    for key in (
        "meters_per_px",
        "offset_x_m",
        "offset_y_m",
        "rotation_deg",
        "opacity",
        "visible",
        "locked",
        "calibrated",
    ):
        if key in msg:
            kwargs[key] = msg[key]

    try:
        blueprint = await coordinator.async_update_blueprint(
            msg["floor_id"],
            kwargs,
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(
        msg["id"],
        {"blueprint": blueprint, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/ask_ai",
        vol.Required("flower_id"): _valid_id,
        vol.Optional("language", default="en"): vol.In(["en", "de"]),
        vol.Optional("apply_care_info", default=True): bool,
    }
)
@websocket_api.async_response
async def ws_flower_ask_ai(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Invoke AskAI for a flower and return structured plant care & health advice."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        result = await coordinator.async_ask_ai(
            flower_id=msg["flower_id"],
            language=msg["language"],
            apply_care_info=msg["apply_care_info"],
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except AiNotConfiguredError as err:
        connection.send_error(msg["id"], "ai_not_configured", str(err))
        return
    except AiServiceError as err:
        connection.send_error(msg["id"], "ai_error", str(err))
        return

    connection.send_result(msg["id"], result)


@callback
def async_register_websocket_commands(hass: HomeAssistant) -> None:
    """Register all Flower Management WebSocket commands once per HA instance."""
    if hass.data.get(_WS_REGISTERED_KEY):
        return

    websocket_api.async_register_command(hass, ws_get_state)
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_save_floorplan)
    websocket_api.async_register_command(hass, ws_floor_upsert)
    websocket_api.async_register_command(hass, ws_floor_delete)
    websocket_api.async_register_command(hass, ws_flower_upsert)
    websocket_api.async_register_command(hass, ws_flower_delete)
    websocket_api.async_register_command(hass, ws_placeable_upsert)
    websocket_api.async_register_command(hass, ws_placeable_delete)
    websocket_api.async_register_command(hass, ws_flower_water)
    websocket_api.async_register_command(hass, ws_flower_unwater)
    websocket_api.async_register_command(hass, ws_flower_snooze)
    websocket_api.async_register_command(hass, ws_flower_water_batch)
    websocket_api.async_register_command(hass, ws_flower_unwater_batch)
    websocket_api.async_register_command(hass, ws_photo_update)
    websocket_api.async_register_command(hass, ws_update_blueprint)
    websocket_api.async_register_command(hass, ws_flower_ask_ai)

    hass.data[_WS_REGISTERED_KEY] = True
