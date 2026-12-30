"""Backup export envelope builder and schema-validated import engine.

Pure helpers (no blocking I/O on the event loop). Callers pass
`photo_exists` and `blueprint_exists` predicates precomputed in an executor
thread (or in-memory during tests).
"""

from __future__ import annotations

import json
import math
import re
from collections.abc import Callable
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any

from .const import (
    BACKUP_CONFLICT_KEEP,
    BACKUP_CONFLICT_OVERWRITE,
    BACKUP_CONFLICT_STRATEGIES,
    BACKUP_FORMAT,
    BACKUP_IMPORT_MODE_MERGE,
    BACKUP_IMPORT_MODE_REPLACE,
    BACKUP_IMPORT_MODES,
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
from .status import find_room_for_point, find_zone_for_point, format_iso_utc
from .storage import (
    _normalize_floor,
    _normalize_flower,
    _normalize_placeable,
    normalize_data,
    normalize_hex_color,
)

_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

PhotoExistsFn = Callable[[str, str, str | None], bool]
BlueprintExistsFn = Callable[[str, str], bool]


def _make_error(code: str, path: str, message: str) -> dict[str, str]:
    return {"code": code, "path": path, "message": message}


def _make_warning(code: str, message: str, count: int) -> dict[str, Any]:
    return {"code": code, "message": message, "count": count}


def _is_valid_id(value: Any) -> bool:
    return isinstance(value, str) and bool(_SAFE_ID_RE.fullmatch(value))


def _is_finite_number(value: Any) -> bool:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return math.isfinite(float(value))


def _check_optional_hex(
    value: Any,
    path: str,
    errors: list[dict[str, str]],
) -> None:
    if value is None or value == "":
        return
    if normalize_hex_color(value) is None:
        errors.append(_make_error("invalid_color", path, "Expected hex color #RGB or #RRGGBB"))


def _check_enum(
    value: Any,
    allowed: tuple[str, ...],
    path: str,
    errors: list[dict[str, str]],
) -> None:
    if value is None:
        return
    if not isinstance(value, str) or value not in allowed:
        errors.append(
            _make_error(
                "invalid_enum",
                path,
                f"Expected one of: {', '.join(allowed)}",
            )
        )


def build_backup_envelope(
    data: dict[str, Any],
    *,
    backup_kind: str = BACKUP_KIND_FULL,
    floor_id: str | None = None,
    app_version: str = "0.0.0",
) -> dict[str, Any]:
    """Build a canonical JSON-serializable backup envelope."""
    if backup_kind not in BACKUP_KINDS:
        raise ValueError(f"Unsupported backup_kind: {backup_kind}")

    floors: list[dict[str, Any]] = deepcopy(data.get("floors", []))
    placeables: dict[str, Any] = deepcopy(data.get("placeables", {}))
    flowers: dict[str, Any] = deepcopy(data.get("flowers", {}))

    if backup_kind == BACKUP_KIND_FULL:
        payload: dict[str, Any] = {
            "floors": floors,
            "placeables": placeables,
            "flowers": flowers,
        }
    elif backup_kind == BACKUP_KIND_FLOORPLAN:
        if floor_id is not None:
            matched = [f for f in floors if f.get("id") == floor_id]
            if not matched:
                raise KeyError(f"Unknown floor_id: {floor_id}")
            floors = matched
            placeables = {pid: p for pid, p in placeables.items() if p.get("floor_id") == floor_id}
        payload = {
            "floors": floors,
            "placeables": placeables,
        }
    else:
        payload = {"flowers": flowers}

    return {
        "format": BACKUP_FORMAT,
        "backup_kind": backup_kind,
        "schema_version": SCHEMA_VERSION,
        "app_version": app_version,
        "exported_at": format_iso_utc(datetime.now(UTC)),
        "payload": payload,
    }


def _validate_wall_openings(
    openings: Any,
    path: str,
    errors: list[dict[str, str]],
) -> None:
    if openings is None:
        return
    if not isinstance(openings, list):
        errors.append(_make_error("invalid_type", path, "Expected list of openings"))
        return
    for idx, opening in enumerate(openings):
        op_path = f"{path}[{idx}]"
        if not isinstance(opening, dict):
            errors.append(_make_error("invalid_type", op_path, "Expected object"))
            continue
        if not _is_valid_id(opening.get("id")):
            errors.append(_make_error("invalid_id", f"{op_path}.id", "Invalid opening id"))
        _check_enum(opening.get("kind"), WALL_OPENING_KINDS, f"{op_path}.kind", errors)
        _check_enum(
            opening.get("swing_side"), WALL_OPENING_SWING_SIDES, f"{op_path}.swing_side", errors
        )
        _check_enum(opening.get("hinge"), WALL_OPENING_HINGES, f"{op_path}.hinge", errors)
        for num_key in ("offset_m", "width_m", "height_m", "sill_height_m"):
            raw = opening.get(num_key)
            if raw is not None and not _is_finite_number(raw):
                errors.append(
                    _make_error("invalid_number", f"{op_path}.{num_key}", "Expected finite number")
                )


def _validate_vertices(
    vertices: Any,
    path: str,
    errors: list[dict[str, str]],
) -> set[str]:
    if not isinstance(vertices, dict):
        errors.append(_make_error("invalid_type", path, "Expected object mapping vertex IDs"))
        return set()
    valid_ids: set[str] = set()
    for vid, vtx in vertices.items():
        v_path = f"{path}.{vid}"
        if not _is_valid_id(vid):
            errors.append(_make_error("invalid_id", v_path, "Invalid vertex id"))
            continue
        if not isinstance(vtx, dict):
            errors.append(_make_error("invalid_type", v_path, "Expected vertex object"))
            continue
        if not _is_finite_number(vtx.get("x")) or not _is_finite_number(vtx.get("y")):
            errors.append(
                _make_error("invalid_number", v_path, "Vertex x and y must be finite numbers")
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
        errors.append(_make_error("invalid_type", path, "Expected object mapping wall IDs"))
        return
    for wid, wall in walls.items():
        w_path = f"{path}.{wid}"
        if not _is_valid_id(wid):
            errors.append(_make_error("invalid_id", w_path, "Invalid wall id"))
            continue
        if not isinstance(wall, dict):
            errors.append(_make_error("invalid_type", w_path, "Expected wall object"))
            continue
        start_id = wall.get("start_vertex_id")
        end_id = wall.get("end_vertex_id")
        if start_id not in vertex_ids or end_id not in vertex_ids:
            errors.append(
                _make_error(
                    "invalid_reference",
                    w_path,
                    "Wall references unknown start or end vertex",
                )
            )
        if wall.get("thickness_m") is not None and not _is_finite_number(wall.get("thickness_m")):
            errors.append(
                _make_error("invalid_number", f"{w_path}.thickness_m", "Expected finite number")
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
        errors.append(_make_error("invalid_type", f"{path}.rooms", "Expected object"))
    else:
        for rid, room in rooms.items():
            r_path = f"{path}.rooms.{rid}"
            if not _is_valid_id(rid) or not isinstance(room, dict):
                errors.append(_make_error("invalid_room", r_path, "Invalid room entry"))
                continue
            _check_optional_hex(room.get("floor_color"), f"{r_path}.floor_color", errors)

    zones = floor.get("zones", {})
    if not isinstance(zones, dict):
        errors.append(_make_error("invalid_type", f"{path}.zones", "Expected object"))
    else:
        for zid, zone in zones.items():
            z_path = f"{path}.zones.{zid}"
            if not _is_valid_id(zid) or not isinstance(zone, dict):
                errors.append(_make_error("invalid_zone", z_path, "Invalid zone entry"))
                continue
            _check_optional_hex(zone.get("floor_color"), f"{z_path}.floor_color", errors)
            points = zone.get("points", [])
            if not isinstance(points, list):
                errors.append(_make_error("invalid_type", f"{z_path}.points", "Expected list"))
                continue
            for idx, pt in enumerate(points):
                if (
                    not isinstance(pt, dict)
                    or not _is_finite_number(pt.get("x"))
                    or not _is_finite_number(pt.get("y"))
                ):
                    errors.append(
                        _make_error(
                            "invalid_number",
                            f"{z_path}.points[{idx}]",
                            "Zone point x and y must be finite numbers",
                        )
                    )


def _validate_floor(
    floor: Any,
    idx: int,
    errors: list[dict[str, str]],
) -> None:
    path = f"payload.floors[{idx}]"
    if not isinstance(floor, dict):
        errors.append(_make_error("invalid_type", path, "Expected floor object"))
        return
    if not _is_valid_id(floor.get("id")):
        errors.append(_make_error("invalid_id", f"{path}.id", "Invalid floor id"))
    errors.extend(
        _make_error("invalid_number", f"{path}.{num_key}", "Expected finite number")
        for num_key in ("wall_height_m", "wall_thickness_m", "north_angle_deg")
        if floor.get(num_key) is not None and not _is_finite_number(floor.get(num_key))
    )
    bp = floor.get("blueprint")
    if bp is not None:
        if not isinstance(bp, dict) or not _is_valid_id(bp.get("id")):
            errors.append(
                _make_error("invalid_blueprint", f"{path}.blueprint", "Invalid blueprint object")
            )
        else:
            rot = bp.get("rotation_deg", 0)
            if (
                isinstance(rot, bool)
                or not isinstance(rot, int)
                or rot not in BLUEPRINT_VALID_ROTATIONS
            ):
                errors.append(
                    _make_error(
                        "invalid_enum",
                        f"{path}.blueprint.rotation_deg",
                        "Expected 0, 90, 180, or 270",
                    )
                )

    vertex_ids = _validate_vertices(floor.get("vertices", {}), f"{path}.vertices", errors)
    _validate_walls(floor.get("walls", {}), vertex_ids, f"{path}.walls", errors)
    _validate_rooms_and_zones(floor, path, errors)


def _validate_placeable(
    pid: str,
    item: Any,
    errors: list[dict[str, str]],
) -> None:
    path = f"payload.placeables.{pid}"
    if not _is_valid_id(pid):
        errors.append(_make_error("invalid_id", path, "Invalid placeable id"))
        return
    if not isinstance(item, dict):
        errors.append(_make_error("invalid_type", path, "Expected placeable object"))
        return
    if item.get("id") is not None and not _is_valid_id(item.get("id")):
        errors.append(_make_error("invalid_id", f"{path}.id", "Invalid placeable id"))
    _check_enum(item.get("kind"), PLACEABLE_KINDS, f"{path}.kind", errors)
    _check_optional_hex(item.get("color"), f"{path}.color", errors)
    for num_key in ("x", "y", "z", "rotation_rad", "width_m", "depth_m", "height_m"):
        raw = item.get(num_key)
        if raw is not None and not _is_finite_number(raw):
            errors.append(
                _make_error("invalid_number", f"{path}.{num_key}", "Expected finite number")
            )


def _validate_flower(
    fid: str,
    flower: Any,
    errors: list[dict[str, str]],
) -> None:
    path = f"payload.flowers.{fid}"
    if not _is_valid_id(fid):
        errors.append(_make_error("invalid_id", path, "Invalid flower id"))
        return
    if not isinstance(flower, dict):
        errors.append(_make_error("invalid_type", path, "Expected flower object"))
        return
    if flower.get("id") is not None and not _is_valid_id(flower.get("id")):
        errors.append(_make_error("invalid_id", f"{path}.id", "Invalid flower id"))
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
    ):
        raw = flower.get(num_key)
        if raw is not None and not _is_finite_number(raw):
            errors.append(
                _make_error("invalid_number", f"{path}.{num_key}", "Expected finite number")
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
    if isinstance(care_history, list):
        for idx, event in enumerate(care_history):
            if not isinstance(event, dict):
                errors.append(
                    _make_error("invalid_type", f"{path}.care_history[{idx}]", "Expected object")
                )
                continue
            _check_enum(
                event.get("event_type"),
                CARE_EVENT_TYPES,
                f"{path}.care_history[{idx}].event_type",
                errors,
            )


def _compute_counts(
    floors: list[dict[str, Any]],
    placeables: dict[str, Any],
    flowers: dict[str, Any],
) -> dict[str, int]:
    rooms = 0
    zones = 0
    walls = 0
    openings = 0
    for floor in floors:
        rooms += len(floor.get("rooms", {}))
        zones += len(floor.get("zones", {}))
        floor_walls = floor.get("walls", {})
        walls += len(floor_walls)
        for wall in floor_walls.values():
            if isinstance(wall, dict):
                openings += len(wall.get("openings", []))
    return {
        "floors": len(floors),
        "rooms": rooms,
        "zones": zones,
        "walls": walls,
        "openings": openings,
        "placeables": len(placeables),
        "flowers": len(flowers),
    }


def _relink_flowers_to_floors(
    flowers: dict[str, Any],
    floors: list[dict[str, Any]],
) -> int:
    floor_map = {f["id"]: f for f in floors}
    orphaned = 0
    for flower in flowers.values():
        floor = floor_map.get(flower.get("floor_id"))
        if floor is None:
            flower["room_id"] = None
            flower["zone_id"] = None
            orphaned += 1
            continue
        x = float(flower.get("x", 0.0))
        y = float(flower.get("y", 0.0))
        flower["room_id"] = find_room_for_point(x, y, floor)
        flower["zone_id"] = find_zone_for_point(x, y, floor)
    return orphaned


def _strip_missing_floor_blueprint(
    floor: dict[str, Any],
    blueprint_exists: BlueprintExistsFn,
) -> int:
    bp = floor.get("blueprint")
    if not isinstance(bp, dict):
        return 0
    filename = bp.get("filename")
    if not isinstance(filename, str) or not blueprint_exists(str(floor["id"]), filename):
        floor.pop("blueprint", None)
        return 1
    return 0


def _strip_missing_flower_photos(
    flower: dict[str, Any],
    photo_exists: PhotoExistsFn,
) -> int:
    photos = flower.get("photos")
    if not isinstance(photos, list) or not photos:
        return 0
    kept: list[dict[str, Any]] = []
    stripped = 0
    fid = str(flower["id"])
    for photo in photos:
        if not isinstance(photo, dict):
            stripped += 1
            continue
        filename = photo.get("filename")
        thumb_filename = photo.get("thumb_filename")
        thumb_str = str(thumb_filename) if isinstance(thumb_filename, str) else None
        if isinstance(filename, str) and photo_exists(fid, filename, thumb_str):
            kept.append(photo)
        else:
            stripped += 1
    flower["photos"] = kept
    return stripped


def _merge_collection(
    current: dict[str, Any],
    incoming: dict[str, Any],
    conflict_strategy: str,
) -> tuple[dict[str, Any], int]:
    merged = deepcopy(current)
    conflicts = 0
    for key, val in incoming.items():
        if key in merged:
            conflicts += 1
            if conflict_strategy == BACKUP_CONFLICT_OVERWRITE:
                merged[key] = deepcopy(val)
        else:
            merged[key] = deepcopy(val)
    return merged, conflicts


def _merge_floors(
    current: list[dict[str, Any]],
    incoming: list[dict[str, Any]],
    conflict_strategy: str,
) -> tuple[list[dict[str, Any]], int, set[str]]:
    by_id: dict[str, dict[str, Any]] = {f["id"]: deepcopy(f) for f in current}
    conflicts = 0
    written_ids: set[str] = set()
    for floor in incoming:
        fid = floor["id"]
        if fid in by_id:
            conflicts += 1
            if conflict_strategy == BACKUP_CONFLICT_OVERWRITE:
                by_id[fid] = deepcopy(floor)
                written_ids.add(fid)
        else:
            by_id[fid] = deepcopy(floor)
            written_ids.add(fid)
    merged = list(by_id.values())
    merged.sort(key=lambda f: f.get("order", 0))
    return merged, conflicts, written_ids


def _validate_envelope(
    raw_backup: Any,
    errors: list[dict[str, str]],
) -> tuple[str | None, Any, str | None, str | None, dict[str, Any] | None]:
    if not isinstance(raw_backup, dict):
        errors.append(_make_error("invalid_envelope", "$", "Backup must be a JSON object"))
        return None, None, None, None, None

    try:
        size_bytes = len(json.dumps(raw_backup, ensure_ascii=False).encode("utf-8"))
    except (TypeError, ValueError):
        errors.append(_make_error("invalid_json", "$", "Backup is not valid JSON"))
        return None, None, None, None, None

    if size_bytes > BACKUP_MAX_IMPORT_BYTES:
        errors.append(
            _make_error(
                "payload_too_large",
                "$",
                f"Backup exceeds {BACKUP_MAX_IMPORT_BYTES // (1024 * 1024)} MB limit",
            )
        )
        return None, None, None, None, None

    if raw_backup.get("format") != BACKUP_FORMAT:
        errors.append(_make_error("invalid_format", "format", f"Expected format '{BACKUP_FORMAT}'"))

    backup_kind = raw_backup.get("backup_kind")
    if not isinstance(backup_kind, str) or backup_kind not in BACKUP_KINDS:
        errors.append(
            _make_error(
                "invalid_backup_kind",
                "backup_kind",
                f"Expected one of: {', '.join(BACKUP_KINDS)}",
            )
        )
        backup_kind = None

    schema_version = raw_backup.get("schema_version")
    if isinstance(schema_version, bool) or schema_version != SCHEMA_VERSION:
        errors.append(
            _make_error(
                "unsupported_schema_version",
                "schema_version",
                f"Expected schema_version {SCHEMA_VERSION}",
            )
        )

    payload = raw_backup.get("payload")
    if not isinstance(payload, dict):
        errors.append(_make_error("invalid_type", "payload", "Expected payload object"))
        payload = None

    exported_at = (
        raw_backup.get("exported_at") if isinstance(raw_backup.get("exported_at"), str) else None
    )
    app_version = (
        raw_backup.get("app_version") if isinstance(raw_backup.get("app_version"), str) else None
    )
    return backup_kind, schema_version, exported_at, app_version, payload


def _parse_payload_sections(
    backup_kind: str,
    payload: dict[str, Any],
    mode: str,
    errors: list[dict[str, str]],
) -> tuple[list[dict[str, Any]], dict[str, Any], dict[str, Any]]:
    inc_floors: list[dict[str, Any]] = []
    inc_placeables: dict[str, Any] = {}
    inc_flowers: dict[str, Any] = {}

    if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_FLOORPLAN):
        raw_floors = payload.get("floors")
        if not isinstance(raw_floors, list):
            errors.append(_make_error("invalid_type", "payload.floors", "Expected list of floors"))
        elif mode == BACKUP_IMPORT_MODE_REPLACE and len(raw_floors) == 0:
            errors.append(
                _make_error(
                    "empty_floors",
                    "payload.floors",
                    "Replace mode requires at least one floor",
                )
            )
        else:
            for idx, raw_floor in enumerate(raw_floors):
                _validate_floor(raw_floor, idx, errors)
            if not errors:
                inc_floors = [
                    _normalize_floor(f, idx)
                    for idx, f in enumerate(raw_floors)
                    if isinstance(f, dict)
                ]

        raw_placeables = payload.get("placeables", {})
        if not isinstance(raw_placeables, dict):
            errors.append(
                _make_error("invalid_type", "payload.placeables", "Expected placeables object")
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
            errors.append(_make_error("invalid_type", "payload.flowers", "Expected flowers object"))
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


def validate_and_prepare_import(
    current_data: dict[str, Any],
    raw_backup: Any,
    *,
    mode: str = BACKUP_IMPORT_MODE_MERGE,
    conflict_strategy: str = BACKUP_CONFLICT_KEEP,
    photo_exists: PhotoExistsFn,
    blueprint_exists: BlueprintExistsFn,
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """Validate an import envelope and compute preview stats + next persisted state.

    Returns (result_dict, next_data_or_none).
    """
    if mode not in BACKUP_IMPORT_MODES:
        raise ValueError(f"Unsupported import mode: {mode}")
    if conflict_strategy not in BACKUP_CONFLICT_STRATEGIES:
        raise ValueError(f"Unsupported conflict_strategy: {conflict_strategy}")

    errors: list[dict[str, str]] = []
    warnings: list[dict[str, Any]] = []
    counts = _compute_counts([], {}, {})
    conflicts = {"floors": 0, "placeables": 0, "flowers": 0}

    backup_kind, schema_version, exported_at, app_version, payload = _validate_envelope(
        raw_backup, errors
    )
    if errors or backup_kind is None or payload is None:
        return (
            {
                "valid": False,
                "backup_kind": backup_kind,
                "schema_version": schema_version,
                "exported_at": exported_at,
                "app_version": app_version,
                "mode": mode,
                "conflict_strategy": conflict_strategy,
                "counts": counts,
                "conflicts": conflicts,
                "warnings": warnings,
                "errors": errors,
                "missing_photos_stripped": 0,
                "missing_blueprints_stripped": 0,
            },
            None,
        )

    inc_floors, inc_placeables, inc_flowers = _parse_payload_sections(
        backup_kind, payload, mode, errors
    )
    if errors:
        return (
            {
                "valid": False,
                "backup_kind": backup_kind,
                "schema_version": schema_version,
                "exported_at": exported_at,
                "app_version": app_version,
                "mode": mode,
                "conflict_strategy": conflict_strategy,
                "counts": counts,
                "conflicts": conflicts,
                "warnings": warnings,
                "errors": errors,
                "missing_photos_stripped": 0,
                "missing_blueprints_stripped": 0,
            },
            None,
        )

    counts = _compute_counts(inc_floors, inc_placeables, inc_flowers)

    cur_floors = deepcopy(current_data.get("floors", []))
    cur_placeables = deepcopy(current_data.get("placeables", {}))
    cur_flowers = deepcopy(current_data.get("flowers", {}))

    missing_blueprints = 0
    missing_photos = 0

    if mode == BACKUP_IMPORT_MODE_REPLACE:
        if backup_kind == BACKUP_KIND_FULL:
            next_floors, next_placeables, next_flowers = inc_floors, inc_placeables, inc_flowers
            written_floor_ids = {f["id"] for f in next_floors}
            written_flower_ids = set(next_flowers.keys())
        elif backup_kind == BACKUP_KIND_FLOORPLAN:
            next_floors, next_placeables, next_flowers = inc_floors, inc_placeables, cur_flowers
            written_floor_ids = {f["id"] for f in next_floors}
            written_flower_ids = set()
        else:
            next_floors, next_placeables, next_flowers = cur_floors, cur_placeables, inc_flowers
            written_floor_ids = set()
            written_flower_ids = set(next_flowers.keys())
    else:
        written_floor_ids = set()
        written_flower_ids = set()
        if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_FLOORPLAN):
            next_floors, floor_conflicts, written_floor_ids = _merge_floors(
                cur_floors, inc_floors, conflict_strategy
            )
            next_placeables, place_conflicts = _merge_collection(
                cur_placeables, inc_placeables, conflict_strategy
            )
            conflicts["floors"] = floor_conflicts
            conflicts["placeables"] = place_conflicts
        else:
            next_floors, next_placeables = cur_floors, cur_placeables

        if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_INVENTORY):
            next_flowers, flower_conflicts = _merge_collection(
                cur_flowers, inc_flowers, conflict_strategy
            )
            conflicts["flowers"] = flower_conflicts
            written_flower_ids = {
                fid
                for fid in inc_flowers
                if fid not in cur_flowers or conflict_strategy == BACKUP_CONFLICT_OVERWRITE
            }
        else:
            next_flowers = cur_flowers

    for floor in next_floors:
        if floor["id"] in written_floor_ids:
            missing_blueprints += _strip_missing_floor_blueprint(floor, blueprint_exists)

    for fid, flower in next_flowers.items():
        if fid in written_flower_ids:
            missing_photos += _strip_missing_flower_photos(flower, photo_exists)

    orphaned_floors = _relink_flowers_to_floors(next_flowers, next_floors)

    if missing_blueprints > 0:
        warnings.append(
            _make_warning(
                "missing_blueprints_stripped",
                f"{missing_blueprints} blueprint reference(s) not found on disk and will be unlinked",
                missing_blueprints,
            )
        )
    if missing_photos > 0:
        warnings.append(
            _make_warning(
                "missing_photos_stripped",
                f"{missing_photos} photo reference(s) not found on disk and will be unlinked",
                missing_photos,
            )
        )
    if orphaned_floors > 0:
        warnings.append(
            _make_warning(
                "orphaned_flower_floors",
                f"{orphaned_floors} plant(s) reference a floor missing from the floorplan",
                orphaned_floors,
            )
        )

    normalized_next, _ = normalize_data(
        {
            "schema_version": SCHEMA_VERSION,
            "floors": next_floors,
            "placeables": next_placeables,
            "flowers": next_flowers,
        }
    )

    return (
        {
            "valid": True,
            "backup_kind": backup_kind,
            "schema_version": schema_version,
            "exported_at": exported_at,
            "app_version": app_version,
            "mode": mode,
            "conflict_strategy": conflict_strategy,
            "counts": counts,
            "conflicts": conflicts,
            "warnings": warnings,
            "errors": [],
            "missing_photos_stripped": missing_photos,
            "missing_blueprints_stripped": missing_blueprints,
        },
        normalized_next,
    )
