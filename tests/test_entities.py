"""Unit tests for dynamic HA sensor, button, image entities, panel & services."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.flower_management import (
    SERVICE_ASK_AI,
    SERVICE_WATER_FLOWER,
    async_setup_entry,
    async_unload_entry,
)
from custom_components.flower_management.const import (
    DEFAULT_FLOOR_ID,
    DOMAIN,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL_PATH,
)
from custom_components.flower_management.sensor import (
    FlowerStatusSensor,
    RoomFlowerStatusSensor,
    ZoneFlowerStatusSensor,
)


async def test_setup_registers_panel_services_and_dynamic_entities(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    # Built-in Sidebar Panel & HA services registered
    assert PANEL_URL_PATH in hass._panels
    panel = hass._panels[PANEL_URL_PATH]
    assert panel["sidebar_title"] == PANEL_TITLE
    assert panel["sidebar_icon"] == PANEL_ICON
    assert hass.services.has_service(DOMAIN, SERVICE_WATER_FLOWER)
    assert hass.services.has_service(DOMAIN, SERVICE_ASK_AI)

    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    # Add a room -> RoomFlowerStatusSensor dynamically created
    await coordinator.async_save_floorplan(
        DEFAULT_FLOOR_ID,
        vertices={
            "v1": {"id": "v1", "x": 0.0, "y": 0.0},
            "v2": {"id": "v2", "x": 4.0, "y": 0.0},
            "v3": {"id": "v3", "x": 4.0, "y": 3.0},
            "v4": {"id": "v4", "x": 0.0, "y": 3.0},
        },
        walls={
            "w1": {"id": "w1", "start_vertex_id": "v1", "end_vertex_id": "v2"},
            "w2": {"id": "w2", "start_vertex_id": "v2", "end_vertex_id": "v3"},
            "w3": {"id": "w3", "start_vertex_id": "v3", "end_vertex_id": "v4"},
            "w4": {"id": "w4", "start_vertex_id": "v4", "end_vertex_id": "v1"},
        },
        rooms={
            "room_1": {
                "id": "room_1",
                "name": "Living Room",
                "vertex_ids": ["v1", "v2", "v3", "v4"],
                "wall_ids": ["w1", "w2", "w3", "w4"],
            }
        },
        zones={
            "zone_1": {
                "id": "zone_1",
                "name": "Window Nook",
                "points": [
                    {"x": 0.5, "y": 0.5},
                    {"x": 3.0, "y": 0.5},
                    {"x": 3.0, "y": 2.5},
                    {"x": 0.5, "y": 2.5},
                ],
            }
        },
    )

    sensors = hass.config_entries.entities["sensor"]
    room_sensors = [e for e in sensors if isinstance(e, RoomFlowerStatusSensor)]
    zone_sensors = [e for e in sensors if isinstance(e, ZoneFlowerStatusSensor)]
    assert len(room_sensors) == 1
    assert len(zone_sensors) == 1
    room_sensor = room_sensors[0]
    zone_sensor = zone_sensors[0]
    assert room_sensor.name == "Living Room Flower Status"
    assert room_sensor.native_value == "empty"
    assert room_sensor.extra_state_attributes["total_flowers"] == 0
    assert zone_sensor.name == "Window Nook Flower Status"
    assert zone_sensor.native_value == "empty"
    assert zone_sensor.extra_state_attributes["zone_name"] == "Window Nook"
    assert zone_sensor.extra_state_attributes["total_flowers"] == 0

    # Add a flower -> sensor, button, and image entities dynamically registered
    flower = await coordinator.async_upsert_flower(
        {
            "id": "f_monstera",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "species": "Monstera deliciosa",
            "x": 2.0,
            "y": 1.5,
            "diameter_m": 0.4,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.soil_monstera",
            "moisture_low_threshold": 25.0,
        }
    )
    assert flower["room_id"] == "room_1"

    flower_sensors = [e for e in sensors if isinstance(e, FlowerStatusSensor)]
    buttons = hass.config_entries.entities["button"]
    images = hass.config_entries.entities["image"]
    assert len(flower_sensors) == 1
    assert len(buttons) == 1
    assert len(images) == 1

    f_sensor = flower_sensors[0]
    f_button = buttons[0]
    f_image = images[0]
    assert f_sensor.name == "Monstera Status"
    assert f_sensor.native_value == "unknown"
    assert f_sensor.extra_state_attributes["room_name"] == "Living Room"
    assert f_sensor.extra_state_attributes["zone_id"] == "zone_1"
    assert f_sensor.extra_state_attributes["zone_name"] == "Window Nook"
    assert f_button.name == "Monstera Water"
    assert f_image.name == "Monstera Latest Photo"
    assert f_image.content_type == "image/webp"
    assert await f_image.async_image() is None

    # Pressing button waters the flower and updates sensor + room status to ok
    await f_button.async_press()
    assert f_sensor.native_value == "ok"
    assert f_sensor.icon == "mdi:flower"
    assert room_sensor.native_value == "ok"
    assert room_sensor.extra_state_attributes["ok_count"] == 1
    assert zone_sensor.native_value == "ok"
    assert zone_sensor.extra_state_attributes["ok_count"] == 1

    # Calling HA service water_flower appends another event with note
    await hass.services.async_call(
        DOMAIN,
        SERVICE_WATER_FLOWER,
        {"flower_id": "f_monstera", "note": "With fertilizer"},
        blocking=True,
    )
    assert len(coordinator.data["flowers"]["f_monstera"]["watering_history"]) == 2
    assert (
        coordinator.data["flowers"]["f_monstera"]["watering_history"][-1]["note"]
        == "With fertilizer"
    )

    # Low soil moisture is suppressed during the 1-hour post-watering grace window
    hass.states.async_set("sensor.soil_monstera", "15")
    assert f_sensor.native_value == "ok"

    # Once the 1-hour grace window expires, low soil moisture flips flower & room sensors to overdue
    coordinator.data["flowers"]["f_monstera"]["watering_history"] = [
        {"id": "w_old", "timestamp": "2020-01-01T00:00:00Z"}
    ]
    assert f_sensor.native_value == "overdue"
    assert f_sensor.icon == "mdi:water-alert"
    assert f_sensor.extra_state_attributes["moisture_value"] == 15.0
    assert room_sensor.native_value == "overdue"
    assert room_sensor.extra_state_attributes["overdue_count"] == 1

    # Adding a photo serves bytes safely through FlowerLatestImage
    photo_dir = Path(hass.config.path(DOMAIN, "photos", "f_monstera"))
    photo_dir.mkdir(parents=True, exist_ok=True)
    photo_bytes = b"RIFF\x00\x00\x00\x00WEBPfake"
    (photo_dir / "p1.webp").write_bytes(photo_bytes)
    await coordinator.async_add_photo(
        "f_monstera",
        {
            "id": "p1",
            "timestamp": "2026-12-21T14:00:00Z",
            "filename": "p1.webp",
            "thumb_filename": "p1_thumb.webp",
            "ai_health_note": "Healthy foliage",
        },
    )
    assert f_image.image_last_updated is not None
    assert await f_image.async_image() == photo_bytes
    assert f_sensor.extra_state_attributes["ai_health_note"] == "Healthy foliage"

    # Path traversal filename in photo metadata is safely rejected
    await coordinator.async_add_photo(
        "f_monstera",
        {
            "id": "p_bad",
            "timestamp": "2026-12-21T14:05:00Z",
            "filename": "../../etc/passwd",
            "thumb_filename": "p_bad_thumb.webp",
        },
    )
    assert await f_image.async_image() is None

    # Service water_flower with unknown ID raises HomeAssistantError
    with pytest.raises(HomeAssistantError):
        await hass.services.async_call(
            DOMAIN,
            SERVICE_WATER_FLOWER,
            {"flower_id": "unknown_flower"},
            blocking=True,
        )

    # Deleting flower dynamically removes sensor, button, and image entities
    f_sensor_eid = f_sensor.entity_id
    await coordinator.async_delete_flower("f_monstera")
    await asyncio.sleep(0)
    assert f_sensor.removed is True
    assert f_button.removed is True
    assert f_image.removed is True
    assert f_sensor_eid not in hass._entity_registry.entities
    assert room_sensor.native_value == "empty"

    # Unload cleans up panel and services
    assert await async_unload_entry(hass, config_entry) is True
    assert PANEL_URL_PATH not in hass._panels
    assert not hass.services.has_service(DOMAIN, SERVICE_WATER_FLOWER)
    assert not hass.services.has_service(DOMAIN, SERVICE_ASK_AI)
