"""Unit tests for floorplan blueprint storage, HTTP endpoints, and WS updates."""

from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock

import pytest
import voluptuous as vol
from aiohttp import web
from PIL import Image

from custom_components.flower_management import async_setup_entry
from custom_components.flower_management.blueprint_store import (
    BlueprintStore,
    compute_default_meters_per_px,
    process_blueprint_bytes,
)
from custom_components.flower_management.const import (
    BLUEPRINT_DEFAULT_OPACITY,
    BLUEPRINT_MAX_SIDE_PX,
    BLUEPRINTS_DIR_NAME,
    DEFAULT_FLOOR_ID,
    DOMAIN,
    PHOTO_MAX_UPLOAD_BYTES,
)
from custom_components.flower_management.http_api import (
    BlueprintItemView,
    FloorBlueprintView,
)
from custom_components.flower_management.photo_store import (
    PhotoNotFoundError,
    PhotoTooLargeError,
    PhotoValidationError,
)
from custom_components.flower_management.storage import normalize_data
from tests.conftest import dispatch_ws_command


class _FakeMultipartPart:
    def __init__(self, name: str, payload: bytes, chunk_size: int = 16384) -> None:
        self.name = name
        self._payload = payload
        self._offset = 0
        self._chunk_size = chunk_size

    async def read_chunk(self, size: int = 8192) -> bytes:
        if self._offset >= len(self._payload):
            return b""
        step = min(size, self._chunk_size)
        end = self._offset + step
        chunk = self._payload[self._offset : end]
        self._offset = end
        return chunk


class _FakeMultipartReader:
    def __init__(self, parts: list[_FakeMultipartPart]) -> None:
        self._parts = list(parts)
        self._index = 0
        self.accessed = False

    async def next(self) -> _FakeMultipartPart | None:
        self.accessed = True
        if self._index >= len(self._parts):
            return None
        part = self._parts[self._index]
        self._index += 1
        return part


def _make_image_bytes(
    size: tuple[int, int],
    *,
    fmt: str = "PNG",
    mode: str = "RGB",
    color: tuple[int, ...] = (240, 240, 240),
    exif: Image.Exif | None = None,
) -> bytes:
    img = Image.new(mode, size, color)
    buf = io.BytesIO()
    save_kwargs: dict[str, object] = {"format": fmt}
    if exif is not None:
        save_kwargs["exif"] = exif.tobytes()
    img.save(buf, **save_kwargs)
    return buf.getvalue()


async def _setup_views(
    hass: Any, config_entry: Any
) -> tuple[Any, FloorBlueprintView, BlueprintItemView]:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]
    floor_view = next(v for v in hass.http.views if isinstance(v, FloorBlueprintView))
    item_view = next(v for v in hass.http.views if isinstance(v, BlueprintItemView))
    return coordinator, floor_view, item_view


def test_process_blueprint_resizes_to_2560_and_strips_exif() -> None:
    exif = Image.Exif()
    exif[274] = 6  # 90 deg CW -> 3200x1600 becomes 1600x3200 -> scaled to 1280x2560
    exif[271] = "SecretBlueprintScanner"

    raw = _make_image_bytes((3200, 1600), fmt="JPEG", exif=exif)
    assert b"SecretBlueprintScanner" in raw

    webp_bytes, width_px, height_px = process_blueprint_bytes(raw)
    assert (width_px, height_px) == (1280, BLUEPRINT_MAX_SIDE_PX)
    assert b"SecretBlueprintScanner" not in webp_bytes
    with Image.open(io.BytesIO(webp_bytes)) as out_img:
        assert out_img.format == "WEBP"
        assert out_img.size == (1280, BLUEPRINT_MAX_SIDE_PX)
        assert len(out_img.getexif()) == 0


