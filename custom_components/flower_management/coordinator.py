"""Central coordinator managing floorplan/flower state, moisture listeners, and events."""

from __future__ import annotations

import asyncio
import math
from collections import deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import uuid4

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_point_in_time, async_track_state_change_event

from .ai_service import async_generate_plant_advice
from .blueprint_store import BlueprintStore
from .const import (
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_OPENAI,
    AUTO_WATER_COOLDOWN_HOURS,
    AUTO_WATER_MAX_BUFFER_READINGS,
    AUTO_WATER_MOISTURE_JUMP_PCT,
    AUTO_WATER_WINDOW_MINUTES,
    BLUEPRINT_MAX_METERS_PER_PX,
    BLUEPRINT_MAX_OFFSET_M,
    BLUEPRINT_MAX_OPACITY,
    BLUEPRINT_MIN_METERS_PER_PX,
    BLUEPRINT_MIN_OFFSET_M,
    BLUEPRINT_MIN_OPACITY,
    BLUEPRINT_VALID_ROTATIONS,
    CONF_AI_API_KEY,
    CONF_AI_PROVIDER,
    CONF_DEFAULT_DUE_SOON_HOURS,
    CONF_DEFAULT_WALL_HEIGHT_M,
    CONF_DEFAULT_WALL_THICKNESS_M,
    CONF_NFC_AUTO_WATER,
    CONF_PANEL_THEME,
    DEFAULT_DUE_SOON_HOURS,
    DEFAULT_FLOWER_DIAMETER_M,
    DEFAULT_FLOWER_Z_M,
    DEFAULT_NORTH_ANGLE_DEG,
    DEFAULT_PLACEABLE_DEPTH_M,
    DEFAULT_PLACEABLE_HEIGHT_M,
    DEFAULT_PLACEABLE_WIDTH_M,
    DEFAULT_WALL_HEIGHT_M,
    DEFAULT_WALL_THICKNESS_M,
    EVENT_FLOWER_TAG_SCANNED,
    EVENT_TAG_SCANNED,
    MAX_FLOWER_HEIGHT_M,
    MAX_MILESTONE_LABEL_LENGTH,
    MAX_MILESTONE_PHOTOS_PER_FLOWER,
    MAX_NFC_TAG_ID_LENGTH,
    MAX_PHOTOS_PER_FLOWER,
    MAX_PLACEABLES,
    MAX_SNOOZE_DAYS,
    MAX_WATERING_HISTORY_PER_FLOWER,
    MIN_FLOWER_HEIGHT_M,
    PANEL_THEME_AUTO,
    PANEL_THEMES,
    PANEL_URL_PATH,
    PLACEABLE_KINDS,
    SIGNAL_STATE_UPDATED,
    WATERING_EVENT_SOURCE_AUTO,
    WATERING_EVENT_SOURCE_MANUAL,
    WATERING_EVENT_SOURCE_NFC,
    WATERING_EVENT_SOURCES,
)
from .photo_store import PhotoNotFoundError, PhotoStore, PhotoValidationError
from .status import (
    compute_flower_status,
    compute_next_status_transition,
    compute_room_status,
    compute_zone_status,
    find_room_for_point,
    find_zone_for_point,
    format_iso_utc,
    parse_iso_datetime,
    resolve_flower_climate_metrics,
)
from .storage import (
    FlowerManagementStorage,
    create_default_floor,
    normalize_care_info,
    normalize_hex_color,
    normalize_north_angle_deg,
    round_m,
)

_UNSET = object()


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


