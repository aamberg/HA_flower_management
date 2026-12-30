"""Flower, watering, photo, and AskAI mutation mixin for FlowerManagementCoordinator."""

from __future__ import annotations

from contextlib import AbstractAsyncContextManager
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any, cast
from uuid import uuid4

from .ai_service import async_generate_plant_advice
from .const import (
    CARE_EVENT_TYPES,
    CONF_DEFAULT_DUE_SOON_HOURS,
    DEFAULT_DUE_SOON_HOURS,
    DEFAULT_FLOWER_DIAMETER_M,
    DEFAULT_FLOWER_Z_M,
    MAX_CARE_HISTORY_PER_FLOWER,
    MAX_CARE_NOTE_LENGTH,
    MAX_FLOWER_HEIGHT_M,
    MAX_MILESTONE_LABEL_LENGTH,
    MAX_MILESTONE_PHOTOS_PER_FLOWER,
    MAX_NFC_TAG_ID_LENGTH,
    MAX_PHOTOS_PER_FLOWER,
    MAX_SNOOZE_DAYS,
    MAX_WATERING_HISTORY_PER_FLOWER,
    MIN_FLOWER_HEIGHT_M,
    PLANT_ARCHETYPES,
    POT_STYLES,
    WATERING_EVENT_SOURCE_MANUAL,
    WATERING_EVENT_SOURCES,
)
from .photo_store import PhotoNotFoundError, PhotoStore, PhotoValidationError
from .status import find_room_for_point, find_zone_for_point, format_iso_utc, parse_iso_datetime
from .storage import (
    normalize_care_info,
    normalize_hex_color,
    normalize_pest_quarantine,
    round_m,
)
from .storage_care import normalize_positive_interval

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.core import HomeAssistant

_UNSET = object()


def _resolve_nfc_tag_update(
    payload: dict[str, Any],
    flower_id: str,
    flowers: dict[str, dict[str, Any]],
) -> tuple[bool, str | None]:
    """Validate optional nfc_tag_id uniqueness and length."""
    if "nfc_tag_id" not in payload:
        return False, None
    raw_tag = payload.get("nfc_tag_id")
    normalized: str | None = None
    if raw_tag is not None:
        trimmed_tag = str(raw_tag).strip()
        if len(trimmed_tag) > MAX_NFC_TAG_ID_LENGTH:
            raise ValueError(f"nfc_tag_id exceeds maximum length of {MAX_NFC_TAG_ID_LENGTH}")
        normalized = trimmed_tag or None
    if normalized is not None:
        for other_id, other_flower in flowers.items():
            if other_id != flower_id and other_flower.get("nfc_tag_id") == normalized:
                raise ValueError(f"NFC tag '{normalized}' is already bound to another flower")
    return True, normalized


def _apply_appearance_fields(flower: dict[str, Any], payload: dict[str, Any]) -> None:
    """Validate and apply optional plant appearance fields (archetype, pot style/color)."""
    if "plant_archetype" in payload:
        raw_archetype = payload["plant_archetype"]
        if raw_archetype is None or raw_archetype == "":
            flower.pop("plant_archetype", None)
        elif isinstance(raw_archetype, str) and raw_archetype in PLANT_ARCHETYPES:
            flower["plant_archetype"] = raw_archetype
        else:
            raise ValueError(f"Invalid plant_archetype: {raw_archetype!r}")
    if "pot_style" in payload:
        raw_pot_style = payload["pot_style"]
        if raw_pot_style is None or raw_pot_style == "":
            flower.pop("pot_style", None)
        elif isinstance(raw_pot_style, str) and raw_pot_style in POT_STYLES:
            flower["pot_style"] = raw_pot_style
        else:
            raise ValueError(f"Invalid pot_style: {raw_pot_style!r}")
    if "pot_color" in payload:
        raw_pot_color = payload["pot_color"]
        if raw_pot_color is None or (
            isinstance(raw_pot_color, str) and raw_pot_color.strip() == ""
        ):
            flower.pop("pot_color", None)
        else:
            normalized_color = normalize_hex_color(raw_pot_color)
            if normalized_color is None:
                raise ValueError("pot_color must be a valid hex string (#RGB or #RRGGBB)")
            flower["pot_color"] = normalized_color


