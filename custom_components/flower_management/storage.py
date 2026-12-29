"""Persistent storage layer for Flower Management (schema_version: 1)."""

from __future__ import annotations

import math
import re
from copy import deepcopy
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import (
    BLUEPRINT_DEFAULT_OPACITY,
    BLUEPRINT_DEFAULT_SPAN_M,
    BLUEPRINT_MAX_METERS_PER_PX,
    BLUEPRINT_MAX_OFFSET_M,
    BLUEPRINT_MAX_OPACITY,
    BLUEPRINT_MIN_METERS_PER_PX,
    BLUEPRINT_MIN_OFFSET_M,
    BLUEPRINT_MIN_OPACITY,
    BLUEPRINT_VALID_ROTATIONS,
    CARE_HUMIDITY_MAX_PCT,
    CARE_HUMIDITY_MIN_PCT,
    CARE_TEMP_MAX_LOWER_C,
    CARE_TEMP_MAX_UPPER_C,
    CARE_TEMP_MIN_LOWER_C,
    CARE_TEMP_MIN_UPPER_C,
    COORD_PRECISION,
    DEFAULT_DUE_SOON_HOURS,
    DEFAULT_FLOOR_ID,
    DEFAULT_FLOOR_NAME,
    DEFAULT_FLOWER_DIAMETER_M,
    DEFAULT_FLOWER_Z_M,
    DEFAULT_NORTH_ANGLE_DEG,
    DEFAULT_PLACEABLE_DEPTH_M,
    DEFAULT_PLACEABLE_HEIGHT_M,
    DEFAULT_PLACEABLE_WIDTH_M,
    DEFAULT_WALL_HEIGHT_M,
    DEFAULT_WALL_THICKNESS_M,
    MAX_FLOWER_HEIGHT_M,
    MAX_MILESTONE_LABEL_LENGTH,
    MAX_NFC_TAG_ID_LENGTH,
    MIN_FLOWER_HEIGHT_M,
    PLACEABLE_KINDS,
    PLANT_ARCHETYPES,
    PLANT_LIGHT_LEVELS,
    POT_STYLES,
    SCHEMA_VERSION,
    STORAGE_KEY,
    STORAGE_VERSION,
    WALL_OPENING_HINGES,
    WALL_OPENING_KINDS,
    WALL_OPENING_SWING_SIDES,
    WATERING_EVENT_SOURCE_MANUAL,
    WATERING_EVENT_SOURCES,
)
from .status import format_iso_utc, parse_iso_datetime

_HEX_COLOR_RE = re.compile(r"^#(?:([0-9a-fA-F]{3})|([0-9a-fA-F]{6}))$")


def round_m(value: float | int) -> float:
    """Round a meter measurement to millimeter precision (0.001 m)."""
    return round(float(value), COORD_PRECISION)


def normalize_north_angle_deg(value: Any) -> float:
    """Normalize a North orientation angle in degrees to [0.0, 360.0)."""
    if isinstance(value, bool) or value is None:
        return DEFAULT_NORTH_ANGLE_DEG
    try:
        angle = float(value)
    except (TypeError, ValueError):
        return DEFAULT_NORTH_ANGLE_DEG
    if not math.isfinite(angle):
        return DEFAULT_NORTH_ANGLE_DEG
    normalized = round(angle % 360.0, 1) % 360.0
    return 0.0 if normalized == 0.0 else normalized


def normalize_hex_color(value: Any) -> str | None:
    """Validate and normalize a CSS hex color (#RGB or #RRGGBB) to lowercase #rrggbb.

    Returns None for missing, empty, or invalid values.
    """
    if not isinstance(value, str):
        return None
    stripped = value.strip()
    match = _HEX_COLOR_RE.match(stripped)
    if not match:
        return None
    short_hex, full_hex = match.groups()
    if short_hex is not None:
        return "#" + "".join(ch * 2 for ch in short_hex.lower())
    return f"#{full_hex.lower()}"


def _normalize_optional_entity_id(value: Any) -> str | None:
    """Return a stripped entity_id string, or None when absent/empty."""
    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped if stripped else None


