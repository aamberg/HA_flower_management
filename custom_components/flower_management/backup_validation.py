"""Schema and structural validation helpers for Flower Management backups."""

from __future__ import annotations

import json
import math
import re
from typing import Any

from .const import (
    BACKUP_FORMAT,
    BACKUP_IMPORT_MODE_REPLACE,
    BACKUP_KIND_FLOORPLAN,
    BACKUP_KIND_FULL,
    BACKUP_KIND_INVENTORY,
    BACKUP_KINDS,
    BACKUP_MAX_IMPORT_BYTES,
    BLUEPRINT_VALID_ROTATIONS,
    CARE_EVENT_TYPES,
    PLACEABLE_KINDS,
    PLANT_ARCHETYPES,
    PLANT_LIGHT_LEVELS,
    POT_STYLES,
    SCHEMA_VERSION,
    WALL_OPENING_HINGES,
    WALL_OPENING_KINDS,
    WALL_OPENING_SWING_SIDES,
)
from .storage import (
    _normalize_floor,
    _normalize_flower,
    _normalize_placeable,
    normalize_hex_color,
)

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def make_error(code: str, path: str, message: str) -> dict[str, str]:
    """Create a structured validation error entry."""
    return {"code": code, "path": path, "message": message}


def _is_valid_id(value: Any) -> bool:
    return isinstance(value, str) and bool(_SAFE_ID_RE.fullmatch(value))


def _is_finite_number(value: Any) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return math.isfinite(float(value))


def _is_positive_int(value: Any) -> bool:
    return not isinstance(value, bool) and isinstance(value, int) and value >= 1


def _check_optional_hex(value: Any, path: str, errors: list[dict[str, str]]) -> None:
    if value is None or value == "":
        return
    if normalize_hex_color(value) is None:
        errors.append(make_error("invalid_color", path, "Expected hex color #RGB or #RRGGBB"))


def _check_enum(
    value: Any,
    allowed: tuple[str, ...],
    path: str,
    errors: list[dict[str, str]],
) -> None:
    if value is None:
        return
    if not isinstance(value, str) or value not in allowed:
        errors.append(make_error("invalid_enum", path, f"Expected one of: {', '.join(allowed)}"))


def _check_matching_inner_id(
    obj: dict[str, Any],
    dict_key: str,
    path: str,
    errors: list[dict[str, str]],
) -> None:
    inner_id = obj.get("id")
    if inner_id is None:
        return
    if not _is_valid_id(inner_id):
        errors.append(make_error("invalid_id", f"{path}.id", "Invalid id"))
    elif inner_id != dict_key:
        errors.append(
            make_error(
                "id_mismatch", f"{path}.id", f"Inner id '{inner_id}' must match key '{dict_key}'"
            )
        )


def _check_optional_list(
    value: Any,
    path: str,
    errors: list[dict[str, str]],
) -> None:
    if value is not None and not isinstance(value, list):
        errors.append(make_error("invalid_type", path, "Expected list"))


def _validate_wall_openings(openings: Any, path: str, errors: list[dict[str, str]]) -> None:
    if openings is None:
        return
    if not isinstance(openings, list):
        errors.append(make_error("invalid_type", path, "Expected list of openings"))
        return
    for idx, opening in enumerate(openings):
        op_path = f"{path}[{idx}]"
        if not isinstance(opening, dict):
            errors.append(make_error("invalid_type", op_path, "Expected object"))
            continue
        if not _is_valid_id(opening.get("id")):
            errors.append(make_error("invalid_id", f"{op_path}.id", "Invalid opening id"))
        _check_enum(opening.get("kind"), WALL_OPENING_KINDS, f"{op_path}.kind", errors)
        _check_enum(
            opening.get("swing_side"), WALL_OPENING_SWING_SIDES, f"{op_path}.swing_side", errors
        )
        _check_enum(opening.get("hinge"), WALL_OPENING_HINGES, f"{op_path}.hinge", errors)
        for num_key in ("offset_m", "width_m", "height_m", "sill_height_m"):
            raw = opening.get(num_key)
            if raw is not None and not _is_finite_number(raw):
                errors.append(
                    make_error("invalid_number", f"{op_path}.{num_key}", "Expected finite number")
                )
        raw_width = opening.get("width_m")
        if raw_width is not None and _is_finite_number(raw_width) and float(raw_width) <= 0.0:
            errors.append(
                make_error("invalid_number", f"{op_path}.width_m", "Opening width must be > 0")
            )


