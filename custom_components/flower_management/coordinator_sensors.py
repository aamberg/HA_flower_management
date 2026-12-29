"""Sensor listeners, auto-watering detection, NFC tag handling, and status aggregation mixin."""

from __future__ import annotations

import math
from collections import deque
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any
from uuid import uuid4

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import async_track_state_change_event

from .const import (
    AUTO_WATER_COOLDOWN_HOURS,
    AUTO_WATER_MAX_BUFFER_READINGS,
    AUTO_WATER_MOISTURE_JUMP_PCT,
    AUTO_WATER_WINDOW_MINUTES,
    CONF_NFC_AUTO_WATER,
    EVENT_FLOWER_TAG_SCANNED,
    MAX_NFC_TAG_ID_LENGTH,
    MAX_WATERING_HISTORY_PER_FLOWER,
    PANEL_URL_PATH,
    WATERING_EVENT_SOURCE_AUTO,
    WATERING_EVENT_SOURCE_NFC,
)
from .status import (
    compute_flower_status,
    compute_room_status,
    compute_zone_status,
    format_iso_utc,
    parse_iso_datetime,
    resolve_flower_climate_metrics,
)

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry


def _parse_numeric_state(state_obj: Any) -> float | None:
    """Parse a finite numeric reading from an HA State object, or return None."""
    if state_obj is None:
        return None
    raw_state = getattr(state_obj, "state", None)
    if raw_state in (None, "", "unknown", "unavailable"):
        return None
    try:
        value = float(raw_state)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(value):
        return None
    return value


def _is_in_auto_water_cooldown(flower: dict[str, Any], now_utc: datetime) -> bool:
    """Return True if the flower was watered within the auto-watering cooldown window."""
    latest_dt: datetime | None = None
    for event in flower.get("watering_history") or []:
        if not isinstance(event, dict):
            continue
        parsed = parse_iso_datetime(event.get("timestamp"))
        if parsed is not None and (latest_dt is None or parsed > latest_dt):
            latest_dt = parsed
    if latest_dt is None:
        return False
    return (now_utc - latest_dt) < timedelta(hours=AUTO_WATER_COOLDOWN_HOURS)