_VALID_LIGHT_LEVELS = frozenset(PLANT_LIGHT_LEVELS)


def _clamp_optional_float(value: Any, low: float, high: float, digits: int = 1) -> float | None:
    """Return a finite float clamped to [low, high], or None when absent/invalid."""
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num):
        return None
    clamped = max(low, min(high, num))
    return round(clamped, digits) if digits > 0 else float(round(clamped))


def normalize_care_info(value: Any) -> dict[str, Any] | None:
    """Normalize optional PlantCareInfo including structured light/climate needs."""
    if not isinstance(value, dict):
        return None
    normalized = deepcopy(value)

    raw_light = normalized.get("light_level")
    if isinstance(raw_light, str):
        cleaned_light = raw_light.strip().lower().replace("-", "_").replace(" ", "_")
        if cleaned_light in _VALID_LIGHT_LEVELS:
            normalized["light_level"] = cleaned_light
        else:
            normalized.pop("light_level", None)
    else:
        normalized.pop("light_level", None)

    temp_min = _clamp_optional_float(
        normalized.get("temp_min_c"), CARE_TEMP_MIN_LOWER_C, CARE_TEMP_MIN_UPPER_C, digits=1
    )
    temp_max = _clamp_optional_float(
        normalized.get("temp_max_c"), CARE_TEMP_MAX_LOWER_C, CARE_TEMP_MAX_UPPER_C, digits=1
    )
    if temp_min is not None and temp_max is not None and temp_min > temp_max:
        temp_min, temp_max = temp_max, temp_min
    if temp_min is not None:
        normalized["temp_min_c"] = temp_min
    else:
        normalized.pop("temp_min_c", None)
    if temp_max is not None:
        normalized["temp_max_c"] = temp_max
    else:
        normalized.pop("temp_max_c", None)

    hum_min = _clamp_optional_float(
        normalized.get("humidity_min_pct"), CARE_HUMIDITY_MIN_PCT, CARE_HUMIDITY_MAX_PCT, digits=0
    )
    hum_max = _clamp_optional_float(
        normalized.get("humidity_max_pct"), CARE_HUMIDITY_MIN_PCT, CARE_HUMIDITY_MAX_PCT, digits=0
    )
    if hum_min is not None and hum_max is not None and hum_min > hum_max:
        hum_min, hum_max = hum_max, hum_min
    if hum_min is not None:
        normalized["humidity_min_pct"] = int(hum_min)
    else:
        normalized.pop("humidity_min_pct", None)
    if hum_max is not None:
        normalized["humidity_max_pct"] = int(hum_max)
    else:
        normalized.pop("humidity_max_pct", None)

    return normalized


def _normalize_sunlight_estimate(value: Any) -> dict[str, Any] | None:
    """Normalize optional per-season daily sunlight estimate (minutes in [0, 1440])."""
    if not isinstance(value, dict):
        return None
    result: dict[str, Any] = {}
    for key in ("spring_min", "summer_min", "autumn_min", "winter_min"):
        raw = value.get(key)
        if raw is None or isinstance(raw, bool):
            return None
        try:
            num = float(raw)
        except (TypeError, ValueError):
            return None
        if not math.isfinite(num):
            return None
        result[key] = max(0, min(1440, round(num)))
    for key in (
        "spring_indirect_min",
        "summer_indirect_min",
        "autumn_indirect_min",
        "winter_indirect_min",
    ):
        raw = value.get(key)
        if raw is None or isinstance(raw, bool):
            continue
        try:
            num = float(raw)
        except (TypeError, ValueError):
            continue
        if math.isfinite(num):
            result[key] = max(0, min(1440, round(num)))
    light_level = value.get("light_level")
    if isinstance(light_level, str) and light_level in _VALID_LIGHT_LEVELS:
        result["light_level"] = light_level
    computed_at = value.get("computed_at")
    result["computed_at"] = str(computed_at).strip()[:64] if computed_at else ""
    return result


