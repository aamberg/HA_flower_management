"""Unit tests for storage.py, coordinator.py, and config_flow.py."""

from __future__ import annotations

from typing import Any

import pytest
import voluptuous as vol

from custom_components.flower_management.config_flow import (
    FlowerManagementConfigFlow,
    FlowerManagementOptionsFlow,
    validate_options_input,
)
from custom_components.flower_management.const import (
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_HA_TASK,
    AI_PROVIDER_OPENAI,
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    CONF_AI_PROVIDER,
    DEFAULT_FLOOR_ID,
    DEFAULT_OPENAI_BASE_URL,
    DEFAULT_WALL_HEIGHT_M,
    DEFAULT_WALL_THICKNESS_M,
    SCHEMA_VERSION,
)
from custom_components.flower_management.coordinator import FlowerManagementCoordinator
from custom_components.flower_management.storage import (
    FlowerManagementStorage,
    normalize_hex_color,
    normalize_north_angle_deg,
)


async def test_storage_seeds_default_floor_on_first_run(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()

    assert data["schema_version"] == SCHEMA_VERSION
    assert len(data["floors"]) == 1
    floor = data["floors"][0]
    assert floor["id"] == DEFAULT_FLOOR_ID
    assert floor["wall_height_m"] == DEFAULT_WALL_HEIGHT_M
    assert floor["wall_thickness_m"] == DEFAULT_WALL_THICKNESS_M
    assert floor["zones"] == {}
    assert data["flowers"] == {}
    assert data["placeables"] == {}

    # Reload from disk to verify persistence
    reloaded = await storage.async_load()
    assert reloaded == data


async def test_storage_rounds_meter_coordinates_to_millimeters(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    data["floors"][0]["vertices"]["v1"] = {
        "id": "v1",
        "x": 1.234567,
        "y": 2.987654,
    }
    data["floors"][0]["zones"]["z1"] = {
        "id": "z1",
        "name": "Window Nook",
        "points": [
            {"x": 0.1234, "y": 0.5678},
            {"x": 2.3456, "y": 0.5678},
            {"x": 2.3456, "y": 2.1119},
        ],
    }
    data["flowers"]["f1"] = {
        "id": "f1",
        "floor_id": DEFAULT_FLOOR_ID,
        "room_id": None,
        "name": "Monstera",
        "x": 0.55555,
        "y": 1.11111,
        "diameter_m": 0.4449,
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": None,
        "moisture_low_threshold": None,
        "watering_history": [],
        "photos": [],
        "care_info": None,
        "created_at": "2026-12-21T10:00:00Z",
        "updated_at": "2026-12-21T10:00:00Z",
    }

    saved = await storage.async_save(data)
    assert saved["floors"][0]["vertices"]["v1"]["x"] == 1.235
    assert saved["floors"][0]["vertices"]["v1"]["y"] == 2.988
    assert saved["floors"][0]["zones"]["z1"]["points"][0] == {"x": 0.123, "y": 0.568}
    assert saved["floors"][0]["zones"]["z1"]["points"][2] == {"x": 2.346, "y": 2.112}
    assert saved["flowers"]["f1"]["zone_id"] is None
    assert saved["flowers"]["f1"]["x"] == 0.556
    assert saved["flowers"]["f1"]["y"] == 1.111
    assert saved["flowers"]["f1"]["z"] == 0.0
    assert saved["flowers"]["f1"]["diameter_m"] == 0.445

    # Explicit z elevation rounds to millimeter precision and clamps negatives to 0.0
    saved["flowers"]["f1"]["z"] = 0.87654
    saved2 = await storage.async_save(saved)
    assert saved2["flowers"]["f1"]["z"] == 0.877

    saved2["flowers"]["f1"]["z"] = -0.5
    saved3 = await storage.async_save(saved2)
    assert saved3["flowers"]["f1"]["z"] == 0.0


async def test_storage_normalizes_wall_openings_and_drops_invalid(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    floor = data["floors"][0]
    floor["vertices"] = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 5.0, "y": 0.0},
    }
    floor["walls"] = {
        "w1": {
            "id": "w1",
            "start_vertex_id": "v1",
            "end_vertex_id": "v2",
            "openings": [
                {
                    "id": "op_win",
                    "kind": "window",
                    "offset_m": 1.23456,
                    "width_m": 1.4444,
                    "height_m": 1.2229,
                    "sill_height_m": 0.8999,
                },
                {
                    "id": "op_door",
                    "kind": "door",
                    "offset_m": 3.5,
                    "width_m": 0.9,
                    "swing_side": "left",
                    "hinge": "end",
                },
                {
                    "id": "op_hinged_win",
                    "kind": "window",
                    "offset_m": 5.0,
                    "width_m": 1.1,
                    "swing_side": "right",
                    "hinge": "start",
                },
                # Invalid entries that must be dropped silently
                {"id": "op_bad_kind", "kind": "skylight", "offset_m": 1.0, "width_m": 1.0},
                {"id": "op_zero_w", "kind": "window", "offset_m": 1.0, "width_m": 0.0},
            ],
        },
        "w2": {
            "id": "w2",
            "start_vertex_id": "v1",
            "end_vertex_id": "v2",
        },
    }

    saved = await storage.async_save(data)
    w1_openings = saved["floors"][0]["walls"]["w1"]["openings"]
    assert len(w1_openings) == 3
    assert w1_openings[0] == {
        "id": "op_win",
        "kind": "window",
        "offset_m": 1.235,
        "width_m": 1.444,
        "height_m": 1.223,
        "sill_height_m": 0.9,
    }
    assert w1_openings[1] == {
        "id": "op_door",
        "kind": "door",
        "offset_m": 3.5,
        "width_m": 0.9,
        "swing_side": "left",
        "hinge": "end",
    }
    assert w1_openings[2] == {
        "id": "op_hinged_win",
        "kind": "window",
        "offset_m": 5.0,
        "width_m": 1.1,
        "swing_side": "right",
        "hinge": "start",
    }
    # Wall without openings keeps backward-compatible shape (no empty openings key)
    assert "openings" not in saved["floors"][0]["walls"]["w2"]


async def test_storage_normalizes_hex_colors_and_drops_invalid(hass: Any) -> None:
    assert normalize_hex_color("#AbC") == "#aabbcc"
    assert normalize_hex_color(" #1F2E3D ") == "#1f2e3d"
    assert normalize_hex_color("") is None
    assert normalize_hex_color(None) is None
    assert normalize_hex_color("red") is None
    assert normalize_hex_color("#12345") is None
    assert normalize_hex_color("#gggggg") is None
    assert normalize_hex_color("javascript:alert(1)") is None

    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    floor = data["floors"][0]
    floor["vertices"] = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 4.0, "y": 0.0},
        "v3": {"id": "v3", "x": 4.0, "y": 3.0},
        "v4": {"id": "v4", "x": 0.0, "y": 3.0},
    }
    floor["walls"] = {
        "w1": {
            "id": "w1",
            "start_vertex_id": "v1",
            "end_vertex_id": "v2",
            "color": "#F0A",
        },
        "w2": {
            "id": "w2",
            "start_vertex_id": "v2",
            "end_vertex_id": "v3",
            "color": "not-a-color",
        },
    }
    floor["rooms"] = {
        "r1": {
            "id": "r1",
            "name": "Living Room",
            "vertex_ids": ["v1", "v2", "v3", "v4"],
            "wall_ids": ["w1", "w2"],
            "floor_color": " #E8F0E5 ",
        },
        "r2": {
            "id": "r2",
            "name": "Legacy Room",
            "vertex_ids": ["v1", "v2", "v3", "v4"],
            "wall_ids": [],
            "floor_color": "rgb(1, 2, 3)",
        },
    }
    floor["zones"] = {
        "z1": {
            "id": "z1",
            "name": "Sunny Nook",
            "points": [
                {"x": 0.0, "y": 0.0},
                {"x": 2.0, "y": 0.0},
                {"x": 2.0, "y": 2.0},
            ],
            "floor_color": "#3aB",
        },
        "z2": {
            "id": "z2",
            "name": "Bad Zone",
            "points": [
                {"x": 0.0, "y": 0.0},
                {"x": 2.0, "y": 0.0},
                {"x": 2.0, "y": 2.0},
            ],
            "floor_color": "#12",
        },
    }

    saved = await storage.async_save(data)
    saved_floor = saved["floors"][0]
    assert saved_floor["walls"]["w1"]["color"] == "#ff00aa"
    assert "color" not in saved_floor["walls"]["w2"]
    assert saved_floor["rooms"]["r1"]["floor_color"] == "#e8f0e5"
    assert "floor_color" not in saved_floor["rooms"]["r2"]
    assert saved_floor["zones"]["z1"]["floor_color"] == "#33aabb"
    assert "floor_color" not in saved_floor["zones"]["z2"]