def test_process_blueprint_preserves_alpha_and_rejects_bad_inputs() -> None:
    small_png = _make_image_bytes((800, 500), fmt="PNG", mode="RGBA", color=(10, 20, 30, 128))
    webp_bytes, w, h = process_blueprint_bytes(small_png)
    assert (w, h) == (800, 500)
    with Image.open(io.BytesIO(webp_bytes)) as img:
        assert img.format == "WEBP"
        assert img.mode == "RGBA"

    with pytest.raises(PhotoValidationError, match="empty"):
        process_blueprint_bytes(b"")
    with pytest.raises(PhotoTooLargeError):
        process_blueprint_bytes(b"\x00" * (PHOTO_MAX_UPLOAD_BYTES + 1))
    with pytest.raises(PhotoValidationError):
        process_blueprint_bytes(b"not-an-image")
    with pytest.raises(PhotoValidationError, match="Unsupported image format"):
        process_blueprint_bytes(_make_image_bytes((100, 100), fmt="BMP"))


def test_blueprint_store_paths_and_cleanup(tmp_path: Path) -> None:
    store = BlueprintStore(tmp_path / BLUEPRINTS_DIR_NAME)
    raw = _make_image_bytes((1000, 500), fmt="PNG")

    bp = store.save_blueprint_sync("floor_1", raw)
    assert re.fullmatch(r"[0-9a-f]{32}", bp["id"])
    assert bp["filename"] == f"{bp['id']}.webp"
    assert bp["width_px"] == 1000
    assert bp["height_px"] == 500
    assert bp["meters_per_px"] == compute_default_meters_per_px(1000, 500)
    assert bp["opacity"] == BLUEPRINT_DEFAULT_OPACITY
    assert bp["visible"] is True
    assert bp["locked"] is False
    assert bp["calibrated"] is False

    data = store.read_blueprint_sync("floor_1", bp["filename"])
    assert data.startswith(b"RIFF")

    for bad_floor in ("../escape", "a/b", "floor\\1", "", ".."):
        with pytest.raises(PhotoValidationError):
            store.save_blueprint_sync(bad_floor, raw)

    for bad_file in ("../../etc/passwd", "../x.webp", "a/b.webp", "bp.png"):
        with pytest.raises(PhotoValidationError):
            store.read_blueprint_sync("floor_1", bad_file)

    with pytest.raises(PhotoNotFoundError):
        store.read_blueprint_sync("floor_1", "missing.webp")

    store.delete_blueprint_file_sync("floor_1", bp)
    assert not (tmp_path / BLUEPRINTS_DIR_NAME / "floor_1").exists()


def test_storage_normalize_preserves_blueprint_and_existing_floors() -> None:
    raw = {
        "schema_version": 1,
        "floors": [
            {
                "id": "floor_1",
                "name": "Ground",
                "order": 0,
                "vertices": {},
                "walls": {},
                "rooms": {},
                "zones": {},
                "blueprint": {
                    "id": "bp_abc",
                    "filename": "bp_abc.webp",
                    "width_px": 2000,
                    "height_px": 1000,
                    "meters_per_px": 0.005123456,
                    "offset_x_m": 1.23456,
                    "offset_y_m": -2.34567,
                    "rotation_deg": 90,
                    "opacity": 0.6,
                    "visible": False,
                    "locked": True,
                    "calibrated": True,
                    "uploaded_at": "2026-01-01T00:00:00Z",
                },
            },
            {
                "id": "floor_2",
                "name": "Upper",
                "order": 1,
                "vertices": {},
                "walls": {},
                "rooms": {},
                "zones": {},
            },
        ],
        "flowers": {},
        "placeables": {},
    }
    normalized, _ = normalize_data(raw)
    bp = normalized["floors"][0]["blueprint"]
    assert bp["id"] == "bp_abc"
    assert bp["meters_per_px"] == 0.005123
    assert bp["offset_x_m"] == 1.235
    assert bp["offset_y_m"] == -2.346
    assert bp["rotation_deg"] == 90
    assert bp["opacity"] == 0.6
    assert bp["visible"] is False
    assert bp["locked"] is True
    assert bp["calibrated"] is True
    assert "blueprint" not in normalized["floors"][1]