def create_default_floor(
    floor_id: str = DEFAULT_FLOOR_ID,
    name: str = DEFAULT_FLOOR_NAME,
    order: int = 0,
    wall_height_m: float = DEFAULT_WALL_HEIGHT_M,
    wall_thickness_m: float = DEFAULT_WALL_THICKNESS_M,
    north_angle_deg: float = DEFAULT_NORTH_ANGLE_DEG,
) -> dict[str, Any]:
    """Create an empty floor structure with canonical meter defaults."""
    return {
        "id": floor_id,
        "name": name,
        "order": int(order),
        "wall_height_m": round_m(wall_height_m),
        "wall_thickness_m": round_m(wall_thickness_m),
        "north_angle_deg": normalize_north_angle_deg(north_angle_deg),
        "vertices": {},
        "walls": {},
        "rooms": {},
        "zones": {},
    }


def create_default_data() -> dict[str, Any]:
    """Create the initial schema_version: 1 payload with 1 seeded default floor."""
    return {
        "schema_version": SCHEMA_VERSION,
        "floors": [create_default_floor()],
        "flowers": {},
        "placeables": {},
    }


def _normalize_wall_opening(opening: dict[str, Any]) -> dict[str, Any] | None:
    """Normalize a wall opening record and round meter dimensions to 0.001 m."""
    opening_id = opening.get("id")
    kind = opening.get("kind")
    if not opening_id or kind not in WALL_OPENING_KINDS:
        return None
    width_m = round_m(opening.get("width_m", 0.0))
    if width_m <= 0.0:
        return None
    offset_m = round_m(max(0.0, float(opening.get("offset_m", 0.0))))
    normalized: dict[str, Any] = {
        "id": str(opening_id),
        "kind": str(kind),
        "offset_m": offset_m,
        "width_m": width_m,
    }
    if opening.get("height_m") is not None:
        normalized["height_m"] = round_m(max(0.0, float(opening["height_m"])))
    if opening.get("sill_height_m") is not None:
        normalized["sill_height_m"] = round_m(max(0.0, float(opening["sill_height_m"])))
    swing_side = opening.get("swing_side")
    if swing_side in WALL_OPENING_SWING_SIDES:
        normalized["swing_side"] = str(swing_side)
    hinge = opening.get("hinge")
    if hinge in WALL_OPENING_HINGES:
        normalized["hinge"] = str(hinge)
    contact_entity_id = _normalize_optional_entity_id(opening.get("contact_entity_id"))
    if contact_entity_id is not None and contact_entity_id.startswith("binary_sensor."):
        normalized["contact_entity_id"] = contact_entity_id
    return normalized


def _normalize_floor_blueprint(value: Any) -> dict[str, Any] | None:
    """Normalize an optional FloorBlueprint record."""
    if not isinstance(value, dict):
        return None
    raw_id = value.get("id")
    raw_filename = value.get("filename")
    if not isinstance(raw_id, str) or not raw_id.strip():
        return None
    if not isinstance(raw_filename, str) or not raw_filename.strip():
        return None

    raw_w = value.get("width_px")
    raw_h = value.get("height_px")
    if isinstance(raw_w, bool) or isinstance(raw_h, bool):
        return None
    try:
        width_px = int(raw_w)  # type: ignore[arg-type]
        height_px = int(raw_h)  # type: ignore[arg-type]
    except (TypeError, ValueError, OverflowError):
        return None
    if width_px < 1 or height_px < 1:
        return None

    default_mpp = round(
        max(
            BLUEPRINT_MIN_METERS_PER_PX,
            min(
                BLUEPRINT_MAX_METERS_PER_PX,
                BLUEPRINT_DEFAULT_SPAN_M / max(width_px, height_px),
            ),
        ),
        6,
    )
    mpp = _clamp_optional_float(
        value.get("meters_per_px"),
        BLUEPRINT_MIN_METERS_PER_PX,
        BLUEPRINT_MAX_METERS_PER_PX,
        digits=6,
    )
    if mpp is None:
        mpp = default_mpp

    offset_x = _clamp_optional_float(
        value.get("offset_x_m"),
        BLUEPRINT_MIN_OFFSET_M,
        BLUEPRINT_MAX_OFFSET_M,
        digits=COORD_PRECISION,
    )
    offset_y = _clamp_optional_float(
        value.get("offset_y_m"),
        BLUEPRINT_MIN_OFFSET_M,
        BLUEPRINT_MAX_OFFSET_M,
        digits=COORD_PRECISION,
    )

    raw_rot = value.get("rotation_deg", 0)
    if (
        not isinstance(raw_rot, bool)
        and isinstance(raw_rot, int)
        and raw_rot in BLUEPRINT_VALID_ROTATIONS
    ):
        rotation_deg = raw_rot
    else:
        rotation_deg = 0

    opacity = _clamp_optional_float(
        value.get("opacity"),
        BLUEPRINT_MIN_OPACITY,
        BLUEPRINT_MAX_OPACITY,
        digits=3,
    )
    if opacity is None:
        opacity = BLUEPRINT_DEFAULT_OPACITY

    raw_uploaded = value.get("uploaded_at")
    uploaded_at = str(raw_uploaded).strip()[:64] if raw_uploaded else ""

    return {
        "id": raw_id.strip(),
        "filename": raw_filename.strip(),
        "width_px": width_px,
        "height_px": height_px,
        "meters_per_px": mpp,
        "offset_x_m": round_m(offset_x) if offset_x is not None else 0.0,
        "offset_y_m": round_m(offset_y) if offset_y is not None else 0.0,
        "rotation_deg": rotation_deg,
        "opacity": opacity,
        "visible": bool(value.get("visible", True)),
        "locked": bool(value.get("locked", False)),
        "calibrated": bool(value.get("calibrated", False)),
        "uploaded_at": uploaded_at,
    }


