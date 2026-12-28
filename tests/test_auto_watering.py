"""Tests for automatic watering detection from soil moisture sensors (Issue #157)."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from custom_components.flower_management import async_setup_entry, async_unload_entry
from custom_components.flower_management.const import (
    CONF_NFC_AUTO_WATER,
    DEFAULT_FLOOR_ID,
    DOMAIN,
    EVENT_TAG_SCANNED,
    WATERING_EVENT_SOURCE_AUTO,
    WATERING_EVENT_SOURCE_MANUAL,
    WATERING_EVENT_SOURCE_NFC,
)
from custom_components.flower_management.coordinator import FlowerManagementCoordinator
from custom_components.flower_management.status import format_iso_utc
from custom_components.flower_management.storage import FlowerManagementStorage
from tests.conftest import dispatch_ws_command


async def _drain_tasks() -> None:
    """Allow scheduled background tasks to finish."""
    for _ in range(5):
        await asyncio.sleep(0)


async def test_storage_normalizes_auto_water_and_event_source(hass: Any) -> None:
    """auto_water_detection_enabled defaults to False and legacy watering events default to manual."""
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    data["flowers"]["f_legacy"] = {
        "id": "f_legacy",
        "floor_id": DEFAULT_FLOOR_ID,
        "room_id": None,
        "name": "Legacy Fern",
        "x": 1.0,
        "y": 1.0,
        "diameter_m": 0.3,
        "watering_interval_days": 7,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.fern_moisture",
        "moisture_low_threshold": 25,
        "watering_history": [
            {"id": "w_old", "timestamp": "2026-12-01T10:00:00Z"},
            {"id": "w_auto", "timestamp": "2026-12-05T10:00:00Z", "source": "auto"},
            {"id": "w_nfc", "timestamp": "2026-12-08T10:00:00Z", "source": "nfc"},
            {"id": "w_bad", "timestamp": "2026-12-10T10:00:00Z", "source": "bogus"},
        ],
        "photos": [],
        "care_info": None,
        "created_at": "2026-12-01T10:00:00Z",
        "updated_at": "2026-12-10T10:00:00Z",
    }

    saved = await storage.async_save(data)
    flower = saved["flowers"]["f_legacy"]
    assert flower["auto_water_detection_enabled"] is False
    assert [ev["source"] for ev in flower["watering_history"]] == [
        WATERING_EVENT_SOURCE_MANUAL,
        WATERING_EVENT_SOURCE_AUTO,
        WATERING_EVENT_SOURCE_NFC,
        WATERING_EVENT_SOURCE_MANUAL,
    ]


async def test_ws_upsert_persists_auto_water_flag_and_manual_event_source(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    """WS flower/upsert persists auto_water_detection_enabled and flower/water tags source=manual."""
    assert await async_setup_entry(hass, config_entry) is True

    created = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 1,
            "type": f"{DOMAIN}/flower/upsert",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.monstera_moisture",
        },
    )
    assert created["success"] is True
    flower_id = created["result"]["flower"]["id"]
    assert created["result"]["flower"]["auto_water_detection_enabled"] is False

    updated = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 2,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": flower_id,
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.monstera_moisture",
            "auto_water_detection_enabled": True,
        },
    )
    assert updated["success"] is True
    assert updated["result"]["flower"]["auto_water_detection_enabled"] is True

    watered = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 3,
            "type": f"{DOMAIN}/flower/water",
            "flower_id": flower_id,
            "note": "Manual soak",
        },
    )
    assert watered["success"] is True
    assert watered["result"]["event"]["source"] == WATERING_EVENT_SOURCE_MANUAL

    assert await async_unload_entry(hass, config_entry) is True


async def test_nfc_auto_water_tags_event_source_nfc(
    hass: Any,
    config_entry: Any,
) -> None:
    """NFC tag auto-water records source='nfc' on the watering event."""
    config_entry.options = {CONF_NFC_AUTO_WATER: True}
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    await coordinator.async_upsert_flower(
        {
            "id": "f_nfc_src",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "NFC Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "nfc_tag_id": "tag-source-check",
        }
    )

    hass.bus.async_fire(EVENT_TAG_SCANNED, {"tag_id": "tag-source-check"})
    await _drain_tasks()

    history = coordinator.data["flowers"]["f_nfc_src"]["watering_history"]
    assert len(history) == 1
    assert history[0]["source"] == WATERING_EVENT_SOURCE_NFC

    assert await async_unload_entry(hass, config_entry) is True


async def test_auto_water_triggers_on_jump_clears_snooze_and_supports_undo(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    """A >= +15 pct jump within 30 min records source='auto', clears snooze, and can be undone."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    current_time = datetime(2026, 7, 10, 12, 0, 0, tzinfo=UTC)
    coordinator._now_utc = lambda: current_time  # type: ignore[method-assign]

    hass.states.async_set("sensor.monstera_soil", "22")
    await coordinator.async_upsert_flower(
        {
            "id": "f_auto",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.monstera_soil",
            "moisture_low_threshold": 25,
            "auto_water_detection_enabled": True,
        }
    )
    await coordinator.async_snooze_flower("f_auto", days=2)
    assert "snoozed_until" in coordinator.data["flowers"]["f_auto"]

    notified = 0

    def _on_update() -> None:
        nonlocal notified
        notified += 1

    unsub = coordinator.async_add_listener(_on_update)
    try:
        # Small jump (+10) does NOT trigger
        current_time += timedelta(minutes=5)
        hass.states.async_set("sensor.monstera_soil", "32")
        await _drain_tasks()
        assert coordinator.data["flowers"]["f_auto"]["watering_history"] == []

        # Jump reaching +16 above 22% within 30-min window DOES trigger
        current_time += timedelta(minutes=5)
        hass.states.async_set("sensor.monstera_soil", "38")
        await _drain_tasks()

        flower = coordinator.data["flowers"]["f_auto"]
        assert len(flower["watering_history"]) == 1
        ev = flower["watering_history"][0]
        assert ev["source"] == WATERING_EVENT_SOURCE_AUTO
        assert "22%" in ev["note"]
        assert "38%" in ev["note"]
        assert "snoozed_until" not in flower
        assert notified > 0

        # Status reflects fresh watering
        status = coordinator.get_flower_statuses(now=current_time)["f_auto"]
        assert status["state"] == "ok"
        assert status["is_snoozed"] is False

        # Existing undo_water_flower cleanly removes the auto-detected event
        undo_res = await dispatch_ws_command(
            hass,
            ws_connection,
            {
                "id": 99,
                "type": f"{DOMAIN}/flower/unwater",
                "flower_id": "f_auto",
                "event_id": ev["id"],
            },
        )
        assert undo_res["success"] is True
        assert coordinator.data["flowers"]["f_auto"]["watering_history"] == []
    finally:
        unsub()
        assert await async_unload_entry(hass, config_entry) is True


