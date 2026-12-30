"""Backup export envelope builder and schema-validated import engine.

Pure helpers (no blocking I/O on the event loop). Callers pass
`photo_exists` and `blueprint_exists` predicates precomputed in an executor
thread (or in-memory during tests).
"""

from __future__ import annotations

from collections.abc import Callable
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any

from .backup_validation import parse_payload_sections, validate_envelope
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
    SCHEMA_VERSION,
)
from .status import find_room_for_point, find_zone_for_point, format_iso_utc
from .storage import normalize_data

PhotoExistsFn = Callable[[str, str, str | None], bool]
BlueprintExistsFn = Callable[[str, str], bool]


def _make_warning(code: str, message: str, count: int) -> dict[str, Any]:
    return {"code": code, "message": message, "count": count}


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
        payload = {"floors": floors, "placeables": placeables}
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


def _invalid_result(
    mode: str,
    conflict_strategy: str,
    backup_kind: str | None,
    schema_version: Any,
    exported_at: str | None,
    app_version: str | None,
    errors: list[dict[str, str]],
) -> tuple[dict[str, Any], None]:
    return (
        {
            "valid": False,
            "backup_kind": backup_kind,
            "schema_version": schema_version,
            "exported_at": exported_at,
            "app_version": app_version,
            "mode": mode,
            "conflict_strategy": conflict_strategy,
            "counts": _compute_counts([], {}, {}),
            "conflicts": {"floors": 0, "placeables": 0, "flowers": 0},
            "warnings": [],
            "errors": errors,
            "missing_photos_stripped": 0,
            "missing_blueprints_stripped": 0,
        },
        None,
    )


def validate_and_prepare_import(
    current_data: dict[str, Any],
    raw_backup: Any,
    *,
    mode: str = BACKUP_IMPORT_MODE_MERGE,
    conflict_strategy: str = BACKUP_CONFLICT_KEEP,
    photo_exists: PhotoExistsFn,
    blueprint_exists: BlueprintExistsFn,
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """Validate an import envelope and compute preview stats + next persisted state."""
    if mode not in BACKUP_IMPORT_MODES:
        raise ValueError(f"Unsupported import mode: {mode}")
    if conflict_strategy not in BACKUP_CONFLICT_STRATEGIES:
        raise ValueError(f"Unsupported conflict_strategy: {conflict_strategy}")

    errors: list[dict[str, str]] = []
    backup_kind, schema_version, exported_at, app_version, payload = validate_envelope(
        raw_backup, errors
    )
    if errors or backup_kind is None or payload is None:
        return _invalid_result(
            mode, conflict_strategy, backup_kind, schema_version, exported_at, app_version, errors
        )

    inc_floors, inc_placeables, inc_flowers = parse_payload_sections(
        backup_kind, payload, mode, errors
    )
    if errors:
        return _invalid_result(
            mode, conflict_strategy, backup_kind, schema_version, exported_at, app_version, errors
        )

    counts = _compute_counts(inc_floors, inc_placeables, inc_flowers)
    conflicts = {"floors": 0, "placeables": 0, "flowers": 0}
    cur_floors = deepcopy(current_data.get("floors", []))
    cur_placeables = deepcopy(current_data.get("placeables", {}))
    cur_flowers = deepcopy(current_data.get("flowers", {}))
    written_floor_ids: set[str] = set()
    written_flower_ids: set[str] = set()

    if mode == BACKUP_IMPORT_MODE_REPLACE:
        if backup_kind == BACKUP_KIND_FULL:
            next_floors, next_placeables, next_flowers = inc_floors, inc_placeables, inc_flowers
            written_floor_ids = {f["id"] for f in next_floors}
            written_flower_ids = set(next_flowers.keys())
        elif backup_kind == BACKUP_KIND_FLOORPLAN:
            next_floors, next_placeables, next_flowers = inc_floors, inc_placeables, cur_flowers
            written_floor_ids = {f["id"] for f in next_floors}
        else:
            next_floors, next_placeables, next_flowers = cur_floors, cur_placeables, inc_flowers
            written_flower_ids = set(next_flowers.keys())
    else:
        if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_FLOORPLAN):
            next_floors, conflicts["floors"], written_floor_ids = _merge_floors(
                cur_floors, inc_floors, conflict_strategy
            )
            next_placeables, conflicts["placeables"] = _merge_collection(
                cur_placeables, inc_placeables, conflict_strategy
            )
        else:
            next_floors, next_placeables = cur_floors, cur_placeables

        if backup_kind in (BACKUP_KIND_FULL, BACKUP_KIND_INVENTORY):
            next_flowers, conflicts["flowers"] = _merge_collection(
                cur_flowers, inc_flowers, conflict_strategy
            )
            written_flower_ids = {
                fid
                for fid in inc_flowers
                if fid not in cur_flowers or conflict_strategy == BACKUP_CONFLICT_OVERWRITE
            }
        else:
            next_flowers = cur_flowers

    missing_blueprints = sum(
        _strip_missing_floor_blueprint(floor, blueprint_exists)
        for floor in next_floors
        if floor["id"] in written_floor_ids
    )
    missing_photos = sum(
        _strip_missing_flower_photos(flower, photo_exists)
        for fid, flower in next_flowers.items()
        if fid in written_flower_ids
    )
    orphaned_floors = _relink_flowers_to_floors(next_flowers, next_floors)

    warnings: list[dict[str, Any]] = []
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
