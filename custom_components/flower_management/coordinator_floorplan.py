"""Floor, floorplan, blueprint, and placeable mutation mixin for FlowerManagementCoordinator."""

from __future__ import annotations

import math
from contextlib import AbstractAsyncContextManager
from copy import deepcopy
from typing import TYPE_CHECKING, Any, cast
from uuid import uuid4

from .const import (
    BLUEPRINT_MAX_METERS_PER_PX,
    BLUEPRINT_MAX_OFFSET_M,
    BLUEPRINT_MAX_OPACITY,
    BLUEPRINT_MIN_METERS_PER_PX,
    BLUEPRINT_MIN_OFFSET_M,
    BLUEPRINT_MIN_OPACITY,
    BLUEPRINT_VALID_ROTATIONS,
    CONF_DEFAULT_WALL_HEIGHT_M,
    CONF_DEFAULT_WALL_THICKNESS_M,
    DEFAULT_NORTH_ANGLE_DEG,
    DEFAULT_PLACEABLE_DEPTH_M,
    DEFAULT_PLACEABLE_HEIGHT_M,
    DEFAULT_PLACEABLE_WIDTH_M,
    DEFAULT_WALL_HEIGHT_M,
    DEFAULT_WALL_THICKNESS_M,
    MAX_PLACEABLES,
    PLACEABLE_KINDS,
)
from .status import find_room_for_point, find_zone_for_point
from .storage import (
    create_default_floor,
    normalize_hex_color,
    normalize_north_angle_deg,
    round_m,
)

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry
    from homeassistant.core import HomeAssistant

    from .blueprint_store import BlueprintStore
    from .photo_store import PhotoStore


def _validate_bounded_float(value: Any, low: float, high: float, label: str) -> float:
    """Validate that a numeric value is finite (non-bool) and within [low, high]."""
    if isinstance(value, bool) or not math.isfinite(float(value)):
        raise ValueError(f"{label} is out of bounds")
    num = float(value)
    if not (low <= num <= high):
        raise ValueError(f"{label} is out of bounds")
    return num


def _update_existing_placeable(
    existing: dict[str, Any],
    payload: dict[str, Any],
    *,
    kind: str,
    floor_id: str,
    room_id: str | None,
    x: float,
    y: float,
) -> dict[str, Any]:
    """Return an updated copy of an existing placeable item."""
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
    return item


def _build_new_placeable(
    placeable_id: str,
    payload: dict[str, Any],
    *,
    kind: str,
    floor_id: str,
    room_id: str | None,
    x: float,
    y: float,
) -> dict[str, Any]:
    """Build a new placeable item record from an upsert payload."""
    item: dict[str, Any] = {
        "id": placeable_id,
        "kind": kind,
        "floor_id": floor_id,
        "room_id": room_id,
        "x": x,
        "y": y,
        "z": round_m(
            max(0.0, min(20.0, float(payload["z"] if payload.get("z") is not None else 0.0)))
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
            deepcopy(payload["metadata"]) if isinstance(payload.get("metadata"), dict) else {}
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
    return item


class _CoordinatorFloorplanMixin:
    """Mixin handling floor, floorplan geometry, blueprint, and placeable mutations."""

    if TYPE_CHECKING:
        hass: HomeAssistant
        entry: ConfigEntry
        data: dict[str, Any]
        photo_store: PhotoStore
        blueprint_store: BlueprintStore

        def get_floor(self, floor_id: str) -> dict[str, Any] | None: ...
        def get_state_payload(self) -> dict[str, Any]: ...
        def _transaction(self) -> AbstractAsyncContextManager[None]: ...
        async def _async_persist_and_notify(self) -> None: ...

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

            if updates.get("meters_per_px") is not None:
                val = _validate_bounded_float(
                    updates["meters_per_px"],
                    BLUEPRINT_MIN_METERS_PER_PX,
                    BLUEPRINT_MAX_METERS_PER_PX,
                    "meters_per_px",
                )
                blueprint["meters_per_px"] = round(val, 6)

            if updates.get("offset_x_m") is not None:
                val = _validate_bounded_float(
                    updates["offset_x_m"],
                    BLUEPRINT_MIN_OFFSET_M,
                    BLUEPRINT_MAX_OFFSET_M,
                    "offset_x_m",
                )
                blueprint["offset_x_m"] = round_m(val)

            if updates.get("offset_y_m") is not None:
                val = _validate_bounded_float(
                    updates["offset_y_m"],
                    BLUEPRINT_MIN_OFFSET_M,
                    BLUEPRINT_MAX_OFFSET_M,
                    "offset_y_m",
                )
                blueprint["offset_y_m"] = round_m(val)

            rotation_deg = updates.get("rotation_deg")
            if rotation_deg is not None:
                if (
                    isinstance(rotation_deg, bool)
                    or not isinstance(rotation_deg, int)
                    or rotation_deg not in BLUEPRINT_VALID_ROTATIONS
                ):
                    raise ValueError("rotation_deg must be one of 0, 90, 180, 270")
                blueprint["rotation_deg"] = rotation_deg

            if updates.get("opacity") is not None:
                val = _validate_bounded_float(
                    updates["opacity"],
                    BLUEPRINT_MIN_OPACITY,
                    BLUEPRINT_MAX_OPACITY,
                    "opacity",
                )
                blueprint["opacity"] = round(val, 3)

            for flag in ("visible", "locked", "calibrated"):
                if updates.get(flag) is not None:
                    blueprint[flag] = bool(updates[flag])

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
                item = _update_existing_placeable(
                    existing, payload, kind=kind, floor_id=floor_id, room_id=room_id, x=x, y=y
                )
            else:
                item = _build_new_placeable(
                    placeable_id, payload, kind=kind, floor_id=floor_id, room_id=room_id, x=x, y=y
                )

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
