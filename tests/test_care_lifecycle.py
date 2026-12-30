"""Tests for plant care lifecycle schema, status engine, storage, WS API, and HA entities."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
import voluptuous as vol
from homeassistant.components.todo import TodoItem, TodoItemStatus

from custom_components.flower_management import async_setup_entry, async_unload_entry
from custom_components.flower_management.calendar import FlowerWateringCalendarEntity
from custom_components.flower_management.const import (
    DEFAULT_FLOOR_ID,
    DOMAIN,
    MAX_CARE_HISTORY_PER_FLOWER,
)
from custom_components.flower_management.sensor import FlowerStatusSensor
from custom_components.flower_management.status import (
    compute_flower_status,
    compute_next_status_transition,
    format_iso_utc,
)
from custom_components.flower_management.storage import FlowerManagementStorage
from custom_components.flower_management.todo import FlowerCareTodoListEntity
from tests.conftest import dispatch_ws_command


def test_compute_care_task_status_and_winter_dormancy_hemispheres() -> None:
    """Fertilize respects hemisphere winter dormancy; primary status stays watering-driven."""
    jan_now = datetime(2026, 1, 15, 12, 0, tzinfo=UTC)
    jul_now = datetime(2026, 7, 15, 12, 0, tzinfo=UTC)

    flower: dict[str, Any] = {
        "id": "f_monstera",
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "watering_history": [
            {"id": "w1", "timestamp": format_iso_utc(jan_now - timedelta(days=2))},
        ],
        "fertilize_interval_days": 14,
        "fertilize_winter_pause": True,
        "rotate_interval_days": 7,
        "care_history": [
            {
                "id": "c1",
                "type": "fertilize",
                "timestamp": format_iso_utc(jan_now - timedelta(days=20)),
            },
            {
                "id": "c2",
                "type": "rotate",
                "timestamp": format_iso_utc(jan_now - timedelta(days=8)),
            },
        ],
        "pest_quarantine": {
            "active": True,
            "note": "Spider mites",
            "flagged_at": format_iso_utc(jan_now - timedelta(days=1)),
        },
    }

    # Northern hemisphere in January -> winter -> fertilize paused; rotate overdue; water ok
    north_jan = compute_flower_status(flower, now=jan_now, latitude=52.52)
    assert north_jan["state"] == "ok"
    assert north_jan["fertilize_status"]["state"] == "paused_winter"
    assert north_jan["fertilize_status"]["next_at"] is None
    assert north_jan["rotate_status"]["state"] == "overdue"
    assert north_jan["is_quarantined"] is True
    assert north_jan["quarantine_note"] == "Spider mites"

    # Southern hemisphere in January -> summer -> fertilize overdue
    south_jan = compute_flower_status(flower, now=jan_now, latitude=-33.86)
    assert south_jan["fertilize_status"]["state"] == "overdue"

    # Southern hemisphere in July -> winter -> fertilize paused
    flower_jul = {
        **flower,
        "watering_history": [
            {"id": "w1", "timestamp": format_iso_utc(jul_now - timedelta(days=2))},
        ],
        "care_history": [
            {
                "id": "c1",
                "type": "fertilize",
                "timestamp": format_iso_utc(jul_now - timedelta(days=13, hours=12)),
            },
            {
                "id": "c2",
                "type": "rotate",
                "timestamp": format_iso_utc(jul_now - timedelta(days=2)),
            },
        ],
    }
    south_jul = compute_flower_status(flower_jul, now=jul_now, latitude=-33.86)
    assert south_jul["fertilize_status"]["state"] == "paused_winter"
    assert south_jul["rotate_status"]["state"] == "ok"

    # Northern hemisphere in July -> summer -> fertilize due_soon (12h left <= 24h)
    north_jul = compute_flower_status(flower_jul, now=jul_now, latitude=52.52)
    assert north_jul["fertilize_status"]["state"] == "due_soon"
    assert north_jul["fertilize_status"]["hours_until"] == 12.0

    # Winter pause disabled -> fertilize overdue even in January north
    flower_no_pause = {**flower, "fertilize_winter_pause": False}
    north_jan_no_pause = compute_flower_status(flower_no_pause, now=jan_now, latitude=52.52)
    assert north_jan_no_pause["fertilize_status"]["state"] == "overdue"


def test_compute_next_status_transition_includes_care_tasks() -> None:
    """Next transition timer catches upcoming fertilize/rotate boundaries and skips winter pause."""
    summer_now = datetime(2026, 7, 15, 10, 0, tzinfo=UTC)
    flower_rotate = {
        "id": "f1",
        "due_soon_hours": 24,
        "rotate_interval_days": 7,
        "care_history": [
            {
                "id": "r1",
                "type": "rotate",
                "timestamp": format_iso_utc(summer_now - timedelta(days=6, hours=21)),
            }
        ],
    }
    next_dt = compute_next_status_transition({"f1": flower_rotate}, now=summer_now, latitude=52.52)
    assert next_dt == summer_now + timedelta(hours=3)

    # In winter with pause enabled, fertilize boundary is ignored (falls back to midnight)
    winter_now = datetime(2026, 1, 15, 10, 0, tzinfo=UTC)
    flower_fert_winter = {
        "id": "f2",
        "due_soon_hours": 24,
        "fertilize_interval_days": 14,
        "fertilize_winter_pause": True,
        "care_history": [
            {
                "id": "c1",
                "type": "fertilize",
                "timestamp": format_iso_utc(winter_now - timedelta(days=13, hours=21)),
            }
        ],
    }
    next_winter = compute_next_status_transition(
        {"f2": flower_fert_winter}, now=winter_now, latitude=52.52
    )
    assert next_winter == datetime(2026, 1, 16, 0, 0, tzinfo=UTC)


async def test_storage_normalizes_care_lifecycle_and_caps_history(hass: Any) -> None:
    """Storage normalizes care lifecycle fields, drops invalid types, and caps care_history at 20."""
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    base_dt = datetime(2026, 5, 1, 12, 0, tzinfo=UTC)

    oversized_history = [
        {
            "id": f"care_{i}",
            "type": "prune",
            "timestamp": format_iso_utc(base_dt + timedelta(hours=i)),
            "note": f"Note {i}",
        }
        for i in range(25)
    ]
    oversized_history.append(
        {"id": "bad_1", "type": "teleport", "timestamp": format_iso_utc(base_dt)}
    )

    data["flowers"] = {
        "f_care": {
            "id": "f_care",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "fertilize_interval_days": 14,
            "rotate_interval_days": 7,
            "care_history": oversized_history,
            "pest_quarantine": {"active": True, "note": "  Mealybugs  "},
        },
        "f_inactive_q": {
            "id": "f_inactive_q",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fern",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "pest_quarantine": {"active": False, "note": "Old note"},
        },
    }

    saved = await storage.async_save(data)
    f_care = saved["flowers"]["f_care"]
    assert f_care["fertilize_interval_days"] == 14.0
    assert f_care["fertilize_winter_pause"] is True
    assert f_care["rotate_interval_days"] == 7.0
    assert len(f_care["care_history"]) == MAX_CARE_HISTORY_PER_FLOWER
    assert f_care["care_history"][0]["id"] == "care_5"
    assert f_care["care_history"][-1]["id"] == "care_24"
    assert f_care["pest_quarantine"] == {"active": True, "note": "Mealybugs"}

    f_inactive = saved["flowers"]["f_inactive_q"]
    assert "pest_quarantine" not in f_inactive


async def test_ws_care_lifecycle_crud_and_service(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    """WS upsert/log_care/delete_care_event and HA log_care service persist & validate properly."""
    assert await async_setup_entry(hass, config_entry)
    try:
        upsert_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 1,
                "type": f"{DOMAIN}/flower/upsert",
                "floor_id": DEFAULT_FLOOR_ID,
                "name": "Ficus",
                "x": 1.5,
                "y": 1.5,
                "diameter_m": 0.4,
                "fertilize_interval_days": 14,
                "fertilize_winter_pause": False,
                "rotate_interval_days": 10,
                "pest_quarantine": {"active": True, "note": "Scale insects"},
            },
        )
        assert upsert_res["success"] is True
        flower = upsert_res["result"]["flower"]
        flower_id = flower["id"]
        assert flower["fertilize_interval_days"] == 14.0
        assert flower["fertilize_winter_pause"] is False
        assert flower["rotate_interval_days"] == 10.0
        assert flower["pest_quarantine"]["active"] is True
        assert flower["pest_quarantine"]["note"] == "Scale insects"
        assert flower["pest_quarantine"]["flagged_at"]

        # Log a fertilize event via WS
        log_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 2,
                "type": f"{DOMAIN}/flower/log_care",
                "flower_id": flower_id,
                "care_type": "fertilize",
                "note": "Organic feed",
            },
        )
        assert log_res["success"] is True
        event = log_res["result"]["event"]
        assert event["type"] == "fertilize"
        assert event["note"] == "Organic feed"
        assert log_res["result"]["flower_statuses"][flower_id]["fertilize_status"]["state"] == "ok"

        # Log a repot event via HA service
        await hass.services.async_call(
            DOMAIN,
            "log_care",
            {"flower_id": flower_id, "care_type": "repot", "note": "24cm pot"},
            blocking=True,
        )
        coordinator = hass.data[DOMAIN][config_entry.entry_id]
        assert len(coordinator.data["flowers"][flower_id]["care_history"]) == 2

        # Delete the fertilize event via WS
        del_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 3,
                "type": f"{DOMAIN}/flower/delete_care_event",
                "flower_id": flower_id,
                "event_id": event["id"],
            },
        )
        assert del_res["success"] is True
        remaining = del_res["result"]["data"]["flowers"][flower_id]["care_history"]
        assert len(remaining) == 1
        assert remaining[0]["type"] == "repot"

        # Reject invalid care_type
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 4,
                    "type": f"{DOMAIN}/flower/log_care",
                    "flower_id": flower_id,
                    "care_type": "invalid_action",
                },
            )

        # Clear quarantine via upsert
        clear_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 5,
                "type": f"{DOMAIN}/flower/upsert",
                "flower_id": flower_id,
                "floor_id": DEFAULT_FLOOR_ID,
                "name": "Ficus",
                "x": 1.5,
                "y": 1.5,
                "diameter_m": 0.4,
                "pest_quarantine": None,
            },
        )
        assert clear_res["success"] is True
        assert "pest_quarantine" not in clear_res["result"]["flower"]
        assert clear_res["result"]["flower_statuses"][flower_id]["is_quarantined"] is False
    finally:
        await async_unload_entry(hass, config_entry)


async def test_ha_sensor_todo_and_calendar_include_care_lifecycle(
    hass: Any,
    config_entry: Any,
) -> None:
    """Sensor exposes care attrs; To-Do & Calendar surface fertilize/rotate and honor winter pause."""
    assert await async_setup_entry(hass, config_entry)
    try:
        coordinator = hass.data[DOMAIN][config_entry.entry_id]
        # Force a summer reference date (July 15, northern hemisphere)
        summer_now = datetime(2026, 7, 15, 12, 0, tzinfo=UTC)
        hass.config.latitude = 52.52
        coordinator._now_utc = lambda: summer_now
        orig_get_flower_statuses = coordinator.get_flower_statuses
        coordinator.get_flower_statuses = lambda now=None: orig_get_flower_statuses(
            now=summer_now if now is None else now
        )

        flower = await coordinator.async_upsert_flower(
            {
                "floor_id": DEFAULT_FLOOR_ID,
                "name": "Monstera",
                "x": 1.0,
                "y": 1.0,
                "diameter_m": 0.5,
                "watering_interval_days": 7,
                "fertilize_interval_days": 14,
                "fertilize_winter_pause": True,
                "rotate_interval_days": 7,
                "pest_quarantine": {"active": True, "note": "Thrips check"},
            }
        )
        flower_id = flower["id"]
        # Watered recently (ok), fertilize overdue (15d ago), rotate overdue (8d ago)
        await coordinator.async_water_flower(
            flower_id, timestamp=format_iso_utc(summer_now - timedelta(days=2))
        )
        await coordinator.async_log_care_event(
            flower_id, "fertilize", timestamp=format_iso_utc(summer_now - timedelta(days=15))
        )
        await coordinator.async_log_care_event(
            flower_id, "rotate", timestamp=format_iso_utc(summer_now - timedelta(days=8))
        )

        # Sensor attributes
        sensor = FlowerStatusSensor(coordinator, config_entry.entry_id, flower_id)
        attrs = sensor.extra_state_attributes
        assert sensor.native_value == "ok"
        assert attrs["fertilize_status"] == "overdue"
        assert attrs["rotate_status"] == "overdue"
        assert attrs["is_quarantined"] is True
        assert attrs["quarantine_note"] == "Thrips check"

        # To-Do list includes Fertilize and Rotate items and completes them
        todo_entity = FlowerCareTodoListEntity(coordinator, config_entry.entry_id)
        items = todo_entity.todo_items
        uids = {item.uid for item in items}
        assert f"{flower_id}:fertilize" in uids
        assert f"{flower_id}:rotate" in uids
        assert flower_id not in uids  # watering is ok

        await todo_entity.async_update_todo_item(
            TodoItem(uid=f"{flower_id}:fertilize", status=TodoItemStatus.COMPLETED)
        )
        updated_uids = {item.uid for item in todo_entity.todo_items}
        assert f"{flower_id}:fertilize" not in updated_uids
        assert f"{flower_id}:rotate" in updated_uids

        # Calendar projects fertilize in summer and skips winter months
        calendar_entity = FlowerWateringCalendarEntity(coordinator, config_entry.entry_id)
        summer_events = calendar_entity._project_events(
            date(2026, 7, 15), date(2026, 8, 15), now=summer_now
        )
        summaries = [ev.summary for ev in summer_events]
        assert "Fertilize Monstera" in summaries
        assert "Rotate Monstera" in summaries
        assert "Water Monstera" in summaries

        winter_events = calendar_entity._project_events(
            date(2026, 12, 1), date(2027, 2, 28), now=summer_now
        )
        winter_summaries = [ev.summary for ev in winter_events]
        assert "Fertilize Monstera" not in winter_summaries
        assert "Rotate Monstera" in winter_summaries

        # Backdated event onto a full 20-event care_history keeps chronological order & latest 20
        base_dt = summer_now - timedelta(days=30)
        for day_idx in range(1, 22):
            await coordinator.async_log_care_event(
                flower_id,
                "prune",
                timestamp=format_iso_utc(base_dt + timedelta(days=day_idx)),
                note=f"Day {day_idx}",
            )
        # Log an older backdated event (before the 20 latest) -> evicted, order stays ascending
        await coordinator.async_log_care_event(
            flower_id,
            "repot",
            timestamp=format_iso_utc(base_dt - timedelta(days=10)),
            note="Very old repot",
        )
        history = coordinator.data["flowers"][flower_id]["care_history"]
        assert len(history) == MAX_CARE_HISTORY_PER_FLOWER
        timestamps = [ev["timestamp"] for ev in history]
        assert timestamps == sorted(timestamps)
        assert all(ev.get("note") != "Very old repot" for ev in history)
    finally:
        await async_unload_entry(hass, config_entry)
