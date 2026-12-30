"""Native Home Assistant Calendar platform for Flower Management."""

from __future__ import annotations

import math
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    CARE_EVENT_TYPE_FERTILIZE,
    CARE_EVENT_TYPE_ROTATE,
    CARE_TASK_STATUS_OVERDUE,
    CARE_TASK_STATUS_PAUSED_WINTER,
    DOMAIN,
    REASON_LOW_MOISTURE,
    SIGNAL_STATE_UPDATED,
    STATUS_OVERDUE,
)
from .coordinator import FlowerManagementCoordinator
from .sensor import _hub_device_info
from .status import get_meteorological_season, parse_iso_datetime
from .todo import _format_flower_location

_MAX_EVENTS_PER_FLOWER = 366


def _parse_interval_step_days(raw: Any) -> int | None:
    """Return a positive integer recurrence step in days, or None if unconfigured."""
    if raw is None or isinstance(raw, bool):
        return None
    try:
        value = float(raw)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(value) or value <= 0:
        return None
    return max(1, round(value))


def _parse_step_days(flower: dict[str, Any]) -> int | None:
    """Return a positive integer watering recurrence step in days, or None."""
    return _parse_interval_step_days(flower.get("watering_interval_days"))


def _is_winter_date(day: date, latitude: float | None) -> bool:
    """Return True when the calendar date falls in meteorological winter."""
    return (
        get_meteorological_season(
            datetime(day.year, day.month, day.day, tzinfo=UTC),
            latitude=latitude,
        )
        == "winter"
    )


def _build_event_description(
    status: dict[str, Any],
    step_days: int | None,
    *,
    is_first_occurrence: bool,
) -> str:
    """Build a concise description for a calendar watering event."""
    if is_first_occurrence:
        if status.get("state") == STATUS_OVERDUE:
            if status.get("reason") == REASON_LOW_MOISTURE:
                return "Overdue (low soil moisture)"
            return "Overdue"
        if status.get("is_snoozed"):
            snoozed_dt = parse_iso_datetime(status.get("snoozed_until"))
            next_dt = parse_iso_datetime(status.get("next_water_at"))
            if snoozed_dt is not None and (next_dt is None or next_dt <= snoozed_dt):
                return "Snoozed watering"
        if step_days is not None:
            return f"Scheduled watering (every {step_days}d)"
        return "Scheduled watering"

    if step_days is not None:
        return f"Recurring watering (every {step_days}d)"
    return "Scheduled watering"


