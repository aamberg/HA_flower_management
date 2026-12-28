"""Pure watering, moisture status, and room containment calculations.

This module intentionally has zero Home Assistant runtime dependencies so it
can be tested directly and kept in strict parity with frontend/src/api/MockApiClient.ts.
"""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta
from typing import Any

from .const import (
    DEFAULT_DUE_SOON_HOURS,
    MOISTURE_GRACE_HOURS,
    REASON_LOW_MOISTURE,
    REASON_SCHEDULE,
    REASON_SNOOZED,
    REASON_UNCONFIGURED,
    ROOM_STATUS_EMPTY,
    STATUS_DUE_SOON,
    STATUS_OK,
    STATUS_OVERDUE,
    STATUS_UNKNOWN,
)


def parse_iso_datetime(value: str | None) -> datetime | None:
    """Parse an ISO 8601 timestamp string into a timezone-aware UTC datetime."""
    if not value or not isinstance(value, str):
        return None
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def format_iso_utc(dt: datetime) -> str:
    """Format a datetime as an ISO 8601 UTC string ending in 'Z'."""
    utc_dt = dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)
    return utc_dt.isoformat().replace("+00:00", "Z")


def get_last_watered(
    watering_history: list[dict[str, Any]] | None,
) -> tuple[str | None, datetime | None]:
    """Return the latest (iso_timestamp, datetime) from a flower's watering history."""
    if not watering_history:
        return None, None

    latest_dt: datetime | None = None
    latest_raw: str | None = None
    for event in watering_history:
        ts_raw = event.get("timestamp") if isinstance(event, dict) else None
        parsed = parse_iso_datetime(ts_raw)
        if parsed is None:
            continue
        if latest_dt is None or parsed > latest_dt:
            latest_dt = parsed
            latest_raw = format_iso_utc(parsed)

    return latest_raw, latest_dt