async def test_auto_water_gradual_soak_in_and_window_expiry(
    hass: Any,
    config_entry: Any,
) -> None:
    """Gradual multi-step soak-in within 30 min triggers; drift past 30 min does not."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    current_time = datetime(2026, 7, 10, 8, 0, 0, tzinfo=UTC)
    coordinator._now_utc = lambda: current_time  # type: ignore[method-assign]

    await coordinator.async_upsert_flower(
        {
            "id": "f_gradual",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Gradual Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 5,
            "moisture_entity_id": "sensor.gradual_soil",
            "auto_water_detection_enabled": True,
        }
    )

    # Readings spaced >30 min apart: 20 -> (+35m) 30 -> (+35m) 40 => never >= +15 in any 30m window
    hass.states.async_set("sensor.gradual_soil", "20")
    await _drain_tasks()
    current_time += timedelta(minutes=35)
    hass.states.async_set("sensor.gradual_soil", "30")
    await _drain_tasks()
    current_time += timedelta(minutes=35)
    hass.states.async_set("sensor.gradual_soil", "40")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_gradual"]["watering_history"] == []

    # Now drop to 20 and soak in gradually across 3 steps within 25 minutes (+5, +5, +5 = +15)
    current_time += timedelta(minutes=40)
    hass.states.async_set("sensor.gradual_soil", "20")
    await _drain_tasks()

    current_time += timedelta(minutes=8)
    hass.states.async_set("sensor.gradual_soil", "25")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_gradual"]["watering_history"] == []

    current_time += timedelta(minutes=8)
    hass.states.async_set("sensor.gradual_soil", "30")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_gradual"]["watering_history"] == []

    current_time += timedelta(minutes=9)
    hass.states.async_set("sensor.gradual_soil", "35")
    await _drain_tasks()
    history = coordinator.data["flowers"]["f_gradual"]["watering_history"]
    assert len(history) == 1
    assert history[0]["source"] == WATERING_EVENT_SOURCE_AUTO

    assert await async_unload_entry(hass, config_entry) is True


async def test_auto_water_respects_disabled_flag_and_six_hour_cooldown(
    hass: Any,
    config_entry: Any,
) -> None:
    """Disabled flag suppresses detection; 6-hour cooldown blocks duplicate events."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    current_time = datetime(2026, 7, 10, 10, 0, 0, tzinfo=UTC)
    coordinator._now_utc = lambda: current_time  # type: ignore[method-assign]

    hass.states.async_set("sensor.disabled_soil", "20")
    hass.states.async_set("sensor.cooldown_soil", "20")

    await coordinator.async_upsert_flower(
        {
            "id": "f_disabled",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Disabled Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "moisture_entity_id": "sensor.disabled_soil",
            "auto_water_detection_enabled": False,
        }
    )
    await coordinator.async_upsert_flower(
        {
            "id": "f_cooldown",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Cooldown Plant",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "moisture_entity_id": "sensor.cooldown_soil",
            "auto_water_detection_enabled": True,
        }
    )

    # Disabled plant ignores +30 jump
    current_time += timedelta(minutes=5)
    hass.states.async_set("sensor.disabled_soil", "50")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_disabled"]["watering_history"] == []

    # Manual watering starts 6-hour cooldown
    await coordinator.async_water_flower(
        "f_cooldown",
        timestamp=format_iso_utc(current_time),
        note="Manual",
    )
    assert len(coordinator.data["flowers"]["f_cooldown"]["watering_history"]) == 1

    # Jump 2 hours later (within 6h cooldown) does NOT double-log
    current_time += timedelta(hours=2)
    hass.states.async_set("sensor.cooldown_soil", "20")
    await _drain_tasks()
    current_time += timedelta(minutes=5)
    hass.states.async_set("sensor.cooldown_soil", "45")
    await _drain_tasks()
    assert len(coordinator.data["flowers"]["f_cooldown"]["watering_history"]) == 1

    # Jump 6+ hours after manual watering DOES trigger auto-watering
    current_time += timedelta(hours=4, minutes=5)
    hass.states.async_set("sensor.cooldown_soil", "20")
    await _drain_tasks()
    current_time += timedelta(minutes=5)
    hass.states.async_set("sensor.cooldown_soil", "40")
    await _drain_tasks()
    history = coordinator.data["flowers"]["f_cooldown"]["watering_history"]
    assert len(history) == 2
    assert history[1]["source"] == WATERING_EVENT_SOURCE_AUTO

    # Follow-up soak-in jump 10 min after auto-water is suppressed by 6h cooldown
    current_time += timedelta(minutes=10)
    hass.states.async_set("sensor.cooldown_soil", "60")
    await _drain_tasks()
    assert len(coordinator.data["flowers"]["f_cooldown"]["watering_history"]) == 2

    assert await async_unload_entry(hass, config_entry) is True