def _validate_vertices(
    vertices: Any,
    path: str,
    errors: list[dict[str, str]],
) -> set[str]:
    if not isinstance(vertices, dict):
        errors.append(make_error("invalid_type", path, "Expected object mapping vertex IDs"))
        return set()
    valid_ids: set[str] = set()
    for vid, vtx in vertices.items():
        v_path = f"{path}.{vid}"
        if not _is_valid_id(vid):
            errors.append(make_error("invalid_id", v_path, "Invalid vertex id"))
            continue
        if not isinstance(vtx, dict):
            errors.append(make_error("invalid_type", v_path, "Expected vertex object"))
            continue
        _check_matching_inner_id(vtx, vid, v_path, errors)
        if not _is_finite_number(vtx.get("x")) or not _is_finite_number(vtx.get("y")):
            errors.append(
                make_error("invalid_number", v_path, "Vertex x and y must be finite numbers")
            )
            continue
        valid_ids.add(vid)
    return valid_ids


def _validate_walls(
    walls: Any,
    vertex_ids: set[str],
    path: str,
    errors: list[dict[str, str]],
) -> None:
    if not isinstance(walls, dict):
        errors.append(make_error("invalid_type", path, "Expected object mapping wall IDs"))
        return
    for wid, wall in walls.items():
        w_path = f"{path}.{wid}"
        if not _is_valid_id(wid):
            errors.append(make_error("invalid_id", w_path, "Invalid wall id"))
            continue
        if not isinstance(wall, dict):
            errors.append(make_error("invalid_type", w_path, "Expected wall object"))
            continue
        _check_matching_inner_id(wall, wid, w_path, errors)
        start_id = wall.get("start_vertex_id")
        end_id = wall.get("end_vertex_id")
        if (
            not isinstance(start_id, str)
            or not isinstance(end_id, str)
            or start_id not in vertex_ids
            or end_id not in vertex_ids
        ):
            errors.append(
                make_error(
                    "invalid_reference",
                    w_path,
                    "Wall references unknown start or end vertex",
                )
            )
        if wall.get("thickness_m") is not None and not _is_finite_number(wall.get("thickness_m")):
            errors.append(
                make_error("invalid_number", f"{w_path}.thickness_m", "Expected finite number")
            )
        _check_optional_hex(wall.get("color"), f"{w_path}.color", errors)
        _validate_wall_openings(wall.get("openings"), f"{w_path}.openings", errors)