def _normalize_floor(floor: dict[str, Any], index: int) -> dict[str, Any]:
    """Normalize a floor record and round all spatial measurements to 0.001 m."""
    vertices_out: dict[str, dict[str, Any]] = {}
    for vid, vertex in (floor.get("vertices") or {}).items():
        if not isinstance(vertex, dict):
            continue
        vertex_id = str(vertex.get("id") or vid)
        vertices_out[vertex_id] = {
            "id": vertex_id,
            "x": round_m(vertex.get("x", 0.0)),
            "y": round_m(vertex.get("y", 0.0)),
        }

    walls_out: dict[str, dict[str, Any]] = {}
    for wid, wall in (floor.get("walls") or {}).items():
        if not isinstance(wall, dict):
            continue
        wall_id = str(wall.get("id") or wid)
        normalized_wall: dict[str, Any] = {
            "id": wall_id,
            "start_vertex_id": str(wall["start_vertex_id"]),
            "end_vertex_id": str(wall["end_vertex_id"]),
        }
        if wall.get("thickness_m") is not None:
            normalized_wall["thickness_m"] = round_m(wall["thickness_m"])
        wall_color = normalize_hex_color(wall.get("color"))
        if wall_color is not None:
            normalized_wall["color"] = wall_color
        raw_openings = wall.get("openings")
        if isinstance(raw_openings, list):
            openings_out: list[dict[str, Any]] = []
            for raw_op in raw_openings:
                if not isinstance(raw_op, dict):
                    continue
                norm_op = _normalize_wall_opening(raw_op)
                if norm_op is not None:
                    openings_out.append(norm_op)
            if openings_out:
                normalized_wall["openings"] = openings_out
        walls_out[wall_id] = normalized_wall

    rooms_out: dict[str, dict[str, Any]] = {}
    for rid, room in (floor.get("rooms") or {}).items():
        if not isinstance(room, dict):
            continue
        room_id = str(room.get("id") or rid)
        normalized_room: dict[str, Any] = {
            "id": room_id,
            "name": str(room.get("name") or room_id),
            "vertex_ids": [str(v) for v in (room.get("vertex_ids") or [])],
            "wall_ids": [str(w) for w in (room.get("wall_ids") or [])],
        }
        room_floor_color = normalize_hex_color(room.get("floor_color"))
        if room_floor_color is not None:
            normalized_room["floor_color"] = room_floor_color
        room_temp_entity = _normalize_optional_entity_id(room.get("temperature_entity_id"))
        if room_temp_entity is not None:
            normalized_room["temperature_entity_id"] = room_temp_entity
        room_hum_entity = _normalize_optional_entity_id(room.get("humidity_entity_id"))
        if room_hum_entity is not None:
            normalized_room["humidity_entity_id"] = room_hum_entity
        rooms_out[room_id] = normalized_room

    zones_out: dict[str, dict[str, Any]] = {}
    for zid, zone in (floor.get("zones") or {}).items():
        if not isinstance(zone, dict):
            continue
        zone_id = str(zone.get("id") or zid)
        raw_points = zone.get("points") or []
        points_out: list[dict[str, float]] = []
        for pt in raw_points:
            if not isinstance(pt, dict):
                continue
            points_out.append(
                {
                    "x": round_m(pt.get("x", 0.0)),
                    "y": round_m(pt.get("y", 0.0)),
                }
            )
        if len(points_out) < 3:
            continue
        normalized_zone: dict[str, Any] = {
            "id": zone_id,
            "name": str(zone.get("name") or zone_id),
            "points": points_out,
        }
        zone_floor_color = normalize_hex_color(zone.get("floor_color"))
        if zone_floor_color is not None:
            normalized_zone["floor_color"] = zone_floor_color
        zone_temp_entity = _normalize_optional_entity_id(zone.get("temperature_entity_id"))
        if zone_temp_entity is not None:
            normalized_zone["temperature_entity_id"] = zone_temp_entity
        zone_hum_entity = _normalize_optional_entity_id(zone.get("humidity_entity_id"))
        if zone_hum_entity is not None:
            normalized_zone["humidity_entity_id"] = zone_hum_entity
        zones_out[zone_id] = normalized_zone

    normalized_floor: dict[str, Any] = {
        "id": str(floor.get("id") or f"floor_{index + 1}"),
        "name": str(floor.get("name") or f"Floor {index + 1}"),
        "order": int(floor.get("order", index)),
        "wall_height_m": round_m(floor.get("wall_height_m", DEFAULT_WALL_HEIGHT_M)),
        "wall_thickness_m": round_m(floor.get("wall_thickness_m", DEFAULT_WALL_THICKNESS_M)),
        "north_angle_deg": normalize_north_angle_deg(floor.get("north_angle_deg")),
        "vertices": vertices_out,
        "walls": walls_out,
        "rooms": rooms_out,
        "zones": zones_out,
    }
    normalized_blueprint = _normalize_floor_blueprint(floor.get("blueprint"))
    if normalized_blueprint is not None:
        normalized_floor["blueprint"] = normalized_blueprint
    return normalized_floor