async def test_auto_water_handles_unavailable_states_and_cleanup(
    hass: Any,
    config_entry: Any,
) -> None:
    """Unavailable/unknown/non-numeric states do not crash or false-trigger; buffers clean up."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    current_time = datetime(2026, 7, 10, 14, 0, 0, tzinfo=UTC)
    coordinator._now_utc = lambda: current_time  # type: ignore[method-assign]

    hass.states.async_set("sensor.flaky_soil", "unavailable")
    await coordinator.async_upsert_flower(
        {
            "id": "f_flaky",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Flaky Sensor Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "moisture_entity_id": "sensor.flaky_soil",
            "auto_water_detection_enabled": True,
        }
    )

    # First real numeric reading after unavailable must NOT trigger
    current_time += timedelta(minutes=2)
    hass.states.async_set("sensor.flaky_soil", "55")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_flaky"]["watering_history"] == []

    # Invalid / unknown / unavailable transitions do not crash or poison window
    for bad in ("unknown", "unavailable", "not_a_number", "nan", "inf"):
        current_time += timedelta(minutes=1)
        hass.states.async_set("sensor.flaky_soil", bad)
        await _drain_tasks()

    current_time += timedelta(minutes=2)
    hass.states.async_set("sensor.flaky_soil", "56")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_flaky"]["watering_history"] == []

    # Changing sensor resets buffer for the flower
    assert "f_flaky" in coordinator._moisture_history
    await coordinator.async_upsert_flower(
        {
            "id": "f_flaky",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Flaky Sensor Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "moisture_entity_id": "sensor.new_soil",
            "auto_water_detection_enabled": True,
        }
    )
    assert coordinator._moisture_history["f_flaky"][0] == "sensor.new_soil"

    # Deleting flower removes its rolling buffer
    await coordinator.async_delete_flower("f_flaky")
    assert "f_flaky" not in coordinator._moisture_history

    # Unload clears all rolling buffers and pending sets
    await coordinator.async_upsert_flower(
        {
            "id": "f_unload",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Unload Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "moisture_entity_id": "sensor.unload_soil",
            "auto_water_detection_enabled": True,
        }
    )
    assert "f_unload" in coordinator._moisture_history
    assert await async_unload_entry(hass, config_entry) is True
    assert coordinator._moisture_history == {}
    assert coordinator._pending_auto_water_flowers == {}


async def test_auto_water_rolls_back_in_memory_flower_on_save_failure(
    hass: Any,
    config_entry: Any,
) -> None:
    """If storage.async_save raises, in-memory flower state is rolled back."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    current_time = datetime(2026, 7, 10, 12, 0, 0, tzinfo=UTC)
    coordinator._now_utc = lambda: current_time  # type: ignore[method-assign]

    hass.states.async_set("sensor.rollback_soil", "20")
    await coordinator.async_upsert_flower(
        {
            "id": "f_rollback",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Rollback Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.rollback_soil",
            "auto_water_detection_enabled": True,
        }
    )
    await coordinator.async_snooze_flower("f_rollback", days=2)
    snoozed_before = coordinator.data["flowers"]["f_rollback"]["snoozed_until"]
    updated_before = coordinator.data["flowers"]["f_rollback"]["updated_at"]

    async def _failing_save(_data: dict[str, Any]) -> dict[str, Any]:
        raise OSError("disk full")

    coordinator.storage.async_save = _failing_save  # type: ignore[method-assign]

    token = object()
    coordinator._pending_auto_water_flowers["f_rollback"] = token
    with pytest.raises(OSError, match="disk full"):
        await coordinator._async_record_auto_watering(
            "f_rollback", 20.0, 42.0, current_time + timedelta(minutes=5), token
        )

    flower_after = coordinator.data["flowers"]["f_rollback"]
    assert flower_after["watering_history"] == []
    assert flower_after["snoozed_until"] == snoozed_before
    assert flower_after["updated_at"] == updated_before
    assert "f_rollback" not in coordinator._pending_auto_water_flowers

    assert await async_unload_entry(hass, config_entry) is True