class _CoordinatorSensorMixin:
    """Mixin handling HA state listeners, auto-watering, NFC tags, and computed statuses."""

    if TYPE_CHECKING:
        hass: HomeAssistant
        entry: ConfigEntry
        data: dict[str, Any]
        last_scanned_tag: dict[str, str] | None
        _unloaded: bool
        _unsub_moisture: Callable[[], None] | None
        _moisture_history: dict[str, tuple[str, deque[tuple[datetime, float]]]]
        _pending_auto_water_flowers: dict[str, object]

        def _now_utc(self) -> datetime: ...
        def _notify_listeners(self) -> None: ...
        def _schedule_next_status_transition(self, now: datetime | None = None) -> None: ...
        def _transaction(self) -> AbstractAsyncContextManager[None]: ...
        async def _async_persist_and_notify(self) -> None: ...
        def get_location(self) -> dict[str, Any]: ...
        async def async_water_flower(
            self,
            flower_id: str,
            timestamp: str | None = None,
            note: str | None = None,
            source: str = ...,
        ) -> dict[str, Any]: ...

    @callback
    def _refresh_moisture_listeners(self) -> None:
        """Subscribe to state changes for all linked moisture and climate entities."""
        if self._unsub_moisture is not None:
            self._unsub_moisture()
            self._unsub_moisture = None
        if self._unloaded:
            return

        tracked: set[str] = {
            str(flower["moisture_entity_id"])
            for flower in self.data.get("flowers", {}).values()
            if flower.get("moisture_entity_id")
        }
        for floor in self.data.get("floors", []):
            for room in floor.get("rooms", {}).values():
                if room.get("temperature_entity_id"):
                    tracked.add(str(room["temperature_entity_id"]))
                if room.get("humidity_entity_id"):
                    tracked.add(str(room["humidity_entity_id"]))
            for zone in floor.get("zones", {}).values():
                if zone.get("temperature_entity_id"):
                    tracked.add(str(zone["temperature_entity_id"]))
                if zone.get("humidity_entity_id"):
                    tracked.add(str(zone["humidity_entity_id"]))
            for wall in floor.get("walls", {}).values():
                for opening in wall.get("openings") or []:
                    if opening.get("contact_entity_id"):
                        tracked.add(str(opening["contact_entity_id"]))

        entity_ids = sorted(tracked)
        if entity_ids:
            self._unsub_moisture = async_track_state_change_event(
                self.hass,
                entity_ids,
                self._handle_moisture_event,
            )
        self._sync_moisture_buffers()

    @callback
    def _sync_moisture_buffers(self) -> None:
        """Keep per-flower moisture rolling buffers aligned with current flowers/sensors."""
        flowers = self.data.get("flowers", {})
        active_ids = set(flowers.keys())
        for stale_fid in list(self._moisture_history.keys()):
            if stale_fid not in active_ids:
                self._moisture_history.pop(stale_fid, None)

        now_utc = self._now_utc()
        for flower_id, flower in flowers.items():
            entity_id = flower.get("moisture_entity_id")
            if not entity_id or not flower.get("auto_water_detection_enabled"):
                self._moisture_history.pop(flower_id, None)
                continue
            entity_str = str(entity_id)
            existing = self._moisture_history.get(flower_id)
            if existing is None or existing[0] != entity_str:
                buf: deque[tuple[datetime, float]] = deque()
                current = self.get_moisture_value(entity_str)
                if current is not None:
                    buf.append((now_utc, current))
                self._moisture_history[flower_id] = (entity_str, buf)

    def _process_moisture_reading(
        self,
        entity_id: str,
        reading: float,
        now_utc: datetime,
    ) -> None:
        """Update rolling moisture buffers for matching flowers and trigger auto-watering."""
        cutoff = now_utc - timedelta(minutes=AUTO_WATER_WINDOW_MINUTES)
        for flower_id, flower in self.data.get("flowers", {}).items():
            if flower.get("moisture_entity_id") != entity_id:
                continue
            if not flower.get("auto_water_detection_enabled"):
                self._moisture_history.pop(flower_id, None)
                continue
            entry = self._moisture_history.get(flower_id)
            if entry is None or entry[0] != entity_id:
                buf: deque[tuple[datetime, float]] = deque()
                self._moisture_history[flower_id] = (entity_id, buf)
            else:
                buf = entry[1]

            while buf and buf[0][0] < cutoff:
                buf.popleft()

            prev_min = min((val for _, val in buf), default=None)
            buf.append((now_utc, reading))
            while len(buf) > AUTO_WATER_MAX_BUFFER_READINGS:
                buf.popleft()

            if (
                prev_min is None
                or (reading - prev_min) < AUTO_WATER_MOISTURE_JUMP_PCT
                or flower_id in self._pending_auto_water_flowers
                or _is_in_auto_water_cooldown(flower, now_utc)
            ):
                continue

            buf.clear()
            buf.append((now_utc, reading))
            pending_token = object()
            self._pending_auto_water_flowers[flower_id] = pending_token
            self.hass.async_create_task(
                self._async_record_auto_watering(
                    flower_id, prev_min, reading, now_utc, pending_token
                )
            )

    @callback
    def _handle_moisture_event(self, event: Event) -> None:
        """Broadcast updated statuses, track moisture rolling windows, and detect watering."""
        if self._unloaded:
            return

        event_data = event.data if isinstance(event.data, dict) else {}
        entity_id = event_data.get("entity_id")
        reading = _parse_numeric_state(event_data.get("new_state"))

        if isinstance(entity_id, str) and entity_id and reading is not None:
            self._process_moisture_reading(entity_id, reading, self._now_utc())

        if any(
            flower.get("adaptive_watering_enabled")
            for flower in self.data.get("flowers", {}).values()
        ):
            self._schedule_next_status_transition()
        self._notify_listeners()

    async def _async_record_auto_watering(
        self,
        flower_id: str,
        prev_min: float,
        current_value: float,
        recorded_at: datetime,
        pending_token: object,
    ) -> None:
        """Persist an auto-detected watering event under lock with rollback on save error."""
        try:
            async with self._transaction():
                if self._unloaded:
                    return
                flower = self.data.get("flowers", {}).get(flower_id)
                if flower is None or not flower.get("auto_water_detection_enabled"):
                    return
                if _is_in_auto_water_cooldown(flower, recorded_at):
                    return

                ts_iso = format_iso_utc(recorded_at)
                event: dict[str, Any] = {
                    "id": f"water_{uuid4().hex[:8]}",
                    "timestamp": ts_iso,
                    "source": WATERING_EVENT_SOURCE_AUTO,
                    "note": (
                        f"Auto-detected from moisture sensor "
                        f"({round(prev_min)}% -> {round(current_value)}%)"
                    ),
                }
                history = flower.setdefault("watering_history", [])
                history.append(event)
                if len(history) > MAX_WATERING_HISTORY_PER_FLOWER:
                    del history[: len(history) - MAX_WATERING_HISTORY_PER_FLOWER]
                flower.pop("snoozed_until", None)
                flower["updated_at"] = format_iso_utc(self._now_utc())
                await self._async_persist_and_notify()
        finally:
            if self._pending_auto_water_flowers.get(flower_id) is pending_token:
                self._pending_auto_water_flowers.pop(flower_id, None)

    @callback
    def _handle_tag_scanned(self, event: Event) -> None:
        """Handle HA tag_scanned events: record capture and trigger matching flower."""
        if self._unloaded:
            return
        raw_tag_id = event.data.get("tag_id") if isinstance(event.data, dict) else None
        if not isinstance(raw_tag_id, str):
            return
        tag_id = raw_tag_id.strip()[:MAX_NFC_TAG_ID_LENGTH]
        if not tag_id:
            return

        now_iso = format_iso_utc(datetime.now(UTC))
        self.last_scanned_tag = {
            "tag_id": tag_id,
            "scanned_at": now_iso,
        }

        matched_flower_id: str | None = None
        matched_flower: dict[str, Any] | None = None
        for flower_id, flower in self.data.get("flowers", {}).items():
            if flower.get("nfc_tag_id") == tag_id:
                matched_flower_id = flower_id
                matched_flower = flower
                break

        if matched_flower_id is None or matched_flower is None:
            self._notify_listeners()
            return

        auto_water = bool((self.entry.options or {}).get(CONF_NFC_AUTO_WATER, False))
        flower_name = str(matched_flower.get("name") or matched_flower_id)
        if auto_water:
            self.hass.async_create_task(
                self._async_handle_matched_tag_auto_water(matched_flower_id, flower_name, tag_id)
            )
            return

        self.hass.bus.async_fire(
            EVENT_FLOWER_TAG_SCANNED,
            {
                "flower_id": matched_flower_id,
                "flower_name": flower_name,
                "tag_id": tag_id,
                "panel_url": f"/{PANEL_URL_PATH}?flower={matched_flower_id}",
                "auto_watered": False,
            },
        )
        self._notify_listeners()

    async def _async_handle_matched_tag_auto_water(
        self,
        flower_id: str,
        flower_name: str,
        tag_id: str,
    ) -> None:
        """Auto-water a matched flower and fire flower_management_tag_scanned."""
        auto_watered = False
        try:
            await self.async_water_flower(
                flower_id,
                note="NFC tag scan",
                source=WATERING_EVENT_SOURCE_NFC,
            )
            auto_watered = True
        except KeyError:
            self._notify_listeners()

        self.hass.bus.async_fire(
            EVENT_FLOWER_TAG_SCANNED,
            {
                "flower_id": flower_id,
                "flower_name": flower_name,
                "tag_id": tag_id,
                "panel_url": f"/{PANEL_URL_PATH}?flower={flower_id}",
                "auto_watered": auto_watered,
            },
        )

    def get_moisture_value(self, entity_id: str | None) -> float | None:
        """Read numeric soil moisture value from Home Assistant state machine."""
        if not entity_id:
            return None
        return _parse_numeric_state(self.hass.states.get(entity_id))

    def get_climate_reading(self, entity_id: str | None) -> dict[str, Any] | None:
        """Read a live climate sensor reading (temperature/humidity) from HA state."""
        if not entity_id:
            return None
        state_obj = self.hass.states.get(entity_id)
        if state_obj is None:
            return {
                "entity_id": entity_id,
                "value": None,
                "unit": None,
                "available": False,
            }
        unit_raw = state_obj.attributes.get("unit_of_measurement")
        unit = str(unit_raw) if isinstance(unit_raw, str) and unit_raw else None
        value = _parse_numeric_state(state_obj)
        if value is None:
            return {
                "entity_id": entity_id,
                "value": None,
                "unit": unit,
                "available": False,
            }
        return {
            "entity_id": entity_id,
            "value": value,
            "unit": unit,
            "available": True,
        }

    def get_flower_statuses(
        self,
        now: datetime | None = None,
        *,
        room_climate: dict[str, dict[str, Any]] | None = None,
        zone_climate: dict[str, dict[str, Any]] | None = None,
    ) -> dict[str, dict[str, Any]]:
        """Compute runtime status for every flower."""
        resolved_room_climate = (
            room_climate if room_climate is not None else self.get_room_climate()
        )
        resolved_zone_climate = (
            zone_climate if zone_climate is not None else self.get_zone_climate()
        )
        latitude = self.get_location().get("latitude")
        statuses: dict[str, dict[str, Any]] = {}
        for flower_id, flower in self.data.get("flowers", {}).items():
            moisture_val = self.get_moisture_value(flower.get("moisture_entity_id"))
            temp_c, humidity_pct = resolve_flower_climate_metrics(
                flower,
                room_climate=resolved_room_climate,
                zone_climate=resolved_zone_climate,
            )
            statuses[flower_id] = compute_flower_status(
                flower,
                moisture_value=moisture_val,
                now=now,
                latitude=latitude,
                temperature_c=temp_c,
                humidity_pct=humidity_pct,
            )
        return statuses

    def get_room_statuses(
        self,
        flower_statuses: dict[str, dict[str, Any]] | None = None,
    ) -> dict[str, dict[str, Any]]:
        """Compute runtime aggregate status for every room across all floors."""
        statuses_by_flower = (
            flower_statuses if flower_statuses is not None else self.get_flower_statuses()
        )
        flowers = self.data.get("flowers", {})
        room_statuses: dict[str, dict[str, Any]] = {}
        for floor in self.data.get("floors", []):
            for room_id in floor.get("rooms", {}):
                room_statuses[room_id] = compute_room_status(room_id, flowers, statuses_by_flower)
        return room_statuses

    def get_zone_statuses(
        self,
        flower_statuses: dict[str, dict[str, Any]] | None = None,
    ) -> dict[str, dict[str, Any]]:
        """Compute runtime aggregate status for every zone across all floors."""
        statuses_by_flower = (
            flower_statuses if flower_statuses is not None else self.get_flower_statuses()
        )
        flowers = self.data.get("flowers", {})
        zone_statuses: dict[str, dict[str, Any]] = {}
        for floor in self.data.get("floors", []):
            for zone_id in floor.get("zones", {}):
                zone_statuses[zone_id] = compute_zone_status(zone_id, flowers, statuses_by_flower)
        return zone_statuses

    def get_room_climate(self) -> dict[str, dict[str, Any]]:
        """Compute live temperature and humidity readings for every room."""
        room_climate: dict[str, dict[str, Any]] = {}
        for floor in self.data.get("floors", []):
            for room_id, room in floor.get("rooms", {}).items():
                room_climate[room_id] = {
                    "temperature": self.get_climate_reading(room.get("temperature_entity_id")),
                    "humidity": self.get_climate_reading(room.get("humidity_entity_id")),
                }
        return room_climate

    def get_zone_climate(self) -> dict[str, dict[str, Any]]:
        """Compute live temperature and humidity readings for every zone."""
        zone_climate: dict[str, dict[str, Any]] = {}
        for floor in self.data.get("floors", []):
            for zone_id, zone in floor.get("zones", {}).items():
                zone_climate[zone_id] = {
                    "temperature": self.get_climate_reading(zone.get("temperature_entity_id")),
                    "humidity": self.get_climate_reading(zone.get("humidity_entity_id")),
                }
        return zone_climate

    def get_opening_state(self, opening: dict[str, Any]) -> dict[str, Any]:
        """Resolve live open/closed state for a wall opening from HA or default."""
        default_open = opening.get("kind") == "door"
        entity_id = opening.get("contact_entity_id")
        if not entity_id:
            return {
                "is_open": default_open,
                "source": "default",
                "entity_id": None,
                "available": False,
            }
        state_obj = self.hass.states.get(entity_id)
        if state_obj is None or state_obj.state not in ("on", "off"):
            return {
                "is_open": default_open,
                "source": "default",
                "entity_id": str(entity_id),
                "available": False,
            }
        return {
            "is_open": state_obj.state == "on",
            "source": "sensor",
            "entity_id": str(entity_id),
            "available": True,
        }

    def get_opening_states(self) -> dict[str, dict[str, Any]]:
        """Compute live open/closed states for every wall opening across all floors."""
        opening_states: dict[str, dict[str, Any]] = {}
        for floor in self.data.get("floors", []):
            for wall in floor.get("walls", {}).values():
                for opening in wall.get("openings") or []:
                    opening_id = opening.get("id")
                    if opening_id:
                        opening_states[str(opening_id)] = self.get_opening_state(opening)
        return opening_states
