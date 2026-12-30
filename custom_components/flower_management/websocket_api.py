"""WebSocket API commands for Flower Management."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .ai_service import AiNotConfiguredError, AiServiceError
from .const import (
    CARE_EVENT_TYPES,
    DOMAIN,
    MAX_BATCH_WATER_SIZE,
    MAX_CARE_NOTE_LENGTH,
    MAX_FLOWER_HEIGHT_M,
    MAX_MILESTONE_LABEL_LENGTH,
    MAX_NFC_TAG_ID_LENGTH,
    MAX_SNOOZE_DAYS,
    MIN_FLOWER_HEIGHT_M,
    PLANT_ARCHETYPES,
    POT_STYLES,
    SIGNAL_STATE_UPDATED,
)
from .ws_backup import ws_export_backup, ws_import_backup
from .ws_floorplan import (
    ws_floor_delete,
    ws_floor_upsert,
    ws_placeable_delete,
    ws_placeable_upsert,
    ws_save_floorplan,
    ws_update_blueprint,
)
from .ws_schemas import (
    CARE_INFO_SCHEMA,
    PEST_QUARANTINE_SCHEMA,
    ROOM_SCHEMA,
    SUNLIGHT_ESTIMATE_SCHEMA,
    VERTEX_SCHEMA,
    WALL_OPENING_SCHEMA,
    WALL_SCHEMA,
    ZONE_POINT_SCHEMA,
    ZONE_SCHEMA,
    _bounded_str,
    _finite_float,
    _get_coordinator,
    _optional_entity_id,
    _optional_hex_color,
    _valid_id,
)

__all__ = [
    "CARE_INFO_SCHEMA",
    "PEST_QUARANTINE_SCHEMA",
    "ROOM_SCHEMA",
    "SUNLIGHT_ESTIMATE_SCHEMA",
    "VERTEX_SCHEMA",
    "WALL_OPENING_SCHEMA",
    "WALL_SCHEMA",
    "ZONE_POINT_SCHEMA",
    "ZONE_SCHEMA",
    "async_register_websocket_commands",
    "ws_export_backup",
    "ws_floor_delete",
    "ws_floor_upsert",
    "ws_flower_apply_ai_result",
    "ws_flower_ask_ai",
    "ws_flower_delete",
    "ws_flower_delete_care_event",
    "ws_flower_log_care",
    "ws_flower_snooze",
    "ws_flower_unwater",
    "ws_flower_unwater_batch",
    "ws_flower_upsert",
    "ws_flower_water",
    "ws_flower_water_batch",
    "ws_get_state",
    "ws_import_backup",
    "ws_photo_update",
    "ws_placeable_delete",
    "ws_placeable_upsert",
    "ws_save_floorplan",
    "ws_subscribe",
    "ws_update_blueprint",
]

_WS_REGISTERED_KEY = f"{DOMAIN}_ws_registered"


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
        vol.Optional("plant_archetype"): vol.Any(None, vol.In(PLANT_ARCHETYPES)),
        vol.Optional("pot_style"): vol.Any(None, vol.In(POT_STYLES)),
        vol.Optional("pot_color"): _optional_hex_color,
        vol.Optional("fertilize_interval_days"): vol.Any(None, _finite_float(1.0, 365.0)),
        vol.Optional("fertilize_winter_pause"): bool,
        vol.Optional("rotate_interval_days"): vol.Any(None, _finite_float(1.0, 365.0)),
        vol.Optional("pest_quarantine"): vol.Any(None, PEST_QUARANTINE_SCHEMA),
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
        vol.Required("type"): f"{DOMAIN}/flower/log_care",
        vol.Required("flower_id"): _valid_id,
        vol.Required("care_type"): vol.In(CARE_EVENT_TYPES),
        vol.Optional("timestamp"): vol.Any(None, _bounded_str(64)),
        vol.Optional("note"): vol.Any(None, _bounded_str(MAX_CARE_NOTE_LENGTH, allow_empty=True)),
    }
)
@websocket_api.async_response
async def ws_flower_log_care(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Record a non-watering care event for a flower."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        event = await coordinator.async_log_care_event(
            flower_id=msg["flower_id"],
            care_type=msg["care_type"],
            timestamp=msg.get("timestamp"),
            note=msg.get("note"),
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(
        msg["id"],
        {"event": event, **coordinator.get_state_payload()},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/delete_care_event",
        vol.Required("flower_id"): _valid_id,
        vol.Required("event_id"): _valid_id,
    }
)
@websocket_api.async_response
async def ws_flower_delete_care_event(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Delete a non-watering care event by ID."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        await coordinator.async_delete_care_event(
            flower_id=msg["flower_id"],
            event_id=msg["event_id"],
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return

    connection.send_result(msg["id"], coordinator.get_state_payload())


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
        vol.Required("type"): f"{DOMAIN}/flower/ask_ai",
        vol.Required("flower_id"): _valid_id,
        vol.Optional("language", default="en"): vol.In(["en", "de"]),
        vol.Optional("apply_care_info", default=True): bool,
        vol.Optional("hint_name"): vol.Any(None, _bounded_str(120, allow_empty=True)),
        vol.Optional("hint_species"): vol.Any(None, _bounded_str(120, allow_empty=True)),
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
            hint_name=msg.get("hint_name"),
            hint_species=msg.get("hint_species"),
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


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/flower/apply_ai_result",
        vol.Required("flower_id"): _valid_id,
        vol.Required("care_info"): CARE_INFO_SCHEMA,
        vol.Optional("ai_health_note"): vol.Any(None, _bounded_str(500, allow_empty=True)),
        vol.Optional("analyzed_photo_id"): vol.Any(None, _valid_id),
        vol.Optional("name"): _bounded_str(120),
        vol.Optional("species"): vol.Any(None, _bounded_str(120, allow_empty=True)),
        vol.Optional("watering_interval_days"): _finite_float(0.1, 365.0),
        vol.Optional("plant_archetype"): vol.In(PLANT_ARCHETYPES),
    }
)
@websocket_api.async_response
async def ws_flower_apply_ai_result(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Atomically apply user-approved AI care info, photo note, and selected plant fields."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    payload = {k: v for k, v in msg.items() if k not in ("id", "type", "flower_id")}
    try:
        flower = await coordinator.async_apply_ai_result(msg["flower_id"], payload)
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
    websocket_api.async_register_command(hass, ws_flower_log_care)
    websocket_api.async_register_command(hass, ws_flower_delete_care_event)
    websocket_api.async_register_command(hass, ws_flower_snooze)
    websocket_api.async_register_command(hass, ws_flower_water_batch)
    websocket_api.async_register_command(hass, ws_flower_unwater_batch)
    websocket_api.async_register_command(hass, ws_photo_update)
    websocket_api.async_register_command(hass, ws_update_blueprint)
    websocket_api.async_register_command(hass, ws_flower_ask_ai)
    websocket_api.async_register_command(hass, ws_flower_apply_ai_result)
    websocket_api.async_register_command(hass, ws_export_backup)
    websocket_api.async_register_command(hass, ws_import_backup)

    hass.data[_WS_REGISTERED_KEY] = True