def _apply_care_lifecycle_fields(
    flower: dict[str, Any],
    payload: dict[str, Any],
    now_iso: str,
) -> None:
    """Validate and apply optional care lifecycle fields (fertilize, rotate, quarantine)."""
    if "fertilize_interval_days" in payload:
        raw_fert = payload["fertilize_interval_days"]
        if raw_fert is None:
            flower.pop("fertilize_interval_days", None)
        else:
            norm_fert = normalize_positive_interval(raw_fert)
            if norm_fert is None:
                raise ValueError("fertilize_interval_days must be a positive finite number")
            flower["fertilize_interval_days"] = norm_fert
            if "fertilize_winter_pause" not in payload and "fertilize_winter_pause" not in flower:
                flower["fertilize_winter_pause"] = True
    if "fertilize_winter_pause" in payload:
        flower["fertilize_winter_pause"] = bool(payload["fertilize_winter_pause"])
    if "rotate_interval_days" in payload:
        raw_rot = payload["rotate_interval_days"]
        if raw_rot is None:
            flower.pop("rotate_interval_days", None)
        else:
            norm_rot = normalize_positive_interval(raw_rot)
            if norm_rot is None:
                raise ValueError("rotate_interval_days must be a positive finite number")
            flower["rotate_interval_days"] = norm_rot
    if "pest_quarantine" in payload:
        raw_q = payload["pest_quarantine"]
        normalized_q = normalize_pest_quarantine(raw_q)
        if normalized_q is None:
            flower.pop("pest_quarantine", None)
        else:
            existing_q = flower.get("pest_quarantine")
            if "flagged_at" not in normalized_q:
                if (
                    isinstance(existing_q, dict)
                    and existing_q.get("active")
                    and existing_q.get("flagged_at")
                ):
                    normalized_q["flagged_at"] = existing_q["flagged_at"]
                else:
                    normalized_q["flagged_at"] = now_iso
            flower["pest_quarantine"] = normalized_q


def _apply_optional_flower_fields(
    flower: dict[str, Any],
    payload: dict[str, Any],
    *,
    moved: bool,
    nfc_tag_provided: bool,
    normalized_nfc_tag_id: str | None,
) -> None:
    """Apply optional mutable fields onto an existing flower dict in place."""
    if "diameter_m" in payload and payload["diameter_m"] is not None:
        flower["diameter_m"] = round_m(payload["diameter_m"])
    if "height_m" in payload:
        if payload["height_m"] is not None:
            flower["height_m"] = round_m(
                max(MIN_FLOWER_HEIGHT_M, min(MAX_FLOWER_HEIGHT_M, float(payload["height_m"])))
            )
        else:
            flower.pop("height_m", None)
    if "watering_interval_days" in payload:
        flower["watering_interval_days"] = payload["watering_interval_days"]
    if "adaptive_watering_enabled" in payload:
        flower["adaptive_watering_enabled"] = bool(payload["adaptive_watering_enabled"])
    if "auto_water_detection_enabled" in payload:
        flower["auto_water_detection_enabled"] = bool(payload["auto_water_detection_enabled"])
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
    _apply_appearance_fields(flower, payload)


def _build_new_flower(
    flower_id: str,
    payload: dict[str, Any],
    *,
    spatial: tuple[str, str | None, str | None, float, float],
    default_due_soon: float,
    now_iso: str,
    normalized_nfc_tag_id: str | None,
) -> dict[str, Any]:
    """Construct a brand-new flower record from an upsert payload."""
    floor_id, room_id, zone_id, x, y = spatial
    flower: dict[str, Any] = {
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
                    float(raw_z) if (raw_z := payload.get("z")) is not None else DEFAULT_FLOWER_Z_M,
                ),
            )
        ),
        "diameter_m": round_m(payload.get("diameter_m", DEFAULT_FLOWER_DIAMETER_M)),
        "watering_interval_days": payload.get("watering_interval_days"),
        "adaptive_watering_enabled": bool(payload.get("adaptive_watering_enabled", False)),
        "auto_water_detection_enabled": bool(payload.get("auto_water_detection_enabled", False)),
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
            max(MIN_FLOWER_HEIGHT_M, min(MAX_FLOWER_HEIGHT_M, float(payload["height_m"])))
        )
    if payload.get("sunlight_estimate") is not None:
        flower["sunlight_estimate"] = deepcopy(payload["sunlight_estimate"])
    if normalized_nfc_tag_id is not None:
        flower["nfc_tag_id"] = normalized_nfc_tag_id
    _apply_appearance_fields(flower, payload)
    _apply_care_lifecycle_fields(flower, payload, now_iso)
    return flower


