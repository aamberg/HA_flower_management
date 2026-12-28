"""Lifecycle, reload, and listener-ownership tests for Flower Management (Issue #145)."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import pytest
from homeassistant.components.websocket_api import ActiveConnection
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from custom_components.flower_management import (
    async_setup_entry,
    async_unload_entry,
)
from custom_components.flower_management.const import (
    CONF_ENABLE_CALENDAR,
    CONF_ENABLE_TODO,
    DOMAIN,
    EVENT_TAG_SCANNED,
    SIGNAL_STATE_UPDATED,
)
from custom_components.flower_management.coordinator import FlowerManagementCoordinator
from custom_components.flower_management.storage import FlowerManagementStorage
from custom_components.flower_management.websocket_api import ws_subscribe


@pytest.mark.asyncio
async def test_ws_subscribe_survives_config_entry_reload(tmp_path: Path) -> None:
    """Connected WS subscribers keep receiving live updates across config-entry reloads."""
    hass = HomeAssistant(tmp_path)
    entry = ConfigEntry(
        entry_id="entry_reload_ws",
        options={CONF_ENABLE_CALENDAR: True, CONF_ENABLE_TODO: True},
    )
    assert await async_setup_entry(hass, entry)

    conn = ActiveConnection()
    ws_subscribe(hass, conn, {"id": 1, "type": f"{DOMAIN}/subscribe"})
    assert 1 in conn.subscriptions
    assert conn.sent_messages[-1]["type"] == "result"
    assert conn.sent_messages[-1]["success"] is True

    old_coordinator = hass.data[DOMAIN][entry.entry_id]
    count_before_reload = len(conn.sent_messages)

    # Simulate toggling Calendar off -> config entry reload (unload + setup)
    entry.options = {CONF_ENABLE_CALENDAR: False, CONF_ENABLE_TODO: True}
    assert await async_unload_entry(hass, entry)
    assert await async_setup_entry(hass, entry)

    new_coordinator = hass.data[DOMAIN][entry.entry_id]
    assert new_coordinator is not old_coordinator

    # Post-reload broadcast should have been delivered to the existing WS subscriber
    assert len(conn.sent_messages) > count_before_reload
    assert conn.sent_messages[-1]["type"] == "event"

    # Subsequent mutations on the new coordinator still push to the same WS subscriber
    count_before_mutation = len(conn.sent_messages)
    await new_coordinator.async_upsert_flower(
        {
            "floor_id": "floor_1",
            "name": "Reload Orchid",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
        }
    )
    assert len(conn.sent_messages) > count_before_mutation
    latest_event = conn.sent_messages[-1]
    assert latest_event["type"] == "event"
    flowers = latest_event["event"]["data"]["flowers"]
    assert any(f["name"] == "Reload Orchid" for f in flowers.values())

    # Unsubscribing cleanly detaches from the dispatcher
    conn.subscriptions[1]()
    assert hass._dispatcher_signals.get(SIGNAL_STATE_UPDATED) is not None
    count_after_unsub = len(conn.sent_messages)
    await new_coordinator.async_upsert_flower(
        {
            "floor_id": "floor_1",
            "name": "After Unsub",
            "x": 2.0,
            "y": 2.0,
            "diameter_m": 0.3,
        }
    )
    assert len(conn.sent_messages) == count_after_unsub

    await async_unload_entry(hass, entry)


@pytest.mark.asyncio
async def test_unload_waits_for_inflight_write_and_prevents_listener_reattachment(
    tmp_path: Path,
) -> None:
    """async_unload() acquires self._lock and ensures no moisture/timer listeners leak."""
    hass = HomeAssistant(tmp_path)
    entry = ConfigEntry(entry_id="entry_unload_race")
    coordinator = FlowerManagementCoordinator(hass, entry)
    await coordinator.async_load()

    save_started = asyncio.Event()
    release_save = asyncio.Event()
    original_save = coordinator.storage.async_save

    async def _slow_save(data: dict[str, Any]) -> dict[str, Any]:
        save_started.set()
        await release_save.wait()
        return await original_save(data)

    coordinator.storage.async_save = _slow_save  # type: ignore[method-assign]

    write_task = asyncio.create_task(
        coordinator.async_upsert_flower(
            {
                "floor_id": "floor_1",
                "name": "Moisture Fern",
                "x": 1.0,
                "y": 1.0,
                "diameter_m": 0.3,
                "moisture_entity_id": "sensor.fern_moisture",
                "moisture_low_threshold": 30,
            }
        )
    )
    await save_started.wait()

    unload_task = asyncio.create_task(coordinator.async_unload())
    # Give unload_task a chance to block on self._lock
    await asyncio.sleep(0)
    assert not unload_task.done()

    # Release the in-flight write; unload must then complete and detach everything
    release_save.set()
    await asyncio.gather(write_task, unload_task)

    assert coordinator._unloaded is True
    assert coordinator._unsub_moisture is None
    assert coordinator._unsub_status_timer is None
    assert coordinator._unsub_tag_scanned is None
    assert hass.states._listeners == []
    assert getattr(hass, "_point_in_time_listeners", []) == []
    assert hass.bus._listeners.get(EVENT_TAG_SCANNED, []) == []

    # Direct post-unload call to _refresh_moisture_listeners must remain a no-op
    coordinator._refresh_moisture_listeners()
    assert coordinator._unsub_moisture is None
    assert hass.states._listeners == []


@pytest.mark.asyncio
async def test_failed_platform_setup_rolls_back_coordinator_listeners(
    tmp_path: Path,
) -> None:
    """If async_forward_entry_setups raises, async_setup_entry unloads coordinator listeners."""
    hass = HomeAssistant(tmp_path)
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()
    data["flowers"]["f1"] = {
        "id": "f1",
        "floor_id": "floor_1",
        "room_id": None,
        "zone_id": None,
        "name": "Rollback Rose",
        "x": 1.0,
        "y": 1.0,
        "z": 0.0,
        "diameter_m": 0.3,
        "watering_interval_days": 5,
        "due_soon_hours": 24,
        "moisture_entity_id": "sensor.rose_moisture",
        "moisture_low_threshold": 25,
        "watering_history": [],
        "photos": [],
        "care_info": None,
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
    }
    await storage.async_save(data)

    entry = ConfigEntry(entry_id="entry_fail_setup")

    async def _boom(*_args: Any, **_kwargs: Any) -> None:
        raise RuntimeError("Simulated platform setup failure")

    hass.config_entries.async_forward_entry_setups = _boom  # type: ignore[method-assign]

    with pytest.raises(RuntimeError, match="Simulated platform setup failure"):
        await async_setup_entry(hass, entry)

    assert entry.entry_id not in hass.data.get(DOMAIN, {})
    assert entry.runtime_data is None
    assert hass.states._listeners == []
    assert hass.bus._listeners.get(EVENT_TAG_SCANNED, []) == []
    assert getattr(hass, "_point_in_time_listeners", []) == []


@pytest.mark.asyncio
async def test_disabling_calendar_and_todo_removes_orphaned_registry_entities(
    tmp_path: Path,
) -> None:
    """Disabling Calendar/To-Do in options removes their entity registry entries on reload."""
    hass = HomeAssistant(tmp_path)
    entry = ConfigEntry(
        entry_id="entry_optional_cleanup",
        options={CONF_ENABLE_CALENDAR: True, CONF_ENABLE_TODO: True},
    )
    assert await async_setup_entry(hass, entry)

    ent_reg = hass._entity_registry
    calendar_eid = ent_reg.async_get_entity_id("calendar", DOMAIN, f"{DOMAIN}_watering_calendar")
    todo_eid = ent_reg.async_get_entity_id("todo", DOMAIN, f"{DOMAIN}_care_todo")
    assert calendar_eid is not None
    assert todo_eid is not None

    # Disable both optional platforms and reload
    entry.options = {CONF_ENABLE_CALENDAR: False, CONF_ENABLE_TODO: False}
    assert await async_unload_entry(hass, entry)
    assert await async_setup_entry(hass, entry)

    assert ent_reg.async_get_entity_id("calendar", DOMAIN, f"{DOMAIN}_watering_calendar") is None
    assert ent_reg.async_get_entity_id("todo", DOMAIN, f"{DOMAIN}_care_todo") is None
    assert calendar_eid not in ent_reg.entities
    assert todo_eid not in ent_reg.entities
    # Base sensor entities are still registered
    assert any(eid.startswith("sensor.") for eid in ent_reg.entities)

    await async_unload_entry(hass, entry)