def _normalize_watering_event(event: dict[str, Any]) -> dict[str, Any]:
    """Normalize a watering history event (backwards-compatible with legacy records)."""
    normalized = deepcopy(event)
    raw_source = normalized.get("source")
    if isinstance(raw_source, str) and raw_source in WATERING_EVENT_SOURCES:
        normalized["source"] = raw_source
    else:
        normalized["source"] = WATERING_EVENT_SOURCE_MANUAL
    return normalized


def _normalize_photo(photo: dict[str, Any]) -> dict[str, Any]:
    """Normalize a plant photo record (backwards-compatible with legacy records)."""
    normalized = deepcopy(photo)
    is_milestone = bool(normalized.get("is_milestone", False))
    normalized["is_milestone"] = is_milestone
    raw_label = normalized.get("milestone_label")
    if is_milestone and isinstance(raw_label, str):
        trimmed = raw_label.strip()[:MAX_MILESTONE_LABEL_LENGTH]
        if trimmed:
            normalized["milestone_label"] = trimmed
        else:
            normalized.pop("milestone_label", None)
    else:
        normalized.pop("milestone_label", None)
    return normalized


def _normalize_flower(flower_id: str, flower: dict[str, Any]) -> dict[str, Any]:
    """Normalize a flower record and round meter coordinates/diameter."""
    fid = str(flower.get("id") or flower_id)
    raw_z = flower.get("z")
    raw_due_soon = flower.get("due_soon_hours")
    normalized: dict[str, Any] = {
        "id": fid,
        "floor_id": str(flower.get("floor_id") or DEFAULT_FLOOR_ID),
        "room_id": str(flower["room_id"]) if flower.get("room_id") is not None else None,
        "zone_id": str(flower["zone_id"]) if flower.get("zone_id") is not None else None,
        "name": str(flower.get("name") or "Unnamed Flower"),
        "x": round_m(flower.get("x", 0.0)),
        "y": round_m(flower.get("y", 0.0)),
        "z": round_m(max(0.0, float(raw_z) if raw_z is not None else DEFAULT_FLOWER_Z_M)),
        "diameter_m": round_m(flower.get("diameter_m", DEFAULT_FLOWER_DIAMETER_M)),
        "watering_interval_days": (
            float(flower["watering_interval_days"])
            if flower.get("watering_interval_days") is not None
            else None
        ),
        "adaptive_watering_enabled": bool(flower.get("adaptive_watering_enabled", False)),
        "auto_water_detection_enabled": bool(flower.get("auto_water_detection_enabled", False)),
        "due_soon_hours": float(raw_due_soon)
        if raw_due_soon is not None
        else float(DEFAULT_DUE_SOON_HOURS),
        "moisture_entity_id": (
            str(flower["moisture_entity_id"]) if flower.get("moisture_entity_id") else None
        ),
        "moisture_low_threshold": (
            float(flower["moisture_low_threshold"])
            if flower.get("moisture_low_threshold") is not None
            else None
        ),
        "watering_history": [
            _normalize_watering_event(event)
            for event in (flower.get("watering_history") or [])
            if isinstance(event, dict)
        ],
        "photos": [
            _normalize_photo(photo)
            for photo in (flower.get("photos") or [])
            if isinstance(photo, dict)
        ],
        "care_info": normalize_care_info(flower.get("care_info")),
        "created_at": str(flower.get("created_at") or ""),
        "updated_at": str(flower.get("updated_at") or ""),
    }
    if flower.get("species") is not None:
        normalized["species"] = str(flower["species"])
    if flower.get("height_m") is not None:
        normalized["height_m"] = round_m(
            max(
                MIN_FLOWER_HEIGHT_M,
                min(MAX_FLOWER_HEIGHT_M, float(flower["height_m"])),
            )
        )
    sunlight = _normalize_sunlight_estimate(flower.get("sunlight_estimate"))
    if sunlight is not None:
        normalized["sunlight_estimate"] = sunlight
    snoozed_dt = parse_iso_datetime(flower.get("snoozed_until"))
    if snoozed_dt is not None:
        normalized["snoozed_until"] = format_iso_utc(snoozed_dt)
    raw_nfc_tag_id = flower.get("nfc_tag_id")
    if isinstance(raw_nfc_tag_id, str):
        trimmed_tag = raw_nfc_tag_id.strip()[:MAX_NFC_TAG_ID_LENGTH]
        if trimmed_tag:
            normalized["nfc_tag_id"] = trimmed_tag
    raw_archetype = flower.get("plant_archetype")
    if isinstance(raw_archetype, str) and raw_archetype in PLANT_ARCHETYPES:
        normalized["plant_archetype"] = raw_archetype
    raw_pot_style = flower.get("pot_style")
    if isinstance(raw_pot_style, str) and raw_pot_style in POT_STYLES:
        normalized["pot_style"] = raw_pot_style
    pot_color = normalize_hex_color(flower.get("pot_color"))
    if pot_color is not None:
        normalized["pot_color"] = pot_color
    return normalized