def _validate_rooms_and_zones(
    floor: dict[str, Any],
    path: str,
    errors: list[dict[str, str]],
) -> None:
    rooms = floor.get("rooms", {})
    if not isinstance(rooms, dict):
        errors.append(make_error("invalid_type", f"{path}.rooms", "Expected object"))
    else:
        for rid, room in rooms.items():
            r_path = f"{path}.rooms.{rid}"
            if not _is_valid_id(rid) or not isinstance(room, dict):
                errors.append(make_error("invalid_room", r_path, "Invalid room entry"))
                continue
            _check_matching_inner_id(room, rid, r_path, errors)
            _check_optional_list(room.get("vertex_ids"), f"{r_path}.vertex_ids", errors)
            _check_optional_list(room.get("wall_ids"), f"{r_path}.wall_ids", errors)
            _check_optional_hex(room.get("floor_color"), f"{r_path}.floor_color", errors)

    zones = floor.get("zones", {})
    if not isinstance(zones, dict):
        errors.append(make_error("invalid_type", f"{path}.zones", "Expected object"))
    else:
        for zid, zone in zones.items():
            z_path = f"{path}.zones.{zid}"
            if not _is_valid_id(zid) or not isinstance(zone, dict):
                errors.append(make_error("invalid_zone", z_path, "Invalid zone entry"))
                continue
            _check_matching_inner_id(zone, zid, z_path, errors)
            _check_optional_hex(zone.get("floor_color"), f"{z_path}.floor_color", errors)
            points = zone.get("points", [])
            if not isinstance(points, list):
                errors.append(make_error("invalid_type", f"{z_path}.points", "Expected list"))
                continue
            if len(points) < 3:
                errors.append(
                    make_error(
                        "invalid_zone", f"{z_path}.points", "Zone requires at least 3 points"
                    )
                )
            for idx, pt in enumerate(points):
                if (
                    not isinstance(pt, dict)
                    or not _is_finite_number(pt.get("x"))
                    or not _is_finite_number(pt.get("y"))
                ):
                    errors.append(
                        make_error(
                            "invalid_number",
                            f"{z_path}.points[{idx}]",
                            "Zone point x and y must be finite numbers",
                        )
                    )


def _validate_blueprint(bp: Any, path: str, errors: list[dict[str, str]]) -> None:
    if not isinstance(bp, dict) or not _is_valid_id(bp.get("id")):
        errors.append(make_error("invalid_blueprint", path, "Invalid blueprint object"))
        return
    rot = bp.get("rotation_deg", 0)
    if isinstance(rot, bool) or not isinstance(rot, int) or rot not in BLUEPRINT_VALID_ROTATIONS:
        errors.append(
            make_error("invalid_enum", f"{path}.rotation_deg", "Expected 0, 90, 180, or 270")
        )
    if not _is_positive_int(bp.get("width_px")) or not _is_positive_int(bp.get("height_px")):
        errors.append(
            make_error(
                "invalid_blueprint",
                path,
                "Blueprint width_px and height_px must be positive integers",
            )
        )


def _validate_floor(
    floor: Any,
    idx: int,
    seen_ids: set[str],
    errors: list[dict[str, str]],
) -> None:
    path = f"payload.floors[{idx}]"
    if not isinstance(floor, dict):
        errors.append(make_error("invalid_type", path, "Expected floor object"))
        return
    fid = floor.get("id")
    if not isinstance(fid, str) or not _is_valid_id(fid):
        errors.append(make_error("invalid_id", f"{path}.id", "Invalid floor id"))
    elif fid in seen_ids:
        errors.append(make_error("duplicate_id", f"{path}.id", f"Duplicate floor id '{fid}'"))
    else:
        seen_ids.add(fid)

    raw_order = floor.get("order")
    if raw_order is not None and (isinstance(raw_order, bool) or not isinstance(raw_order, int)):
        errors.append(make_error("invalid_number", f"{path}.order", "Expected integer order"))

    errors.extend(
        make_error("invalid_number", f"{path}.{num_key}", "Expected finite number")
        for num_key in ("wall_height_m", "wall_thickness_m", "north_angle_deg")
        if floor.get(num_key) is not None and not _is_finite_number(floor.get(num_key))
    )
    if floor.get("blueprint") is not None:
        _validate_blueprint(floor.get("blueprint"), f"{path}.blueprint", errors)

    vertex_ids = _validate_vertices(floor.get("vertices", {}), f"{path}.vertices", errors)
    _validate_walls(floor.get("walls", {}), vertex_ids, f"{path}.walls", errors)
    _validate_rooms_and_zones(floor, path, errors)