async def test_auto_water_ignores_readings_collected_before_enabling(
    hass: Any,
    config_entry: Any,
) -> None:
    """Readings recorded while detection is disabled must not trigger after enabling."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    current_time = datetime(2026, 7, 10, 15, 0, 0, tzinfo=UTC)
    coordinator._now_utc = lambda: current_time  # type: ignore[method-assign]

    hass.states.async_set("sensor.pre_enable_soil", "20")
    await coordinator.async_upsert_flower(
        {
            "id": "f_pre_enable",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Pre-Enable Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.pre_enable_soil",
            "auto_water_detection_enabled": False,
        }
    )

    # Moisture jumps while detection is OFF
    current_time += timedelta(minutes=5)
    hass.states.async_set("sensor.pre_enable_soil", "45")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_pre_enable"]["watering_history"] == []
    assert "f_pre_enable" not in coordinator._moisture_history

    # User enables detection 5 minutes later; a tiny +1% tick must NOT compare against old 20%
    current_time += timedelta(minutes=5)
    await coordinator.async_upsert_flower(
        {
            "id": "f_pre_enable",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Pre-Enable Plant",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
            "moisture_entity_id": "sensor.pre_enable_soil",
            "auto_water_detection_enabled": True,
        }
    )
    current_time += timedelta(minutes=2)
    hass.states.async_set("sensor.pre_enable_soil", "46")
    await _drain_tasks()
    assert coordinator.data["flowers"]["f_pre_enable"]["watering_history"] == []

    assert await async_unload_entry(hass, config_entry) is True


async def test_auto_water_stale_task_does_not_clear_newer_pending_guard(
    hass: Any,
    config_entry: Any,
) -> None:
    """An older task's finally block must not clear a newer task's pending guard token."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    now = datetime(2026, 7, 10, 16, 0, 0, tzinfo=UTC)
    old_token = object()
    new_token = object()
    coordinator._pending_auto_water_flowers["f_guard"] = new_token

    # Simulate an older task finishing after unload/reload when new_token is now active
    await coordinator._async_record_auto_watering("f_guard", 20.0, 40.0, now, old_token)
    assert coordinator._pending_auto_water_flowers.get("f_guard") is new_token

    assert await async_unload_entry(hass, config_entry) is True