class _CoordinatorPlantsMixin:
    """Mixin handling flower CRUD, watering/snooze, status photos, and AskAI."""

    if TYPE_CHECKING:
        hass: HomeAssistant
        entry: ConfigEntry
        data: dict[str, Any]
        photo_store: PhotoStore

        def _now_utc(self) -> datetime: ...
        def get_floor(self, floor_id: str) -> dict[str, Any] | None: ...
        def _transaction(self) -> AbstractAsyncContextManager[None]: ...
        async def _async_persist_and_notify(self) -> None: ...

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

            flowers = self.data.setdefault("flowers", {})
            nfc_tag_provided, normalized_nfc_tag_id = _resolve_nfc_tag_update(
                payload, flower_id, flowers
            )

            existing = flowers.get(flower_id)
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
                _apply_optional_flower_fields(
                    flower,
                    payload,
                    moved=moved,
                    nfc_tag_provided=nfc_tag_provided,
                    normalized_nfc_tag_id=normalized_nfc_tag_id,
                )
                _apply_care_lifecycle_fields(flower, payload, now_iso)
                flower["updated_at"] = now_iso
            else:
                flower = _build_new_flower(
                    flower_id,
                    payload,
                    spatial=(floor_id, room_id, zone_id, x, y),
                    default_due_soon=default_due_soon,
                    now_iso=now_iso,
                    normalized_nfc_tag_id=normalized_nfc_tag_id,
                )

            flowers[flower_id] = flower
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

    async def async_log_care_event(
        self,
        flower_id: str,
        care_type: str,
        timestamp: str | None = None,
        note: str | None = None,
    ) -> dict[str, Any]:
        """Append a non-watering care event to a flower and persist."""
        if care_type not in CARE_EVENT_TYPES:
            raise ValueError(f"Invalid care_type: {care_type!r}")
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            now_utc = self._now_utc()
            parsed = parse_iso_datetime(timestamp) if timestamp else None
            effective_dt = min(parsed, now_utc) if parsed is not None else now_utc
            event: dict[str, Any] = {
                "id": f"care_{uuid4().hex[:8]}",
                "type": care_type,
                "timestamp": format_iso_utc(effective_dt),
            }
            if note is not None:
                trimmed_note = str(note).strip()[:MAX_CARE_NOTE_LENGTH]
                if trimmed_note:
                    event["note"] = trimmed_note

            history = flower.setdefault("care_history", [])
            history.append(event)
            history.sort(
                key=lambda ev: (
                    parse_iso_datetime(ev.get("timestamp")) or datetime.min.replace(tzinfo=UTC)
                )
            )
            if len(history) > MAX_CARE_HISTORY_PER_FLOWER:
                del history[: len(history) - MAX_CARE_HISTORY_PER_FLOWER]
            flower["updated_at"] = format_iso_utc(now_utc)
            await self._async_persist_and_notify()
            return event

    async def async_delete_care_event(
        self,
        flower_id: str,
        event_id: str,
    ) -> dict[str, Any]:
        """Remove a non-watering care event by ID and persist."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            history = flower.get("care_history", [])
            removed: dict[str, Any] | None = None
            new_history: list[dict[str, Any]] = []
            for ev in history:
                if ev.get("id") == event_id and removed is None:
                    removed = ev
                else:
                    new_history.append(ev)
            if removed is None:
                raise KeyError(f"Unknown care event_id: {event_id}")

            if new_history:
                flower["care_history"] = new_history
            else:
                flower.pop("care_history", None)
            flower["updated_at"] = format_iso_utc(self._now_utc())
            await self._async_persist_and_notify()
            return removed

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
        suggested_archetype: str | None = None,
    ) -> dict[str, Any]:
        """Update a flower's care_info, optional photo note, and unset archetype."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            flower["care_info"] = normalize_care_info(care_info)
            if ai_health_note and flower.get("photos"):
                flower["photos"][-1]["ai_health_note"] = str(ai_health_note)
            if suggested_archetype in PLANT_ARCHETYPES and not flower.get("plant_archetype"):
                flower["plant_archetype"] = suggested_archetype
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
                suggested_archetype=result.get("suggested_archetype"),
            )

        return result