def _validate_placeable(pid: str, item: Any, errors: list[dict[str, str]]) -> None:
    path = f"payload.placeables.{pid}"
    if not _is_valid_id(pid):
        errors.append(make_error("invalid_id", path, "Invalid placeable id"))
        return
    if not isinstance(item, dict):
        errors.append(make_error("invalid_type", path, "Expected placeable object"))
        return
    _check_matching_inner_id(item, pid, path, errors)
    if item.get("floor_id") is not None and not _is_valid_id(item.get("floor_id")):
        errors.append(make_error("invalid_id", f"{path}.floor_id", "Invalid floor_id"))
    _check_enum(item.get("kind"), PLACEABLE_KINDS, f"{path}.kind", errors)
    _check_optional_hex(item.get("color"), f"{path}.color", errors)
    errors.extend(
        make_error("invalid_number", f"{path}.{num_key}", "Expected finite number")
        for num_key in ("x", "y", "z", "rotation_rad", "width_m", "depth_m", "height_m")
        if item.get(num_key) is not None and not _is_finite_number(item.get(num_key))
    )


def _validate_flower(fid: str, flower: Any, errors: list[dict[str, str]]) -> None:
    path = f"payload.flowers.{fid}"
    if not _is_valid_id(fid):
        errors.append(make_error("invalid_id", path, "Invalid flower id"))
        return
    if not isinstance(flower, dict):
        errors.append(make_error("invalid_type", path, "Expected flower object"))
        return
    _check_matching_inner_id(flower, fid, path, errors)
    raw_data_version = flower.get("data_version")
    if raw_data_version is not None and (
        isinstance(raw_data_version, bool)
        or not isinstance(raw_data_version, int)
        or raw_data_version < 1
    ):
        errors.append(
            make_error(
                "invalid_number",
                f"{path}.data_version",
                "Expected integer >= 1",
            )
        )
    if flower.get("floor_id") is not None and not _is_valid_id(flower.get("floor_id")):
        errors.append(make_error("invalid_id", f"{path}.floor_id", "Invalid floor_id"))
    _check_optional_list(flower.get("photos"), f"{path}.photos", errors)
    _check_optional_list(flower.get("watering_history"), f"{path}.watering_history", errors)
    errors.extend(
        make_error("invalid_number", f"{path}.{num_key}", "Expected finite number")
        for num_key in (
            "x",
            "y",
            "z",
            "diameter_m",
            "height_m",
            "watering_interval_days",
            "due_soon_hours",
            "moisture_low_threshold",
            "fertilize_interval_days",
            "rotate_interval_days",
        )
        if flower.get(num_key) is not None and not _is_finite_number(flower.get(num_key))
    )
    _check_enum(flower.get("plant_archetype"), PLANT_ARCHETYPES, f"{path}.plant_archetype", errors)
    _check_enum(flower.get("pot_style"), POT_STYLES, f"{path}.pot_style", errors)
    _check_optional_hex(flower.get("pot_color"), f"{path}.pot_color", errors)

    care_info = flower.get("care_info")
    if isinstance(care_info, dict):
        _check_enum(
            care_info.get("light_level"),
            PLANT_LIGHT_LEVELS,
            f"{path}.care_info.light_level",
            errors,
        )

    care_history = flower.get("care_history")
    if care_history is not None and not isinstance(care_history, list):
        errors.append(make_error("invalid_type", f"{path}.care_history", "Expected list"))
    elif isinstance(care_history, list):
        for idx, event in enumerate(care_history):
            if not isinstance(event, dict):
                errors.append(
                    make_error("invalid_type", f"{path}.care_history[{idx}]", "Expected object")
                )
                continue
            _check_enum(
                event.get("event_type"),
                CARE_EVENT_TYPES,
                f"{path}.care_history[{idx}].event_type",
                errors,
            )


