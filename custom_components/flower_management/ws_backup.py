"""WebSocket API commands for Flower Management backup export & import."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from .const import (
    BACKUP_CONFLICT_KEEP,
    BACKUP_CONFLICT_STRATEGIES,
    BACKUP_IMPORT_MODE_MERGE,
    BACKUP_IMPORT_MODES,
    BACKUP_KIND_FULL,
    BACKUP_KINDS,
    DOMAIN,
)
from .ws_schemas import _get_coordinator, _valid_id


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/export_backup",
        vol.Optional("backup_kind", default=BACKUP_KIND_FULL): vol.In(BACKUP_KINDS),
        vol.Optional("floor_id"): vol.Any(None, _valid_id),
    }
)
@websocket_api.async_response
async def ws_export_backup(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Export a canonical JSON backup envelope (full, floorplan, or inventory)."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        backup = await coordinator.async_export_backup(
            backup_kind=msg["backup_kind"],
            floor_id=msg.get("floor_id"),
        )
    except KeyError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    connection.send_result(msg["id"], {"backup": backup})


@websocket_api.websocket_command(
    {
        vol.Required("type"): f"{DOMAIN}/import_backup",
        vol.Required("backup"): dict,
        vol.Optional("mode", default=BACKUP_IMPORT_MODE_MERGE): vol.In(BACKUP_IMPORT_MODES),
        vol.Optional("conflict_strategy", default=BACKUP_CONFLICT_KEEP): vol.In(
            BACKUP_CONFLICT_STRATEGIES
        ),
        vol.Optional("dry_run", default=True): bool,
    }
)
@websocket_api.async_response
async def ws_import_backup(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Validate (dry_run) or apply a canonical JSON backup import."""
    coordinator = _get_coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], "not_ready", "Flower Management is not loaded")
        return

    try:
        result = await coordinator.async_import_backup(
            msg["backup"],
            mode=msg["mode"],
            conflict_strategy=msg["conflict_strategy"],
            dry_run=bool(msg["dry_run"]),
        )
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_request", str(err))
        return

    if result.get("applied"):
        connection.send_result(msg["id"], {**result, **coordinator.get_state_payload()})
        return
    connection.send_result(msg["id"], result)