async def test_http_blueprint_upload_replace_fetch_delete_and_floor_delete(
    hass: Any, config_entry: Any
) -> None:
    coordinator, floor_view, item_view = await _setup_views(hass, config_entry)

    # 1. Upload first blueprint
    png1 = _make_image_bytes((1000, 500), fmt="PNG")
    req1 = web.Request(
        app={"hass": hass},
        content_length=len(png1) + 128,
        multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", png1)]),
    )
    resp1 = await floor_view.post(req1, DEFAULT_FLOOR_ID)
    assert resp1.status == 201
    bp1 = resp1.json_data()
    assert bp1["width_px"] == 1000
    assert bp1["height_px"] == 500
    assert bp1["meters_per_px"] == 0.01
    bp1_path = Path(
        hass.config.path(DOMAIN, BLUEPRINTS_DIR_NAME, DEFAULT_FLOOR_ID, bp1["filename"])
    )
    assert bp1_path.is_file()

    # 2. Fetch via GET /api/flower_management/blueprints/{blueprint_id}
    get_resp = await item_view.get(web.Request(app={"hass": hass}), bp1["id"])
    assert get_resp.status == 200
    assert get_resp.content_type == "image/webp"
    assert get_resp.headers["Cache-Control"] == "private, max-age=31536000, immutable"

    # 3. Upload replacement -> old file removed, new file active
    png2 = _make_image_bytes((2000, 1000), fmt="WEBP")
    req2 = web.Request(
        app={"hass": hass},
        content_length=len(png2) + 128,
        multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", png2)]),
    )
    resp2 = await floor_view.post(req2, DEFAULT_FLOOR_ID)
    assert resp2.status == 201
    bp2 = resp2.json_data()
    assert bp2["id"] != bp1["id"]
    assert not bp1_path.exists()
    bp2_path = Path(
        hass.config.path(DOMAIN, BLUEPRINTS_DIR_NAME, DEFAULT_FLOOR_ID, bp2["filename"])
    )
    assert bp2_path.is_file()
    assert (await item_view.get(web.Request(app={"hass": hass}), bp1["id"])).status == 404

    # 4. Delete blueprint -> removes file and clears floor.blueprint
    del_resp = await floor_view.delete(web.Request(app={"hass": hass}), DEFAULT_FLOOR_ID)
    assert del_resp.status == 200
    assert del_resp.json_data() == {"deleted": True, "floor_id": DEFAULT_FLOOR_ID}
    assert not bp2_path.exists()
    assert "blueprint" not in coordinator.get_floor(DEFAULT_FLOOR_ID)

    # 5. Deleting a floor removes its stored blueprint directory
    await coordinator.async_upsert_floor(floor_id="floor_2", name="Upstairs")
    req3 = web.Request(
        app={"hass": hass},
        content_length=len(png1) + 128,
        multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", png1)]),
    )
    resp3 = await floor_view.post(req3, "floor_2")
    assert resp3.status == 201
    floor2_dir = Path(hass.config.path(DOMAIN, BLUEPRINTS_DIR_NAME, "floor_2"))
    assert floor2_dir.is_dir()

    await coordinator.async_delete_floor("floor_2")
    assert not floor2_dir.exists()