class FlowerWateringCalendarEntity(CalendarEntity):
    """Calendar entity projecting upcoming and recurring plant watering events."""

    _attr_should_poll = False
    _attr_icon = "mdi:calendar-check"
    _attr_name = "Flower Management"

    def __init__(
        self,
        coordinator: FlowerManagementCoordinator,
        entry_id: str,
    ) -> None:
        """Initialize the watering calendar entity."""
        self._coordinator = coordinator
        self._attr_unique_id = f"{DOMAIN}_watering_calendar"
        self._attr_device_info = _hub_device_info(entry_id)

    def _first_occurrence_date(
        self,
        status: dict[str, Any],
        today: date,
    ) -> date | None:
        """Determine the first all-day watering date for a flower, clamping overdue to today."""
        if status.get("state") == STATUS_OVERDUE:
            return today
        next_dt = parse_iso_datetime(status.get("next_water_at"))
        if next_dt is None:
            return None
        return max(next_dt.date(), today)

    def _build_event(
        self,
        flower_id: str,
        flower: dict[str, Any],
        status: dict[str, Any],
        occurrence: date,
        step_days: int | None,
        *,
        is_first_occurrence: bool,
    ) -> CalendarEvent:
        """Create a single all-day CalendarEvent for a flower on occurrence date."""
        name = str(flower.get("name") or flower_id)
        location = _format_flower_location(self._coordinator, flower)
        return CalendarEvent(
            start=occurrence,
            end=occurrence + timedelta(days=1),
            summary=f"Water {name}",
            description=_build_event_description(
                status, step_days, is_first_occurrence=is_first_occurrence
            ),
            location=location,
            uid=f"{flower_id}_{occurrence.isoformat()}",
        )

    def _build_care_event(
        self,
        flower_id: str,
        flower: dict[str, Any],
        care_type: str,
        occurrence: date,
        step_days: int,
        *,
        is_overdue_first: bool,
    ) -> CalendarEvent:
        """Create a single all-day CalendarEvent for a fertilize or rotate task."""
        name = str(flower.get("name") or flower_id)
        location = _format_flower_location(self._coordinator, flower)
        verb = "Fertilize" if care_type == CARE_EVENT_TYPE_FERTILIZE else "Rotate"
        label = "fertilizing" if care_type == CARE_EVENT_TYPE_FERTILIZE else "rotation"
        description = (
            f"Overdue {label}" if is_overdue_first else f"Scheduled {label} (every {step_days}d)"
        )
        return CalendarEvent(
            start=occurrence,
            end=occurrence + timedelta(days=1),
            summary=f"{verb} {name}",
            description=description,
            location=location,
            uid=f"{flower_id}_{care_type}_{occurrence.isoformat()}",
        )

    def _project_care_task_events(
        self,
        flower_id: str,
        flower: dict[str, Any],
        status: dict[str, Any],
        today: date,
        range_start: date,
        range_end: date,
        latitude: float | None,
    ) -> list[CalendarEvent]:
        """Project recurring fertilize and rotate events for one flower."""
        results: list[CalendarEvent] = []
        task_specs = (
            (
                CARE_EVENT_TYPE_FERTILIZE,
                "fertilize_status",
                "fertilize_interval_days",
                bool(flower.get("fertilize_winter_pause", True)),
            ),
            (CARE_EVENT_TYPE_ROTATE, "rotate_status", "rotate_interval_days", False),
        )
        for care_type, status_key, interval_key, pause_winter in task_specs:
            step_days = _parse_interval_step_days(flower.get(interval_key))
            task_status = status.get(status_key)
            if step_days is None or not isinstance(task_status, dict):
                continue

            task_state = task_status.get("state")
            is_overdue = task_state == CARE_TASK_STATUS_OVERDUE
            first_date: date | None = None
            if is_overdue:
                first_date = today
            elif task_status.get("next_at"):
                next_dt = parse_iso_datetime(task_status.get("next_at"))
                if next_dt is not None:
                    first_date = max(next_dt.date(), today)
            elif task_state == CARE_TASK_STATUS_PAUSED_WINTER and task_status.get("last_at"):
                last_dt = parse_iso_datetime(task_status.get("last_at"))
                if last_dt is not None:
                    first_date = max(last_dt.date() + timedelta(days=step_days), today)

            if first_date is None or first_date > range_end:
                continue

            current = first_date
            if current < range_start:
                days_behind = (range_start - current).days
                skip_steps = (days_behind + step_days - 1) // step_days
                current = current + timedelta(days=skip_steps * step_days)

            emitted = 0
            while current <= range_end and emitted < _MAX_EVENTS_PER_FLOWER:
                if not (pause_winter and _is_winter_date(current, latitude)):
                    results.append(
                        self._build_care_event(
                            flower_id,
                            flower,
                            care_type,
                            current,
                            step_days,
                            is_overdue_first=(is_overdue and current == first_date),
                        )
                    )
                    emitted += 1
                current += timedelta(days=step_days)
        return results

    def _project_events(
        self,
        range_start: date,
        range_end: date,
        *,
        now: datetime | None = None,
    ) -> list[CalendarEvent]:
        """Project all-day watering, fertilizing & rotation events across [range_start, range_end]."""
        if range_end < range_start:
            return []

        now_utc = (
            datetime.now(UTC)
            if now is None
            else (now.replace(tzinfo=UTC) if now.tzinfo is None else now.astimezone(UTC))
        )
        today = now_utc.date()
        latitude = self._coordinator.get_location().get("latitude")
        flowers = self._coordinator.data.get("flowers", {})
        statuses = self._coordinator.get_flower_statuses(now=now_utc)
        events: list[CalendarEvent] = []

        for flower_id, flower in flowers.items():
            status = statuses.get(flower_id, {})
            events.extend(
                self._project_care_task_events(
                    flower_id, flower, status, today, range_start, range_end, latitude
                )
            )
            first_date = self._first_occurrence_date(status, today)
            if first_date is None or first_date > range_end:
                continue

            step_days = _parse_step_days(flower)
            if step_days is None:
                if first_date >= range_start:
                    events.append(
                        self._build_event(
                            flower_id,
                            flower,
                            status,
                            first_date,
                            None,
                            is_first_occurrence=True,
                        )
                    )
                continue

            if first_date < range_start:
                days_behind = (range_start - first_date).days
                skip_steps = (days_behind + step_days - 1) // step_days
                current = first_date + timedelta(days=skip_steps * step_days)
            else:
                current = first_date

            emitted = 0
            while current <= range_end and emitted < _MAX_EVENTS_PER_FLOWER:
                events.append(
                    self._build_event(
                        flower_id,
                        flower,
                        status,
                        current,
                        step_days,
                        is_first_occurrence=(current == first_date),
                    )
                )
                current += timedelta(days=step_days)
                emitted += 1

        events.sort(key=lambda ev: (ev.start, ev.summary, ev.uid or ""))
        return events

    def _soonest_care_events_for_flower(
        self,
        flower_id: str,
        flower: dict[str, Any],
        status: dict[str, Any],
        today: date,
        latitude: float | None,
    ) -> list[CalendarEvent]:
        """Return at most one soonest fertilize and one soonest rotate event for a flower."""
        horizon = today + timedelta(days=366)
        results: list[CalendarEvent] = []
        task_specs = (
            (
                CARE_EVENT_TYPE_FERTILIZE,
                "fertilize_status",
                "fertilize_interval_days",
                bool(flower.get("fertilize_winter_pause", True)),
            ),
            (CARE_EVENT_TYPE_ROTATE, "rotate_status", "rotate_interval_days", False),
        )
        for care_type, status_key, interval_key, pause_winter in task_specs:
            step_days = _parse_interval_step_days(flower.get(interval_key))
            task_status = status.get(status_key)
            if step_days is None or not isinstance(task_status, dict):
                continue

            task_state = task_status.get("state")
            is_overdue = task_state == CARE_TASK_STATUS_OVERDUE
            first_date: date | None = None
            if is_overdue:
                first_date = today
            elif task_status.get("next_at"):
                next_dt = parse_iso_datetime(task_status.get("next_at"))
                if next_dt is not None:
                    first_date = max(next_dt.date(), today)
            elif task_state == CARE_TASK_STATUS_PAUSED_WINTER and task_status.get("last_at"):
                last_dt = parse_iso_datetime(task_status.get("last_at"))
                if last_dt is not None:
                    first_date = max(last_dt.date() + timedelta(days=step_days), today)

            if first_date is None:
                continue

            current = first_date
            while current <= horizon and pause_winter and _is_winter_date(current, latitude):
                current += timedelta(days=step_days)
            if current > horizon:
                continue

            results.append(
                self._build_care_event(
                    flower_id,
                    flower,
                    care_type,
                    current,
                    step_days,
                    is_overdue_first=(is_overdue and current == first_date),
                )
            )
        return results

    @property
    def event(self) -> CalendarEvent | None:
        """Return the soonest upcoming (or today's overdue) care event in O(N)."""
        now_utc = datetime.now(UTC)
        today = now_utc.date()
        latitude = self._coordinator.get_location().get("latitude")
        flowers = self._coordinator.data.get("flowers", {})
        statuses = self._coordinator.get_flower_statuses(now=now_utc)
        soonest: CalendarEvent | None = None

        for flower_id, flower in flowers.items():
            status = statuses.get(flower_id, {})
            candidates = self._soonest_care_events_for_flower(
                flower_id, flower, status, today, latitude
            )
            first_water = self._first_occurrence_date(status, today)
            if first_water is not None:
                candidates.append(
                    self._build_event(
                        flower_id,
                        flower,
                        status,
                        first_water,
                        _parse_step_days(flower),
                        is_first_occurrence=True,
                    )
                )

            for candidate in candidates:
                if soonest is None or (
                    candidate.start,
                    candidate.summary,
                    candidate.uid or "",
                ) < (
                    soonest.start,
                    soonest.summary,
                    soonest.uid or "",
                ):
                    soonest = candidate

        return soonest

    async def async_get_events(
        self,
        hass: HomeAssistant,
        start_date: datetime | date,
        end_date: datetime | date,
    ) -> list[CalendarEvent]:
        """Return projected watering events within [start_date, end_date]."""
        first_day = start_date.date() if isinstance(start_date, datetime) else start_date
        if isinstance(end_date, datetime):
            last_day = (
                end_date.date() - timedelta(days=1)
                if end_date.time() == time.min
                else end_date.date()
            )
        else:
            last_day = end_date
        return self._project_events(first_day, last_day)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: ConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up the Flower Management watering Calendar entity."""
    coordinator: FlowerManagementCoordinator = hass.data[DOMAIN][entry.entry_id]
    entity = FlowerWateringCalendarEntity(coordinator, entry.entry_id)
    async_add_entities([entity])

    @callback
    def _handle_update() -> None:
        if entity.hass is not None:
            entity.async_write_ha_state()

    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_STATE_UPDATED, _handle_update))
