"""Unit tests for pure watering, moisture status, and room containment logic."""

from __future__ import annotations

from datetime import UTC, datetime

from custom_components.flower_management.status import (
    compute_flower_status,
    compute_next_status_transition,
    compute_room_status,
    compute_zone_status,
    find_room_for_point,
    find_zone_for_point,
    point_in_polygon,
)

NOW = datetime(2026, 12, 21, 12, 0, 0, tzinfo=UTC)


def test_status_unknown_when_unconfigured() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": None,
        "due_soon_hours": 24,
        "moisture_low_threshold": None,
        "watering_history": [],
    }
    status = compute_flower_status(flower, moisture_value=None, now=NOW)
    assert status["state"] == "unknown"
    assert status["reason"] == "unconfigured"
    assert status["last_watered_at"] is None
    assert status["next_water_at"] is None
    assert status["hours_until_water"] is None


def test_status_unknown_when_interval_set_but_never_watered() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "watering_history": [],
    }
    status = compute_flower_status(flower, moisture_value=None, now=NOW)
    assert status["state"] == "unknown"
    assert status["reason"] == "unconfigured"


def test_status_ok_from_schedule() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-10T12:00:00Z"},
            {"id": "w2", "timestamp": "2026-12-18T12:00:00Z"},
        ],
    }
    status = compute_flower_status(flower, moisture_value=None, now=NOW)
    assert status["state"] == "ok"
    assert status["reason"] == "schedule"
    assert status["last_watered_at"] == "2026-12-18T12:00:00Z"
    assert status["next_water_at"] == "2026-12-25T12:00:00Z"
    assert status["hours_until_water"] == 96.0


def test_status_due_soon_from_schedule() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-15T00:00:00Z"},
        ],
    }
    # Next water: 2026-12-22T00:00:00Z -> 12 hours remaining (<= 24h)
    status = compute_flower_status(flower, moisture_value=None, now=NOW)
    assert status["state"] == "due_soon"
    assert status["reason"] == "schedule"
    assert status["hours_until_water"] == 12.0


def test_status_overdue_from_schedule() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 5,
        "due_soon_hours": 24,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-15T12:00:00Z"},
        ],
    }
    # Next water: 2026-12-20T12:00:00Z -> -24 hours remaining
    status = compute_flower_status(flower, moisture_value=None, now=NOW)
    assert status["state"] == "overdue"
    assert status["reason"] == "schedule"
    assert status["hours_until_water"] == -24.0


def test_status_low_moisture_overrides_ok_schedule() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.monstera_moisture",
        "moisture_low_threshold": 25.0,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-20T12:00:00Z"},
        ],
    }
    status = compute_flower_status(flower, moisture_value=18.5, now=NOW)
    assert status["state"] == "overdue"
    assert status["reason"] == "low_moisture"
    assert status["moisture_value"] == 18.5
    # Schedule fields are still computed for UI display
    assert status["hours_until_water"] == 144.0


def test_status_low_moisture_suppressed_during_post_watering_grace_window() -> None:
    base_flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.basil_moisture",
        "moisture_low_threshold": 25.0,
    }
    # Watered 30 minutes ago -> low_moisture suppressed (ok from schedule)
    recent = {
        **base_flower,
        "watering_history": [{"id": "w1", "timestamp": "2026-12-21T11:30:00Z"}],
    }
    status_recent = compute_flower_status(recent, moisture_value=18.0, now=NOW)
    assert status_recent["state"] == "ok"
    assert status_recent["reason"] == "schedule"

    # Watered exactly 1 hour ago -> grace window expired, low_moisture active again
    expired = {
        **base_flower,
        "watering_history": [{"id": "w1", "timestamp": "2026-12-21T11:00:00Z"}],
    }
    status_expired = compute_flower_status(expired, moisture_value=18.0, now=NOW)
    assert status_expired["state"] == "overdue"
    assert status_expired["reason"] == "low_moisture"


def test_status_moisture_above_threshold_falls_back_to_schedule() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.monstera_moisture",
        "moisture_low_threshold": 25.0,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-20T12:00:00Z"},
        ],
    }
    status = compute_flower_status(flower, moisture_value=42.0, now=NOW)
    assert status["state"] == "ok"
    assert status["reason"] == "schedule"
    assert status["moisture_value"] == 42.0