class FlowerManagementCoordinator:
    """Manage Flower Management state, persistence, moisture tracking, and broadcasts."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: ConfigEntry,
        storage: FlowerManagementStorage | None = None,
        photo_store: PhotoStore | None = None,
        blueprint_store: BlueprintStore | None = None,
    ) -> None:
        """Initialize the coordinator."""
        self.hass = hass
        self.entry = entry
        self.storage = storage or FlowerManagementStorage(hass)
        self.photo_store = photo_store or PhotoStore.from_hass(hass)
        self.blueprint_store = blueprint_store or BlueprintStore.from_hass(hass)
        self.data: dict[str, Any] = {}
        self.last_scanned_tag: dict[str, str] | None = None
        self._lock = asyncio.Lock()
        self._unloaded = False
        self._listeners: set[Callable[[], None]] = set()
        self._unsub_moisture: Callable[[], None] | None = None
        self._unsub_tag_scanned: Callable[[], None] | None = None
        self._unsub_status_timer: Callable[[], None] | None = None
        self._moisture_history: dict[str, tuple[str, deque[tuple[datetime, float]]]] = {}
        self._pending_auto_water_flowers: dict[str, object] = {}

    def _now_utc(self) -> datetime:
        """Return current UTC datetime (overridable in tests)."""
        return datetime.now(UTC)

    async def async_load(self) -> dict[str, Any]:
        """Load persisted data and attach moisture, NFC tag, and status transition listeners."""
        async with self._lock:
            self._unloaded = False
            self.data = await self.storage.async_load()
            self._refresh_moisture_listeners()
            self._schedule_next_status_transition()
            if self._unsub_tag_scanned is None:
                self._unsub_tag_scanned = self.hass.bus.async_listen(
                    EVENT_TAG_SCANNED, self._handle_tag_scanned
                )
        return self.data

    async def async_unload(self) -> None:
        """Detach listeners and timers on integration unload."""
        async with self._lock:
            self._unloaded = True
            if self._unsub_status_timer is not None:
                self._unsub_status_timer()
                self._unsub_status_timer = None
            if self._unsub_moisture is not None:
                self._unsub_moisture()
                self._unsub_moisture = None
            if self._unsub_tag_scanned is not None:
                self._unsub_tag_scanned()
                self._unsub_tag_scanned = None
            self._moisture_history.clear()
            self._pending_auto_water_flowers.clear()
            self._listeners.clear()

    @callback
    def _schedule_next_status_transition(self, now: datetime | None = None) -> None:
        """Schedule a one-shot timer for the earliest upcoming time-driven status change."""
        if self._unsub_status_timer is not None:
            self._unsub_status_timer()
            self._unsub_status_timer = None
        if self._unloaded:
            return
        flowers = self.data.get("flowers", {})
        target = compute_next_status_transition(
            flowers,
            now=now,
            latitude=self.get_location().get("latitude"),
            room_climate=self.get_room_climate(),
            zone_climate=self.get_zone_climate(),
        )
        self._unsub_status_timer = async_track_point_in_time(
            self.hass,
            self._handle_status_transition_timer,
            target,
        )

    @callback
    def _handle_status_transition_timer(self, fired_at: datetime) -> None:
        """Notify entities on a time-driven status transition and arm the next timer."""
        self._unsub_status_timer = None
        if self._unloaded:
            return
        self._notify_listeners()
        fired_utc = (
            fired_at.replace(tzinfo=UTC) if fired_at.tzinfo is None else fired_at.astimezone(UTC)
        )
        base_now = max(fired_utc, datetime.now(UTC))
        self._schedule_next_status_transition(now=base_now)

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Register a callback notified whenever state changes."""
        self._listeners.add(listener)

        @callback
        def _remove() -> None:
            self._listeners.discard(listener)

        return cast(Callable[[], None], _remove)

    @callback
    def _notify_listeners(self) -> None:
        """Notify all registered callbacks and HA dispatcher listeners."""
        for listener in list(self._listeners):
            listener()
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)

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

    @callback
    def _handle_moisture_event(self, event: Event) -> None:
        """Broadcast updated statuses, track moisture rolling windows, and detect watering."""
        if self._unloaded:
            return

        event_data = event.data if isinstance(event.data, dict) else {}
        entity_id = event_data.get("entity_id")
        reading = _parse_numeric_state(event_data.get("new_state"))

        if isinstance(entity_id, str) and entity_id and reading is not None:
            now_utc = self._now_utc()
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
        raw_state = state_obj.state
        if raw_state in (None, "", "unknown", "unavailable"):
            return {
                "entity_id": entity_id,
                "value": None,
                "unit": unit,
                "available": False,
            }
        try:
            value = float(raw_state)
        except (TypeError, ValueError):
            return {
                "entity_id": entity_id,
                "value": None,
                "unit": unit,
                "available": False,
            }
        if not math.isfinite(value):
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

    def get_panel_theme(self) -> str:
        """Return configured panel theme ('auto' | 'emerald_dark' | 'emerald_light')."""
        options = self.entry.options or {}
        raw = str(options.get(CONF_PANEL_THEME, PANEL_THEME_AUTO) or PANEL_THEME_AUTO)
        return raw if raw in PANEL_THEMES else PANEL_THEME_AUTO

    def is_ai_available(self) -> bool:
        """Return True if either direct AI API fallback or HA ai_task is available."""
        options = self.entry.options or {}
        provider = options.get(CONF_AI_PROVIDER)
        if provider in (AI_PROVIDER_GEMINI, AI_PROVIDER_OPENAI):
            return bool(str(options.get(CONF_AI_API_KEY) or "").strip())
        return bool(self.hass.services.has_service("ai_task", "generate_data"))

    def get_floor(self, floor_id: str) -> dict[str, Any] | None:
        """Look up a floor by ID."""
        for floor in self.data.get("floors", []):
            if floor["id"] == floor_id:
                return cast(dict[str, Any], floor)
        return None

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
        if state_obj is None or state_obj.state in (
            None,
            "",
            "unknown",
            "unavailable",
        ):
            return {
                "is_open": default_open,
                "source": "default",
                "entity_id": str(entity_id),
                "available": False,
            }
        if state_obj.state == "on":
            return {
                "is_open": True,
                "source": "sensor",
                "entity_id": str(entity_id),
                "available": True,
            }
        if state_obj.state == "off":
            return {
                "is_open": False,
                "source": "sensor",
                "entity_id": str(entity_id),
                "available": True,
            }
        return {
            "is_open": default_open,
            "source": "default",
            "entity_id": str(entity_id),
            "available": False,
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

    def get_location(self) -> dict[str, Any]:
        """Return Home Assistant configured location with graceful fallback."""
        raw_lat = getattr(self.hass.config, "latitude", None)
        raw_lon = getattr(self.hass.config, "longitude", None)
        raw_tz = getattr(self.hass.config, "time_zone", None)

        lat_valid = (
            isinstance(raw_lat, (int, float))
            and not isinstance(raw_lat, bool)
            and math.isfinite(float(raw_lat))
            and -90.0 <= float(raw_lat) <= 90.0
        )
        lon_valid = (
            isinstance(raw_lon, (int, float))
            and not isinstance(raw_lon, bool)
            and math.isfinite(float(raw_lon))
            and -180.0 <= float(raw_lon) <= 180.0
        )
        tz_str = str(raw_tz).strip() if isinstance(raw_tz, str) and raw_tz.strip() else "UTC"

        if (
            lat_valid
            and lon_valid
            and isinstance(raw_lat, (int, float))
            and isinstance(raw_lon, (int, float))
        ):
            return {
                "latitude": round(float(raw_lat), 6),
                "longitude": round(float(raw_lon), 6),
                "time_zone": tz_str,
                "configured": True,
            }
        return {
            "latitude": 52.52,
            "longitude": 13.405,
            "time_zone": tz_str,
            "configured": False,
        }

    def get_state_payload(self, now: datetime | None = None) -> dict[str, Any]:
        """Build the full WebSocket state payload (never exposing API keys)."""
        room_climate = self.get_room_climate()
        zone_climate = self.get_zone_climate()
        flower_statuses = self.get_flower_statuses(
            now=now,
            room_climate=room_climate,
            zone_climate=zone_climate,
        )
        room_statuses = self.get_room_statuses(flower_statuses)
        zone_statuses = self.get_zone_statuses(flower_statuses)
        return {
            "data": deepcopy(self.data),
            "flower_statuses": flower_statuses,
            "room_statuses": room_statuses,
            "zone_statuses": zone_statuses,
            "room_climate": room_climate,
            "zone_climate": zone_climate,
            "opening_states": self.get_opening_states(),
            "ai_available": self.is_ai_available(),
            "panel_theme": self.get_panel_theme(),
            "location": self.get_location(),
            "last_scanned_tag": (
                deepcopy(self.last_scanned_tag) if self.last_scanned_tag is not None else None
            ),
        }

    @asynccontextmanager
    async def _transaction(self) -> AsyncIterator[None]:
        """Acquire lock and roll back self.data if mutation or persistence fails."""
        async with self._lock:
            snapshot = deepcopy(self.data)
            try:
                yield
            except Exception:
                self.data = snapshot
                raise

    async def _async_persist_and_notify(self) -> None:
        """Save current state, refresh subscriptions/timers, and notify listeners."""
        self.data = await self.storage.async_save(self.data)
        if self._unloaded:
            return
        self._refresh_moisture_listeners()
        self._schedule_next_status_transition()
        self._notify_listeners()

    async def async_save_floorplan(
        self,
        floor_id: str,
        vertices: dict[str, Any],
        walls: dict[str, Any],
        rooms: dict[str, Any],
        zones: dict[str, Any] | None = None,
        north_angle_deg: float | None = None,
    ) -> dict[str, Any]:
        """Save floor geometry and recompute room_id/zone_id for flowers on that floor."""
        async with self._transaction():
            floor = self.get_floor(floor_id)
            if floor is None:
                raise KeyError(f"Unknown floor_id: {floor_id}")

            floor["vertices"] = deepcopy(vertices)
            floor["walls"] = deepcopy(walls)
            floor["rooms"] = deepcopy(rooms)
            if zones is not None:
                floor["zones"] = deepcopy(zones)
            else:
                floor.setdefault("zones", {})
            if north_angle_deg is not None:
                floor["north_angle_deg"] = normalize_north_angle_deg(north_angle_deg)
            else:
                floor.setdefault("north_angle_deg", DEFAULT_NORTH_ANGLE_DEG)

            # Recompute room and zone assignments for flowers on this floor
            for flower in self.data.get("flowers", {}).values():
                if flower.get("floor_id") == floor_id:
                    flower["room_id"] = find_room_for_point(
                        float(flower["x"]),
                        float(flower["y"]),
                        floor,
                    )
                    flower["zone_id"] = find_zone_for_point(
                        float(flower["x"]),
                        float(flower["y"]),
                        floor,
                    )

            # Recompute room assignment for placeables on this floor
            for item in self.data.get("placeables", {}).values():
                if item.get("floor_id") == floor_id:
                    item["room_id"] = find_room_for_point(
                        float(item["x"]),
                        float(item["y"]),
                        floor,
                    )

            await self._async_persist_and_notify()
            return self.get_state_payload()

    async def async_upsert_floor(
        self,
        *,
        floor_id: str | None = None,
        name: str,
        order: int | None = None,
        wall_height_m: float | None = None,
        wall_thickness_m: float | None = None,
        north_angle_deg: float | None = None,
    ) -> dict[str, Any]:
        """Create or update a floor."""
        async with self._transaction():
            options = self.entry.options or {}
            default_height = float(options.get(CONF_DEFAULT_WALL_HEIGHT_M, DEFAULT_WALL_HEIGHT_M))
            default_thickness = float(
                options.get(CONF_DEFAULT_WALL_THICKNESS_M, DEFAULT_WALL_THICKNESS_M)
            )

            existing = self.get_floor(floor_id) if floor_id else None
            if existing is not None:
                existing["name"] = name.strip() or existing["name"]
                if order is not None:
                    existing["order"] = int(order)
                if wall_height_m is not None:
                    existing["wall_height_m"] = round_m(wall_height_m)
                if wall_thickness_m is not None:
                    existing["wall_thickness_m"] = round_m(wall_thickness_m)
                if north_angle_deg is not None:
                    existing["north_angle_deg"] = normalize_north_angle_deg(north_angle_deg)
            else:
                new_id = floor_id or f"floor_{uuid4().hex[:8]}"
                next_order = int(order) if order is not None else len(self.data.get("floors", []))
                self.data.setdefault("floors", []).append(
                    create_default_floor(
                        floor_id=new_id,
                        name=name.strip() or f"Floor {next_order + 1}",
                        order=next_order,
                        wall_height_m=(
                            wall_height_m if wall_height_m is not None else default_height
                        ),
                        wall_thickness_m=(
                            wall_thickness_m if wall_thickness_m is not None else default_thickness
                        ),
                        north_angle_deg=(
                            north_angle_deg
                            if north_angle_deg is not None
                            else DEFAULT_NORTH_ANGLE_DEG
                        ),
                    )
                )

            self.data["floors"].sort(key=lambda f: f["order"])
            await self._async_persist_and_notify()
            return self.get_state_payload()

    async def async_delete_floor(self, floor_id: str) -> dict[str, Any]:
        """Delete a floor (refusing if it is the last remaining floor)."""
        async with self._transaction():
            floors = self.data.get("floors", [])
            if len(floors) <= 1:
                raise ValueError("Cannot delete the last remaining floor.")
            if not any(f["id"] == floor_id for f in floors):
                raise KeyError(f"Unknown floor_id: {floor_id}")

            self.data["floors"] = [f for f in floors if f["id"] != floor_id]
            # Remove flowers & placeables that belonged to the deleted floor
            removed_flower_ids = [
                fid
                for fid, fl in self.data.get("flowers", {}).items()
                if fl.get("floor_id") == floor_id
            ]
            self.data["flowers"] = {
                fid: fl
                for fid, fl in self.data.get("flowers", {}).items()
                if fl.get("floor_id") != floor_id
            }
            self.data["placeables"] = {
                pid: item
                for pid, item in self.data.get("placeables", {}).items()
                if item.get("floor_id") != floor_id
            }

            await self._async_persist_and_notify()
            payload = self.get_state_payload()
        for removed_fid in removed_flower_ids:
            await self.photo_store.async_delete_flower_photos(self.hass, removed_fid)
        await self.blueprint_store.async_delete_floor_blueprints(self.hass, floor_id)
        return payload

    def find_blueprint(self, blueprint_id: str) -> tuple[str, dict[str, Any]] | None:
        """Look up (floor_id, blueprint_dict) by blueprint_id in persisted metadata."""
        for floor in self.data.get("floors", []):
            blueprint = floor.get("blueprint")
            if isinstance(blueprint, dict) and blueprint.get("id") == blueprint_id:
                return str(floor["id"]), deepcopy(blueprint)
        return None

    async def async_set_blueprint(
        self,
        floor_id: str,
        blueprint: dict[str, Any],
    ) -> dict[str, Any]:
        """Persist a floor's blueprint metadata, cleaning up any replaced file."""
        old_blueprint: dict[str, Any] | None = None
        async with self._transaction():
            floor = self.get_floor(floor_id)
            if floor is None:
                raise KeyError(f"Unknown floor_id: {floor_id}")

            prev = floor.get("blueprint")
            if isinstance(prev, dict):
                old_blueprint = deepcopy(prev)

            floor["blueprint"] = deepcopy(blueprint)
            await self._async_persist_and_notify()
            updated_floor = self.get_floor(floor_id)
            saved = (
                deepcopy(updated_floor["blueprint"])
                if updated_floor is not None and isinstance(updated_floor.get("blueprint"), dict)
                else deepcopy(blueprint)
            )

        if old_blueprint is not None and old_blueprint.get("filename") != saved.get("filename"):
            await self.blueprint_store.async_delete_blueprint_file(
                self.hass, floor_id, old_blueprint
            )
        return cast(dict[str, Any], saved)

    async def async_update_blueprint(
        self,
        floor_id: str,
        updates: dict[str, Any],
    ) -> dict[str, Any]:
        """Update bounded transform/display metadata on a floor's existing blueprint."""
        async with self._transaction():
            floor = self.get_floor(floor_id)
            if floor is None:
                raise KeyError(f"Unknown floor_id: {floor_id}")

            blueprint = floor.get("blueprint")
            if not isinstance(blueprint, dict):
                raise KeyError(f"Floor {floor_id} has no blueprint")

            meters_per_px = updates.get("meters_per_px")
            if meters_per_px is not None:
                if (
                    isinstance(meters_per_px, bool)
                    or not math.isfinite(float(meters_per_px))
                    or not (
                        BLUEPRINT_MIN_METERS_PER_PX
                        <= float(meters_per_px)
                        <= BLUEPRINT_MAX_METERS_PER_PX
                    )
                ):
                    raise ValueError("meters_per_px is out of bounds")
                blueprint["meters_per_px"] = round(float(meters_per_px), 6)

            offset_x_m = updates.get("offset_x_m")
            if offset_x_m is not None:
                if (
                    isinstance(offset_x_m, bool)
                    or not math.isfinite(float(offset_x_m))
                    or not (BLUEPRINT_MIN_OFFSET_M <= float(offset_x_m) <= BLUEPRINT_MAX_OFFSET_M)
                ):
                    raise ValueError("offset_x_m is out of bounds")
                blueprint["offset_x_m"] = round_m(offset_x_m)

            offset_y_m = updates.get("offset_y_m")
            if offset_y_m is not None:
                if (
                    isinstance(offset_y_m, bool)
                    or not math.isfinite(float(offset_y_m))
                    or not (BLUEPRINT_MIN_OFFSET_M <= float(offset_y_m) <= BLUEPRINT_MAX_OFFSET_M)
                ):
                    raise ValueError("offset_y_m is out of bounds")
                blueprint["offset_y_m"] = round_m(offset_y_m)

            rotation_deg = updates.get("rotation_deg")
            if rotation_deg is not None:
                if (
                    isinstance(rotation_deg, bool)
                    or not isinstance(rotation_deg, int)
                    or rotation_deg not in BLUEPRINT_VALID_ROTATIONS
                ):
                    raise ValueError("rotation_deg must be one of 0, 90, 180, 270")
                blueprint["rotation_deg"] = rotation_deg

            opacity = updates.get("opacity")
            if opacity is not None:
                if (
                    isinstance(opacity, bool)
                    or not math.isfinite(float(opacity))
                    or not (BLUEPRINT_MIN_OPACITY <= float(opacity) <= BLUEPRINT_MAX_OPACITY)
                ):
                    raise ValueError("opacity is out of bounds")
                blueprint["opacity"] = round(float(opacity), 3)

            if updates.get("visible") is not None:
                blueprint["visible"] = bool(updates["visible"])
            if updates.get("locked") is not None:
                blueprint["locked"] = bool(updates["locked"])
            if updates.get("calibrated") is not None:
                blueprint["calibrated"] = bool(updates["calibrated"])

            await self._async_persist_and_notify()
            updated_floor = self.get_floor(floor_id)
            saved = (
                updated_floor["blueprint"]
                if updated_floor is not None and isinstance(updated_floor.get("blueprint"), dict)
                else blueprint
            )
            return cast(dict[str, Any], deepcopy(saved))

    async def async_delete_blueprint(self, floor_id: str) -> dict[str, Any] | None:
        """Remove a floor's blueprint metadata and delete its file from disk."""
        removed: dict[str, Any] | None = None
        async with self._transaction():
            floor = self.get_floor(floor_id)
            if floor is None:
                raise KeyError(f"Unknown floor_id: {floor_id}")

            prev = floor.pop("blueprint", None)
            if isinstance(prev, dict):
                removed = deepcopy(prev)
                await self._async_persist_and_notify()

        if removed is not None:
            await self.blueprint_store.async_delete_blueprint_file(self.hass, floor_id, removed)
        return removed

    async def async_upsert_flower(
        self,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Create or update a flower and auto-assign its enclosing room."""
        async with self._transaction():
            now_iso = format_iso_utc(datetime.now(UTC))
            options = self.entry.options or {}
            default_due_soon = float(
                options.get(CONF_DEFAULT_DUE_SOON_HOURS, DEFAULT_DUE_SOON_HOURS)
            )

            flower_id = payload.get("id") or f"flower_{uuid4().hex[:8]}"
            floor_id = str(payload["floor_id"])
            floor = self.get_floor(floor_id)
            if floor is None:
                raise KeyError(f"Unknown floor_id: {floor_id}")

            x = round_m(payload["x"])
            y = round_m(payload["y"])
            room_id = find_room_for_point(x, y, floor)
            zone_id = find_zone_for_point(x, y, floor)

            nfc_tag_provided = "nfc_tag_id" in payload
            normalized_nfc_tag_id: str | None = None
            if nfc_tag_provided:
                raw_tag = payload.get("nfc_tag_id")
                if raw_tag is not None:
                    trimmed_tag = str(raw_tag).strip()
                    if len(trimmed_tag) > MAX_NFC_TAG_ID_LENGTH:
                        raise ValueError(
                            f"nfc_tag_id exceeds maximum length of {MAX_NFC_TAG_ID_LENGTH}"
                        )
                    normalized_nfc_tag_id = trimmed_tag or None

                if normalized_nfc_tag_id is not None:
                    for other_id, other_flower in self.data.get("flowers", {}).items():
                        if (
                            other_id != flower_id
                            and other_flower.get("nfc_tag_id") == normalized_nfc_tag_id
                        ):
                            raise ValueError(
                                f"NFC tag '{normalized_nfc_tag_id}' is already bound to another flower"
                            )

            existing = self.data.get("flowers", {}).get(flower_id)
            if existing is not None:
                flower = deepcopy(existing)
                flower["floor_id"] = floor_id
                flower["room_id"] = room_id
                flower["zone_id"] = zone_id
                flower["name"] = str(payload.get("name", flower["name"]))
                if "species" in payload:
                    if payload["species"]:
                        flower["species"] = str(payload["species"])
                    else:
                        flower.pop("species", None)
                existing_z = round_m(existing.get("z", DEFAULT_FLOWER_Z_M))
                next_z = (
                    round_m(max(0.0, min(20.0, float(payload["z"]))))
                    if "z" in payload and payload["z"] is not None
                    else existing_z
                )
                moved = (
                    existing.get("floor_id") != floor_id
                    or round_m(existing.get("x", 0.0)) != x
                    or round_m(existing.get("y", 0.0)) != y
                    or existing_z != next_z
                )
                flower["x"] = x
                flower["y"] = y
                flower["z"] = next_z
                if "diameter_m" in payload and payload["diameter_m"] is not None:
                    flower["diameter_m"] = round_m(payload["diameter_m"])
                if "height_m" in payload:
                    if payload["height_m"] is not None:
                        flower["height_m"] = round_m(
                            max(
                                MIN_FLOWER_HEIGHT_M,
                                min(MAX_FLOWER_HEIGHT_M, float(payload["height_m"])),
                            )
                        )
                    else:
                        flower.pop("height_m", None)
                if "watering_interval_days" in payload:
                    flower["watering_interval_days"] = payload["watering_interval_days"]
                if "adaptive_watering_enabled" in payload:
                    flower["adaptive_watering_enabled"] = bool(payload["adaptive_watering_enabled"])
                if "auto_water_detection_enabled" in payload:
                    flower["auto_water_detection_enabled"] = bool(
                        payload["auto_water_detection_enabled"]
                    )
                if "due_soon_hours" in payload and payload["due_soon_hours"] is not None:
                    flower["due_soon_hours"] = float(payload["due_soon_hours"])
                if "moisture_entity_id" in payload:
                    flower["moisture_entity_id"] = payload["moisture_entity_id"] or None
                if "moisture_low_threshold" in payload:
                    flower["moisture_low_threshold"] = payload["moisture_low_threshold"]
                if "care_info" in payload:
                    flower["care_info"] = normalize_care_info(payload["care_info"])
                if "sunlight_estimate" in payload:
                    if payload["sunlight_estimate"] is not None:
                        flower["sunlight_estimate"] = deepcopy(payload["sunlight_estimate"])
                    else:
                        flower.pop("sunlight_estimate", None)
                elif moved:
                    flower.pop("sunlight_estimate", None)
                if nfc_tag_provided:
                    if normalized_nfc_tag_id is not None:
                        flower["nfc_tag_id"] = normalized_nfc_tag_id
                    else:
                        flower.pop("nfc_tag_id", None)
                flower["updated_at"] = now_iso
            else:
                flower = {
                    "id": flower_id,
                    "floor_id": floor_id,
                    "room_id": room_id,
                    "zone_id": zone_id,
                    "name": str(payload.get("name") or "New Flower"),
                    "x": x,
                    "y": y,
                    "z": round_m(
                        max(
                            0.0,
                            min(
                                20.0,
                                float(raw_z)
                                if (raw_z := payload.get("z")) is not None
                                else DEFAULT_FLOWER_Z_M,
                            ),
                        )
                    ),
                    "diameter_m": round_m(payload.get("diameter_m", DEFAULT_FLOWER_DIAMETER_M)),
                    "watering_interval_days": payload.get("watering_interval_days"),
                    "adaptive_watering_enabled": bool(
                        payload.get("adaptive_watering_enabled", False)
                    ),
                    "auto_water_detection_enabled": bool(
                        payload.get("auto_water_detection_enabled", False)
                    ),
                    "due_soon_hours": float(raw_due_soon)
                    if (raw_due_soon := payload.get("due_soon_hours")) is not None
                    else float(default_due_soon),
                    "moisture_entity_id": payload.get("moisture_entity_id") or None,
                    "moisture_low_threshold": payload.get("moisture_low_threshold"),
                    "watering_history": [],
                    "photos": [],
                    "care_info": normalize_care_info(payload.get("care_info")),
                    "created_at": now_iso,
                    "updated_at": now_iso,
                }
                if payload.get("species"):
                    flower["species"] = str(payload["species"])
                if payload.get("height_m") is not None:
                    flower["height_m"] = round_m(
                        max(
                            MIN_FLOWER_HEIGHT_M,
                            min(MAX_FLOWER_HEIGHT_M, float(payload["height_m"])),
                        )
                    )
                if payload.get("sunlight_estimate") is not None:
                    flower["sunlight_estimate"] = deepcopy(payload["sunlight_estimate"])
                if normalized_nfc_tag_id is not None:
                    flower["nfc_tag_id"] = normalized_nfc_tag_id

            self.data.setdefault("flowers", {})[flower_id] = flower
            await self._async_persist_and_notify()
            return cast(dict[str, Any], deepcopy(self.data["flowers"][flower_id]))

    async def async_delete_flower(self, flower_id: str) -> dict[str, Any]:
        """Delete a flower from storage and remove its photo files from disk."""
        async with self._transaction():
            flowers = self.data.get("flowers", {})
            if flower_id not in flowers:
                raise KeyError(f"Unknown flower_id: {flower_id}")
            removed = flowers.pop(flower_id)
            await self._async_persist_and_notify()
        await self.photo_store.async_delete_flower_photos(self.hass, flower_id)
        return cast(dict[str, Any], removed)

    async def async_upsert_placeable(
        self,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Create or update a placeable item (furniture/decoration/HA entity)."""
        async with self._transaction():
            placeables = self.data.setdefault("placeables", {})
            placeable_id = payload.get("id") or f"place_{uuid4().hex[:8]}"
            existing = placeables.get(placeable_id)
            if existing is None and len(placeables) >= MAX_PLACEABLES:
                raise ValueError(f"Maximum number of placeables reached ({MAX_PLACEABLES}).")

            floor_id = str(payload["floor_id"])
            floor = self.get_floor(floor_id)
            if floor is None:
                raise KeyError(f"Unknown floor_id: {floor_id}")

            x = round_m(payload["x"])
            y = round_m(payload["y"])
            room_id = find_room_for_point(x, y, floor)

            raw_kind = str(
                payload.get("kind") or (existing.get("kind") if existing else "furniture")
            )
            kind = raw_kind if raw_kind in PLACEABLE_KINDS else "furniture"

            if existing is not None:
                item = deepcopy(existing)
                item["kind"] = kind
                item["floor_id"] = floor_id
                item["room_id"] = room_id
                item["x"] = x
                item["y"] = y
                if "z" in payload and payload["z"] is not None:
                    item["z"] = round_m(max(0.0, min(20.0, float(payload["z"]))))
                elif "z" not in item:
                    item["z"] = 0.0
                if "rotation_rad" in payload and payload["rotation_rad"] is not None:
                    item["rotation_rad"] = round(float(payload["rotation_rad"]), 4)
                if "width_m" in payload and payload["width_m"] is not None:
                    item["width_m"] = round_m(max(0.05, float(payload["width_m"])))
                if "depth_m" in payload and payload["depth_m"] is not None:
                    item["depth_m"] = round_m(max(0.05, float(payload["depth_m"])))
                if "height_m" in payload and payload["height_m"] is not None:
                    item["height_m"] = round_m(max(0.01, float(payload["height_m"])))
                if "catalog_id" in payload:
                    raw_catalog_id = payload["catalog_id"]
                    if isinstance(raw_catalog_id, str) and raw_catalog_id.strip():
                        item["catalog_id"] = raw_catalog_id.strip()
                    else:
                        item.pop("catalog_id", None)
                if "color" in payload:
                    norm_color = normalize_hex_color(payload["color"])
                    if norm_color is not None:
                        item["color"] = norm_color
                    else:
                        item.pop("color", None)
                if "can_place_flowers" in payload and payload["can_place_flowers"] is not None:
                    item["can_place_flowers"] = bool(payload["can_place_flowers"])
                if "can_wall_mount" in payload and payload["can_wall_mount"] is not None:
                    item["can_wall_mount"] = bool(payload["can_wall_mount"])
                if "label" in payload:
                    raw_label = payload["label"]
                    if isinstance(raw_label, str) and raw_label.strip():
                        item["label"] = raw_label.strip()
                    else:
                        item.pop("label", None)
                if "metadata" in payload and isinstance(payload["metadata"], dict):
                    item["metadata"] = deepcopy(payload["metadata"])
            else:
                item = {
                    "id": placeable_id,
                    "kind": kind,
                    "floor_id": floor_id,
                    "room_id": room_id,
                    "x": x,
                    "y": y,
                    "z": round_m(
                        max(
                            0.0,
                            min(
                                20.0,
                                float(payload["z"] if payload.get("z") is not None else 0.0),
                            ),
                        )
                    ),
                    "rotation_rad": round(float(payload.get("rotation_rad", 0.0)), 4),
                    "width_m": round_m(
                        max(
                            0.05,
                            float(raw_width)
                            if (raw_width := payload.get("width_m")) is not None
                            else DEFAULT_PLACEABLE_WIDTH_M,
                        )
                    ),
                    "depth_m": round_m(
                        max(
                            0.05,
                            float(raw_depth)
                            if (raw_depth := payload.get("depth_m")) is not None
                            else DEFAULT_PLACEABLE_DEPTH_M,
                        )
                    ),
                    "height_m": round_m(
                        max(
                            0.01,
                            float(raw_height)
                            if (raw_height := payload.get("height_m")) is not None
                            else DEFAULT_PLACEABLE_HEIGHT_M,
                        )
                    ),
                    "can_place_flowers": bool(payload.get("can_place_flowers", False)),
                    "can_wall_mount": bool(payload.get("can_wall_mount", False)),
                    "metadata": (
                        deepcopy(payload["metadata"])
                        if isinstance(payload.get("metadata"), dict)
                        else {}
                    ),
                }
                raw_catalog_id = payload.get("catalog_id")
                if isinstance(raw_catalog_id, str) and raw_catalog_id.strip():
                    item["catalog_id"] = raw_catalog_id.strip()
                norm_color = normalize_hex_color(payload.get("color"))
                if norm_color is not None:
                    item["color"] = norm_color
                raw_label = payload.get("label")
                if isinstance(raw_label, str) and raw_label.strip():
                    item["label"] = raw_label.strip()

            placeables[placeable_id] = item
            await self._async_persist_and_notify()
            return cast(dict[str, Any], deepcopy(self.data["placeables"][placeable_id]))

    async def async_delete_placeable(self, placeable_id: str) -> dict[str, Any]:
        """Delete a placeable item from storage."""
        async with self._transaction():
            placeables = self.data.get("placeables", {})
            if placeable_id not in placeables:
                raise KeyError(f"Unknown placeable_id: {placeable_id}")
            removed = placeables.pop(placeable_id)
            await self._async_persist_and_notify()
            return cast(dict[str, Any], removed)

    async def async_water_flower(
        self,
        flower_id: str,
        timestamp: str | None = None,
        note: str | None = None,
        source: str = WATERING_EVENT_SOURCE_MANUAL,
    ) -> dict[str, Any]:
        """Append a watering event to a flower and persist."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            now_utc = self._now_utc()
            parsed = parse_iso_datetime(timestamp) if timestamp else None
            effective_dt = min(parsed, now_utc) if parsed is not None else now_utc
            ts_iso = format_iso_utc(effective_dt)
            resolved_source = (
                source if source in WATERING_EVENT_SOURCES else WATERING_EVENT_SOURCE_MANUAL
            )
            event: dict[str, Any] = {
                "id": f"water_{uuid4().hex[:8]}",
                "timestamp": ts_iso,
                "source": resolved_source,
            }
            if note:
                event["note"] = str(note)

            history = flower.setdefault("watering_history", [])
            history.append(event)
            if len(history) > MAX_WATERING_HISTORY_PER_FLOWER:
                del history[: len(history) - MAX_WATERING_HISTORY_PER_FLOWER]
            flower.pop("snoozed_until", None)
            flower["updated_at"] = format_iso_utc(now_utc)
            await self._async_persist_and_notify()
            return event

    async def async_snooze_flower(
        self,
        flower_id: str,
        days: int | None = None,
        clear: bool = False,
    ) -> dict[str, Any]:
        """Set or clear snoozed_until for a flower and persist."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            now_utc = datetime.now(UTC)
            if clear:
                flower.pop("snoozed_until", None)
            else:
                if days is None or isinstance(days, bool) or days < 1 or days > MAX_SNOOZE_DAYS:
                    raise ValueError(f"days must be an integer between 1 and {MAX_SNOOZE_DAYS}")
                flower["snoozed_until"] = format_iso_utc(now_utc + timedelta(days=int(days)))
            flower["updated_at"] = format_iso_utc(now_utc)
            await self._async_persist_and_notify()
            return cast(dict[str, Any], deepcopy(self.data["flowers"][flower_id]))

    async def async_water_flowers_batch(
        self,
        flower_ids: list[str],
        timestamp: str | None = None,
        note: str | None = None,
        source: str = WATERING_EVENT_SOURCE_MANUAL,
    ) -> list[dict[str, str]]:
        """Water multiple flowers in one persist/notify cycle.

        Returns list of {"flower_id", "event_id"} pairs for atomic batch Undo.
        """
        async with self._transaction():
            flowers = self.data.get("flowers", {})
            now_utc = self._now_utc()
            parsed = parse_iso_datetime(timestamp) if timestamp else None
            effective_dt = min(parsed, now_utc) if parsed is not None else now_utc
            ts_iso = format_iso_utc(effective_dt)
            updated_iso = format_iso_utc(now_utc)
            resolved_source = (
                source if source in WATERING_EVENT_SOURCES else WATERING_EVENT_SOURCE_MANUAL
            )

            seen: set[str] = set()
            watered: list[dict[str, str]] = []
            for flower_id in flower_ids:
                if flower_id in seen:
                    continue
                seen.add(flower_id)
                flower = flowers.get(flower_id)
                if flower is None:
                    continue
                event: dict[str, Any] = {
                    "id": f"water_{uuid4().hex[:8]}",
                    "timestamp": ts_iso,
                    "source": resolved_source,
                }
                if note:
                    event["note"] = str(note)
                history = flower.setdefault("watering_history", [])
                history.append(event)
                if len(history) > MAX_WATERING_HISTORY_PER_FLOWER:
                    del history[: len(history) - MAX_WATERING_HISTORY_PER_FLOWER]
                flower.pop("snoozed_until", None)
                flower["updated_at"] = updated_iso
                watered.append({"flower_id": flower_id, "event_id": event["id"]})

            if watered:
                await self._async_persist_and_notify()
            return watered

    async def async_unwater_flowers_batch(
        self,
        events: list[dict[str, str]],
    ) -> int:
        """Remove multiple watering events in one persist/notify cycle."""
        async with self._transaction():
            flowers = self.data.get("flowers", {})
            events_by_flower: dict[str, set[str]] = {}
            for item in events:
                fid = item.get("flower_id")
                eid = item.get("event_id")
                if fid and eid:
                    events_by_flower.setdefault(fid, set()).add(eid)

            removed_count = 0
            updated_iso = format_iso_utc(datetime.now(UTC))
            for flower_id, event_ids in events_by_flower.items():
                flower = flowers.get(flower_id)
                if flower is None:
                    continue
                history = flower.get("watering_history", [])
                new_history = [ev for ev in history if ev.get("id") not in event_ids]
                delta = len(history) - len(new_history)
                if delta > 0:
                    flower["watering_history"] = new_history
                    flower["updated_at"] = updated_iso
                    removed_count += delta

            if removed_count > 0:
                await self._async_persist_and_notify()
            return removed_count

    async def async_unwater_flower(
        self,
        flower_id: str,
        event_id: str,
    ) -> None:
        """Remove a watering event (undo accidental watering)."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            history = flower.get("watering_history", [])
            new_history = [ev for ev in history if ev.get("id") != event_id]
            if len(new_history) == len(history):
                raise KeyError(f"Unknown watering event_id: {event_id}")

            flower["watering_history"] = new_history
            flower["updated_at"] = format_iso_utc(datetime.now(UTC))
            await self._async_persist_and_notify()

    async def async_add_photo(
        self,
        flower_id: str,
        photo: dict[str, Any],
    ) -> dict[str, Any]:
        """Append a timestamped status photo to a flower."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            photos = flower.setdefault("photos", [])
            photos.append(deepcopy(photo))
            evicted: list[dict[str, Any]] = []
            unpinned_indices = [idx for idx, p in enumerate(photos) if not p.get("is_milestone")]
            overflow = len(unpinned_indices) - MAX_PHOTOS_PER_FLOWER
            if overflow > 0:
                evict_set = set(unpinned_indices[:overflow])
                evicted = [photos[idx] for idx in sorted(evict_set)]
                flower["photos"] = [p for idx, p in enumerate(photos) if idx not in evict_set]
            flower["updated_at"] = format_iso_utc(datetime.now(UTC))
            await self._async_persist_and_notify()
        for old_photo in evicted:
            await self.photo_store.async_delete_photo_files(self.hass, flower_id, old_photo)
        return deepcopy(photo)

    async def async_update_photo(
        self,
        photo_id: str,
        *,
        is_milestone: bool | None = None,
        milestone_label: Any = _UNSET,
    ) -> dict[str, Any]:
        """Update a photo's milestone pin flag and/or optional label."""
        async with self._transaction():
            for flower in self.data.get("flowers", {}).values():
                photos = flower.get("photos", [])
                for photo in photos:
                    if photo.get("id") != photo_id:
                        continue
                    currently_pinned = bool(photo.get("is_milestone", False))
                    target_pinned = (
                        bool(is_milestone) if is_milestone is not None else currently_pinned
                    )
                    if target_pinned and not currently_pinned:
                        milestone_count = sum(1 for p in photos if p.get("is_milestone"))
                        if milestone_count >= MAX_MILESTONE_PHOTOS_PER_FLOWER:
                            raise ValueError(
                                f"Maximum of {MAX_MILESTONE_PHOTOS_PER_FLOWER} milestone photos reached."
                            )
                    photo["is_milestone"] = target_pinned
                    if not target_pinned:
                        photo.pop("milestone_label", None)
                    elif milestone_label is not _UNSET:
                        if milestone_label is None:
                            photo.pop("milestone_label", None)
                        else:
                            trimmed = str(milestone_label).strip()
                            if len(trimmed) > MAX_MILESTONE_LABEL_LENGTH:
                                raise ValueError(
                                    f"milestone_label must be at most {MAX_MILESTONE_LABEL_LENGTH} characters."
                                )
                            if trimmed:
                                photo["milestone_label"] = trimmed
                            else:
                                photo.pop("milestone_label", None)
                    flower["updated_at"] = format_iso_utc(datetime.now(UTC))
                    await self._async_persist_and_notify()
                    return cast(dict[str, Any], deepcopy(photo))
            raise KeyError(f"Unknown photo_id: {photo_id}")

    def find_photo(self, photo_id: str) -> tuple[str, dict[str, Any]] | None:
        """Look up (flower_id, photo_dict) by photo_id in persisted metadata."""
        for flower_id, flower in self.data.get("flowers", {}).items():
            for photo in flower.get("photos", []):
                if photo.get("id") == photo_id:
                    return flower_id, deepcopy(photo)
        return None

    async def async_delete_photo(
        self,
        photo_id: str,
    ) -> tuple[str, dict[str, Any]]:
        """Remove a photo metadata entry and its files on disk."""
        removed_pair: tuple[str, dict[str, Any]] | None = None
        async with self._transaction():
            for flower_id, flower in self.data.get("flowers", {}).items():
                photos = flower.get("photos", [])
                for idx, photo in enumerate(photos):
                    if photo.get("id") == photo_id:
                        removed = photos.pop(idx)
                        flower["updated_at"] = format_iso_utc(datetime.now(UTC))
                        await self._async_persist_and_notify()
                        removed_pair = (flower_id, removed)
                        break
                if removed_pair is not None:
                    break
            if removed_pair is None:
                raise KeyError(f"Unknown photo_id: {photo_id}")
        await self.photo_store.async_delete_photo_files(self.hass, removed_pair[0], removed_pair[1])
        return removed_pair

    async def async_update_care_info(
        self,
        flower_id: str,
        care_info: dict[str, Any],
        ai_health_note: str | None = None,
    ) -> dict[str, Any]:
        """Update a flower's care_info and optionally annotate its latest photo."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            flower["care_info"] = normalize_care_info(care_info)
            if ai_health_note and flower.get("photos"):
                flower["photos"][-1]["ai_health_note"] = str(ai_health_note)
            flower["updated_at"] = format_iso_utc(datetime.now(UTC))
            await self._async_persist_and_notify()
            return cast(dict[str, Any], deepcopy(flower))

    def _get_room_name(self, floor_id: str, room_id: str | None) -> str | None:
        """Look up a room's display name for a given floor_id and room_id."""
        if not room_id:
            return None
        floor = self.get_floor(floor_id)
        if floor is None:
            return None
        room = floor.get("rooms", {}).get(room_id)
        return str(room["name"]) if isinstance(room, dict) and room.get("name") else None

    async def async_ask_ai(
        self,
        flower_id: str,
        *,
        language: str = "en",
        apply_care_info: bool = True,
    ) -> dict[str, Any]:
        """Run AskAI for a flower, optionally persisting care_info & ai_health_note."""
        flower_snapshot = self.data.get("flowers", {}).get(flower_id)
        if flower_snapshot is None:
            raise KeyError(f"Unknown flower_id: {flower_id}")
        flower_copy = deepcopy(flower_snapshot)
        room_name = self._get_room_name(
            str(flower_copy.get("floor_id") or ""),
            flower_copy.get("room_id"),
        )

        # Resolve latest photo path and bytes (when available) without holding state lock
        photo_path = None
        photo_bytes: bytes | None = None
        photos = flower_copy.get("photos") or []
        if photos:
            latest_filename = str(photos[-1].get("filename") or "")
            if latest_filename:
                try:
                    photo_path = self.photo_store.resolve_photo_path(flower_id, latest_filename)
                    photo_bytes = await self.photo_store.async_read_photo(
                        self.hass, flower_id, latest_filename
                    )
                except (PhotoNotFoundError, PhotoValidationError):
                    photo_path = None
                    photo_bytes = None

        lang = "de" if language == "de" else "en"
        result = await async_generate_plant_advice(
            self.hass,
            options=dict(self.entry.options or {}),
            flower=flower_copy,
            room_name=room_name,
            language=lang,
            photo_path=photo_path,
            photo_bytes=photo_bytes,
        )

        if apply_care_info:
            care_info: dict[str, Any] = {
                "summary": result["care_summary"],
                "language": lang,
                "updated_at": format_iso_utc(datetime.now(UTC)),
                "source": "ai",
            }
            for key in (
                "light_needs",
                "light_level",
                "temp_min_c",
                "temp_max_c",
                "humidity_min_pct",
                "humidity_max_pct",
                "watering_notes",
                "soil_needs",
                "suggested_watering_interval_days",
            ):
                if key in result:
                    care_info[key] = result[key]

            await self.async_update_care_info(
                flower_id,
                care_info,
                ai_health_note=result.get("photo_health_assessment"),
            )

        return result