async def test_coordinator_floorplan_flowers_watering_and_moisture(
    hass: Any,
    config_entry: Any,
) -> None:
    coordinator = FlowerManagementCoordinator(hass, config_entry)
    await coordinator.async_load()

    notifications: list[int] = []
    unsub = coordinator.async_add_listener(lambda: notifications.append(1))

    # Save a 4m x 3m rectangular room on floor_1
    vertices = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 4.0, "y": 0.0},
        "v3": {"id": "v3", "x": 4.0, "y": 3.0},
        "v4": {"id": "v4", "x": 0.0, "y": 3.0},
    }
    walls = {
        "w1": {"id": "w1", "start_vertex_id": "v1", "end_vertex_id": "v2"},
        "w2": {"id": "w2", "start_vertex_id": "v2", "end_vertex_id": "v3"},
        "w3": {"id": "w3", "start_vertex_id": "v3", "end_vertex_id": "v4"},
        "w4": {"id": "w4", "start_vertex_id": "v4", "end_vertex_id": "v1"},
    }
    rooms = {
        "room_1": {
            "id": "room_1",
            "name": "Living Room",
            "vertex_ids": ["v1", "v2", "v3", "v4"],
            "wall_ids": ["w1", "w2", "w3", "w4"],
        }
    }
    zones = {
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
    }
    await coordinator.async_save_floorplan(DEFAULT_FLOOR_ID, vertices, walls, rooms, zones=zones)

    # Saving floorplan without zones preserves existing zones
    await coordinator.async_save_floorplan(DEFAULT_FLOOR_ID, vertices, walls, rooms)
    assert "zone_1" in coordinator.data["floors"][0]["zones"]

    # Add a flower inside room_1 and zone_1 linked to a moisture sensor
    flower = await coordinator.async_upsert_flower(
        {
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 2.0,
            "y": 1.5,
            "diameter_m": 0.45,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.monstera_moisture",
            "moisture_low_threshold": 25,
        }
    )
    assert flower["room_id"] == "room_1"
    assert flower["zone_id"] == "zone_1"

    # Water the flower and verify status becomes ok
    event = await coordinator.async_water_flower(flower["id"], note="Deep soak")
    assert event["note"] == "Deep soak"
    payload = coordinator.get_state_payload()
    assert payload["flower_statuses"][flower["id"]]["state"] == "ok"
    assert payload["room_statuses"]["room_1"]["state"] == "ok"
    assert payload["zone_statuses"]["zone_1"]["state"] == "ok"

    # Drop moisture below threshold -> live state listener fires, suppressed during 1h grace window
    before_count = len(notifications)
    hass.states.async_set("sensor.monstera_moisture", "18")
    assert len(notifications) == before_count + 1
    payload = coordinator.get_state_payload()
    assert payload["flower_statuses"][flower["id"]]["state"] == "ok"

    # Backdate watering beyond the 1-hour grace window -> status becomes overdue
    coordinator.data["flowers"][flower["id"]]["watering_history"][-1]["timestamp"] = (
        "2020-01-01T00:00:00Z"
    )
    payload = coordinator.get_state_payload()
    assert payload["flower_statuses"][flower["id"]]["state"] == "overdue"
    assert payload["flower_statuses"][flower["id"]]["reason"] == "low_moisture"
    assert payload["room_statuses"]["room_1"]["state"] == "overdue"

    # Undo watering event
    await coordinator.async_unwater_flower(flower["id"], event["id"])
    assert coordinator.data["flowers"][flower["id"]]["watering_history"] == []

    # Cannot delete the last remaining floor
    with pytest.raises(ValueError, match="Cannot delete"):
        await coordinator.async_delete_floor(DEFAULT_FLOOR_ID)

    # Add a second floor then delete it
    await coordinator.async_upsert_floor(floor_id="floor_2", name="Upstairs")
    assert len(coordinator.data["floors"]) == 2
    await coordinator.async_delete_floor("floor_2")
    assert len(coordinator.data["floors"]) == 1

    unsub()
    await coordinator.async_unload()