def test_compute_room_status_aggregates_worst_severity() -> None:
    flowers = {
        "f1": {"id": "f1", "room_id": "r1"},
        "f2": {"id": "f2", "room_id": "r1"},
        "f3": {"id": "f3", "room_id": "r2"},
    }
    statuses = {
        "f1": {"state": "ok"},
        "f2": {"state": "due_soon"},
        "f3": {"state": "overdue"},
    }

    r1 = compute_room_status("r1", flowers, statuses)
    assert r1["state"] == "due_soon"
    assert r1["total_flowers"] == 2
    assert r1["ok_count"] == 1
    assert r1["due_soon_count"] == 1
    assert r1["overdue_count"] == 0

    r2 = compute_room_status("r2", flowers, statuses)
    assert r2["state"] == "overdue"
    assert r2["overdue_count"] == 1

    r_empty = compute_room_status("r_empty", flowers, statuses)
    assert r_empty["state"] == "empty"
    assert r_empty["total_flowers"] == 0


def test_point_in_polygon_and_find_room() -> None:
    square = [(0.0, 0.0), (4.0, 0.0), (4.0, 3.0), (0.0, 3.0)]
    assert point_in_polygon(2.0, 1.5, square) is True
    assert point_in_polygon(5.0, 1.5, square) is False

    floor = {
        "vertices": {
            "v1": {"id": "v1", "x": 0.0, "y": 0.0},
            "v2": {"id": "v2", "x": 4.0, "y": 0.0},
            "v3": {"id": "v3", "x": 4.0, "y": 3.0},
            "v4": {"id": "v4", "x": 0.0, "y": 3.0},
        },
        "rooms": {
            "room_living": {
                "id": "room_living",
                "name": "Living Room",
                "vertex_ids": ["v1", "v2", "v3", "v4"],
                "wall_ids": [],
            }
        },
    }
    assert find_room_for_point(1.25, 2.0, floor) == "room_living"
    assert find_room_for_point(-0.5, 1.0, floor) is None


def test_find_zone_and_compute_zone_status() -> None:
    floor = {
        "zones": {
            "zone_big": {
                "id": "zone_big",
                "name": "Big Zone",
                "points": [
                    {"x": 0.0, "y": 0.0},
                    {"x": 5.0, "y": 0.0},
                    {"x": 5.0, "y": 5.0},
                    {"x": 0.0, "y": 5.0},
                ],
            },
            "zone_small": {
                "id": "zone_small",
                "name": "Window Nook",
                "points": [
                    {"x": 0.5, "y": 0.5},
                    {"x": 2.0, "y": 0.5},
                    {"x": 2.0, "y": 2.0},
                    {"x": 0.5, "y": 2.0},
                ],
            },
        }
    }
    # Inside both -> deterministic smallest-area tie-breaker picks zone_small
    assert find_zone_for_point(1.0, 1.0, floor) == "zone_small"
    # Inside only big zone
    assert find_zone_for_point(4.0, 4.0, floor) == "zone_big"
    # Outside all zones
    assert find_zone_for_point(8.0, 8.0, floor) is None

    flowers = {
        "f1": {"id": "f1", "zone_id": "zone_small"},
        "f2": {"id": "f2", "zone_id": "zone_small"},
    }
    statuses = {
        "f1": {"state": "ok"},
        "f2": {"state": "overdue"},
    }
    z_status = compute_zone_status("zone_small", flowers, statuses)
    assert z_status["state"] == "overdue"
    assert z_status["total_flowers"] == 2
    assert z_status["overdue_count"] == 1
    assert z_status["ok_count"] == 1
    assert compute_zone_status("zone_empty", flowers, statuses)["state"] == "empty"


def test_status_snoozed_keeps_ok_and_suppresses_low_moisture() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 5,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.soil",
        "moisture_low_threshold": 25.0,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-10T12:00:00Z"},  # long overdue
        ],
        "snoozed_until": "2026-12-23T12:00:00Z",  # +48h from NOW
    }
    status = compute_flower_status(flower, moisture_value=12.0, now=NOW)
    assert status["state"] == "ok"
    assert status["reason"] == "snoozed"
    assert status["is_snoozed"] is True
    assert status["snoozed_until"] == "2026-12-23T12:00:00Z"
    assert status["next_water_at"] == "2026-12-23T12:00:00Z"
    assert status["hours_until_water"] == 48.0
    assert status["moisture_value"] == 12.0


def test_status_expired_snooze_restores_overdue_and_low_moisture() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 5,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.soil",
        "moisture_low_threshold": 25.0,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-18T12:00:00Z"},
        ],
        "snoozed_until": "2026-12-21T11:59:59Z",  # expired 1s ago
    }
    status = compute_flower_status(flower, moisture_value=12.0, now=NOW)
    assert status["state"] == "overdue"
    assert status["reason"] == "low_moisture"
    assert status["is_snoozed"] is False
    assert status["snoozed_until"] is None


