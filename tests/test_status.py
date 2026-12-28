"""Unit tests for pure watering, moisture status, and room containment logic."""

from __future__ import annotations

from datetime import UTC, datetime

from custom_components.flower_management.status import (
    compute_adaptive_interval,
    compute_flower_status,
    compute_next_status_transition,
    compute_room_status,
    compute_zone_status,
    find_room_for_point,
    find_zone_for_point,
    get_meteorological_season,
    point_in_polygon,
    resolve_flower_climate_metrics,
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


def test_adaptive_seasonal_watering_hemispheres_and_climate() -> None:
    # Northern hemisphere seasons
    assert get_meteorological_season(datetime(2026, 4, 15, tzinfo=UTC), latitude=52.5) == "spring"
    assert get_meteorological_season(datetime(2026, 7, 15, tzinfo=UTC), latitude=52.5) == "summer"
    assert get_meteorological_season(datetime(2026, 10, 15, tzinfo=UTC), latitude=52.5) == "autumn"
    assert get_meteorological_season(datetime(2026, 12, 21, tzinfo=UTC), latitude=52.5) == "winter"

    # Southern hemisphere shifts by 6 months
    assert get_meteorological_season(datetime(2026, 12, 21, tzinfo=UTC), latitude=-33.8) == "summer"
    assert get_meteorological_season(datetime(2026, 7, 15, tzinfo=UTC), latitude=-33.8) == "winter"
    # None latitude defaults to Northern hemisphere
    assert get_meteorological_season(datetime(2026, 7, 15, tzinfo=UTC), latitude=None) == "summer"

    # Opt-in disabled by default -> no shift
    base_flower = {
        "id": "f_adapt",
        "watering_interval_days": 10,
        "due_soon_hours": 24,
        "watering_history": [{"id": "w1", "timestamp": "2026-07-10T12:00:00Z"}],
    }
    summer_now = datetime(2026, 7, 15, 12, 0, 0, tzinfo=UTC)
    off_status = compute_flower_status(base_flower, now=summer_now, latitude=52.5)
    assert off_status["effective_interval_days"] == 10.0
    assert off_status["adaptive_factor"] is None
    assert off_status["adaptive_season"] is None
    assert off_status["adaptive_climate_applied"] is False

    # Summer Northern hemisphere (0.8x) without climate -> 8.0 days
    on_flower = {**base_flower, "adaptive_watering_enabled": True}
    on_status = compute_flower_status(on_flower, now=summer_now, latitude=52.5)
    assert on_status["effective_interval_days"] == 8.0
    assert on_status["adaptive_factor"] == 0.8
    assert on_status["adaptive_season"] == "summer"
    assert on_status["adaptive_climate_applied"] is False
    assert on_status["next_water_at"] == "2026-07-18T12:00:00Z"

    # Warm dry room (28 °C -> 0.895, 25% -> 0.90) in Summer (0.8) -> 0.644 -> 6.44 days
    climate_status = compute_flower_status(
        on_flower,
        now=summer_now,
        latitude=52.5,
        temperature_c=28.0,
        humidity_pct=25.0,
    )
    assert climate_status["adaptive_factor"] == 0.644
    assert climate_status["effective_interval_days"] == 6.44
    assert climate_status["adaptive_climate_applied"] is True

    # Clamping: minimum 1.0 day even for short base interval in hot dry summer
    eff_min, factor_min, _, _ = compute_adaptive_interval(
        1.0, summer_now, latitude=52.5, temperature_c=40.0, humidity_pct=5.0
    )
    assert factor_min >= 0.5
    assert eff_min == 1.0

    # Zone climate preferred over room climate, Fahrenheit converted to Celsius
    flower_loc = {"room_id": "r1", "zone_id": "z1"}
    room_climate = {
        "r1": {
            "temperature": {"entity_id": "s.rt", "value": 20.0, "unit": "°C", "available": True},
            "humidity": {"entity_id": "s.rh", "value": 60.0, "unit": "%", "available": True},
        }
    }
    zone_climate = {
        "z1": {
            "temperature": {"entity_id": "s.zt", "value": 77.0, "unit": "°F", "available": True},
            "humidity": {"entity_id": "s.zh", "value": None, "unit": "%", "available": False},
        }
    }
    temp_c, hum_pct = resolve_flower_climate_metrics(
        flower_loc, room_climate=room_climate, zone_climate=zone_climate
    )
    assert temp_c == 25.0  # 77°F -> 25°C from zone
    assert hum_pct == 60.0  # fallback to room when zone humidity unavailable


def test_compute_next_status_transition_respects_adaptive_interval() -> None:
    # Watered Jul 10 12:00, base 10d, Summer (0.8x) -> effective 8.0d -> overdue Jul 18 12:00, due_soon Jul 17 12:00
    now = datetime(2026, 7, 17, 10, 0, 0, tzinfo=UTC)
    flowers = {
        "f_adapt": {
            "id": "f_adapt",
            "watering_interval_days": 10,
            "adaptive_watering_enabled": True,
            "due_soon_hours": 24,
            "watering_history": [{"id": "w1", "timestamp": "2026-07-10T12:00:00Z"}],
        }
    }
    assert compute_next_status_transition(flowers, now=now, latitude=52.5) == datetime(
        2026, 7, 17, 12, 0, 0, tzinfo=UTC
    )
