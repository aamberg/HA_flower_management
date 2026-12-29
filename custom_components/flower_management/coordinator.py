"""Central coordinator managing floorplan/flower state, moisture listeners, and events."""

from __future__ import annotations

import asyncio
import math
from collections import deque
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any, cast

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_point_in_time

from .blueprint_store import BlueprintStore
from .const import (
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_OPENAI,
    CONF_AI_API_KEY,
    CONF_AI_PROVIDER,
    CONF_PANEL_THEME,
    EVENT_TAG_SCANNED,
    PANEL_THEME_AUTO,
    PANEL_THEMES,
    SIGNAL_STATE_UPDATED,
)
from .coordinator_floorplan import _CoordinatorFloorplanMixin
from .coordinator_plants import _CoordinatorPlantsMixin
from .coordinator_sensors import (
    _CoordinatorSensorMixin,
    _is_in_auto_water_cooldown,
    _parse_numeric_state,
)
from .photo_store import PhotoStore
from .status import compute_next_status_transition
from .storage import FlowerManagementStorage

__all__ = [
    "FlowerManagementCoordinator",
    "_is_in_auto_water_cooldown",
    "_parse_numeric_state",
]


class FlowerManagementCoordinator(
    _CoordinatorSensorMixin,
    _CoordinatorFloorplanMixin,
    _CoordinatorPlantsMixin,
):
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