def validate_envelope(
    raw_backup: Any,
    errors: list[dict[str, str]],
) -> tuple[str | None, Any, str | None, str | None, dict[str, Any] | None]:
    """Validate outer backup envelope, JSON serializability, and size limit."""
    if not isinstance(raw_backup, dict):
        errors.append(make_error("invalid_envelope", "$", "Backup must be a JSON object"))
        return None, None, None, None, None
    try:
        size_bytes = len(json.dumps(raw_backup, ensure_ascii=False).encode("utf-8"))
    except (TypeError, ValueError):
        errors.append(make_error("invalid_json", "$", "Backup is not valid JSON"))
        return None, None, None, None, None
    if size_bytes > BACKUP_MAX_IMPORT_BYTES:
        errors.append(
            make_error(
                "payload_too_large",
                "$",
                f"Backup exceeds {BACKUP_MAX_IMPORT_BYTES // (1024 * 1024)} MB limit",
            )
        )
        return None, None, None, None, None
    if raw_backup.get("format") != BACKUP_FORMAT:
        errors.append(make_error("invalid_format", "format", f"Expected format '{BACKUP_FORMAT}'"))
    backup_kind = raw_backup.get("backup_kind")
    if not isinstance(backup_kind, str) or backup_kind not in BACKUP_KINDS:
        errors.append(
            make_error(
                "invalid_backup_kind", "backup_kind", f"Expected one of: {', '.join(BACKUP_KINDS)}"
            )
        )
        backup_kind = None
    schema_version = raw_backup.get("schema_version")
    if isinstance(schema_version, bool) or schema_version != SCHEMA_VERSION:
        errors.append(
            make_error(
                "unsupported_schema_version",
                "schema_version",
                f"Expected schema_version {SCHEMA_VERSION}",
            )
        )
    payload = raw_backup.get("payload")
    if not isinstance(payload, dict):
        errors.append(make_error("invalid_type", "payload", "Expected payload object"))
        payload = None
    exported_at = (
        raw_backup.get("exported_at") if isinstance(raw_backup.get("exported_at"), str) else None
    )
    app_version = (
        raw_backup.get("app_version") if isinstance(raw_backup.get("app_version"), str) else None
    )
    return backup_kind, schema_version, exported_at, app_version, payload


def parse_payload_sections(
    backup_kind: str,
    payload: dict[str, Any],
    mode: str,
    errors: list[dict[str, str]],
) -> tuple[list[dict[str, Any]], dict[str, Any], dict[str, Any]]:
    """Validate and normalize floors, placeables, and flowers sections."""
    inc_floors: list[dict[str, Any]] = []
    inc_placeables: dict[str, Any] = {}
    inc_flowers: dict[str, Any] = {}

    if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_FLOORPLAN):
        raw_floors = payload.get("floors")
        if not isinstance(raw_floors, list):
            errors.append(make_error("invalid_type", "payload.floors", "Expected list of floors"))
        elif mode == BACKUP_IMPORT_MODE_REPLACE and len(raw_floors) == 0:
            errors.append(
                make_error(
                    "empty_floors", "payload.floors", "Replace mode requires at least one floor"
                )
            )
        else:
            seen_floor_ids: set[str] = set()
            for idx, raw_floor in enumerate(raw_floors):
                _validate_floor(raw_floor, idx, seen_floor_ids, errors)
            if not errors:
                inc_floors = [
                    _normalize_floor(f, idx)
                    for idx, f in enumerate(raw_floors)
                    if isinstance(f, dict)
                ]

        raw_placeables = payload.get("placeables", {})
        if not isinstance(raw_placeables, dict):
            errors.append(
                make_error("invalid_type", "payload.placeables", "Expected placeables object")
            )
        else:
            for pid, raw_item in raw_placeables.items():
                _validate_placeable(str(pid), raw_item, errors)
            if not errors:
                inc_placeables = {
                    str(pid): _normalize_placeable(str(pid), item)
                    for pid, item in raw_placeables.items()
                    if isinstance(item, dict)
                }

    if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_INVENTORY):
        raw_flowers = payload.get("flowers")
        if not isinstance(raw_flowers, dict):
            errors.append(make_error("invalid_type", "payload.flowers", "Expected flowers object"))
        else:
            for fid, raw_flower in raw_flowers.items():
                _validate_flower(str(fid), raw_flower, errors)
            if not errors:
                inc_flowers = {
                    str(fid): _normalize_flower(str(fid), flower)
                    for fid, flower in raw_flowers.items()
                    if isinstance(flower, dict)
                }

    return inc_floors, inc_placeables, inc_flowers
