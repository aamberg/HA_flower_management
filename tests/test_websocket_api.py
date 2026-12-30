"""Unit tests for Flower Management WebSocket API commands and schema hardening."""

from __future__ import annotations

import math
from typing import Any

import pytest
import voluptuous as vol

from custom_components.flower_management import async_setup_entry, async_unload_entry
from custom_components.flower_management.const import (
    AI_PROVIDER_GEMINI,
    CONF_AI_API_KEY,
    CONF_AI_PROVIDER,
    DEFAULT_FLOOR_ID,
    DOMAIN,
)
from tests.conftest import dispatch_ws_command


async def test_ws_full_crud_and_live_subscription(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    config_entry.options = {
        CONF_AI_PROVIDER: AI_PROVIDER_GEMINI,
        CONF_AI_API_KEY: "super-secret-do-not-leak",
    }
    assert await async_setup_entry(hass, config_entry) is True

    # 1. get_state returns seeded state and never exposes api key
    res = await dispatch_ws_command(hass, ws_connection, {"id": 1, "type": f"{DOMAIN}/get_state"})
    assert res["success"] is True
    assert res["result"]["ai_available"] is True
    assert len(res["result"]["data"]["floors"]) == 1
    assert "super-secret-do-not-leak" not in str(res)

    # 2. subscribe gets initial snapshot + receives live push events
    sub_res = await dispatch_ws_command(
        hass, ws_connection, {"id": 2, "type": f"{DOMAIN}/subscribe"}
    )
    assert sub_res["success"] is True
    assert 2 in ws_connection.subscriptions

    # 3. save_floorplan pushes event to subscriber
    vertices = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 5.0, "y": 0.0},
        "v3": {"id": "v3", "x": 5.0, "y": 4.0},
        "v4": {"id": "v4", "x": 0.0, "y": 4.0},
    }
    walls = {
        "w1": {"id": "w1", "start_vertex_id": "v1", "end_vertex_id": "v2"},
        "w2": {"id": "w2", "start_vertex_id": "v2", "end_vertex_id": "v3"},
        "w3": {"id": "w3", "start_vertex_id": "v3", "end_vertex_id": "v4"},
        "w4": {"id": "w4", "start_vertex_id": "v4", "end_vertex_id": "v1"},
    }
    rooms = {
        "room_living": {
            "id": "room_living",
            "name": "Living Room",
            "vertex_ids": ["v1", "v2", "v3", "v4"],
            "wall_ids": ["w1", "w2", "w3", "w4"],
        }
    }
    fp_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 3,
            "type": f"{DOMAIN}/save_floorplan",
            "floor_id": DEFAULT_FLOOR_ID,
            "vertices": vertices,
            "walls": walls,
            "rooms": rooms,
        },
    )
    assert fp_res["success"] is True
    assert "room_living" in fp_res["result"]["room_statuses"]
    events = [m for m in ws_connection.sent_messages if m.get("type") == "event"]
    assert len(events) >= 1

    # 4. floor/upsert + floor/delete
    f_up = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 4,
            "type": f"{DOMAIN}/floor/upsert",
            "floor_id": "floor_2",
            "name": "Upstairs",
            "wall_height_m": 2.6,
        },
    )
    assert f_up["success"] is True
    assert len(f_up["result"]["data"]["floors"]) == 2

    f_del = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 5,
            "type": f"{DOMAIN}/floor/delete",
            "floor_id": "floor_2",
        },
    )
    assert f_del["success"] is True
    assert len(f_del["result"]["data"]["floors"]) == 1

    # Deleting the last floor returns invalid_operation error
    f_del_last = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 6,
            "type": f"{DOMAIN}/floor/delete",
            "floor_id": DEFAULT_FLOOR_ID,
        },
    )
    assert f_del_last["success"] is False
    assert f_del_last["error"]["code"] == "invalid_operation"

    # 5. flower/upsert, water, unwater, delete
    fl_up = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 7,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "monstera_1",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "species": "Monstera deliciosa",
            "x": 2.5,
            "y": 2.0,
            "z": 0.9,
            "diameter_m": 0.45,
            "watering_interval_days": 7,
        },
    )
    assert fl_up["success"] is True
    assert fl_up["result"]["flower"]["room_id"] == "room_living"
    assert fl_up["result"]["flower"]["z"] == 0.9

    w_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 8,
            "type": f"{DOMAIN}/flower/water",
            "flower_id": "monstera_1",
            "note": "Morning soak",
        },
    )
    assert w_res["success"] is True
    event_id = w_res["result"]["event"]["id"]
    assert w_res["result"]["flower_statuses"]["monstera_1"]["state"] == "ok"

    unw_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 9,
            "type": f"{DOMAIN}/flower/unwater",
            "flower_id": "monstera_1",
            "event_id": event_id,
        },
    )
    assert unw_res["success"] is True
    assert unw_res["result"]["flower_statuses"]["monstera_1"]["state"] == "unknown"

    del_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 10,
            "type": f"{DOMAIN}/flower/delete",
            "flower_id": "monstera_1",
        },
    )
    assert del_res["success"] is True
    assert "monstera_1" not in del_res["result"]["data"]["flowers"]

    # Unsubscribe stops future pushes
    events_before_unsub = len([m for m in ws_connection.sent_messages if m.get("type") == "event"])
    ws_connection.subscriptions[2]()
    await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 11,
            "type": f"{DOMAIN}/floor/upsert",
            "name": "Basement",
        },
    )
    events_after_unsub = len([m for m in ws_connection.sent_messages if m.get("type") == "event"])
    assert events_after_unsub == events_before_unsub

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_schema_rejects_nan_inf_traversal_and_oversized_inputs(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    # Reject NaN / Inf coordinates
    for bad_num in (math.nan, math.inf, -math.inf, 5000.0):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 100,
                    "type": f"{DOMAIN}/flower/upsert",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "name": "Bad Plant",
                    "x": bad_num,
                    "y": 1.0,
                    "diameter_m": 0.3,
                },
            )

    # Reject negative / NaN / oversized z elevation
    for bad_z in (-0.1, math.nan, math.inf, 25.0):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 1001,
                    "type": f"{DOMAIN}/flower/upsert",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "name": "Bad Z Plant",
                    "x": 1.0,
                    "y": 1.0,
                    "z": bad_z,
                    "diameter_m": 0.3,
                },
            )

    # Reject path-traversal characters in IDs
    with pytest.raises(vol.Invalid):
        await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 101,
                "type": f"{DOMAIN}/flower/delete",
                "flower_id": "../etc/passwd",
            },
        )

    # Reject invalid moisture_entity_id
    with pytest.raises(vol.Invalid):
        await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 102,
                "type": f"{DOMAIN}/flower/upsert",
                "floor_id": DEFAULT_FLOOR_ID,
                "name": "Plant",
                "x": 1.0,
                "y": 1.0,
                "diameter_m": 0.3,
                "moisture_entity_id": "not a valid entity id!",
            },
        )

    # Reject unknown flower_id cleanly via send_error (not unhandled exception)
    err_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 103,
            "type": f"{DOMAIN}/flower/water",
            "flower_id": "nonexistent_flower",
        },
    )
    assert err_res["success"] is False
    assert err_res["error"]["code"] == "not_found"

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_wall_openings_validation_and_persistence(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    vertices = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 5.0, "y": 0.0},
    }

    # Valid openings save and round cleanly
    ok_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 200,
            "type": f"{DOMAIN}/save_floorplan",
            "floor_id": DEFAULT_FLOOR_ID,
            "vertices": vertices,
            "walls": {
                "w1": {
                    "id": "w1",
                    "start_vertex_id": "v1",
                    "end_vertex_id": "v2",
                    "openings": [
                        {
                            "id": "op_1",
                            "kind": "window",
                            "offset_m": 1.5,
                            "width_m": 1.2,
                            "height_m": 1.2,
                            "sill_height_m": 0.9,
                        },
                        {
                            "id": "op_2",
                            "kind": "terrace_double",
                            "offset_m": 3.5,
                            "width_m": 1.8,
                            "swing_side": "right",
                            "hinge": "start",
                        },
                    ],
                }
            },
            "rooms": {},
        },
    )
    assert ok_res["success"] is True
    saved_openings = ok_res["result"]["data"]["floors"][0]["walls"]["w1"]["openings"]
    assert len(saved_openings) == 2
    assert saved_openings[0]["kind"] == "window"
    assert saved_openings[1]["kind"] == "terrace_double"

    # Reject invalid opening payloads
    bad_openings = [
        {"id": "bad_kind", "kind": "garage", "offset_m": 1.0, "width_m": 1.0},
        {"id": "bad_nan", "kind": "door", "offset_m": math.nan, "width_m": 0.9},
        {"id": "bad_inf", "kind": "door", "offset_m": 1.0, "width_m": math.inf},
        {"id": "bad_w", "kind": "window", "offset_m": 1.0, "width_m": 50.0},
        {"id": "bad_swing", "kind": "door", "offset_m": 1.0, "width_m": 0.9, "swing_side": "up"},
        {"id": "bad_hinge", "kind": "door", "offset_m": 1.0, "width_m": 0.9, "hinge": "middle"},
    ]
    for bad in bad_openings:
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 201,
                    "type": f"{DOMAIN}/save_floorplan",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "vertices": vertices,
                    "walls": {
                        "w1": {
                            "id": "w1",
                            "start_vertex_id": "v1",
                            "end_vertex_id": "v2",
                            "openings": [bad],
                        }
                    },
                    "rooms": {},
                },
            )

    # Reject more than MAX_OPENINGS_PER_WALL (32)
    too_many = [
        {"id": f"op_{i}", "kind": "window", "offset_m": 1.0, "width_m": 0.5} for i in range(33)
    ]
    with pytest.raises(vol.Invalid):
        await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 202,
                "type": f"{DOMAIN}/save_floorplan",
                "floor_id": DEFAULT_FLOOR_ID,
                "vertices": vertices,
                "walls": {
                    "w1": {
                        "id": "w1",
                        "start_vertex_id": "v1",
                        "end_vertex_id": "v2",
                        "openings": too_many,
                    }
                },
                "rooms": {},
            },
        )

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_save_floorplan_validates_hex_colors(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    vertices = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 4.0, "y": 0.0},
        "v3": {"id": "v3", "x": 4.0, "y": 3.0},
        "v4": {"id": "v4", "x": 0.0, "y": 3.0},
    }

    ok_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 300,
            "type": f"{DOMAIN}/save_floorplan",
            "floor_id": DEFAULT_FLOOR_ID,
            "vertices": vertices,
            "walls": {
                "w1": {
                    "id": "w1",
                    "start_vertex_id": "v1",
                    "end_vertex_id": "v2",
                    "color": "#AbC",
                },
                "w2": {
                    "id": "w2",
                    "start_vertex_id": "v2",
                    "end_vertex_id": "v3",
                    "color": "",
                },
            },
            "rooms": {
                "r1": {
                    "id": "r1",
                    "name": "Living Room",
                    "vertex_ids": ["v1", "v2", "v3", "v4"],
                    "wall_ids": ["w1", "w2"],
                    "floor_color": "#EEF3EC",
                }
            },
            "zones": {
                "z1": {
                    "id": "z1",
                    "name": "Nook",
                    "points": [
                        {"x": 0.0, "y": 0.0},
                        {"x": 2.0, "y": 0.0},
                        {"x": 2.0, "y": 2.0},
                    ],
                    "floor_color": None,
                }
            },
        },
    )
    assert ok_res["success"] is True
    saved_floor = ok_res["result"]["data"]["floors"][0]
    assert saved_floor["walls"]["w1"]["color"] == "#aabbcc"
    assert "color" not in saved_floor["walls"]["w2"]
    assert saved_floor["rooms"]["r1"]["floor_color"] == "#eef3ec"
    assert "floor_color" not in saved_floor["zones"]["z1"]

    for bad_color in ("red", "#12345", "#gggggg", "javascript:alert(1)"):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 301,
                    "type": f"{DOMAIN}/save_floorplan",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "vertices": vertices,
                    "walls": {
                        "w1": {
                            "id": "w1",
                            "start_vertex_id": "v1",
                            "end_vertex_id": "v2",
                            "color": bad_color,
                        }
                    },
                    "rooms": {},
                },
            )
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 302,
                    "type": f"{DOMAIN}/save_floorplan",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "vertices": vertices,
                    "walls": {},
                    "rooms": {
                        "r1": {
                            "id": "r1",
                            "name": "Room",
                            "vertex_ids": ["v1", "v2", "v3"],
                            "wall_ids": [],
                            "floor_color": bad_color,
                        }
                    },
                },
            )
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 303,
                    "type": f"{DOMAIN}/save_floorplan",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "vertices": vertices,
                    "walls": {},
                    "rooms": {},
                    "zones": {
                        "z1": {
                            "id": "z1",
                            "name": "Zone",
                            "points": [
                                {"x": 0.0, "y": 0.0},
                                {"x": 2.0, "y": 0.0},
                                {"x": 2.0, "y": 2.0},
                            ],
                            "floor_color": bad_color,
                        }
                    },
                },
            )

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_climate_entity_validation_and_persistence(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    hass.states.async_set(
        "sensor.living_temp",
        "21.5",
        {"unit_of_measurement": "°C", "device_class": "temperature"},
    )
    hass.states.async_set(
        "sensor.nook_hum",
        "45",
        {"unit_of_measurement": "%", "device_class": "humidity"},
    )

    vertices = {
        "v1": {"id": "v1", "x": 0.0, "y": 0.0},
        "v2": {"id": "v2", "x": 4.0, "y": 0.0},
        "v3": {"id": "v3", "x": 4.0, "y": 3.0},
    }

    res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 400,
            "type": f"{DOMAIN}/save_floorplan",
            "floor_id": DEFAULT_FLOOR_ID,
            "vertices": vertices,
            "walls": {},
            "rooms": {
                "r1": {
                    "id": "r1",
                    "name": "Living Room",
                    "vertex_ids": ["v1", "v2", "v3"],
                    "wall_ids": [],
                    "temperature_entity_id": "sensor.living_temp",
                    "humidity_entity_id": "",
                }
            },
            "zones": {
                "z1": {
                    "id": "z1",
                    "name": "Window Nook",
                    "points": [
                        {"x": 0.0, "y": 0.0},
                        {"x": 2.0, "y": 0.0},
                        {"x": 2.0, "y": 2.0},
                    ],
                    "temperature_entity_id": None,
                    "humidity_entity_id": "sensor.nook_hum",
                }
            },
        },
    )
    assert res["success"] is True
    payload = res["result"]
    saved_room = payload["data"]["floors"][0]["rooms"]["r1"]
    saved_zone = payload["data"]["floors"][0]["zones"]["z1"]
    assert saved_room["temperature_entity_id"] == "sensor.living_temp"
    assert "humidity_entity_id" not in saved_room
    assert "temperature_entity_id" not in saved_zone
    assert saved_zone["humidity_entity_id"] == "sensor.nook_hum"

    assert payload["room_climate"]["r1"]["temperature"] == {
        "entity_id": "sensor.living_temp",
        "value": 21.5,
        "unit": "°C",
        "available": True,
    }
    assert payload["room_climate"]["r1"]["humidity"] is None
    assert payload["zone_climate"]["z1"]["temperature"] is None
    assert payload["zone_climate"]["z1"]["humidity"] == {
        "entity_id": "sensor.nook_hum",
        "value": 45.0,
        "unit": "%",
        "available": True,
    }

    # Reject malformed entity IDs
    for bad_entity in ("not valid!", "SENSOR.UPPER", "no_dot"):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 401,
                    "type": f"{DOMAIN}/save_floorplan",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "vertices": vertices,
                    "walls": {},
                    "rooms": {
                        "r1": {
                            "id": "r1",
                            "name": "Living Room",
                            "vertex_ids": ["v1", "v2", "v3"],
                            "wall_ids": [],
                            "temperature_entity_id": bad_entity,
                        }
                    },
                },
            )
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 402,
                    "type": f"{DOMAIN}/save_floorplan",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "vertices": vertices,
                    "walls": {},
                    "rooms": {},
                    "zones": {
                        "z1": {
                            "id": "z1",
                            "name": "Zone",
                            "points": [
                                {"x": 0.0, "y": 0.0},
                                {"x": 2.0, "y": 0.0},
                                {"x": 2.0, "y": 2.0},
                            ],
                            "humidity_entity_id": bad_entity,
                        }
                    },
                },
            )

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_placeable_crud_room_recompute_and_floor_cascade(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    # Create a second floor so we can test cascade deletion
    f2_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 500,
            "type": f"{DOMAIN}/floor/upsert",
            "floor_id": "floor_2",
            "name": "Upstairs",
        },
    )
    assert f2_res["success"] is True

    # Save a room on floor_1 covering (0,0)-(4,4)
    fp_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 501,
            "type": f"{DOMAIN}/save_floorplan",
            "floor_id": DEFAULT_FLOOR_ID,
            "vertices": {
                "v1": {"id": "v1", "x": 0.0, "y": 0.0},
                "v2": {"id": "v2", "x": 4.0, "y": 0.0},
                "v3": {"id": "v3", "x": 4.0, "y": 4.0},
                "v4": {"id": "v4", "x": 0.0, "y": 4.0},
            },
            "walls": {
                "w1": {"id": "w1", "start_vertex_id": "v1", "end_vertex_id": "v2"},
                "w2": {"id": "w2", "start_vertex_id": "v2", "end_vertex_id": "v3"},
                "w3": {"id": "w3", "start_vertex_id": "v3", "end_vertex_id": "v4"},
                "w4": {"id": "w4", "start_vertex_id": "v4", "end_vertex_id": "v1"},
            },
            "rooms": {
                "r_main": {
                    "id": "r_main",
                    "name": "Main",
                    "vertex_ids": ["v1", "v2", "v3", "v4"],
                    "wall_ids": ["w1", "w2", "w3", "w4"],
                }
            },
        },
    )
    assert fp_res["success"] is True

    # Upsert furniture inside r_main
    up_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 502,
            "type": f"{DOMAIN}/placeable/upsert",
            "placeable_id": "table_1",
            "kind": "furniture",
            "floor_id": DEFAULT_FLOOR_ID,
            "catalog_id": "dining_table",
            "x": 2.0,
            "y": 2.0,
            "z": 1.2,
            "rotation_rad": 0.785398,
            "width_m": 1.6,
            "depth_m": 0.9,
            "height_m": 0.75,
            "color": "#A47A51",
            "can_place_flowers": True,
            "can_wall_mount": False,
            "label": "Oak Dining Table",
        },
    )
    assert up_res["success"] is True
    created = up_res["result"]["placeable"]
    assert created["room_id"] == "r_main"
    assert created["z"] == 1.2
    assert created["color"] == "#a47a51"
    assert created["rotation_rad"] == 0.7854
    assert created["can_place_flowers"] is True
    assert created["label"] == "Oak Dining Table"

    # Update item moving it outside the room clears room_id
    move_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 503,
            "type": f"{DOMAIN}/placeable/upsert",
            "placeable_id": "table_1",
            "floor_id": DEFAULT_FLOOR_ID,
            "x": 6.0,
            "y": 2.0,
            "color": "",
            "label": "",
        },
    )
    assert move_res["success"] is True
    moved = move_res["result"]["placeable"]
    assert moved["room_id"] is None
    assert "color" not in moved
    assert "label" not in moved

    # Deleting a floor cascades deletion of placeables on that floor
    f2_item = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 504,
            "type": f"{DOMAIN}/placeable/upsert",
            "placeable_id": "stand_f2",
            "kind": "furniture",
            "floor_id": "floor_2",
            "catalog_id": "plant_stand",
            "x": 1.0,
            "y": 1.0,
        },
    )
    assert f2_item["success"] is True
    del_floor = await dispatch_ws_command(
        hass,
        ws_connection,
        {"id": 505, "type": f"{DOMAIN}/floor/delete", "floor_id": "floor_2"},
    )
    assert del_floor["success"] is True
    assert "stand_f2" not in del_floor["result"]["data"]["placeables"]
    assert "table_1" in del_floor["result"]["data"]["placeables"]

    # Delete table_1 explicitly
    del_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {"id": 506, "type": f"{DOMAIN}/placeable/delete", "placeable_id": "table_1"},
    )
    assert del_res["success"] is True
    assert "table_1" not in del_res["result"]["data"]["placeables"]

    # Unknown placeable returns not_found
    missing_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {"id": 507, "type": f"{DOMAIN}/placeable/delete", "placeable_id": "nope"},
    )
    assert missing_res["success"] is False
    assert missing_res["error"]["code"] == "not_found"

    # Schema validation rejects invalid kind, NaN, oversized dims, and bad hex
    for bad_payload in (
        {"kind": "spaceship"},
        {"x": math.nan},
        {"z": -0.1},
        {"z": 25.0},
        {"width_m": 0.01},
        {"height_m": 25.0},
        {"color": "purple"},
    ):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 508,
                    "type": f"{DOMAIN}/placeable/upsert",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "x": 1.0,
                    "y": 1.0,
                    **bad_payload,
                },
            )

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_water_flower_retains_latest_ten_events(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    upsert = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 601,
            "type": f"{DOMAIN}/flower/upsert",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.35,
            "watering_interval_days": 5,
        },
    )
    flower_id = upsert["result"]["flower"]["id"]

    event_ids: list[str] = []
    for idx in range(12):
        w_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 610 + idx,
                "type": f"{DOMAIN}/flower/water",
                "flower_id": flower_id,
                "note": f"Water #{idx + 1}",
            },
        )
        assert w_res["success"] is True
        event_ids.append(w_res["result"]["event"]["id"])

    state_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {"id": 630, "type": f"{DOMAIN}/get_state"},
    )
    history = state_res["result"]["data"]["flowers"][flower_id]["watering_history"]
    assert [ev["id"] for ev in history] == event_ids[-10:]

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_opening_contact_entity_validation_and_live_states(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    hass.states.async_set("binary_sensor.front_door", "off")

    # Reject non-binary_sensor entity_id on wall openings
    with pytest.raises(vol.Invalid):
        await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 700,
                "type": f"{DOMAIN}/save_floorplan",
                "floor_id": DEFAULT_FLOOR_ID,
                "vertices": {
                    "v1": {"id": "v1", "x": 0.0, "y": 0.0},
                    "v2": {"id": "v2", "x": 4.0, "y": 0.0},
                },
                "walls": {
                    "w1": {
                        "id": "w1",
                        "start_vertex_id": "v1",
                        "end_vertex_id": "v2",
                        "openings": [
                            {
                                "id": "op1",
                                "kind": "door",
                                "offset_m": 2.0,
                                "width_m": 0.9,
                                "contact_entity_id": "sensor.temp_sensor",
                            }
                        ],
                    }
                },
                "rooms": {},
            },
        )

    res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 701,
            "type": f"{DOMAIN}/save_floorplan",
            "floor_id": DEFAULT_FLOOR_ID,
            "vertices": {
                "v1": {"id": "v1", "x": 0.0, "y": 0.0},
                "v2": {"id": "v2", "x": 4.0, "y": 0.0},
            },
            "walls": {
                "w1": {
                    "id": "w1",
                    "start_vertex_id": "v1",
                    "end_vertex_id": "v2",
                    "openings": [
                        {
                            "id": "op_door",
                            "kind": "door",
                            "offset_m": 1.2,
                            "width_m": 0.9,
                            "contact_entity_id": "binary_sensor.front_door",
                        },
                        {
                            "id": "op_win",
                            "kind": "window",
                            "offset_m": 2.8,
                            "width_m": 1.0,
                        },
                    ],
                }
            },
            "rooms": {},
        },
    )
    assert res["success"] is True
    assert res["result"]["opening_states"]["op_door"]["is_open"] is False
    assert res["result"]["opening_states"]["op_door"]["source"] == "sensor"
    assert res["result"]["opening_states"]["op_win"]["is_open"] is False
    assert res["result"]["opening_states"]["op_win"]["source"] == "default"

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_snooze_and_batch_watering(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    # Create two overdue flowers
    f1_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 801,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_one",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern One",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.35,
            "watering_interval_days": 5,
        },
    )
    assert f1_res["success"] is True

    f2_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 802,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_two",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern Two",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.35,
            "watering_interval_days": 5,
        },
    )
    assert f2_res["success"] is True

    # Snooze f_one for 2 days -> state becomes ok with reason snoozed
    sn_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 803,
            "type": f"{DOMAIN}/flower/snooze",
            "flower_id": "f_one",
            "days": 2,
        },
    )
    assert sn_res["success"] is True
    f1_status = sn_res["result"]["flower_statuses"]["f_one"]
    assert f1_status["state"] == "ok"
    assert f1_status["reason"] == "snoozed"
    assert f1_status["is_snoozed"] is True
    assert f1_status["snoozed_until"] is not None

    # Clear snooze -> returns to unknown (no watering history yet)
    clr_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 804,
            "type": f"{DOMAIN}/flower/snooze",
            "flower_id": "f_one",
            "clear": True,
        },
    )
    assert clr_res["success"] is True
    assert clr_res["result"]["flower_statuses"]["f_one"]["is_snoozed"] is False
    assert clr_res["result"]["flower_statuses"]["f_one"]["state"] == "unknown"

    # Re-snooze f_one, then batch water both -> clears snooze automatically
    await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 805,
            "type": f"{DOMAIN}/flower/snooze",
            "flower_id": "f_one",
            "days": 3,
        },
    )
    batch_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 806,
            "type": f"{DOMAIN}/flower/water_batch",
            "flower_ids": ["f_one", "f_two", "f_one", "nonexistent"],
        },
    )
    assert batch_res["success"] is True
    watered = batch_res["result"]["watered"]
    assert len(watered) == 2
    assert {w["flower_id"] for w in watered} == {"f_one", "f_two"}
    assert batch_res["result"]["flower_statuses"]["f_one"]["is_snoozed"] is False
    assert batch_res["result"]["flower_statuses"]["f_one"]["reason"] == "schedule"
    assert batch_res["result"]["flower_statuses"]["f_two"]["state"] == "ok"

    # Batch unwater (Undo) reverts both events atomically
    undo_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 807,
            "type": f"{DOMAIN}/flower/unwater_batch",
            "events": watered,
        },
    )
    assert undo_res["success"] is True
    assert undo_res["result"]["removed_count"] == 2
    assert undo_res["result"]["flower_statuses"]["f_one"]["state"] == "unknown"
    assert undo_res["result"]["flower_statuses"]["f_two"]["state"] == "unknown"

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_photo_update_milestone_pin_label_cap_and_unpin(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 900,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_ms",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
        },
    )

    # Seed 13 photos directly via coordinator
    for i in range(13):
        pid = f"p_{i}"
        photo = {
            "id": pid,
            "timestamp": f"2026-12-{i + 1:02d}T10:00:00Z",
            "filename": f"{pid}.webp",
            "thumb_filename": f"{pid}_thumb.webp",
        }
        coordinator.data["flowers"]["f_ms"]["photos"].append(photo)

    # Pin first photo with whitespace-padded label
    pin_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 901,
            "type": f"{DOMAIN}/photo/update",
            "photo_id": "p_0",
            "is_milestone": True,
            "milestone_label": "  First leaf  ",
        },
    )
    assert pin_res["success"] is True
    assert pin_res["result"]["photo"]["is_milestone"] is True
    assert pin_res["result"]["photo"]["milestone_label"] == "First leaf"

    # Reject label > 60 chars at WS schema level
    with pytest.raises(vol.Invalid):
        await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 902,
                "type": f"{DOMAIN}/photo/update",
                "photo_id": "p_0",
                "milestone_label": "x" * 61,
            },
        )

    # Clear label by passing empty string while keeping pinned
    clr_label = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 903,
            "type": f"{DOMAIN}/photo/update",
            "photo_id": "p_0",
            "milestone_label": "   ",
        },
    )
    assert clr_label["success"] is True
    assert clr_label["result"]["photo"]["is_milestone"] is True
    assert "milestone_label" not in clr_label["result"]["photo"]

    # Pin 11 more photos to reach cap of 12
    for i in range(1, 12):
        res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 910 + i,
                "type": f"{DOMAIN}/photo/update",
                "photo_id": f"p_{i}",
                "is_milestone": True,
            },
        )
        assert res["success"] is True

    # 13th pin fails cleanly with invalid_request
    over_cap = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 930,
            "type": f"{DOMAIN}/photo/update",
            "photo_id": "p_12",
            "is_milestone": True,
        },
    )
    assert over_cap["success"] is False
    assert over_cap["error"]["code"] == "invalid_request"

    # Unknown photo_id returns not_found
    missing_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 931,
            "type": f"{DOMAIN}/photo/update",
            "photo_id": "does_not_exist",
            "is_milestone": True,
        },
    )
    assert missing_res["success"] is False
    assert missing_res["error"]["code"] == "not_found"

    # Unpinning does NOT immediately delete photos even if unpinned count > 5
    for i in range(6):
        unpin = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 940 + i,
                "type": f"{DOMAIN}/photo/update",
                "photo_id": f"p_{i}",
                "is_milestone": False,
                "milestone_label": "Cleared",
            },
        )
        assert unpin["success"] is True
        assert unpin["result"]["photo"]["is_milestone"] is False
        assert "milestone_label" not in unpin["result"]["photo"]

    assert len(coordinator.data["flowers"]["f_ms"]["photos"]) == 13
    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_nfc_tag_binding_uniqueness_and_scan_capture(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True

    # Bind NFC tag to first flower (trimmed)
    res1 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 960,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_nfc_1",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "nfc_tag_id": "  tag-monstera-01  ",
        },
    )
    assert res1["success"] is True
    assert res1["result"]["flower"]["nfc_tag_id"] == "tag-monstera-01"
    assert res1["result"]["last_scanned_tag"] is None

    # Duplicate binding on a second flower fails with invalid_request
    dup_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 961,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_nfc_2",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Pothos",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "nfc_tag_id": "tag-monstera-01",
        },
    )
    assert dup_res["success"] is False
    assert dup_res["error"]["code"] == "invalid_request"

    # Re-saving the same flower with its own tag succeeds
    res_same = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 962,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_nfc_1",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera Deliciosa",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "nfc_tag_id": "tag-monstera-01",
        },
    )
    assert res_same["success"] is True
    assert res_same["result"]["flower"]["nfc_tag_id"] == "tag-monstera-01"

    # Simulating an HA tag_scanned event updates last_scanned_tag in state payload
    hass.bus.async_fire("tag_scanned", {"tag_id": "tag-monstera-01"})
    state_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {"id": 963, "type": f"{DOMAIN}/get_state"},
    )
    assert state_res["success"] is True
    assert state_res["result"]["last_scanned_tag"]["tag_id"] == "tag-monstera-01"
    assert state_res["result"]["last_scanned_tag"]["scanned_at"]

    # Clearing tag with empty string removes nfc_tag_id
    clear_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 964,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_nfc_1",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera Deliciosa",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "nfc_tag_id": "   ",
        },
    )
    assert clear_res["success"] is True
    assert "nfc_tag_id" not in clear_res["result"]["flower"]

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_flower_apply_ai_result_atomic_and_photo_targeted(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    await coordinator.async_upsert_flower(
        {
            "id": "f_ai",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Original Name",
            "species": "Original Species",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.35,
            "watering_interval_days": 10,
            "plant_archetype": "broadleaf",
        }
    )
    await coordinator.async_add_photo(
        "f_ai",
        {
            "id": "photo_old",
            "filename": "old.webp",
            "thumb_filename": "old_thumb.webp",
            "timestamp": "2026-12-01T10:00:00Z",
        },
    )
    await coordinator.async_add_photo(
        "f_ai",
        {
            "id": "photo_new",
            "filename": "new.webp",
            "thumb_filename": "new_thumb.webp",
            "timestamp": "2026-12-20T10:00:00Z",
        },
    )
    await dispatch_ws_command(hass, ws_connection, {"id": 970, "type": f"{DOMAIN}/subscribe"})
    events_before = len([m for m in ws_connection.sent_messages if m.get("type") == "event"])

    care_info = {
        "summary": "Bright indirect light.",
        "light_level": "bright_indirect",
        "temp_min_c": 18.0,
        "temp_max_c": 26.0,
        "humidity_min_pct": 45,
        "humidity_max_pct": 70,
        "watering_notes": "Water when top inch is dry.",
        "soil_needs": "Well-draining potting mix.",
        "suggested_watering_interval_days": 7,
        "language": "en",
        "updated_at": "2026-12-30T10:00:00Z",
        "source": "ai",
    }

    # 1. Care info + targeted photo note only; optional plant fields untouched
    res1 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 971,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": care_info,
            "ai_health_note": "Note for old photo.",
            "analyzed_photo_id": "photo_old",
        },
    )
    assert res1["success"] is True
    f1 = res1["result"]["flower"]
    assert f1["name"] == "Original Name"
    assert f1["species"] == "Original Species"
    assert f1["watering_interval_days"] == 10
    assert f1["plant_archetype"] == "broadleaf"
    assert f1["care_info"]["summary"] == "Bright indirect light."
    assert f1["photos"][0]["ai_health_note"] == "Note for old photo."
    assert "ai_health_note" not in f1["photos"][1]

    # Single atomic state push
    events_after = len([m for m in ws_connection.sent_messages if m.get("type") == "event"])
    assert events_after == events_before + 1

    # 2. Deleted/missing analyzed_photo_id is a safe no-op (never overwrites photos[-1])
    res2 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 972,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": {**care_info, "summary": "Updated summary."},
            "ai_health_note": "Should not attach anywhere.",
            "analyzed_photo_id": "photo_deleted",
        },
    )
    assert res2["success"] is True
    f2 = res2["result"]["flower"]
    assert f2["care_info"]["summary"] == "Updated summary."
    assert f2["photos"][0]["ai_health_note"] == "Note for old photo."
    assert "ai_health_note" not in f2["photos"][1]

    # 3. Omitting analyzed_photo_id never falls back to photos[-1]
    res3 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 973,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": care_info,
            "ai_health_note": "Should also not attach.",
        },
    )
    assert res3["success"] is True
    assert "ai_health_note" not in res3["result"]["flower"]["photos"][1]

    # 4. Explicitly opted-in plant fields apply atomically
    res4 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 974,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": care_info,
            "name": "  Swiss Cheese  ",
            "species": "Monstera adansonii",
            "watering_interval_days": 6.5,
            "plant_archetype": "trailing",
        },
    )
    assert res4["success"] is True
    f4 = res4["result"]["flower"]
    assert f4["name"] == "Swiss Cheese"
    assert f4["species"] == "Monstera adansonii"
    assert f4["watering_interval_days"] == 6.5
    assert f4["plant_archetype"] == "trailing"

    # 5. Explicitly passing species=None or blank string clears it; blank ai_health_note is a no-op
    res5 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 975,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": care_info,
            "species": None,
            "ai_health_note": "   ",
            "analyzed_photo_id": "photo_old",
        },
    )
    assert res5["success"] is True
    assert "species" not in res5["result"]["flower"]
    assert res5["result"]["flower"]["photos"][0]["ai_health_note"] == "Note for old photo."

    res6 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 976,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": care_info,
            "species": "Monstera adansonii",
        },
    )
    assert res6["success"] is True
    assert res6["result"]["flower"]["species"] == "Monstera adansonii"

    res7 = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 977,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "f_ai",
            "care_info": care_info,
            "species": "   ",
        },
    )
    assert res7["success"] is True
    assert "species" not in res7["result"]["flower"]

    assert await async_unload_entry(hass, config_entry) is True


