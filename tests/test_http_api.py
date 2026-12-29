"""Unit tests for authenticated HTTP photo endpoints (http_api.py)."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Any

from aiohttp import web
from PIL import Image

from custom_components.flower_management import async_setup_entry
from custom_components.flower_management.const import (
    DEFAULT_FLOOR_ID,
    DOMAIN,
    PHOTO_MAX_UPLOAD_BYTES,
)
from custom_components.flower_management.http_api import (
    FlowerPhotoItemView,
    FlowerPhotosUploadView,
    async_register_http_views,
)


class _FakeMultipartPart:
    """Minimal aiohttp multipart BodyPartReader stub."""

    def __init__(self, name: str, payload: bytes, chunk_size: int = 16384) -> None:
        self.name = name
        self._payload = payload
        self._offset = 0
        self._chunk_size = chunk_size
        self.chunks_read = 0

    async def read_chunk(self, size: int = 8192) -> bytes:
        if self._offset >= len(self._payload):
            return b""
        step = min(size, self._chunk_size)
        end = self._offset + step
        chunk = self._payload[self._offset : end]
        self._offset = end
        self.chunks_read += 1
        return chunk


class _FakeMultipartReader:
    """Minimal aiohttp MultipartReader stub."""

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


def _make_jpeg(
    size: tuple[int, int] = (800, 600), color: tuple[int, int, int] = (34, 139, 34)
) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()


async def _setup_with_flower(
    hass: Any, config_entry: Any
) -> tuple[Any, FlowerPhotosUploadView, FlowerPhotoItemView]:
    assert await async_setup_entry(hass, config_entry) is True
    coordinator = hass.data[DOMAIN][config_entry.entry_id]
    await coordinator.async_upsert_flower(
        {
            "id": "f_ficus",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Ficus",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
        }
    )
    upload_view = next(v for v in hass.http.views if isinstance(v, FlowerPhotosUploadView))
    item_view = next(v for v in hass.http.views if isinstance(v, FlowerPhotoItemView))
    return coordinator, upload_view, item_view


async def test_http_views_registered_with_requires_auth(hass: Any, config_entry: Any) -> None:
    await _setup_with_flower(hass, config_entry)
    assert len(hass.http.views) == 4
    for view in hass.http.views:
        assert view.requires_auth is True

    # Re-registering is idempotent
    async_register_http_views(hass)
    assert len(hass.http.views) == 4


async def test_upload_appends_history_updates_image_entity_and_serves_full_and_thumb(
    hass: Any,
    config_entry: Any,
) -> None:
    coordinator, upload_view, item_view = await _setup_with_flower(hass, config_entry)
    image_entity = hass.config_entries.entities["image"][0]
    assert await image_entity.async_image() is None

    # Upload 1st photo
    img1_bytes = _make_jpeg((1600, 800), (20, 120, 40))
    req1 = web.Request(
        app={"hass": hass},
        content_length=len(img1_bytes) + 256,
        multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", img1_bytes)]),
    )
    resp1 = await upload_view.post(req1, "f_ficus")
    assert resp1.status == 201
    photo1 = resp1.json_data()

    # Upload 2nd photo -> must append, never overwrite
    img2_bytes = _make_jpeg((1000, 1000), (180, 60, 40))
    req2 = web.Request(
        app={"hass": hass},
        content_length=len(img2_bytes) + 256,
        multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", img2_bytes)]),
    )
    resp2 = await upload_view.post(req2, "f_ficus")
    assert resp2.status == 201
    photo2 = resp2.json_data()

    photos = coordinator.data["flowers"]["f_ficus"]["photos"]
    assert [p["id"] for p in photos] == [photo1["id"], photo2["id"]]

    # GET full and thumb for photo2
    get_full = await item_view.get(web.Request(app={"hass": hass}), photo2["id"])
    assert get_full.status == 200
    assert get_full.content_type == "image/webp"
    assert get_full.headers["Cache-Control"] == "private, max-age=31536000, immutable"
    with Image.open(io.BytesIO(get_full.body)) as full_img:
        assert full_img.format == "WEBP"
        assert full_img.size == (1000, 1000)

    get_thumb = await item_view.get(
        web.Request(app={"hass": hass}, query={"size": "thumb"}),
        photo2["id"],
    )
    assert get_thumb.status == 200
    assert get_thumb.content_type == "image/webp"
    with Image.open(io.BytesIO(get_thumb.body)) as thumb_img:
        assert thumb_img.format == "WEBP"
        assert thumb_img.size == (320, 320)

    # image.<flower>_latest serves latest (photo2) bytes
    latest_bytes = await image_entity.async_image()
    assert latest_bytes == get_full.body
    assert image_entity.image_last_updated is not None

    # DELETE photo2 -> removes files and reverts image.<flower>_latest to photo1
    photo2_full_path = Path(hass.config.path(DOMAIN, "photos", "f_ficus", photo2["filename"]))
    photo2_thumb_path = Path(
        hass.config.path(DOMAIN, "photos", "f_ficus", photo2["thumb_filename"])
    )
    assert photo2_full_path.is_file()
    assert photo2_thumb_path.is_file()

    del_resp = await item_view.delete(web.Request(app={"hass": hass}), photo2["id"])
    assert del_resp.status == 200
    assert del_resp.json_data() == {
        "deleted": True,
        "photo_id": photo2["id"],
        "flower_id": "f_ficus",
    }
    assert not photo2_full_path.exists()
    assert not photo2_thumb_path.exists()

    get_photo1 = await item_view.get(web.Request(app={"hass": hass}), photo1["id"])
    assert await image_entity.async_image() == get_photo1.body

    # Deleting the flower removes remaining photo directory on disk
    await coordinator.async_delete_flower("f_ficus")
    assert not Path(hass.config.path(DOMAIN, "photos", "f_ficus")).exists()


async def test_http_security_rejects_oversized_traversal_bombs_and_bad_requests(
    hass: Any,
    config_entry: Any,
) -> None:
    _coordinator, upload_view, item_view = await _setup_with_flower(hass, config_entry)

    # 1. Oversized Content-Length rejected BEFORE touching multipart stream
    reader_should_not_run = _FakeMultipartReader([_FakeMultipartPart("file", b"abc")])
    req_cl = web.Request(
        app={"hass": hass},
        content_length=PHOTO_MAX_UPLOAD_BYTES + 1024 * 1024,
        multipart_reader=reader_should_not_run,
    )
    resp_cl = await upload_view.post(req_cl, "f_ficus")
    assert resp_cl.status == 413
    assert reader_should_not_run.accessed is False

    # 2. Oversized streamed payload (no Content-Length) aborted with 413
    oversized_part = _FakeMultipartPart(
        "file",
        b"x" * (PHOTO_MAX_UPLOAD_BYTES + 1024),
        chunk_size=1024 * 1024,
    )
    req_stream = web.Request(
        app={"hass": hass},
        content_length=None,
        multipart_reader=_FakeMultipartReader([oversized_part]),
    )
    resp_stream = await upload_view.post(req_stream, "f_ficus")
    assert resp_stream.status == 413

    # 3. Decompression bomb rejected with 400
    prev_limit = Image.MAX_IMAGE_PIXELS
    try:
        Image.MAX_IMAGE_PIXELS = None
        buf = io.BytesIO()
        Image.new("RGB", (6000, 5000), (0, 128, 0)).save(buf, format="PNG")
        bomb_bytes = buf.getvalue()
    finally:
        Image.MAX_IMAGE_PIXELS = prev_limit

    req_bomb = web.Request(
        app={"hass": hass},
        content_length=len(bomb_bytes) + 128,
        multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", bomb_bytes)]),
    )
    resp_bomb = await upload_view.post(req_bomb, "f_ficus")
    assert resp_bomb.status == 400

    # 4. Unknown flower -> 404; path traversal flower_id -> 400
    valid_jpeg = _make_jpeg()
    resp_unknown = await upload_view.post(
        web.Request(
            app={"hass": hass},
            multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", valid_jpeg)]),
        ),
        "unknown_flower",
    )
    assert resp_unknown.status == 404

    resp_traversal_flower = await upload_view.post(
        web.Request(
            app={"hass": hass},
            multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", valid_jpeg)]),
        ),
        "../etc",
    )
    assert resp_traversal_flower.status == 400

    # 5. Missing file part & non-multipart -> 400
    resp_no_file = await upload_view.post(
        web.Request(
            app={"hass": hass},
            multipart_reader=_FakeMultipartReader([_FakeMultipartPart("other", b"hello")]),
        ),
        "f_ficus",
    )
    assert resp_no_file.status == 400

    resp_not_mp = await upload_view.post(web.Request(app={"hass": hass}), "f_ficus")
    assert resp_not_mp.status == 400

    # 6. GET/DELETE traversal & unknown photo_id & invalid size
    assert (await item_view.get(web.Request(app={"hass": hass}), "../../etc/passwd")).status == 400
    assert (await item_view.get(web.Request(app={"hass": hass}), "missing_id")).status == 404
    assert (
        await item_view.get(
            web.Request(app={"hass": hass}, query={"size": "huge"}),
            "missing_id",
        )
    ).status == 400
    assert (
        await item_view.delete(web.Request(app={"hass": hass}), "../../etc/passwd")
    ).status == 400
    assert (await item_view.delete(web.Request(app={"hass": hass}), "missing_id")).status == 404


async def test_http_photo_upload_retains_latest_five_and_deletes_oldest_files(
    hass: Any,
    config_entry: Any,
) -> None:
    coordinator, upload_view, _item_view = await _setup_with_flower(hass, config_entry)
    jpeg = _make_jpeg()

    uploaded: list[dict[str, Any]] = []
    for _ in range(7):
        req = web.Request(
            app={"hass": hass},
            content_length=len(jpeg) + 128,
            multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", jpeg)]),
        )
        resp = await upload_view.post(req, "f_ficus")
        assert resp.status == 201
        uploaded.append(resp.json_data())

    photos = coordinator.data["flowers"]["f_ficus"]["photos"]
    assert [p["id"] for p in photos] == [p["id"] for p in uploaded[-5:]]

    photo_dir = Path(hass.config.path(DOMAIN, "photos", "f_ficus"))
    for old_photo in uploaded[:2]:
        assert not (photo_dir / old_photo["filename"]).exists()
        assert not (photo_dir / old_photo["thumb_filename"]).exists()
    for kept_photo in uploaded[-5:]:
        assert (photo_dir / kept_photo["filename"]).is_file()
        assert (photo_dir / kept_photo["thumb_filename"]).is_file()


async def test_http_photo_upload_exempts_pinned_milestones_from_rolling_cap(
    hass: Any,
    config_entry: Any,
) -> None:
    coordinator, upload_view, _item_view = await _setup_with_flower(hass, config_entry)
    jpeg = _make_jpeg()

    async def _upload() -> dict[str, Any]:
        req = web.Request(
            app={"hass": hass},
            content_length=len(jpeg) + 128,
            multipart_reader=_FakeMultipartReader([_FakeMultipartPart("file", jpeg)]),
        )
        resp = await upload_view.post(req, "f_ficus")
        assert resp.status == 201
        return resp.json_data()

    first = await _upload()
    await coordinator.async_update_photo(
        first["id"],
        is_milestone=True,
        milestone_label="Arrival",
    )

    unpinned: list[dict[str, Any]] = []
    for _ in range(7):
        unpinned.append(await _upload())

    photos = coordinator.data["flowers"]["f_ficus"]["photos"]
    assert [p["id"] for p in photos] == [first["id"], *[p["id"] for p in unpinned[-5:]]]
    assert photos[0]["is_milestone"] is True
    assert photos[0]["milestone_label"] == "Arrival"

    photo_dir = Path(hass.config.path(DOMAIN, "photos", "f_ficus"))
    assert (photo_dir / first["filename"]).is_file()
    assert (photo_dir / first["thumb_filename"]).is_file()
    for old_photo in unpinned[:2]:
        assert not (photo_dir / old_photo["filename"]).exists()
        assert not (photo_dir / old_photo["thumb_filename"]).exists()