async def test_config_and_options_flow(config_entry: Any) -> None:
    flow = FlowerManagementConfigFlow()
    form_result = await flow.async_step_user(None)
    assert form_result["type"] == "form"
    assert form_result["step_id"] == "user"

    create_result = await flow.async_step_user({})
    assert create_result["type"] == "create_entry"
    assert create_result["title"] == "Flower Management"

    # Options validation: Gemini without API key fails
    errors = validate_options_input({CONF_AI_PROVIDER: AI_PROVIDER_GEMINI, CONF_AI_API_KEY: ""})
    assert errors[CONF_AI_API_KEY] == "api_key_required"

    # Options validation: invalid base URL fails
    errors = validate_options_input(
        {
            CONF_AI_PROVIDER: AI_PROVIDER_OPENAI,
            CONF_AI_API_KEY: "sk-test",
            CONF_AI_BASE_URL: "ftp://bad-url",
        }
    )
    assert errors[CONF_AI_BASE_URL] == "invalid_base_url"

    # Options flow: init shows a 3-item menu separating AI, Test AI, and General settings
    options_flow = FlowerManagementOptionsFlow(config_entry)
    menu = await options_flow.async_step_init()
    assert menu["type"] == "menu"
    assert menu["menu_options"] == ["ai_settings", "test_ai", "general_settings"]

    # AI settings: HA AI Task succeeds with no API key
    res_ha = await options_flow.async_step_ai_settings({CONF_AI_PROVIDER: AI_PROVIDER_HA_TASK})
    assert res_ha["type"] == "create_entry"
    assert res_ha["data"][CONF_AI_PROVIDER] == AI_PROVIDER_HA_TASK

    # AI settings: OpenAI-compatible fills default base URL when omitted
    res_openai = await options_flow.async_step_ai_settings(
        {
            CONF_AI_PROVIDER: AI_PROVIDER_OPENAI,
            CONF_AI_API_KEY: "sk-secret",
            CONF_AI_BASE_URL: "",
        }
    )
    assert res_openai["type"] == "create_entry"
    assert res_openai["data"][CONF_AI_BASE_URL] == DEFAULT_OPENAI_BASE_URL


async def test_storage_normalizes_room_and_zone_climate_entity_ids(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    floor = data["floors"][0]
    floor["vertices"] = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 4.0, "y": 0.0},
        "v3": {"id": "v3", "x": 4.0, "y": 3.0},
    }
    floor["rooms"] = {
        "r1": {
            "id": "r1",
            "name": "Living Room",
            "vertex_ids": ["v1", "v2", "v3"],
            "wall_ids": [],
            "temperature_entity_id": "  sensor.living_temp  ",
            "humidity_entity_id": "   ",
        },
        "r2": {
            "id": "r2",
            "name": "Hallway",
            "vertex_ids": ["v1", "v2", "v3"],
            "wall_ids": [],
            "temperature_entity_id": None,
        },
    }
    floor["zones"] = {
        "z1": {
            "id": "z1",
            "name": "Window Nook",
            "points": [
                {"x": 0.0, "y": 0.0},
                {"x": 1.0, "y": 0.0},
                {"x": 1.0, "y": 1.0},
            ],
            "temperature_entity_id": "sensor.nook_temp",
            "humidity_entity_id": "sensor.nook_hum",
        },
        "z2": {
            "id": "z2",
            "name": "Open Corner",
            "points": [
                {"x": 2.0, "y": 0.0},
                {"x": 3.0, "y": 0.0},
                {"x": 3.0, "y": 1.0},
            ],
            "temperature_entity_id": "",
        },
    }

    saved = await storage.async_save(data)
    rooms = saved["floors"][0]["rooms"]
    zones = saved["floors"][0]["zones"]

    assert rooms["r1"]["temperature_entity_id"] == "sensor.living_temp"
    assert "humidity_entity_id" not in rooms["r1"]
    assert "temperature_entity_id" not in rooms["r2"]
    assert "humidity_entity_id" not in rooms["r2"]

    assert zones["z1"]["temperature_entity_id"] == "sensor.nook_temp"
    assert zones["z1"]["humidity_entity_id"] == "sensor.nook_hum"
    assert "temperature_entity_id" not in zones["z2"]
    assert "humidity_entity_id" not in zones["z2"]


async def test_coordinator_tracks_climate_sensors_and_handles_unavailable(
    hass: Any,
    config_entry: Any,
) -> None:
    coordinator = FlowerManagementCoordinator(hass, config_entry)
    await coordinator.async_load()

    hass.states.async_set(
        "sensor.living_temp",
        "21.4",
        {"unit_of_measurement": "°C", "device_class": "temperature"},
    )
    hass.states.async_set(
        "sensor.living_hum",
        "48",
        {"unit_of_measurement": "%", "device_class": "humidity"},
    )
    hass.states.async_set(
        "sensor.nook_temp",
        "unavailable",
        {"unit_of_measurement": "°C", "device_class": "temperature"},
    )
    hass.states.async_set(
        "sensor.nook_hum",
        "not_a_number",
        {"unit_of_measurement": "%", "device_class": "humidity"},
    )

    events_seen = 0

    def _on_update() -> None:
        nonlocal events_seen
        events_seen += 1

    unsub = coordinator.async_add_listener(_on_update)

    payload = await coordinator.async_save_floorplan(
        floor_id=DEFAULT_FLOOR_ID,
        vertices={
            "v1": {"id": "v1", "x": 0.0, "y": 0.0},
            "v2": {"id": "v2", "x": 4.0, "y": 0.0},
            "v3": {"id": "v3", "x": 4.0, "y": 3.0},
        },
        walls={},
        rooms={
            "r1": {
                "id": "r1",
                "name": "Living Room",
                "vertex_ids": ["v1", "v2", "v3"],
                "wall_ids": [],
                "temperature_entity_id": "sensor.living_temp",
                "humidity_entity_id": "sensor.living_hum",
            },
            "r2": {
                "id": "r2",
                "name": "Empty Room",
                "vertex_ids": ["v1", "v2", "v3"],
                "wall_ids": [],
            },
        },
        zones={
            "z1": {
                "id": "z1",
                "name": "Window Nook",
                "points": [
                    {"x": 0.0, "y": 0.0},
                    {"x": 1.0, "y": 0.0},
                    {"x": 1.0, "y": 1.0},
                ],
                "temperature_entity_id": "sensor.nook_temp",
                "humidity_entity_id": "sensor.nook_hum",
            },
        },
    )

    assert payload["room_climate"]["r1"]["temperature"] == {
        "entity_id": "sensor.living_temp",
        "value": 21.4,
        "unit": "°C",
        "available": True,
    }
    assert payload["room_climate"]["r1"]["humidity"] == {
        "entity_id": "sensor.living_hum",
        "value": 48.0,
        "unit": "%",
        "available": True,
    }
    assert payload["room_climate"]["r2"] == {"temperature": None, "humidity": None}

    assert payload["zone_climate"]["z1"]["temperature"] == {
        "entity_id": "sensor.nook_temp",
        "value": None,
        "unit": "°C",
        "available": False,
    }
    assert payload["zone_climate"]["z1"]["humidity"] == {
        "entity_id": "sensor.nook_hum",
        "value": None,
        "unit": "%",
        "available": False,
    }

    before = events_seen
    hass.states.async_set(
        "sensor.living_temp",
        "22.0",
        {"unit_of_measurement": "°C", "device_class": "temperature"},
    )
    assert events_seen > before
    updated_payload = coordinator.get_state_payload()
    assert updated_payload["room_climate"]["r1"]["temperature"]["value"] == 22.0

    # Unlinked missing entity reports available=False cleanly
    assert coordinator.get_climate_reading("sensor.does_not_exist") == {
        "entity_id": "sensor.does_not_exist",
        "value": None,
        "unit": None,
        "available": False,
    }

    unsub()
    await coordinator.async_unload()