def compute_flower_status(
    flower: dict[str, Any],
    moisture_value: float | None = None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Compute runtime status for a single flower.

    Priority rules (must match MockApiClient.ts):
    1. Active snoozed_until > now -> ok (snoozed), suppressing low_moisture
       and shifting effective next_water_at/hours_until_water to at least snoozed_until.
    2. Else if linked moisture sensor numeric value < moisture_low_threshold
       AND not within the post-watering grace window (MOISTURE_GRACE_HOURS)
       -> overdue (low_moisture).
    3. Else if watering_interval_days > 0 and last_watered_at exists:
       - hours_until_water <= 0 -> overdue (schedule)
       - hours_until_water <= due_soon_hours -> due_soon (schedule)
       - else -> ok (schedule)
    4. Else -> unknown (unconfigured).
    """
    now_utc = (
        datetime.now(UTC)
        if now is None
        else (now.replace(tzinfo=UTC) if now.tzinfo is None else now.astimezone(UTC))
    )

    last_watered_at, last_watered_dt = get_last_watered(flower.get("watering_history"))

    interval_raw = flower.get("watering_interval_days")
    interval_days: float | None = None
    if interval_raw is not None:
        try:
            candidate = float(interval_raw)
            if candidate > 0:
                interval_days = candidate
        except (TypeError, ValueError):
            interval_days = None

    next_dt: datetime | None = None
    next_water_at: str | None = None
    hours_until_water: float | None = None
    if interval_days is not None and last_watered_dt is not None:
        next_dt = last_watered_dt + timedelta(days=interval_days)
        next_water_at = format_iso_utc(next_dt)
        hours_until_water = round((next_dt - now_utc).total_seconds() / 3600.0, 2)

    snoozed_dt = parse_iso_datetime(flower.get("snoozed_until"))
    is_snoozed = snoozed_dt is not None and snoozed_dt > now_utc
    snoozed_until: str | None = (
        format_iso_utc(snoozed_dt) if is_snoozed and snoozed_dt is not None else None
    )

    threshold_raw = flower.get("moisture_low_threshold")
    moisture_threshold: float | None = None
    if threshold_raw is not None:
        try:
            moisture_threshold = float(threshold_raw)
        except (TypeError, ValueError):
            moisture_threshold = None

    due_soon_raw = flower.get("due_soon_hours")
    due_soon_hours = float(DEFAULT_DUE_SOON_HOURS)
    if due_soon_raw is not None:
        try:
            due_soon_hours = max(0.0, float(due_soon_raw))
        except (TypeError, ValueError):
            due_soon_hours = float(DEFAULT_DUE_SOON_HOURS)

    valid_moisture: float | None = None
    if moisture_value is not None:
        try:
            candidate_moisture = float(moisture_value)
            if math.isfinite(candidate_moisture):
                valid_moisture = candidate_moisture
        except (TypeError, ValueError):
            valid_moisture = None

    in_moisture_grace = last_watered_dt is not None and (now_utc - last_watered_dt) < timedelta(
        hours=MOISTURE_GRACE_HOURS
    )

    if is_snoozed and snoozed_dt is not None:
        state = STATUS_OK
        reason = REASON_SNOOZED
        if next_dt is None or snoozed_dt > next_dt:
            next_dt = snoozed_dt
            next_water_at = format_iso_utc(next_dt)
            hours_until_water = round((next_dt - now_utc).total_seconds() / 3600.0, 2)
    elif (
        not in_moisture_grace
        and valid_moisture is not None
        and moisture_threshold is not None
        and valid_moisture < moisture_threshold
    ):
        state = STATUS_OVERDUE
        reason = REASON_LOW_MOISTURE
    elif hours_until_water is not None:
        reason = REASON_SCHEDULE
        if hours_until_water <= 0:
            state = STATUS_OVERDUE
        elif hours_until_water <= due_soon_hours:
            state = STATUS_DUE_SOON
        else:
            state = STATUS_OK
    else:
        state = STATUS_UNKNOWN
        reason = REASON_UNCONFIGURED

    return {
        "state": state,
        "reason": reason,
        "last_watered_at": last_watered_at,
        "next_water_at": next_water_at,
        "hours_until_water": hours_until_water,
        "moisture_value": valid_moisture,
        "is_snoozed": is_snoozed,
        "snoozed_until": snoozed_until,
    }


def compute_next_status_transition(
    flowers: dict[str, dict[str, Any]],
    now: datetime | None = None,
) -> datetime:
    """Return the earliest upcoming UTC datetime when any flower or calendar state changes.

    Considers:
    - Next UTC midnight (Calendar entity rollover)
    - Active `snoozed_until` expiries
    - Post-watering `MOISTURE_GRACE_HOURS` expiries (for flowers with a moisture sensor)
    - Scheduled `due_soon` and `overdue` boundaries
    """
    now_utc = (
        datetime.now(UTC)
        if now is None
        else (now.replace(tzinfo=UTC) if now.tzinfo is None else now.astimezone(UTC))
    )

    next_midnight = datetime(now_utc.year, now_utc.month, now_utc.day, tzinfo=UTC) + timedelta(
        days=1
    )
    candidates: list[datetime] = [next_midnight]

    for flower in flowers.values():
        snoozed_dt = parse_iso_datetime(flower.get("snoozed_until"))
        if snoozed_dt is not None and snoozed_dt > now_utc:
            candidates.append(snoozed_dt)

        _, last_watered_dt = get_last_watered(flower.get("watering_history"))
        if last_watered_dt is None:
            continue

        if flower.get("moisture_entity_id") and flower.get("moisture_low_threshold") is not None:
            grace_end = last_watered_dt + timedelta(hours=MOISTURE_GRACE_HOURS)
            if grace_end > now_utc:
                candidates.append(grace_end)

        interval_raw = flower.get("watering_interval_days")
        interval_days: float | None = None
        if interval_raw is not None:
            try:
                candidate_interval = float(interval_raw)
                if math.isfinite(candidate_interval) and candidate_interval > 0:
                    interval_days = candidate_interval
            except (TypeError, ValueError):
                interval_days = None

        if interval_days is None:
            continue

        due_soon_raw = flower.get("due_soon_hours")
        due_soon_hours = float(DEFAULT_DUE_SOON_HOURS)
        if due_soon_raw is not None:
            try:
                candidate_due = float(due_soon_raw)
                if math.isfinite(candidate_due):
                    due_soon_hours = max(0.0, candidate_due)
            except (TypeError, ValueError):
                due_soon_hours = float(DEFAULT_DUE_SOON_HOURS)

        overdue_dt = last_watered_dt + timedelta(days=interval_days)
        if overdue_dt > now_utc:
            candidates.append(overdue_dt)
        due_soon_dt = overdue_dt - timedelta(hours=due_soon_hours)
        if due_soon_dt > now_utc:
            candidates.append(due_soon_dt)

    return min(candidates)


def _compute_container_status(
    assignment_key: str,
    target_id: str,
    flowers: dict[str, dict[str, Any]],
    flower_statuses: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Compute aggregate status for a room or zone from its assigned flowers."""
    flower_ids: list[str] = []
    overdue_count = 0
    due_soon_count = 0
    ok_count = 0
    unknown_count = 0

    for flower_id, flower in flowers.items():
        if flower.get(assignment_key) != target_id:
            continue
        flower_ids.append(flower_id)
        status_state = flower_statuses.get(flower_id, {}).get("state", STATUS_UNKNOWN)
        if status_state == STATUS_OVERDUE:
            overdue_count += 1
        elif status_state == STATUS_DUE_SOON:
            due_soon_count += 1
        elif status_state == STATUS_OK:
            ok_count += 1
        else:
            unknown_count += 1

    total_flowers = len(flower_ids)
    if total_flowers == 0:
        state = ROOM_STATUS_EMPTY
    elif overdue_count > 0:
        state = STATUS_OVERDUE
    elif due_soon_count > 0:
        state = STATUS_DUE_SOON
    elif ok_count > 0:
        state = STATUS_OK
    else:
        state = STATUS_UNKNOWN

    return {
        "state": state,
        "total_flowers": total_flowers,
        "overdue_count": overdue_count,
        "due_soon_count": due_soon_count,
        "ok_count": ok_count,
        "unknown_count": unknown_count,
        "flower_ids": flower_ids,
    }


def compute_room_status(
    room_id: str,
    flowers: dict[str, dict[str, Any]],
    flower_statuses: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Compute aggregate status for a room from its assigned flowers."""
    return _compute_container_status("room_id", room_id, flowers, flower_statuses)


def compute_zone_status(
    zone_id: str,
    flowers: dict[str, dict[str, Any]],
    flower_statuses: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Compute aggregate status for a zone from its assigned flowers."""
    return _compute_container_status("zone_id", zone_id, flowers, flower_statuses)


def polygon_area(polygon: list[tuple[float, float]]) -> float:
    """Compute absolute area of a simple polygon using the Shoelace formula."""
    n = len(polygon)
    if n < 3:
        return 0.0
    total = 0.0
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[(i + 1) % n]
        total += xi * yj - xj * yi
    return abs(total) / 2.0


def point_in_polygon(
    x: float,
    y: float,
    polygon: list[tuple[float, float]],
) -> bool:
    """Return True if point (x, y) lies inside polygon (ray-casting algorithm)."""
    n = len(polygon)
    if n < 3:
        return False

    inside = False
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        intersects = ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi)
        if intersects:
            inside = not inside
        j = i
    return inside


def find_room_for_point(
    x: float,
    y: float,
    floor: dict[str, Any],
) -> str | None:
    """Return the room_id on the given floor that contains (x, y), or None."""
    vertices = floor.get("vertices", {})
    rooms = floor.get("rooms", {})
    for room_id, room in rooms.items():
        vertex_ids = room.get("vertex_ids", [])
        polygon: list[tuple[float, float]] = []
        valid = True
        for vid in vertex_ids:
            vertex = vertices.get(vid)
            if not vertex:
                valid = False
                break
            polygon.append((float(vertex["x"]), float(vertex["y"])))
        if valid and len(polygon) >= 3 and point_in_polygon(x, y, polygon):
            return str(room_id)
    return None


def find_zone_for_point(
    x: float,
    y: float,
    floor: dict[str, Any],
) -> str | None:
    """Return the zone_id on the given floor that contains (x, y), or None.

    Uses a deterministic smallest-area tie-breaker as a backend safety net
    in case overlapping zones are ever submitted directly.
    """
    zones = floor.get("zones", {})
    matches: list[tuple[float, str]] = []
    for zone_id, zone in zones.items():
        if not isinstance(zone, dict):
            continue
        raw_points = zone.get("points") or []
        polygon: list[tuple[float, float]] = []
        valid = True
        for pt in raw_points:
            if not isinstance(pt, dict) or "x" not in pt or "y" not in pt:
                valid = False
                break
            polygon.append((float(pt["x"]), float(pt["y"])))
        if valid and len(polygon) >= 3 and point_in_polygon(x, y, polygon):
            matches.append((polygon_area(polygon), str(zone_id)))
    if not matches:
        return None
    matches.sort(key=lambda item: (item[0], item[1]))
    return matches[0][1]