async def test_http_blueprint_security_and_transactional_rollback(
    hass: Any, config_entry: Any
) -> None:
    coordinator, floor_view, item_view = await _setup_views(hass, config_entry)
    valid_png = _make_image_bytes((400, 300), fmt="PNG")

    # Oversized Content-Length rejected before reading stream
    reader = _FakeMultipartReader([_FakeMultipartPart("file", b"abc")])
    resp_cl = await floor_view.post(
        web.Request(
            app={"hass": hass},
            content_length=PHOTO_MAX_UPLOAD_BYTES + 1024 * 1024,
            multipart_reader=reader,
        ),
        DEFAULT_FLOOR_ID,
    )
    assert resp_cl.status == 413
    assert reader.accessed is False

    # Traversal and unknown IDs
    assert (
        await floor_view.post(
            web.Request(
                app={"hass": hass},
                multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", valid_png)]),
            ),
            "../etc",
        )
    ).status == 400
    assert (
        await floor_view.post(
            web.Request(
                app={"hass": hass},
                multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", valid_png)]),
            ),
            "unknown_floor",
        )
    ).status == 404
    assert (await item_view.get(web.Request(app={"hass": hass}), "../../etc/passwd")).status == 400
    assert (await item_view.get(web.Request(app={"hass": hass}), "missing_bp")).status == 404
    assert (await floor_view.delete(web.Request(app={"hass": hass}), "../etc")).status == 400
    assert (await floor_view.delete(web.Request(app={"hass": hass}), "unknown_floor")).status == 404

    # Transactional rollback on storage save failure cleans up written file and restores state
    orig_save = coordinator.storage.async_save
    coordinator.storage.async_save = AsyncMock(side_effect=OSError("disk full"))
    try:
        with pytest.raises(OSError, match="disk full"):
            await floor_view.post(
                web.Request(
                    app={"hass": hass},
                    content_length=len(valid_png) + 128,
                    multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", valid_png)]),
                ),
                DEFAULT_FLOOR_ID,
            )
    finally:
        coordinator.storage.async_save = orig_save

    assert "blueprint" not in coordinator.get_floor(DEFAULT_FLOOR_ID)
    bp_dir = Path(hass.config.path(DOMAIN, BLUEPRINTS_DIR_NAME, DEFAULT_FLOOR_ID))
    assert not bp_dir.exists() or not any(bp_dir.iterdir())


async def test_ws_update_blueprint_validates_and_broadcasts(
    hass: Any, config_entry: Any, ws_connection: Any
) -> None:
    _coordinator, floor_view, _item_view = await _setup_views(hass, config_entry)

    # Error when floor has no blueprint
    err_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 1,
            "type": f"{DOMAIN}/update_blueprint",
            "floor_id": DEFAULT_FLOOR_ID,
            "opacity": 0.5,
        },
    )
    assert err_res["success"] is False
    assert err_res["error"]["code"] == "not_found"

    # Subscribe to live state updates (SIGNAL_STATE_UPDATED)
    sub_res = await dispatch_ws_command(
        hass, ws_connection, {"id": 2, "type": f"{DOMAIN}/subscribe"}
    )
    assert sub_res["success"] is True
    events_before = sum(1 for m in ws_connection.sent_messages if m.get("type") == "event")

    # Upload a blueprint first
    png = _make_image_bytes((1000, 1000), fmt="PNG")
    resp = await floor_view.post(
        web.Request(
            app={"hass": hass},
            content_length=len(png) + 128,
            multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", png)]),
        ),
        DEFAULT_FLOOR_ID,
    )
    assert resp.status == 201
    events_after_upload = sum(1 for m in ws_connection.sent_messages if m.get("type") == "event")
    assert events_after_upload > events_before

    # Valid update via WS command
    upd_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 3,
            "type": f"{DOMAIN}/update_blueprint",
            "floor_id": DEFAULT_FLOOR_ID,
            "meters_per_px": 0.0125,
            "offset_x_m": 2.3456,
            "offset_y_m": -1.5,
            "rotation_deg": 270,
            "opacity": 0.75,
            "visible": False,
            "locked": True,
            "calibrated": True,
        },
    )
    assert upd_res["success"] is True
    bp = upd_res["result"]["blueprint"]
    assert bp["meters_per_px"] == 0.0125
    assert bp["offset_x_m"] == 2.346
    assert bp["offset_y_m"] == -1.5
    assert bp["rotation_deg"] == 270
    assert bp["opacity"] == 0.75
    assert bp["visible"] is False
    assert bp["locked"] is True
    assert bp["calibrated"] is True
    events_after_update = sum(1 for m in ws_connection.sent_messages if m.get("type") == "event")
    assert events_after_update > events_after_upload

    # Schema rejects out-of-bounds and invalid values
    for bad_fields in (
        {"meters_per_px": 0.0},
        {"meters_per_px": float("nan")},
        {"opacity": 0.01},
        {"opacity": 1.5},
        {"rotation_deg": 45},
        {"rotation_deg": False},
        {"offset_x_m": 5000.0},
    ):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 4,
                    "type": f"{DOMAIN}/update_blueprint",
                    "floor_id": DEFAULT_FLOOR_ID,
                    **bad_fields,
                },
            )
