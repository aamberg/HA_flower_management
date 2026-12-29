"""Floor, floorplan, blueprint, and placeable WebSocket API commands."""

from __future__ import annotations

import math
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from .const import (
    BLUEPRINT_MAX_METERS_PER_PX,
    BLUEPRINT_MAX_OFFSET_M,
    BLUEPRINT_MAX_OPACITY,
    BLUEPRINT_MIN_METERS_PER_PX,
    BLUEPRINT_MIN_OFFSET_M,
    BLUEPRINT_MIN_OPACITY,
    DOMAIN,
    PLACEABLE_KINDS,
)
from .ws_schemas import (
    MAX_ROOMS,
    MAX_VERTICES,
    MAX_WALLS,
    MAX_ZONES,
    ROOM_SCHEMA,
    VERTEX_SCHEMA,
    WALL_SCHEMA,
    ZONE_SCHEMA,
    _bounded_dict,
    _bounded_str,
    _finite_float,
    _get_coordinator,
    _optional_hex_color,
    _valid_blueprint_rotation,
    _valid_id,
)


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

    updates: dict[str, Any] = {
        key: msg[key]
        for key in (
            "meters_per_px",
            "offset_x_m",
            "offset_y_m",
            "rotation_deg",
            "opacity",
            "visible",
            "locked",
            "calibrated",
        )
        if key in msg
    }

    try:
        blueprint = await coordinator.async_update_blueprint(msg["floor_id"], updates)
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
