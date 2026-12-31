"""AskAI execution and atomic AI-result application mixin for FlowerManagementCoordinator."""

from __future__ import annotations

import math
from contextlib import AbstractAsyncContextManager
from copy import deepcopy
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, cast

from .ai_service import async_generate_plant_advice
from .const import FLOWER_DATA_VERSION, PLANT_ARCHETYPES
from .photo_store import PhotoNotFoundError, PhotoStore, PhotoValidationError
from .status import format_iso_utc
from .storage import normalize_care_info

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.core import HomeAssistant


def _attach_photo_health_note(
    photos: list[dict[str, Any]],
    ai_health_note: str | None,
    *,
    analyzed_photo_id: str | None,
    allow_latest_fallback: bool,
) -> None:
    """Attach a photo health note strictly to analyzed_photo_id (or latest when allowed)."""
    if not isinstance(ai_health_note, str):
        return
    trimmed_note = ai_health_note.strip()[:500]
    if not trimmed_note or not photos:
        return
    if analyzed_photo_id is not None:
        for photo in photos:
            if photo.get("id") == analyzed_photo_id:
                photo["ai_health_note"] = trimmed_note
                return
        return
    if allow_latest_fallback:
        photos[-1]["ai_health_note"] = trimmed_note


def _apply_optional_ai_flower_fields(flower: dict[str, Any], payload: dict[str, Any]) -> None:
    """Validate and apply explicitly opted-in AI plant fields onto a copied flower dict."""
    if "name" in payload:
        raw_name = payload["name"]
        if not isinstance(raw_name, str):
            raise ValueError("name must be a non-empty string")
        trimmed_name = raw_name.strip()
        if not trimmed_name or len(trimmed_name) > 120:
            raise ValueError("name must be a non-empty string up to 120 characters")
        flower["name"] = trimmed_name

    if "species" in payload:
        raw_species = payload["species"]
        if raw_species is None:
            flower.pop("species", None)
        elif isinstance(raw_species, str):
            trimmed_species = raw_species.strip()
            if len(trimmed_species) > 120:
                raise ValueError("species must be at most 120 characters")
            if trimmed_species:
                flower["species"] = trimmed_species
            else:
                flower.pop("species", None)
        else:
            raise ValueError("species must be a string or null")

    if "watering_interval_days" in payload:
        raw_interval = payload["watering_interval_days"]
        if isinstance(raw_interval, bool):
            raise ValueError("watering_interval_days must be between 0.1 and 365.0")
        try:
            interval = float(raw_interval)
        except (TypeError, ValueError) as err:
            raise ValueError("watering_interval_days must be between 0.1 and 365.0") from err
        if not math.isfinite(interval) or interval < 0.1 or interval > 365.0:
            raise ValueError("watering_interval_days must be between 0.1 and 365.0")
        flower["watering_interval_days"] = interval

    if "plant_archetype" in payload:
        raw_archetype = payload["plant_archetype"]
        if isinstance(raw_archetype, str) and raw_archetype in PLANT_ARCHETYPES:
            flower["plant_archetype"] = raw_archetype
        else:
            raise ValueError(f"Invalid plant_archetype: {raw_archetype!r}")


class _CoordinatorPlantsAiMixin:
    """Mixin handling AskAI invocations, care info updates, and atomic AI saves."""

    if TYPE_CHECKING:
        hass: HomeAssistant
        entry: ConfigEntry
        data: dict[str, Any]
        photo_store: PhotoStore

        def get_floor(self, floor_id: str) -> dict[str, Any] | None: ...
        def _transaction(self) -> AbstractAsyncContextManager[None]: ...
        async def _async_persist_and_notify(self) -> None: ...

    async def async_update_care_info(
        self,
        flower_id: str,
        care_info: dict[str, Any],
        ai_health_note: str | None = None,
        suggested_archetype: str | None = None,
        analyzed_photo_id: str | None = None,
    ) -> dict[str, Any]:
        """Update a flower's care_info, optional photo note, and unset archetype."""
        async with self._transaction():
            flower = self.data.get("flowers", {}).get(flower_id)
            if flower is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            flower["care_info"] = normalize_care_info(care_info)
            _attach_photo_health_note(
                flower.get("photos", []),
                ai_health_note,
                analyzed_photo_id=analyzed_photo_id,
                allow_latest_fallback=True,
            )
            if suggested_archetype in PLANT_ARCHETYPES and not flower.get("plant_archetype"):
                flower["plant_archetype"] = suggested_archetype
            flower["data_version"] = FLOWER_DATA_VERSION
            flower["updated_at"] = format_iso_utc(datetime.now(UTC))
            await self._async_persist_and_notify()
            return cast(dict[str, Any], deepcopy(flower))

    async def async_apply_ai_result(
        self,
        flower_id: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        """Atomically persist approved care_info, targeted photo note, and optional plant fields."""
        async with self._transaction():
            flowers = self.data.get("flowers", {})
            existing = flowers.get(flower_id)
            if existing is None:
                raise KeyError(f"Unknown flower_id: {flower_id}")

            raw_care_info = payload.get("care_info")
            if not isinstance(raw_care_info, dict):
                raise ValueError("care_info must be an object")

            flower = deepcopy(existing)
            flower["care_info"] = normalize_care_info(raw_care_info)
            analyzed_photo_id = payload.get("analyzed_photo_id")
            if isinstance(analyzed_photo_id, str) and analyzed_photo_id:
                _attach_photo_health_note(
                    flower.get("photos", []),
                    payload.get("ai_health_note"),
                    analyzed_photo_id=analyzed_photo_id,
                    allow_latest_fallback=False,
                )

            _apply_optional_ai_flower_fields(flower, payload)
            flower["data_version"] = FLOWER_DATA_VERSION
            flower["updated_at"] = format_iso_utc(datetime.now(UTC))
            flowers[flower_id] = flower
            await self._async_persist_and_notify()
            return cast(dict[str, Any], deepcopy(self.data["flowers"][flower_id]))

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
        hint_name: str | None = None,
        hint_species: str | None = None,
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
        analyzed_photo_id: str | None = None
        photos = flower_copy.get("photos") or []
        if photos:
            latest_photo = photos[-1]
            latest_filename = str(latest_photo.get("filename") or "")
            if latest_filename:
                try:
                    photo_path = self.photo_store.resolve_photo_path(flower_id, latest_filename)
                    photo_bytes = await self.photo_store.async_read_photo(
                        self.hass, flower_id, latest_filename
                    )
                    raw_photo_id = latest_photo.get("id")
                    if isinstance(raw_photo_id, str) and raw_photo_id:
                        analyzed_photo_id = raw_photo_id
                except (PhotoNotFoundError, PhotoValidationError):
                    photo_path = None
                    photo_bytes = None
                    analyzed_photo_id = None

        lang = "de" if language == "de" else "en"
        result = await async_generate_plant_advice(
            self.hass,
            options=dict(self.entry.options or {}),
            flower=flower_copy,
            room_name=room_name,
            language=lang,
            photo_path=photo_path,
            photo_bytes=photo_bytes,
            hint_name=hint_name,
            hint_species=hint_species,
        )
        if analyzed_photo_id is not None:
            result["analyzed_photo_id"] = analyzed_photo_id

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
                ai_health_note=(
                    result.get("photo_health_assessment") if analyzed_photo_id is not None else None
                ),
                suggested_archetype=result.get("suggested_archetype"),
                analyzed_photo_id=analyzed_photo_id,
            )

        return result