async def test_ws_flower_apply_ai_result_validation_errors_no_partial_mutation(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]

    await coordinator.async_upsert_flower(
        {
            "id": "f_guard",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Safe Name",
            "species": "Safe Species",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 9,
            "plant_archetype": "palm_fern",
        }
    )
    valid_care = {
        "summary": "Keep moist.",
        "language": "en",
        "updated_at": "2026-12-30T10:00:00Z",
        "source": "ai",
    }

    bad_payloads: list[dict[str, Any]] = [
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 121},
        {"species": "s" * 121},
        {"watering_interval_days": 0.0},
        {"watering_interval_days": 366.0},
        {"watering_interval_days": math.nan},
        {"watering_interval_days": math.inf},
        {"watering_interval_days": True},
        {"plant_archetype": "invalid_shape"},
        {"ai_health_note": "n" * 501},
    ]
    for idx, patch in enumerate(bad_payloads):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 980 + idx,
                    "type": f"{DOMAIN}/flower/apply_ai_result",
                    "flower_id": "f_guard",
                    "care_info": valid_care,
                    **patch,
                },
            )

    # Unknown flower returns not_found
    missing = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 995,
            "type": f"{DOMAIN}/flower/apply_ai_result",
            "flower_id": "does_not_exist",
            "care_info": valid_care,
        },
    )
    assert missing["success"] is False
    assert missing["error"]["code"] == "not_found"

    # Over-long hint_name / hint_species on flower/ask_ai are rejected
    for hint_key in ("hint_name", "hint_species"):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 996,
                    "type": f"{DOMAIN}/flower/ask_ai",
                    "flower_id": "f_guard",
                    hint_key: "h" * 121,
                },
            )

    # Direct coordinator validation raises ValueError without mutating flower
    with pytest.raises(ValueError, match="name"):
        await coordinator.async_apply_ai_result(
            "f_guard",
            {"care_info": valid_care, "name": "   ", "watering_interval_days": 3},
        )
    with pytest.raises(ValueError, match="watering_interval_days"):
        await coordinator.async_apply_ai_result(
            "f_guard",
            {"care_info": valid_care, "name": "New", "watering_interval_days": math.nan},
        )
    with pytest.raises(ValueError, match="plant_archetype"):
        await coordinator.async_apply_ai_result(
            "f_guard",
            {"care_info": valid_care, "name": "New", "plant_archetype": "nope"},
        )
    with pytest.raises(ValueError, match="care_info"):
        await coordinator.async_apply_ai_result("f_guard", {"care_info": "bad"})

    # Zero partial mutations occurred
    stored = coordinator.data["flowers"]["f_guard"]
    assert stored["care_info"] is None
    assert stored["name"] == "Safe Name"
    assert stored["species"] == "Safe Species"
    assert stored["watering_interval_days"] == 9
    assert stored["plant_archetype"] == "palm_fern"

    assert await async_unload_entry(hass, config_entry) is True
