"""Diagnostics support for Flower Management."""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import (
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    STATUS_DUE_SOON,
    STATUS_OK,
    STATUS_OVERDUE,
    STATUS_UNKNOWN,
)

TO_REDACT = {
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant,
    entry: ConfigEntry,
) -> dict[str, Any]:
    """Return redacted diagnostics for a Flower Management config entry."""
    coordinator = entry.runtime_data
    payload = coordinator.get_state_payload() if coordinator is not None else {}
    data = payload.get("data", {})
    flower_statuses = payload.get("flower_statuses", {})

    floors = data.get("floors", [])
    flowers = data.get("flowers", {})
    placeables = data.get("placeables", {})

    status_counts = {
        STATUS_OK: 0,
        STATUS_DUE_SOON: 0,
        STATUS_OVERDUE: 0,
        STATUS_UNKNOWN: 0,
    }
    total_photos = 0
    for flower_id, flower in flowers.items():
        if not isinstance(flower, dict):
            continue
        status_info = flower_statuses.get(flower_id, {})
        status = (
            status_info.get("status", STATUS_UNKNOWN)
            if isinstance(status_info, dict)
            else STATUS_UNKNOWN
        )
        if status in status_counts:
            status_counts[status] += 1
        else:
            status_counts[STATUS_UNKNOWN] += 1
        photos = flower.get("photos")
        if isinstance(photos, list):
            total_photos += len(photos)

    room_count = 0
    zone_count = 0
    wall_count = 0
    opening_count = 0
    for floor in floors:
        if not isinstance(floor, dict):
            continue
        room_count += len(floor.get("rooms", {}))
        zone_count += len(floor.get("zones", {}))
        walls = floor.get("walls", {})
        wall_count += len(walls)
        for wall in walls.values():
            if isinstance(wall, dict):
                opening_count += len(wall.get("openings", []))

    return {
        "entry": {
            "title": entry.title,
            "data": async_redact_data(dict(entry.data), TO_REDACT),
            "options": async_redact_data(dict(entry.options), TO_REDACT),
        },
        "storage": {
            "schema_version": data.get("schema_version"),
            "floor_count": len(floors),
            "room_count": room_count,
            "zone_count": zone_count,
            "wall_count": wall_count,
            "opening_count": opening_count,
            "placeable_count": len(placeables),
            "flower_count": len(flowers),
            "photo_count": total_photos,
            "flower_status_counts": status_counts,
            "ai_available": bool(payload.get("ai_available", False)),
        },
    }