def _normalize_placeable(item_id: str, item: dict[str, Any]) -> dict[str, Any]:
    """Normalize a placeable item (furniture, decoration, or HA entity)."""
    pid = str(item.get("id") or item_id)
    raw_kind = str(item.get("kind") or "decoration")
    kind = raw_kind if raw_kind in PLACEABLE_KINDS else "decoration"
    width_raw = item.get("width_m")
    depth_raw = item.get("depth_m")
    height_raw = item.get("height_m")
    width_m = round_m(
        max(
            0.05,
            float(width_raw if width_raw is not None else DEFAULT_PLACEABLE_WIDTH_M),
        )
    )
    depth_m = round_m(
        max(
            0.05,
            float(depth_raw if depth_raw is not None else DEFAULT_PLACEABLE_DEPTH_M),
        )
    )
    height_m = round_m(
        max(
            0.01,
            float(height_raw if height_raw is not None else DEFAULT_PLACEABLE_HEIGHT_M),
        )
    )
    raw_metadata = item.get("metadata")
    normalized: dict[str, Any] = {
        "id": pid,
        "kind": kind,
        "floor_id": str(item.get("floor_id") or DEFAULT_FLOOR_ID),
        "room_id": str(item["room_id"]) if item.get("room_id") is not None else None,
        "x": round_m(item.get("x", 0.0)),
        "y": round_m(item.get("y", 0.0)),
        "z": round_m(
            max(
                0.0,
                min(
                    20.0,
                    float(item["z"] if item.get("z") is not None else 0.0),
                ),
            )
        ),
        "rotation_rad": round(float(item.get("rotation_rad", 0.0)), 4),
        "width_m": width_m,
        "depth_m": depth_m,
        "height_m": height_m,
        "can_place_flowers": bool(item.get("can_place_flowers", False)),
        "can_wall_mount": bool(item.get("can_wall_mount", False)),
        "metadata": deepcopy(raw_metadata) if isinstance(raw_metadata, dict) else {},
    }
    catalog_id = item.get("catalog_id")
    if isinstance(catalog_id, str) and catalog_id.strip():
        normalized["catalog_id"] = catalog_id.strip()
    color = normalize_hex_color(item.get("color"))
    if color is not None:
        normalized["color"] = color
    label = item.get("label")
    if isinstance(label, str) and label.strip():
        normalized["label"] = label.strip()
    return normalized