def test_status_snooze_preserves_later_scheduled_next_water() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "watering_history": [
            {"id": "w1", "timestamp": "2026-12-20T12:00:00Z"},  # next = Dec 27 (+144h)
        ],
        "snoozed_until": "2026-12-22T12:00:00Z",  # +24h < +144h
    }
    status = compute_flower_status(flower, moisture_value=None, now=NOW)
    assert status["state"] == "ok"
    assert status["reason"] == "snoozed"
    assert status["is_snoozed"] is True
    assert status["next_water_at"] == "2026-12-27T12:00:00Z"
    assert status["hours_until_water"] == 144.0


def test_container_status_unknown_when_all_flowers_unknown() -> None:
    flowers = {
        "f1": {"id": "f1", "room_id": "r_unk", "zone_id": "z_unk"},
        "f2": {"id": "f2", "room_id": "r_unk", "zone_id": "z_unk"},
        "f3": {"id": "f3", "room_id": "r_mix", "zone_id": "z_mix"},
        "f4": {"id": "f4", "room_id": "r_mix", "zone_id": "z_mix"},
    }
    statuses = {
        "f1": {"state": "unknown"},
        "f2": {"state": "unknown"},
        "f3": {"state": "ok"},
        "f4": {"state": "unknown"},
    }

    assert compute_room_status("r_unk", flowers, statuses)["state"] == "unknown"
    assert compute_zone_status("z_unk", flowers, statuses)["state"] == "unknown"
    assert compute_room_status("r_mix", flowers, statuses)["state"] == "ok"
    assert compute_zone_status("z_mix", flowers, statuses)["state"] == "ok"


def test_status_ignores_non_finite_moisture_and_preserves_grace_for_future_timestamp() -> None:
    flower = {
        "id": "f1",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.soil",
        "moisture_low_threshold": 25.0,
        "watering_history": [{"id": "w1", "timestamp": "2026-12-20T12:00:00Z"}],
    }
    for bad_value in (float("nan"), float("inf"), float("-inf")):
        status = compute_flower_status(flower, moisture_value=bad_value, now=NOW)
        assert status["state"] == "ok"
        assert status["moisture_value"] is None

    future_watered = {
        **flower,
        "watering_history": [{"id": "w2", "timestamp": "2026-12-21T13:00:00Z"}],
    }
    status_future = compute_flower_status(future_watered, moisture_value=10.0, now=NOW)
    assert status_future["state"] == "ok"
    assert status_future["reason"] == "schedule"


def test_compute_next_status_transition_picks_earliest_event() -> None:
    # No flowers -> next UTC midnight
    assert compute_next_status_transition({}, now=NOW) == datetime(
        2026, 12, 22, 0, 0, 0, tzinfo=UTC
    )

    # Moisture grace expiry (30 min from NOW) beats midnight and schedule
    grace_flower = {
        "f_grace": {
            "id": "f_grace",
            "watering_interval_days": 7,
            "due_soon_hours": 24,
            "moisture_entity_id": "sensor.soil",
            "moisture_low_threshold": 25.0,
            "watering_history": [{"id": "w1", "timestamp": "2026-12-21T11:30:00Z"}],
        }
    }
    assert compute_next_status_transition(grace_flower, now=NOW) == datetime(
        2026, 12, 21, 12, 30, 0, tzinfo=UTC
    )

    # Snooze expiry (2h from NOW) beats due_soon and midnight
    snooze_flower = {
        "f_snooze": {
            "id": "f_snooze",
            "watering_interval_days": 7,
            "due_soon_hours": 24,
            "watering_history": [{"id": "w1", "timestamp": "2026-12-15T12:00:00Z"}],
            "snoozed_until": "2026-12-21T14:00:00Z",
        }
    }
    assert compute_next_status_transition(snooze_flower, now=NOW) == datetime(
        2026, 12, 21, 14, 0, 0, tzinfo=UTC
    )

    # due_soon transition (3h from NOW) beats overdue (27h) and midnight (12h)
    due_soon_flower = {
        "f_due": {
            "id": "f_due",
            "watering_interval_days": 7,
            "due_soon_hours": 24,
            # watered Dec 15 15:00 -> overdue Dec 22 15:00 -> due_soon Dec 21 15:00 (+3h)
            "watering_history": [{"id": "w1", "timestamp": "2026-12-15T15:00:00Z"}],
        }
    }
    assert compute_next_status_transition(due_soon_flower, now=NOW) == datetime(
        2026, 12, 21, 15, 0, 0, tzinfo=UTC
    )
