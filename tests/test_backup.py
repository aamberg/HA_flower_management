"""Tests for backup export envelope, schema-validated import, and WS commands."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

import pytest

from custom_components.flower_management import async_setup_entry, async_unload_entry
from custom_components.flower_management.backup import (
    build_backup_envelope,
    validate_and_prepare_import,
)
from custom_components.flower_management.const import (
    BACKUP_FORMAT,
    BACKUP_MAX_IMPORT_BYTES,
    DOMAIN,
)
from tests.conftest import dispatch_ws_command


def _sample_state() -> dict[str, Any]:
    return {
        "schema_version": 1,
        "floors": [
            {
                "id": "floor_1",
                "name": "Ground Floor",
                "order": 0,
                "wall_height_m": 2.5,
                "wall_thickness_m": 0.15,
                "north_angle_deg": 0.0,
                "vertices": {
                    "v1": {"id": "v1", "x": 0.0, "y": 0.0},
                    "v2": {"id": "v2", "x": 4.0, "y": 0.0},
                    "v3": {"id": "v3", "x": 4.0, "y": 3.0},
                    "v4": {"id": "v4", "x": 0.0, "y": 3.0},
                },
                "walls": {
                    "w1": {
                        "id": "w1",
                        "start_vertex_id": "v1",
                        "end_vertex_id": "v2",
                        "openings": [
                            {"id": "op1", "kind": "window", "offset_m": 2.0, "width_m": 1.2}
                        ],
                    },
                },
                "rooms": {
                    "r1": {
                        "id": "r1",
                        "name": "Living Room",
                        "vertex_ids": ["v1", "v2", "v3", "v4"],
                        "wall_ids": ["w1"],
                    }
                },
                "zones": {},
                "blueprint": {
                    "id": "bp1",
                    "filename": "bp1.webp",
                    "width_px": 1000,
                    "height_px": 800,
                    "meters_per_px": 0.01,
                    "offset_x_m": 0.0,
                    "offset_y_m": 0.0,
                    "rotation_deg": 0,
                    "opacity": 0.5,
                    "visible": True,
                    "locked": False,
                    "calibrated": True,
                    "uploaded_at": "2026-01-01T00:00:00Z",
                },
            }
        ],
        "placeables": {
            "p1": {
                "id": "p1",
                "kind": "furniture",
                "catalog_id": "dining_table",
                "floor_id": "floor_1",
                "room_id": "r1",
                "x": 2.0,
                "y": 1.5,
                "z": 0.0,
                "rotation_rad": 0.0,
                "width_m": 1.6,
                "depth_m": 0.9,
                "height_m": 0.75,
                "can_place_flowers": True,
                "can_wall_mount": False,
                "metadata": {},
            }
        },
        "flowers": {
            "f1": {
                "id": "f1",
                "floor_id": "floor_1",
                "room_id": "r1",
                "zone_id": None,
                "name": "Monstera",
                "x": 1.0,
                "y": 1.0,
                "z": 0.0,
                "diameter_m": 0.4,
                "watering_interval_days": 7.0,
                "due_soon_hours": 24,
                "watering_history": [],
                "photos": [
                    {
                        "id": "ph1",
                        "timestamp": "2026-01-02T10:00:00Z",
                        "filename": "ph1.webp",
                        "thumb_filename": "ph1_thumb.webp",
                    }
                ],
                "care_info": {},
                "care_history": [],
            }
        },
    }


def test_build_backup_envelope_kinds() -> None:
    """Export envelope supports full, floorplan (all/single), and inventory."""
    state = _sample_state()

    full = build_backup_envelope(state, backup_kind="full", app_version="0.8.0")
    assert full["format"] == BACKUP_FORMAT
    assert full["backup_kind"] == "full"
    assert full["schema_version"] == 1
    assert full["app_version"] == "0.8.0"
    assert set(full["payload"].keys()) == {"floors", "placeables", "flowers"}

    fp = build_backup_envelope(state, backup_kind="floorplan", floor_id="floor_1")
    assert set(fp["payload"].keys()) == {"floors", "placeables"}
    assert len(fp["payload"]["floors"]) == 1

    inv = build_backup_envelope(state, backup_kind="inventory")
    assert set(inv["payload"].keys()) == {"flowers"}
    assert "f1" in inv["payload"]["flowers"]

    with pytest.raises(KeyError):
        build_backup_envelope(state, backup_kind="floorplan", floor_id="nonexistent")


def test_validate_import_strips_missing_assets_and_reports_warnings() -> None:
    """Missing photo and blueprint files on disk are stripped with warning counts."""
    state = _sample_state()
    env = build_backup_envelope(state, backup_kind="full")

    result, next_data = validate_and_prepare_import(
        {"schema_version": 1, "floors": [], "placeables": {}, "flowers": {}},
        env,
        mode="replace",
        photo_exists=lambda _fid, _fname, _thumb: False,
        blueprint_exists=lambda _fid, _fname: False,
    )
    assert result["valid"] is True
    assert result["missing_photos_stripped"] == 1
    assert result["missing_blueprints_stripped"] == 1
    assert result["counts"]["openings"] == 1
    warning_codes = {w["code"] for w in result["warnings"]}
    assert "missing_photos_stripped" in warning_codes
    assert "missing_blueprints_stripped" in warning_codes
    assert next_data is not None
    assert next_data["flowers"]["f1"]["photos"] == []
    assert "blueprint" not in next_data["floors"][0]


def test_validate_import_merge_keep_vs_overwrite() -> None:
    """Merge counts conflicts and honors keep (default) vs overwrite strategies."""
    current = _sample_state()
    incoming_state = deepcopy(current)
    incoming_state["flowers"]["f1"]["name"] = "Updated Monstera"
    incoming_state["flowers"]["f2"] = {
        **deepcopy(incoming_state["flowers"]["f1"]),
        "id": "f2",
        "name": "Pothos",
        "photos": [],
    }
    env = build_backup_envelope(incoming_state, backup_kind="inventory")

    res_keep, next_keep = validate_and_prepare_import(
        current,
        env,
        mode="merge",
        conflict_strategy="keep",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_keep["valid"] is True
    assert res_keep["conflicts"]["flowers"] == 1
    assert next_keep is not None
    assert next_keep["flowers"]["f1"]["name"] == "Monstera"
    assert next_keep["flowers"]["f2"]["name"] == "Pothos"

    res_over, next_over = validate_and_prepare_import(
        current,
        env,
        mode="merge",
        conflict_strategy="overwrite",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_over["valid"] is True
    assert res_over["conflicts"]["flowers"] == 1
    assert next_over is not None
    assert next_over["flowers"]["f1"]["name"] == "Updated Monstera"
    assert next_over["flowers"]["f2"]["name"] == "Pothos"


def test_validate_import_rejects_invalid_payloads() -> None:
    """Reject wrong format, schema version, traversal IDs, NaN, bad hex, and oversize."""
    current = _sample_state()

    bad_format, next_data = validate_and_prepare_import(
        current,
        {"format": "wrong", "backup_kind": "full", "schema_version": 1, "payload": {}},
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert bad_format["valid"] is False
    assert next_data is None
    assert any(e["code"] == "invalid_format" for e in bad_format["errors"])

    bad_version, _ = validate_and_prepare_import(
        current,
        {"format": BACKUP_FORMAT, "backup_kind": "full", "schema_version": 99, "payload": {}},
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert any(e["code"] == "unsupported_schema_version" for e in bad_version["errors"])

    bad_id, _ = validate_and_prepare_import(
        current,
        {
            "format": BACKUP_FORMAT,
            "backup_kind": "inventory",
            "schema_version": 1,
            "payload": {"flowers": {"../escape": {"name": "Bad"}}},
        },
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert any(e["code"] == "invalid_id" for e in bad_id["errors"])

    bad_num, _ = validate_and_prepare_import(
        current,
        {
            "format": BACKUP_FORMAT,
            "backup_kind": "inventory",
            "schema_version": 1,
            "payload": {"flowers": {"f_bad": {"x": float("nan"), "pot_color": "not-a-hex"}}},
        },
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    codes = {e["code"] for e in bad_num["errors"]}
    assert "invalid_number" in codes
    assert "invalid_color" in codes

    oversize, _ = validate_and_prepare_import(
        current,
        {
            "format": BACKUP_FORMAT,
            "backup_kind": "inventory",
            "schema_version": 1,
            "payload": {"flowers": {"f_big": {"name": "x" * (BACKUP_MAX_IMPORT_BYTES + 100)}}},
        },
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert any(e["code"] == "payload_too_large" for e in oversize["errors"])


def test_validate_import_floorplan_replace_warns_orphaned_flowers() -> None:
    """Replacing floorplan warns when existing flowers point to removed floors."""
    current = _sample_state()
    new_fp = build_backup_envelope(
        {
            "floors": [
                {
                    "id": "floor_new",
                    "name": "New Floor",
                    "order": 0,
                    "vertices": {},
                    "walls": {},
                    "rooms": {},
                    "zones": {},
                }
            ],
            "placeables": {},
            "flowers": {},
        },
        backup_kind="floorplan",
    )
    res, next_data = validate_and_prepare_import(
        current,
        new_fp,
        mode="replace",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res["valid"] is True
    assert any(w["code"] == "orphaned_flower_floors" and w["count"] == 1 for w in res["warnings"])
    assert next_data is not None
    assert next_data["flowers"]["f1"]["room_id"] is None


@pytest.mark.asyncio
async def test_ws_export_and_import_backup(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    """WebSocket export_backup and import_backup support dry-run and commit."""
    assert await async_setup_entry(hass, config_entry)
    try:
        # Add a flower first
        await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 1,
                "type": f"{DOMAIN}/flower/upsert",
                "floor_id": "floor_1",
                "name": "Fern",
                "x": 1.0,
                "y": 1.0,
                "diameter_m": 0.3,
            },
        )
        export_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {"id": 2, "type": f"{DOMAIN}/export_backup", "backup_kind": "full"},
        )
        assert export_res["success"] is True
        envelope = export_res["result"]["backup"]
        assert envelope["format"] == BACKUP_FORMAT
        assert len(envelope["payload"]["flowers"]) == 1

        # Dry-run import with renamed flower should not mutate state
        incoming = deepcopy(envelope)
        only_id = next(iter(incoming["payload"]["flowers"]))
        incoming["payload"]["flowers"][only_id]["name"] = "Boston Fern"

        dry_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 3,
                "type": f"{DOMAIN}/import_backup",
                "backup": incoming,
                "mode": "merge",
                "conflict_strategy": "overwrite",
                "dry_run": True,
            },
        )
        assert dry_res["success"] is True
        assert dry_res["result"]["applied"] is False
        assert dry_res["result"]["conflicts"]["flowers"] == 1

        state_before = await dispatch_ws_command(
            hass, ws_connection, {"id": 4, "type": f"{DOMAIN}/get_state"}
        )
        assert state_before["result"]["data"]["flowers"][only_id]["name"] == "Fern"

        # Commit import
        commit_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 5,
                "type": f"{DOMAIN}/import_backup",
                "backup": incoming,
                "mode": "merge",
                "conflict_strategy": "overwrite",
                "dry_run": False,
            },
        )
        assert commit_res["success"] is True
        assert commit_res["result"]["applied"] is True
        assert commit_res["result"]["data"]["flowers"][only_id]["name"] == "Boston Fern"

        # Full replace removes old flower entity and creates new flower/room entities
        state_full = _sample_state()
        full_env = build_backup_envelope(state_full, backup_kind="full")
        replace_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 6,
                "type": f"{DOMAIN}/import_backup",
                "backup": full_env,
                "mode": "replace",
                "dry_run": False,
            },
        )
        assert replace_res["success"] is True
        assert replace_res["result"]["applied"] is True
        assert "f1" in replace_res["result"]["data"]["flowers"]
        assert only_id not in replace_res["result"]["data"]["flowers"]
        # Verify listener/entity sync pushed live state updates
        assert len(ws_connection.sent_messages) >= 2
    finally:
        await async_unload_entry(hass, config_entry)


def test_validate_import_blocks_id_spoofing_and_nested_errors() -> None:
    """Reject id != dict_key spoofing, duplicate floor IDs, inner traversal IDs, and bad types."""
    current = _sample_state()

    spoof_env = {
        "format": BACKUP_FORMAT,
        "backup_kind": "inventory",
        "schema_version": 1,
        "payload": {"flowers": {"new_key": {"id": "f1", "name": "Spoofed"}}},
    }
    res_spoof, data_spoof = validate_and_prepare_import(
        current,
        spoof_env,
        mode="merge",
        conflict_strategy="keep",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_spoof["valid"] is False
    assert data_spoof is None
    assert any(e["code"] == "id_mismatch" for e in res_spoof["errors"])

    dup_floor = build_backup_envelope(
        {
            "floors": [
                {
                    "id": "fl_dup",
                    "name": "A",
                    "order": 0,
                    "vertices": {},
                    "walls": {},
                    "rooms": {},
                    "zones": {},
                },
                {
                    "id": "fl_dup",
                    "name": "B",
                    "order": 1,
                    "vertices": {},
                    "walls": {},
                    "rooms": {},
                    "zones": {},
                },
            ],
            "placeables": {},
            "flowers": {},
        },
        backup_kind="floorplan",
    )
    res_dup, _ = validate_and_prepare_import(
        current, dup_floor, photo_exists=lambda *_a: True, blueprint_exists=lambda *_a: True
    )
    assert any(e["code"] == "duplicate_id" for e in res_dup["errors"])

    bad_nested = {
        "format": BACKUP_FORMAT,
        "backup_kind": "floorplan",
        "schema_version": 1,
        "payload": {
            "floors": [
                {
                    "id": "fl_bad",
                    "order": "not_int",
                    "vertices": {"v1": {"x": 0.0, "y": 0.0}},
                    "walls": {
                        "w1": {
                            "id": "../evil",
                            "start_vertex_id": ["unhashable"],
                            "end_vertex_id": "v1",
                            "openings": [{"id": "op1", "kind": "window", "width_m": 0}],
                        }
                    },
                    "rooms": {"r1": {"vertex_ids": 123, "wall_ids": "bad"}},
                    "zones": {"z1": {"points": [{"x": 0, "y": 0}]}},
                    "blueprint": {"id": "bp_bad", "width_px": 0, "height_px": -5},
                }
            ]
        },
    }
    res_nested, _ = validate_and_prepare_import(
        current, bad_nested, photo_exists=lambda *_a: True, blueprint_exists=lambda *_a: True
    )
    assert res_nested["valid"] is False
    codes = {e["code"] for e in res_nested["errors"]}
    assert {
        "invalid_id",
        "invalid_number",
        "invalid_reference",
        "invalid_type",
        "invalid_zone",
        "invalid_blueprint",
    } <= codes

    empty_fp = {
        "format": BACKUP_FORMAT,
        "backup_kind": "floorplan",
        "schema_version": 1,
        "payload": {"floors": []},
    }
    res_empty, _ = validate_and_prepare_import(
        current,
        empty_fp,
        mode="replace",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert any(e["code"] == "empty_floors" for e in res_empty["errors"])


def test_validate_import_placeable_conflicts_and_floorplan_merge() -> None:
    """Floorplan merge reports floor & placeable conflicts and honors keep vs overwrite."""
    current = _sample_state()
    incoming_fp = build_backup_envelope(current, backup_kind="floorplan")
    incoming_fp["payload"]["floors"][0]["name"] = "Updated Ground Floor"
    incoming_fp["payload"]["placeables"]["p1"]["label"] = "New Table"

    res_keep, next_keep = validate_and_prepare_import(
        current,
        incoming_fp,
        mode="merge",
        conflict_strategy="keep",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_keep["conflicts"]["floors"] == 1
    assert res_keep["conflicts"]["placeables"] == 1
    assert next_keep is not None
    assert next_keep["floors"][0]["name"] == "Ground Floor"
    assert "label" not in next_keep["placeables"]["p1"]

    res_over, next_over = validate_and_prepare_import(
        current,
        incoming_fp,
        mode="merge",
        conflict_strategy="overwrite",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_over["conflicts"]["floors"] == 1
    assert res_over["conflicts"]["placeables"] == 1
    assert next_over is not None
    assert next_over["floors"][0]["name"] == "Updated Ground Floor"
    assert next_over["placeables"]["p1"]["label"] == "New Table"


@pytest.mark.parametrize("bad_version", [None, True, False, "1", 0, -2, 1.5])
def test_validate_import_rejects_invalid_flower_data_version(bad_version: Any) -> None:
    """Optional flower data_version must be an int >= 1 when present."""
    current = _sample_state()
    backup = build_backup_envelope(current, backup_kind="full")
    fid = next(iter(backup["payload"]["flowers"]))
    backup["payload"]["flowers"][fid]["data_version"] = bad_version

    res, next_state = validate_and_prepare_import(
        current,
        backup,
        mode="replace",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res["valid"] is False
    assert next_state is None
    assert any(
        e["code"] == "invalid_number" and e["path"] == f"payload.flowers.{fid}.data_version"
        for e in res["errors"]
    )


def test_validate_import_flower_data_version_default_and_preserve() -> None:
    """Omitted data_version defaults to 1; valid integer data_version is preserved."""
    current = _sample_state()
    backup = build_backup_envelope(current, backup_kind="full")
    fid = next(iter(backup["payload"]["flowers"]))

    backup["payload"]["flowers"][fid].pop("data_version", None)
    res_missing, state_missing = validate_and_prepare_import(
        current,
        backup,
        mode="replace",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_missing["valid"] is True
    assert state_missing is not None
    assert state_missing["flowers"][fid]["data_version"] == 1

    backup["payload"]["flowers"][fid]["data_version"] = 3
    res_valid, state_valid = validate_and_prepare_import(
        current,
        backup,
        mode="replace",
        photo_exists=lambda *_a: True,
        blueprint_exists=lambda *_a: True,
    )
    assert res_valid["valid"] is True
    assert state_valid is not None
    assert state_valid["flowers"][fid]["data_version"] == 3