async def test_storage_normalizes_placeables_and_legacy_records(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    data["placeables"] = {
        "p_table": {
            "id": "p_table",
            "kind": "furniture",
            "floor_id": DEFAULT_FLOOR_ID,
            "room_id": "room_1",
            "catalog_id": " dining_table ",
            "x": 1.23456,
            "y": 2.98765,
            "z": 1.23456,
            "rotation_rad": 1.5707963,
            "width_m": 1.6004,
            "depth_m": 0.9006,
            "height_m": 0.7499,
            "color": "#A8C",
            "can_place_flowers": True,
            "can_wall_mount": False,
            "label": "  Oak Table  ",
            "metadata": {"custom": "yes"},
        },
        "p_legacy": {
            "id": "p_legacy",
            "kind": "unknown_kind",
            "floor_id": DEFAULT_FLOOR_ID,
            "x": 0.5,
            "y": 0.5,
            "width_m": 0.01,
            "depth_m": -1.0,
            "color": "not-a-hex",
        },
    }

    saved = await storage.async_save(data)
    table = saved["placeables"]["p_table"]
    assert table == {
        "id": "p_table",
        "kind": "furniture",
        "floor_id": DEFAULT_FLOOR_ID,
        "room_id": "room_1",
        "catalog_id": "dining_table",
        "x": 1.235,
        "y": 2.988,
        "z": 1.235,
        "rotation_rad": 1.5708,
        "width_m": 1.6,
        "depth_m": 0.901,
        "height_m": 0.75,
        "color": "#aa88cc",
        "can_place_flowers": True,
        "can_wall_mount": False,
        "label": "Oak Table",
        "metadata": {"custom": "yes"},
    }

    legacy = saved["placeables"]["p_legacy"]
    assert legacy["kind"] == "decoration"
    assert legacy["z"] == 0.0
    assert legacy["width_m"] == 0.05
    assert legacy["depth_m"] == 0.05
    assert legacy["height_m"] == 0.75
    assert legacy["can_place_flowers"] is False
    assert legacy["can_wall_mount"] is False
    assert "color" not in legacy
    assert "catalog_id" not in legacy
    assert "label" not in legacy
    assert legacy["metadata"] == {}


async def test_storage_and_coordinator_north_angle_deg(hass: Any, config_entry: Any) -> None:
    assert normalize_north_angle_deg(None) == 0.0
    assert normalize_north_angle_deg(True) == 0.0
    assert normalize_north_angle_deg("bad") == 0.0
    assert normalize_north_angle_deg(float("nan")) == 0.0
    assert normalize_north_angle_deg(float("inf")) == 0.0
    assert normalize_north_angle_deg(0) == 0.0
    assert normalize_north_angle_deg(360) == 0.0
    assert normalize_north_angle_deg(359.99) == 0.0
    assert normalize_north_angle_deg(-90) == 270.0
    assert normalize_north_angle_deg(45.26) == 45.3
    assert normalize_north_angle_deg(405) == 45.0

    # Legacy floor missing north_angle_deg backfills to 0.0
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    assert data["floors"][0]["north_angle_deg"] == 0.0
    data["floors"][0].pop("north_angle_deg", None)
    saved = await storage.async_save(data)
    assert saved["floors"][0]["north_angle_deg"] == 0.0

    # Coordinator persists north_angle_deg via save_floorplan and upsert_floor
    coord = FlowerManagementCoordinator(hass, config_entry, storage=storage)
    await coord.async_load()
    state = await coord.async_save_floorplan(
        floor_id=DEFAULT_FLOOR_ID,
        vertices={},
        walls={},
        rooms={},
        north_angle_deg=-30.0,
    )
    assert state["data"]["floors"][0]["north_angle_deg"] == 330.0

    # Omitting north_angle_deg preserves existing orientation
    state = await coord.async_save_floorplan(
        floor_id=DEFAULT_FLOOR_ID,
        vertices={},
        walls={},
        rooms={},
    )
    assert state["data"]["floors"][0]["north_angle_deg"] == 330.0

    # upsert_floor sets north_angle_deg for new and existing floors
    state = await coord.async_upsert_floor(
        floor_id="floor_upper",
        name="Upper Floor",
        north_angle_deg=90.0,
    )
    upper = next(f for f in state["data"]["floors"] if f["id"] == "floor_upper")
    assert upper["north_angle_deg"] == 90.0

    state = await coord.async_upsert_floor(
        floor_id="floor_upper",
        name="Upper Floor",
        north_angle_deg=450.5,
    )
    upper = next(f for f in state["data"]["floors"] if f["id"] == "floor_upper")
    assert upper["north_angle_deg"] == 90.5


async def test_coordinator_exposes_ha_location(hass: Any, config_entry: Any) -> None:
    storage = FlowerManagementStorage(hass)
    coord = FlowerManagementCoordinator(hass, config_entry, storage=storage)
    await coord.async_load()

    hass.config.latitude = 48.1351
    hass.config.longitude = 11.582
    hass.config.time_zone = "Europe/Berlin"
    payload = coord.get_state_payload()
    assert payload["location"] == {
        "latitude": 48.1351,
        "longitude": 11.582,
        "time_zone": "Europe/Berlin",
        "configured": True,
    }

    # Invalid / unconfigured location falls back cleanly with configured=False
    hass.config.latitude = None
    hass.config.longitude = 999.0
    fallback = coord.get_location()
    assert fallback["configured"] is False
    assert -90.0 <= fallback["latitude"] <= 90.0
    assert -180.0 <= fallback["longitude"] <= 180.0


async def test_storage_and_coordinator_opening_contact_sensors(
    hass: Any,
    config_entry: Any,
) -> None:
    storage = FlowerManagementStorage(hass)
    coord = FlowerManagementCoordinator(hass, config_entry, storage=storage)
    await coord.async_load()

    hass.states.async_set("binary_sensor.win_contact", "on")
    hass.states.async_set("binary_sensor.door_contact", "off")
    hass.states.async_set("binary_sensor.terrace_contact", "unavailable")

    await coord.async_save_floorplan(
        floor_id=DEFAULT_FLOOR_ID,
        vertices={
            "v1": {"id": "v1", "x": 0.0, "y": 0.0},
            "v2": {"id": "v2", "x": 6.0, "y": 0.0},
        },
        walls={
            "w1": {
                "id": "w1",
                "start_vertex_id": "v1",
                "end_vertex_id": "v2",
                "openings": [
                    {
                        "id": "op_win_open",
                        "kind": "window",
                        "offset_m": 1.0,
                        "width_m": 1.0,
                        "contact_entity_id": " binary_sensor.win_contact ",
                    },
                    {
                        "id": "op_win_default",
                        "kind": "window",
                        "offset_m": 2.2,
                        "width_m": 1.0,
                        "contact_entity_id": "sensor.not_binary",
                    },
                    {
                        "id": "op_door_closed",
                        "kind": "door",
                        "offset_m": 3.5,
                        "width_m": 0.9,
                        "contact_entity_id": "binary_sensor.door_contact",
                    },
                    {
                        "id": "op_door_default",
                        "kind": "door",
                        "offset_m": 4.6,
                        "width_m": 0.9,
                    },
                    {
                        "id": "op_terrace_unavail",
                        "kind": "terrace_single",
                        "offset_m": 5.5,
                        "width_m": 0.8,
                        "contact_entity_id": "binary_sensor.terrace_contact",
                    },
                ],
            }
        },
        rooms={},
    )

    saved_ops = coord.data["floors"][0]["walls"]["w1"]["openings"]
    assert saved_ops[0]["contact_entity_id"] == "binary_sensor.win_contact"
    assert "contact_entity_id" not in saved_ops[1]

    states = coord.get_opening_states()
    assert states["op_win_open"] == {
        "is_open": True,
        "source": "sensor",
        "entity_id": "binary_sensor.win_contact",
        "available": True,
    }
    assert states["op_win_default"] == {
        "is_open": False,
        "source": "default",
        "entity_id": None,
        "available": False,
    }
    assert states["op_door_closed"] == {
        "is_open": False,
        "source": "sensor",
        "entity_id": "binary_sensor.door_contact",
        "available": True,
    }
    assert states["op_door_default"] == {
        "is_open": True,
        "source": "default",
        "entity_id": None,
        "available": False,
    }
    assert states["op_terrace_unavail"] == {
        "is_open": False,
        "source": "default",
        "entity_id": "binary_sensor.terrace_contact",
        "available": False,
    }

    # Live state change updates opening_states
    hass.states.async_set("binary_sensor.door_contact", "on")
    assert coord.get_opening_states()["op_door_closed"]["is_open"] is True


async def test_storage_and_coordinator_sunlight_estimate_reset_on_move(
    hass: Any,
    config_entry: Any,
) -> None:
    storage = FlowerManagementStorage(hass)
    coord = FlowerManagementCoordinator(hass, config_entry, storage=storage)
    await coord.async_load()

    estimate = {
        "spring_min": 180,
        "summer_min": 240,
        "autumn_min": 150,
        "winter_min": 45,
        "spring_indirect_min": 360,
        "summer_indirect_min": 420,
        "autumn_indirect_min": 300,
        "winter_indirect_min": 180,
        "light_level": "bright_indirect",
        "computed_at": "2026-06-21T12:00:00.000Z",
    }
    flower = await coord.async_upsert_flower(
        {
            "id": "f_sun",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Sun Lover",
            "x": 1.0,
            "y": 1.0,
            "z": 0.0,
            "diameter_m": 0.35,
            "sunlight_estimate": estimate,
        }
    )
    assert flower["sunlight_estimate"] == estimate

    # Renaming without changing position preserves sunlight_estimate
    renamed = await coord.async_upsert_flower(
        {
            "id": "f_sun",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Sunny Renamed",
            "x": 1.0,
            "y": 1.0,
            "z": 0.0,
            "diameter_m": 0.35,
        }
    )
    assert renamed["sunlight_estimate"] == estimate

    # Moving x/y/z automatically clears sunlight_estimate
    moved = await coord.async_upsert_flower(
        {
            "id": "f_sun",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Sunny Renamed",
            "x": 2.5,
            "y": 1.0,
            "z": 0.0,
            "diameter_m": 0.35,
        }
    )
    assert "sunlight_estimate" not in moved

    # Re-saving and moving elevation z also clears sunlight_estimate
    await coord.async_upsert_flower(
        {
            "id": "f_sun",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Sunny Renamed",
            "x": 2.5,
            "y": 1.0,
            "z": 0.0,
            "diameter_m": 0.35,
            "sunlight_estimate": estimate,
        }
    )
    lifted = await coord.async_upsert_flower(
        {
            "id": "f_sun",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Sunny Renamed",
            "x": 2.5,
            "y": 1.0,
            "z": 0.9,
            "diameter_m": 0.35,
        }
    )
    assert "sunlight_estimate" not in lifted


async def test_storage_normalizes_milestone_photo_fields(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    long_label = "  " + ("A" * 80) + "  "
    data["flowers"]["f_photos"] = {
        "id": "f_photos",
        "floor_id": DEFAULT_FLOOR_ID,
        "room_id": None,
        "name": "Monstera",
        "x": 1.0,
        "y": 1.0,
        "diameter_m": 0.4,
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": None,
        "moisture_low_threshold": None,
        "watering_history": [],
        "photos": [
            {
                "id": "p_legacy",
                "timestamp": "2026-12-01T10:00:00Z",
                "filename": "p_legacy.webp",
                "thumb_filename": "p_legacy_thumb.webp",
            },
            {
                "id": "p_unpinned_with_label",
                "timestamp": "2026-12-02T10:00:00Z",
                "filename": "p_unpinned_with_label.webp",
                "thumb_filename": "p_unpinned_with_label_thumb.webp",
                "is_milestone": False,
                "milestone_label": "Should be stripped",
            },
            {
                "id": "p_pinned_long",
                "timestamp": "2026-12-03T10:00:00Z",
                "filename": "p_pinned_long.webp",
                "thumb_filename": "p_pinned_long_thumb.webp",
                "is_milestone": True,
                "milestone_label": long_label,
            },
            {
                "id": "p_pinned_blank",
                "timestamp": "2026-12-04T10:00:00Z",
                "filename": "p_pinned_blank.webp",
                "thumb_filename": "p_pinned_blank_thumb.webp",
                "is_milestone": True,
                "milestone_label": "   ",
            },
        ],
        "care_info": None,
        "created_at": "2026-12-01T10:00:00Z",
        "updated_at": "2026-12-04T10:00:00Z",
    }

    saved = await storage.async_save(data)
    photos = saved["flowers"]["f_photos"]["photos"]

    assert photos[0]["is_milestone"] is False
    assert "milestone_label" not in photos[0]

    assert photos[1]["is_milestone"] is False
    assert "milestone_label" not in photos[1]

    assert photos[2]["is_milestone"] is True
    assert photos[2]["milestone_label"] == "A" * 60

    assert photos[3]["is_milestone"] is True
    assert "milestone_label" not in photos[3]


async def test_storage_normalizes_nfc_tag_id(hass: Any) -> None:
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    long_tag = "T" * 160
    data["flowers"] = {
        "f_trimmed": {
            "id": "f_trimmed",
            "floor_id": DEFAULT_FLOOR_ID,
            "room_id": None,
            "name": "Trimmed",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "nfc_tag_id": "  tag-abc-123  ",
        },
        "f_blank": {
            "id": "f_blank",
            "floor_id": DEFAULT_FLOOR_ID,
            "room_id": None,
            "name": "Blank",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "nfc_tag_id": "   ",
        },
        "f_long": {
            "id": "f_long",
            "floor_id": DEFAULT_FLOOR_ID,
            "room_id": None,
            "name": "Long",
            "x": 3.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "nfc_tag_id": long_tag,
        },
    }

    saved = await storage.async_save(data)
    assert saved["flowers"]["f_trimmed"]["nfc_tag_id"] == "tag-abc-123"
    assert "nfc_tag_id" not in saved["flowers"]["f_blank"]
    assert saved["flowers"]["f_long"]["nfc_tag_id"] == "T" * 128


async def test_options_flow_general_settings_and_local_ai_flow(
    hass: Any,
    config_entry: Any,
) -> None:
    from homeassistant.const import Platform

    from custom_components.flower_management import _platforms_for_entry
    from custom_components.flower_management.config_flow import (
        FlowerManagementOptionsFlow,
    )
    from custom_components.flower_management.const import (
        AI_PROVIDER_OPENAI,
        CONF_AI_API_KEY,
        CONF_AI_BASE_URL,
        CONF_AI_IS_LOCAL,
        CONF_AI_MODEL,
        CONF_AI_PROVIDER,
        CONF_AI_TIMEOUT_SECONDS,
        CONF_DEFAULT_DUE_SOON_HOURS,
        CONF_ENABLE_CALENDAR,
        CONF_ENABLE_TODO,
        CONF_NFC_AUTO_WATER,
        CONF_PANEL_THEME,
        DEFAULT_AI_TIMEOUT_SECONDS,
        PANEL_THEME_AUTO,
        PANEL_THEME_EMERALD_DARK,
    )

    flow = FlowerManagementOptionsFlow(config_entry)
    flow.hass = hass

    # General settings form uses NumberSelectorMode.BOX and defaults Calendar/To-Do ON
    gen_form = await flow.async_step_general_settings()
    assert gen_form["type"] == "form"
    assert gen_form["step_id"] == "general_settings"
    validated_default = gen_form["data_schema"]({})
    assert validated_default[CONF_NFC_AUTO_WATER] is False
    assert validated_default[CONF_ENABLE_CALENDAR] is True
    assert validated_default[CONF_ENABLE_TODO] is True
    assert validated_default[CONF_PANEL_THEME] == PANEL_THEME_AUTO

    due_soon_selector = next(
        val
        for key, val in gen_form["data_schema"].schema.items()
        if getattr(key, "schema", key) == CONF_DEFAULT_DUE_SOON_HOURS
    )
    assert due_soon_selector.config.config["mode"] == "box"

    gen_saved = await flow.async_step_general_settings(
        {
            CONF_PANEL_THEME: PANEL_THEME_EMERALD_DARK,
            CONF_DEFAULT_DUE_SOON_HOURS: 36,
            CONF_NFC_AUTO_WATER: True,
            CONF_ENABLE_CALENDAR: False,
            CONF_ENABLE_TODO: True,
        }
    )
    assert gen_saved["type"] == "create_entry"
    assert gen_saved["data"][CONF_PANEL_THEME] == PANEL_THEME_EMERALD_DARK
    assert gen_saved["data"][CONF_DEFAULT_DUE_SOON_HOURS] == 36
    assert gen_saved["data"][CONF_NFC_AUTO_WATER] is True
    assert gen_saved["data"][CONF_ENABLE_CALENDAR] is False
    assert gen_saved["data"][CONF_ENABLE_TODO] is True

    # Platform selection respects enable_calendar / enable_todo
    config_entry.options = gen_saved["data"]
    platforms = _platforms_for_entry(config_entry)
    assert Platform.TODO in platforms
    assert Platform.CALENDAR not in platforms

    # Local OpenAI-compatible flow transitions to ai_local step with fetched models & timeout
    class _ModelsResp:
        status = 200

        def __init__(self) -> None:
            self.content = self

        async def read(self, n: int = -1) -> bytes:
            if getattr(self, "_done", False):
                return b""
            self._done = True
            return b'{"data":[{"id":"google/gemma-4-12b-qat"},{"id":"qwen-vl"}]}'

        async def __aenter__(self) -> _ModelsResp:
            return self

        async def __aexit__(self, *_args: object) -> None:
            return None

    class _ModelsSession:
        def get(self, *_args: Any, **_kwargs: Any) -> _ModelsResp:
            return _ModelsResp()

    hass._http_session = _ModelsSession()
    local_step = await flow.async_step_ai_settings(
        {
            CONF_AI_PROVIDER: AI_PROVIDER_OPENAI,
            CONF_AI_IS_LOCAL: True,
            CONF_AI_API_KEY: "lm-studio",
            CONF_AI_BASE_URL: "http://127.0.0.1:1234",
        }
    )
    assert local_step["type"] == "form"
    assert local_step["step_id"] == "ai_local"
    assert "Found 2 model(s)" in local_step["description_placeholders"]["models_status"]

    model_selector = next(
        val
        for key, val in local_step["data_schema"].schema.items()
        if getattr(key, "schema", key) == CONF_AI_MODEL
    )
    assert model_selector.config.config["options"] == [
        "google/gemma-4-12b-qat",
        "qwen-vl",
    ]
    assert model_selector.config.config["custom_value"] is True

    timeout_selector = next(
        val
        for key, val in local_step["data_schema"].schema.items()
        if getattr(key, "schema", key) == CONF_AI_TIMEOUT_SECONDS
    )
    assert timeout_selector.config.config["mode"] == "box"
    assert DEFAULT_AI_TIMEOUT_SECONDS == 60

    saved_local = await flow.async_step_ai_local(
        {
            CONF_AI_MODEL: "google/gemma-4-12b-qat",
            CONF_AI_TIMEOUT_SECONDS: 180,
        }
    )
    assert saved_local["type"] == "create_entry"
    assert saved_local["data"][CONF_AI_MODEL] == "google/gemma-4-12b-qat"
    assert saved_local["data"][CONF_AI_TIMEOUT_SECONDS] == 180


async def test_storage_normalizes_care_info_structured_needs(hass: Any) -> None:
    from custom_components.flower_management.storage import normalize_care_info
    from custom_components.flower_management.websocket_api import CARE_INFO_SCHEMA

    # Legacy care_info without structured fields remains valid
    legacy = {
        "summary": "Bright indirect light.",
        "light_needs": "Bright indirect light",
        "language": "en",
        "updated_at": "2026-01-01T00:00:00Z",
        "source": "ai",
    }
    validated_legacy = CARE_INFO_SCHEMA(legacy)
    assert validated_legacy["summary"] == "Bright indirect light."
    assert normalize_care_info(legacy) == legacy

    # Structured fields validated by WS schema and normalized/swapped by storage
    structured = {
        "summary": "Warm and humid.",
        "light_level": "bright_indirect",
        "temp_min_c": 28.0,
        "temp_max_c": 18.0,
        "humidity_min_pct": 80,
        "humidity_max_pct": 50,
        "language": "en",
        "updated_at": "2026-01-01T00:00:00Z",
        "source": "ai",
    }
    CARE_INFO_SCHEMA(structured)
    normalized = normalize_care_info(structured)
    assert normalized is not None
    assert normalized["light_level"] == "bright_indirect"
    assert normalized["temp_min_c"] == 18.0
    assert normalized["temp_max_c"] == 28.0
    assert normalized["humidity_min_pct"] == 50
    assert normalized["humidity_max_pct"] == 80

    # Round-trip through storage.async_save / async_load
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    data["flowers"]["f_needs"] = {
        "id": "f_needs",
        "floor_id": "floor_1",
        "room_id": None,
        "zone_id": None,
        "name": "Monstera",
        "x": 1.0,
        "y": 1.0,
        "z": 0.0,
        "diameter_m": 0.35,
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": None,
        "moisture_low_threshold": None,
        "watering_history": [],
        "photos": [],
        "care_info": structured,
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
    }
    await storage.async_save(data)
    reloaded = await storage.async_load()
    reloaded_care = reloaded["flowers"]["f_needs"]["care_info"]
    assert reloaded_care["light_level"] == "bright_indirect"
    assert reloaded_care["temp_min_c"] == 18.0
    assert reloaded_care["temp_max_c"] == 28.0
    assert reloaded_care["humidity_min_pct"] == 50
    assert reloaded_care["humidity_max_pct"] == 80


async def test_options_flow_clears_omitted_optional_text_fields(
    config_entry: Any,
) -> None:
    from custom_components.flower_management.const import (
        CONF_AI_IS_LOCAL,
        CONF_AI_MODEL,
        CONF_AI_TASK_ENTITY_ID,
        CONF_AI_TIMEOUT_SECONDS,
    )

    config_entry.options = {
        CONF_AI_PROVIDER: AI_PROVIDER_OPENAI,
        CONF_AI_IS_LOCAL: True,
        CONF_AI_TASK_ENTITY_ID: "ai_task.old",
        CONF_AI_API_KEY: "old-key",
        CONF_AI_BASE_URL: "http://169.254.83.107:1234",
        CONF_AI_MODEL: "google/gemma-4-12b-qat",
        CONF_AI_TIMEOUT_SECONDS: 120,
    }
    flow = FlowerManagementOptionsFlow(config_entry)

    # Initial form uses suggested_value (not default) so cleared fields are not re-injected
    initial_form = await flow.async_step_ai_settings()
    schema_keys = {getattr(k, "schema", k): k for k in initial_form["data_schema"].schema}
    for field, expected in (
        (CONF_AI_TASK_ENTITY_ID, "ai_task.old"),
        (CONF_AI_API_KEY, "old-key"),
        (CONF_AI_BASE_URL, "http://169.254.83.107:1234"),
        (CONF_AI_MODEL, "google/gemma-4-12b-qat"),
    ):
        key = schema_keys[field]
        assert key.description == {"suggested_value": expected}
        assert key.default is vol.UNDEFINED

    validated = initial_form["data_schema"]({CONF_AI_PROVIDER: AI_PROVIDER_GEMINI})
    assert CONF_AI_BASE_URL not in validated
    assert CONF_AI_MODEL not in validated
    assert CONF_AI_TASK_ENTITY_ID not in validated
    assert CONF_AI_API_KEY not in validated

    # On validation error, omitted fields stay cleared in the re-rendered form
    err_form = await flow.async_step_ai_settings({CONF_AI_PROVIDER: AI_PROVIDER_GEMINI})
    assert err_form["errors"] == {CONF_AI_API_KEY: "api_key_required"}
    err_keys = {getattr(k, "schema", k): k for k in err_form["data_schema"].schema}
    for field in (
        CONF_AI_TASK_ENTITY_ID,
        CONF_AI_API_KEY,
        CONF_AI_BASE_URL,
        CONF_AI_MODEL,
    ):
        assert err_keys[field].description is None

    # Submitting with cleared (omitted) optional fields persists empty strings
    saved = await flow.async_step_ai_settings(
        {
            CONF_AI_PROVIDER: AI_PROVIDER_GEMINI,
            CONF_AI_API_KEY: "AIza-new-key",
        }
    )
    assert saved["type"] == "create_entry"
    assert saved["data"][CONF_AI_PROVIDER] == AI_PROVIDER_GEMINI
    assert saved["data"][CONF_AI_API_KEY] == "AIza-new-key"
    assert saved["data"][CONF_AI_BASE_URL] == ""
    assert saved["data"][CONF_AI_MODEL] == ""
    assert saved["data"][CONF_AI_TASK_ENTITY_ID] == ""

    # Re-opening settings after save shows empty fields (no resurrected suggested_value)
    config_entry.options = saved["data"]
    reopened = await flow.async_step_ai_settings()
    reopened_keys = {getattr(k, "schema", k): k for k in reopened["data_schema"].schema}
    for field in (CONF_AI_TASK_ENTITY_ID, CONF_AI_BASE_URL, CONF_AI_MODEL):
        assert reopened_keys[field].description is None
    assert reopened_keys[CONF_AI_API_KEY].description == {"suggested_value": "AIza-new-key"}

    # ai_local step also clears omitted ai_model and uses suggested_value
    config_entry.options = {
        CONF_AI_PROVIDER: AI_PROVIDER_OPENAI,
        CONF_AI_IS_LOCAL: True,
        CONF_AI_API_KEY: "lm-studio",
        CONF_AI_BASE_URL: "http://169.254.83.107:1234",
        CONF_AI_MODEL: "google/gemma-4-12b-qat",
        CONF_AI_TIMEOUT_SECONDS: 90,
    }
    local_form = await flow.async_step_ai_local()
    local_keys = {getattr(k, "schema", k): k for k in local_form["data_schema"].schema}
    assert local_keys[CONF_AI_MODEL].description == {"suggested_value": "google/gemma-4-12b-qat"}
    assert local_keys[CONF_AI_MODEL].default is vol.UNDEFINED
    local_saved = await flow.async_step_ai_local({CONF_AI_TIMEOUT_SECONDS: 120})
    assert local_saved["type"] == "create_entry"
    assert local_saved["data"][CONF_AI_MODEL] == ""
    assert local_saved["data"][CONF_AI_TIMEOUT_SECONDS] == 120


async def test_flower_data_version_normalization_and_update_preservation(
    hass: Any, config_entry: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """data_version defaults to 1, preserves valid ints on load/update, and stamps on create."""
    from custom_components.flower_management import coordinator_plants
    from custom_components.flower_management.const import FLOWER_DATA_VERSION
    from custom_components.flower_management.storage import normalize_flower_data_version

    assert FLOWER_DATA_VERSION == 1
    assert normalize_flower_data_version(None) == 1
    assert normalize_flower_data_version(True) == 1
    assert normalize_flower_data_version(False) == 1
    assert normalize_flower_data_version("2") == 1
    assert normalize_flower_data_version(0) == 1
    assert normalize_flower_data_version(-3) == 1
    assert normalize_flower_data_version(1.5) == 1
    assert normalize_flower_data_version(1) == 1
    assert normalize_flower_data_version(3) == 3

    storage = FlowerManagementStorage(hass)
    await storage.async_save(
        {
            "schema_version": SCHEMA_VERSION,
            "floors": [
                {
                    "id": DEFAULT_FLOOR_ID,
                    "name": "Ground",
                    "order": 0,
                    "wall_height_m": 2.5,
                    "wall_thickness_m": 0.15,
                    "vertices": {},
                    "walls": {},
                    "rooms": {},
                }
            ],
            "flowers": {
                "f_legacy": {
                    "id": "f_legacy",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "name": "Legacy",
                    "x": 1.0,
                    "y": 1.0,
                    "z": 0.0,
                    "diameter_m": 0.3,
                },
                "f_bad_bool": {
                    "id": "f_bad_bool",
                    "data_version": True,
                    "floor_id": DEFAULT_FLOOR_ID,
                    "name": "Bad Bool",
                    "x": 1.5,
                    "y": 1.0,
                    "z": 0.0,
                    "diameter_m": 0.3,
                },
                "f_v2": {
                    "id": "f_v2",
                    "data_version": 2,
                    "floor_id": DEFAULT_FLOOR_ID,
                    "name": "V2",
                    "x": 2.0,
                    "y": 1.0,
                    "z": 0.0,
                    "diameter_m": 0.3,
                },
            },
            "placeables": {},
        }
    )

    coordinator = FlowerManagementCoordinator(hass, config_entry, storage=storage)
    await coordinator.async_load()
    assert coordinator.data["flowers"]["f_legacy"]["data_version"] == 1
    assert coordinator.data["flowers"]["f_bad_bool"]["data_version"] == 1
    assert coordinator.data["flowers"]["f_v2"]["data_version"] == 2

    # Simulate a future FLOWER_DATA_VERSION bump to verify create stamps it while update preserves
    monkeypatch.setattr(coordinator_plants, "FLOWER_DATA_VERSION", 2)

    updated = await coordinator.async_upsert_flower(
        {
            "id": "f_legacy",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Legacy Tall",
            "x": 1.0,
            "y": 1.0,
            "height_m": 1.2,
            "diameter_m": 0.35,
        }
    )
    assert updated["data_version"] == 1
    assert updated["height_m"] == 1.2

    created = await coordinator.async_upsert_flower(
        {
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fresh",
            "x": 3.0,
            "y": 1.0,
            "diameter_m": 0.3,
        }
    )
    assert created["data_version"] == 2

    await coordinator.async_unload()