async def test_coordinator_transactions_roll_back_on_save_failure(
    hass: Any,
    config_entry: Any,
) -> None:
    """Manual watering, flower upsert, and flower delete all roll back on save failure."""
    assert await async_setup_entry(hass, config_entry) is True
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][config_entry.entry_id]

    await coordinator.async_upsert_flower(
        {
            "id": "f_tx",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Original Name",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "watering_interval_days": 7,
        }
    )

    deleted_disk_photos: list[str] = []

    async def _track_delete_photos(_hass: Any, fid: str) -> None:
        deleted_disk_photos.append(fid)

    async def _failing_save(_data: dict[str, Any]) -> dict[str, Any]:
        raise OSError("storage write failed")

    coordinator.photo_store.async_delete_flower_photos = _track_delete_photos  # type: ignore[method-assign]
    coordinator.storage.async_save = _failing_save  # type: ignore[method-assign]

    # Failed manual watering rolls back watering_history
    with pytest.raises(OSError, match="storage write failed"):
        await coordinator.async_water_flower("f_tx", note="Should roll back")
    assert coordinator.data["flowers"]["f_tx"]["watering_history"] == []

    # Failed flower upsert rolls back name/position edits
    with pytest.raises(OSError, match="storage write failed"):
        await coordinator.async_upsert_flower(
            {
                "id": "f_tx",
                "floor_id": DEFAULT_FLOOR_ID,
                "name": "Mutated Name",
                "x": 2.0,
                "y": 2.0,
                "diameter_m": 0.3,
            }
        )
    assert coordinator.data["flowers"]["f_tx"]["name"] == "Original Name"

    # Failed flower delete rolls back removal AND does not delete disk photos
    with pytest.raises(OSError, match="storage write failed"):
        await coordinator.async_delete_flower("f_tx")
    assert "f_tx" in coordinator.data["flowers"]
    assert deleted_disk_photos == []

    assert await async_unload_entry(hass, config_entry) is True