def normalize_data(raw: dict[str, Any] | None) -> tuple[dict[str, Any], bool]:
    """Validate and normalize persisted data to schema_version: 1.

    Returns (normalized_data, changed_or_seeded).
    """
    if not raw or not isinstance(raw, dict):
        return create_default_data(), True

    changed = False
    raw_floors = raw.get("floors")
    if not isinstance(raw_floors, list) or len(raw_floors) == 0:
        floors = [create_default_floor()]
        changed = True
    else:
        floors = [
            _normalize_floor(floor, idx)
            for idx, floor in enumerate(raw_floors)
            if isinstance(floor, dict)
        ]
        if not floors:
            floors = [create_default_floor()]
            changed = True
        floors.sort(key=lambda f: f["order"])

    raw_flowers = raw.get("flowers")
    flowers: dict[str, dict[str, Any]] = {}
    if isinstance(raw_flowers, dict):
        for fid, flower in raw_flowers.items():
            if isinstance(flower, dict):
                normalized = _normalize_flower(fid, flower)
                flowers[normalized["id"]] = normalized
    else:
        changed = True

    raw_placeables = raw.get("placeables")
    placeables: dict[str, dict[str, Any]] = {}
    if isinstance(raw_placeables, dict):
        for pid, item in raw_placeables.items():
            if isinstance(item, dict):
                normalized = _normalize_placeable(pid, item)
                placeables[normalized["id"]] = normalized
    elif "placeables" not in raw:
        changed = True

    if raw.get("schema_version") != SCHEMA_VERSION:
        changed = True

    return (
        {
            "schema_version": SCHEMA_VERSION,
            "floors": floors,
            "flowers": flowers,
            "placeables": placeables,
        },
        changed,
    )


class FlowerManagementStorage:
    """Async wrapper around Home Assistant's Store for Flower Management."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialize storage wrapper."""
        self._hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)

    async def async_load(self) -> dict[str, Any]:
        """Load data from disk, seeding 1 default floor on first run."""
        raw = await self._store.async_load()
        data, needs_save = normalize_data(raw)
        if needs_save:
            await self._store.async_save(data)
        return data

    async def async_save(self, data: dict[str, Any]) -> dict[str, Any]:
        """Validate, normalize, and persist data to disk."""
        normalized, _ = normalize_data(data)
        await self._store.async_save(normalized)
        return normalized
