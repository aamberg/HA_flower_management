"""Unit tests for dynamic HA sensor, button, image, todo, calendar entities, panel & services."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from homeassistant.components.sensor import SensorStateClass
from homeassistant.components.todo import (
    TodoItem,
    TodoItemStatus,
    TodoListEntityFeature,
)
from homeassistant.exceptions import HomeAssistantError

from custom_components.flower_management import (
    SERVICE_ASK_AI,
    SERVICE_WATER_FLOWER,
    async_setup_entry,
    async_unload_entry,
)
from custom_components.flower_management.calendar import FlowerWateringCalendarEntity
from custom_components.flower_management.const import (
    DEFAULT_FLOOR_ID,
    DOMAIN,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL_PATH,
)
from custom_components.flower_management.sensor import (
    FlowerGlobalSummarySensor,
    FlowerStatusSensor,
    RoomFlowerStatusSensor,
    ZoneFlowerStatusSensor,
)
from custom_components.flower_management.status import format_iso_utc
from custom_components.flower_management.todo import FlowerCareTodoListEntity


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


async def test_global_summary_sensors_update_live(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    sensors = hass.config_entries.entities["sensor"]
    summary_by_uid = {e.unique_id: e for e in sensors if isinstance(e, FlowerGlobalSummarySensor)}
    assert set(summary_by_uid.keys()) == {
        f"{DOMAIN}_overdue_count",
        f"{DOMAIN}_due_soon_count",
        f"{DOMAIN}_total_plants",
    }

    overdue_sensor = summary_by_uid[f"{DOMAIN}_overdue_count"]
    due_soon_sensor = summary_by_uid[f"{DOMAIN}_due_soon_count"]
    total_sensor = summary_by_uid[f"{DOMAIN}_total_plants"]

    for sensor in (overdue_sensor, due_soon_sensor, total_sensor):
        assert sensor.state_class == SensorStateClass.MEASUREMENT
        assert sensor.native_value == 0

    now = datetime.now(UTC)

    # Add 3 plants: 1 overdue, 1 due_soon, 1 ok
    await coordinator.async_upsert_flower(
        {
            "id": "f_overdue",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 5,
        }
    )
    await coordinator.async_water_flower(
        "f_overdue", timestamp=format_iso_utc(now - timedelta(days=7))
    )

    await coordinator.async_upsert_flower(
        {
            "id": "f_due_soon",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Pothos",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 5,
            "due_soon_hours": 24,
        }
    )
    await coordinator.async_water_flower(
        "f_due_soon", timestamp=format_iso_utc(now - timedelta(days=4, hours=12))
    )

    await coordinator.async_upsert_flower(
        {
            "id": "f_ok",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Snake Plant",
            "x": 3.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 14,
        }
    )
    await coordinator.async_water_flower("f_ok", timestamp=format_iso_utc(now - timedelta(days=1)))

    assert overdue_sensor.native_value == 1
    assert overdue_sensor.extra_state_attributes == {
        "flower_ids": ["f_overdue"],
        "flower_names": ["Fern"],
    }
    assert due_soon_sensor.native_value == 1
    assert due_soon_sensor.extra_state_attributes == {
        "flower_ids": ["f_due_soon"],
        "flower_names": ["Pothos"],
    }
    assert total_sensor.native_value == 3
    assert total_sensor.extra_state_attributes["overdue_count"] == 1
    assert total_sensor.extra_state_attributes["due_soon_count"] == 1
    assert total_sensor.extra_state_attributes["ok_count"] == 1
    assert total_sensor.extra_state_attributes["unknown_count"] == 0
    assert total_sensor.extra_state_attributes["snoozed_count"] == 0
    assert hass.states.get(overdue_sensor.entity_id).state == "1"
    assert hass.states.get(due_soon_sensor.entity_id).state == "1"
    assert hass.states.get(total_sensor.entity_id).state == "3"

    # Snoozing overdue plant clears it from overdue_count and increments snoozed_count
    await coordinator.async_snooze_flower("f_overdue", days=2)
    assert overdue_sensor.native_value == 0
    assert total_sensor.extra_state_attributes["snoozed_count"] == 1
    assert hass.states.get(overdue_sensor.entity_id).state == "0"


async def test_todo_care_list_and_checkoff_waters_plant(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    todo_entities = hass.config_entries.entities["todo"]
    assert len(todo_entities) == 1
    todo_entity = todo_entities[0]
    assert isinstance(todo_entity, FlowerCareTodoListEntity)
    assert todo_entity.unique_id == f"{DOMAIN}_care_todo"
    assert todo_entity.name == "Flower Management Care"
    assert todo_entity.supported_features == TodoListEntityFeature.UPDATE_TODO_ITEM
    assert todo_entity.todo_items == []

    # Add a room so location appears in summary
    await coordinator.async_save_floorplan(
        DEFAULT_FLOOR_ID,
        vertices={
            "v1": {"id": "v1", "x": 0.0, "y": 0.0},
            "v2": {"id": "v2", "x": 4.0, "y": 0.0},
            "v3": {"id": "v3", "x": 4.0, "y": 4.0},
            "v4": {"id": "v4", "x": 0.0, "y": 4.0},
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
    )

    now = datetime.now(UTC)

    # Overdue plant inside Living Room
    await coordinator.async_upsert_flower(
        {
            "id": "f_monstera",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 2.0,
            "y": 2.0,
            "diameter_m": 0.4,
            "watering_interval_days": 7,
        }
    )
    await coordinator.async_water_flower(
        "f_monstera", timestamp=format_iso_utc(now - timedelta(days=9))
    )

    # Due soon plant outside room
    await coordinator.async_upsert_flower(
        {
            "id": "f_basil",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Basil",
            "x": 8.0,
            "y": 8.0,
            "diameter_m": 0.25,
            "watering_interval_days": 3,
            "due_soon_hours": 24,
        }
    )
    await coordinator.async_water_flower(
        "f_basil", timestamp=format_iso_utc(now - timedelta(days=2, hours=12))
    )

    # Healthy plant (should not appear)
    await coordinator.async_upsert_flower(
        {
            "id": "f_cactus",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Cactus",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.2,
            "watering_interval_days": 21,
        }
    )
    await coordinator.async_water_flower(
        "f_cactus", timestamp=format_iso_utc(now - timedelta(days=1))
    )

    items = todo_entity.todo_items
    assert len(items) == 2
    # Overdue item comes first
    assert items[0].uid == "f_monstera"
    assert items[0].summary == "Water Monstera (Living Room)"
    assert items[0].status == TodoItemStatus.NEEDS_ACTION
    assert items[0].due == (now - timedelta(days=2)).date()
    assert items[0].description == "Overdue: watering schedule"

    assert items[1].uid == "f_basil"
    assert items[1].summary == "Water Basil"
    assert items[1].status == TodoItemStatus.NEEDS_ACTION
    assert items[1].due == (now + timedelta(hours=12)).date()
    assert items[1].description == "Due soon: watering schedule"

    # Checking off Monstera waters it and removes it from active items
    await todo_entity.async_update_todo_item(
        TodoItem(uid="f_monstera", status=TodoItemStatus.COMPLETED)
    )
    assert len(coordinator.data["flowers"]["f_monstera"]["watering_history"]) == 2
    remaining = todo_entity.todo_items
    assert [item.uid for item in remaining] == ["f_basil"]
    assert hass.states.get(todo_entity.entity_id).state == "1"

    # Unknown UID raises HomeAssistantError
    with pytest.raises(HomeAssistantError):
        await todo_entity.async_update_todo_item(
            TodoItem(uid="does_not_exist", status=TodoItemStatus.COMPLETED)
        )


async def test_watering_calendar_projection(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    cal_entities = hass.config_entries.entities["calendar"]
    assert len(cal_entities) == 1
    calendar = cal_entities[0]
    assert isinstance(calendar, FlowerWateringCalendarEntity)
    assert calendar.unique_id == f"{DOMAIN}_watering_calendar"
    assert calendar.name == "Flower Management"
    assert calendar.event is None

    now = datetime.now(UTC)
    today = now.date()

    # 1. Overdue plant (last watered 10 days ago, interval 7d) -> clamped to today, then +7d, +14d
    await coordinator.async_upsert_flower(
        {
            "id": "f_overdue",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
        }
    )
    await coordinator.async_water_flower(
        "f_overdue", timestamp=format_iso_utc(now - timedelta(days=10))
    )

    # 2. Scheduled plant (watered 2 days ago, interval 5d) -> next in 3 days, then +5d, +10d
    await coordinator.async_upsert_flower(
        {
            "id": "f_scheduled",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Calathea",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 5,
        }
    )
    await coordinator.async_water_flower(
        "f_scheduled", timestamp=format_iso_utc(now - timedelta(days=2))
    )

    # 3. Snoozed plant (interval 4d, snoozed for 6d) -> first occurrence at +6d, then +10d
    await coordinator.async_upsert_flower(
        {
            "id": "f_snoozed",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Ficus",
            "x": 3.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 4,
        }
    )
    await coordinator.async_water_flower(
        "f_snoozed", timestamp=format_iso_utc(now - timedelta(days=5))
    )
    await coordinator.async_snooze_flower("f_snoozed", days=6)

    # 4. Unconfigured plant (no interval, never watered) -> omitted
    await coordinator.async_upsert_flower(
        {
            "id": "f_unconfigured",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Mystery",
            "x": 4.0,
            "y": 1.0,
            "diameter_m": 0.3,
        }
    )

    # Soonest event should be today's overdue Fern
    soonest = calendar.event
    assert soonest is not None
    assert soonest.summary == "Water Fern"
    assert soonest.start == today
    assert soonest.end == today + timedelta(days=1)
    assert soonest.description == "Overdue"

    # Query 15-day window [today, today + 15d)
    range_start = datetime(today.year, today.month, today.day, tzinfo=UTC)
    range_end = range_start + timedelta(days=15)
    events = await calendar.async_get_events(hass, range_start, range_end)

    fern_dates = [ev.start for ev in events if ev.summary == "Water Fern"]
    assert fern_dates == [
        today,
        today + timedelta(days=7),
        today + timedelta(days=14),
    ]

    calathea_dates = [ev.start for ev in events if ev.summary == "Water Calathea"]
    assert calathea_dates == [
        today + timedelta(days=3),
        today + timedelta(days=8),
        today + timedelta(days=13),
    ]

    ficus_events = [ev for ev in events if ev.summary == "Water Ficus"]
    assert [ev.start for ev in ficus_events] == [
        today + timedelta(days=6),
        today + timedelta(days=10),
        today + timedelta(days=14),
    ]
    assert ficus_events[0].description == "Snoozed watering"
    assert ficus_events[1].description == "Recurring watering (every 4d)"

    # Mystery unconfigured plant produces no events
    assert all(ev.summary != "Water Mystery" for ev in events)

    # All events are valid all-day events (end == start + 1 day)
    for ev in events:
        assert ev.end == ev.start + timedelta(days=1)

    # Empty/reversed range returns [] safely
    assert await calendar.async_get_events(hass, range_end, range_start) == []


async def test_nfc_tag_scanned_event_and_auto_water_option(
    hass: Any,
    config_entry: Any,
) -> None:
    from custom_components.flower_management.const import (
        CONF_NFC_AUTO_WATER,
        EVENT_FLOWER_TAG_SCANNED,
        EVENT_TAG_SCANNED,
    )

    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    await coordinator.async_upsert_flower(
        {
            "id": "f_nfc",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 5,
            "nfc_tag_id": "nfc-fern-01",
        }
    )

    # Sensor exposes nfc_tag_id attribute
    flower_sensor = next(
        e
        for e in hass.config_entries.entities["sensor"]
        if isinstance(e, FlowerStatusSensor) and e._flower_id == "f_nfc"
    )
    assert flower_sensor.extra_state_attributes["nfc_tag_id"] == "nfc-fern-01"

    # Unbound tag updates last_scanned_tag without firing flower_management_tag_scanned
    hass.bus.async_fire(EVENT_TAG_SCANNED, {"tag_id": "unknown-tag"})
    assert coordinator.last_scanned_tag is not None
    assert coordinator.last_scanned_tag["tag_id"] == "unknown-tag"
    assert not any(ev.event_type == EVENT_FLOWER_TAG_SCANNED for ev in hass.bus.fired_events)

    # Default option (nfc_auto_water=False): fires structured event, does NOT water
    hass.bus.async_fire(EVENT_TAG_SCANNED, {"tag_id": "nfc-fern-01"})
    matched_events = [
        ev for ev in hass.bus.fired_events if ev.event_type == EVENT_FLOWER_TAG_SCANNED
    ]
    assert len(matched_events) == 1
    assert matched_events[0].data == {
        "flower_id": "f_nfc",
        "flower_name": "Fern",
        "tag_id": "nfc-fern-01",
        "panel_url": f"/{PANEL_URL_PATH}?flower=f_nfc",
        "auto_watered": False,
    }
    assert len(coordinator.data["flowers"]["f_nfc"]["watering_history"]) == 0

    # Enable auto-water option: waters flower with note and fires auto_watered=True
    config_entry.options = {CONF_NFC_AUTO_WATER: True}
    hass.bus.async_fire(EVENT_TAG_SCANNED, {"tag_id": "nfc-fern-01"})
    await asyncio.sleep(0)
    await asyncio.sleep(0)

    matched_events = [
        ev for ev in hass.bus.fired_events if ev.event_type == EVENT_FLOWER_TAG_SCANNED
    ]
    assert len(matched_events) == 2
    assert matched_events[1].data == {
        "flower_id": "f_nfc",
        "flower_name": "Fern",
        "tag_id": "nfc-fern-01",
        "panel_url": f"/{PANEL_URL_PATH}?flower=f_nfc",
        "auto_watered": True,
    }
    history = coordinator.data["flowers"]["f_nfc"]["watering_history"]
    assert len(history) == 1
    assert history[0]["note"] == "NFC tag scan"

    # Unload detaches tag_scanned listener cleanly
    assert await async_unload_entry(hass, config_entry) is True
    hass.bus.async_fire(EVENT_TAG_SCANNED, {"tag_id": "nfc-fern-01"})
    await asyncio.sleep(0)
    assert len(coordinator.data["flowers"]["f_nfc"]["watering_history"]) == 1


async def test_status_transition_timer_notifies_and_cleans_up_on_unload(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    # Timer is armed on initial load (at least for UTC midnight rollover)
    assert len(hass._point_in_time_listeners) == 1

    notified = 0

    def _on_update() -> None:
        nonlocal notified
        notified += 1

    unsub = coordinator.async_add_listener(_on_update)
    try:
        # Upserting a flower with an upcoming snooze expiry reschedules to that timestamp
        now_utc = datetime.now(UTC)
        snooze_target = (now_utc + timedelta(minutes=15)).replace(microsecond=0)
        await coordinator.async_upsert_flower(
            {
                "id": "f_timer",
                "floor_id": DEFAULT_FLOOR_ID,
                "name": "Timer Plant",
                "x": 1.0,
                "y": 1.0,
                "diameter_m": 0.3,
                "watering_interval_days": 7,
                "due_soon_hours": 24,
            }
        )
        coordinator.data["flowers"]["f_timer"]["snoozed_until"] = format_iso_utc(snooze_target)
        coordinator._schedule_next_status_transition(now=now_utc)

        assert len(hass._point_in_time_listeners) == 1
        scheduled_at, timer_cb = hass._point_in_time_listeners.pop(0)
        assert scheduled_at == snooze_target

        # Firing the timer notifies listeners and arms the next transition
        before = notified
        timer_cb(snooze_target)
        assert notified == before + 1
        assert len(hass._point_in_time_listeners) == 1
        next_at, _ = hass._point_in_time_listeners[0]
        assert next_at > snooze_target
    finally:
        unsub()

    # Unloading cancels the timer so no dangling callbacks remain
    assert await async_unload_entry(hass, config_entry) is True
    assert len(hass._point_in_time_listeners) == 0


async def test_moisture_non_finite_rejected_and_future_watering_clamped(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    for bad_state in ("nan", "NaN", "inf", "-inf", "Infinity"):
        hass.states.async_set("sensor.bad_moisture", bad_state)
        assert coordinator.get_moisture_value("sensor.bad_moisture") is None

    hass.states.async_set("sensor.soil_low", "10")
    await coordinator.async_upsert_flower(
        {
            "id": "f_future",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Future Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
            "due_soon_hours": 24,
            "moisture_entity_id": "sensor.soil_low",
            "moisture_low_threshold": 25.0,
        }
    )

    future_ts = format_iso_utc(datetime.now(UTC) + timedelta(days=5))
    ev = await coordinator.async_water_flower("f_future", timestamp=future_ts)
    assert datetime.fromisoformat(ev["timestamp"].replace("Z", "+00:00")) <= datetime.now(
        UTC
    ) + timedelta(seconds=2)

    # Moisture grace window is active (not broken by a future timestamp)
    status = coordinator.get_flower_statuses()["f_future"]
    assert status["state"] == "ok"
    assert status["reason"] == "schedule"

    # Batch watering also clamps future timestamps
    batch = await coordinator.async_water_flowers_batch(["f_future"], timestamp=future_ts)
    assert len(batch) == 1
    latest_ts = coordinator.data["flowers"]["f_future"]["watering_history"][-1]["timestamp"]
    assert datetime.fromisoformat(latest_ts.replace("Z", "+00:00")) <= datetime.now(
        UTC
    ) + timedelta(seconds=2)


async def test_calendar_snooze_label_matches_effective_date(
    hass: Any,
    config_entry: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]
    cal = FlowerWateringCalendarEntity(coordinator, config_entry.entry_id)

    now = datetime(2026, 12, 21, 12, 0, 0, tzinfo=UTC)
    await coordinator.async_upsert_flower(
        {
            "id": "f_early_snooze",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Early Snooze",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
            "due_soon_hours": 24,
        }
    )
    # Watered Dec 20 -> scheduled Dec 27; snoozed only until Dec 22 (< Dec 27)
    coordinator.data["flowers"]["f_early_snooze"]["watering_history"] = [
        {"id": "w1", "timestamp": "2026-12-20T12:00:00Z"}
    ]
    coordinator.data["flowers"]["f_early_snooze"]["snoozed_until"] = "2026-12-22T12:00:00Z"

    events = cal._project_events(now.date(), (now + timedelta(days=10)).date(), now=now)
    assert len(events) == 1
    assert events[0].description == "Scheduled watering (every 7d)"

    # When snoozed_until pushes past scheduled date -> labeled "Snoozed watering"
    coordinator.data["flowers"]["f_early_snooze"]["snoozed_until"] = "2026-12-29T12:00:00Z"
    events_pushed = cal._project_events(now.date(), (now + timedelta(days=10)).date(), now=now)
    assert len(events_pushed) == 1
    assert events_pushed[0].description == "Snoozed watering"
