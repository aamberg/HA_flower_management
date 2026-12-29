"""Authenticated HTTP views for Flower Management status photos and floor blueprints.

Endpoints (all require Home Assistant authentication):
- POST   /api/flower_management/flowers/{flower_id}/photos
- GET    /api/flower_management/photos/{photo_id}?size=full|thumb
- DELETE /api/flower_management/photos/{photo_id}
- POST   /api/flower_management/floors/{floor_id}/blueprint
- GET    /api/flower_management/blueprints/{blueprint_id}
- DELETE /api/flower_management/floors/{floor_id}/blueprint
"""

from __future__ import annotations

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import (
    DOMAIN,
    PHOTO_MAX_UPLOAD_BYTES,
    PHOTO_MULTIPART_OVERHEAD_BYTES,
)
from .coordinator import FlowerManagementCoordinator
from .photo_store import (
    PhotoNotFoundError,
    PhotoTooLargeError,
    PhotoValidationError,
    validate_safe_id,
)

_HTTP_VIEWS_REGISTERED_KEY = f"{DOMAIN}_http_views_registered"
_UPLOAD_CHUNK_SIZE = 64 * 1024
_CACHE_CONTROL_HEADER = "private, max-age=31536000, immutable"


def _get_coordinator(hass: HomeAssistant) -> FlowerManagementCoordinator | None:
    """Return the first active FlowerManagementCoordinator, if loaded."""
    domain_data = hass.data.get(DOMAIN, {})
    for value in domain_data.values():
        if isinstance(value, FlowerManagementCoordinator):
            return value
    return None


async def _read_multipart_file(request: web.Request) -> tuple[bytes | None, web.Response | None]:
    """Read multipart 'file' field enforcing the 15 MB upload cap before/during streaming."""
    content_length = request.content_length
    if (
        content_length is not None
        and content_length > PHOTO_MAX_UPLOAD_BYTES + PHOTO_MULTIPART_OVERHEAD_BYTES
    ):
        return None, web.json_response(
            {"error": "Uploaded file exceeds 15 MB limit"},
            status=413,
        )

    try:
        reader = await request.multipart()
    except Exception:
        return None, web.json_response(
            {"error": "Expected multipart/form-data request"},
            status=400,
        )

    file_bytes: bytearray | None = None
    while True:
        part = await reader.next()
        if part is None:
            break
        if part.name != "file":
            continue

        buf = bytearray()
        while True:
            chunk = await part.read_chunk(size=_UPLOAD_CHUNK_SIZE)
            if not chunk:
                break
            buf.extend(chunk)
            if len(buf) > PHOTO_MAX_UPLOAD_BYTES:
                return None, web.json_response(
                    {"error": "Uploaded file exceeds 15 MB limit"},
                    status=413,
                )
        file_bytes = buf
        break

    if file_bytes is None:
        return None, web.json_response(
            {"error": "Missing 'file' field in multipart upload"},
            status=400,
        )

    return bytes(file_bytes), None


class FlowerPhotosUploadView(HomeAssistantView):
    """Upload a new status photo for a flower (always appends to flower.photos)."""

    url = f"/api/{DOMAIN}/flowers/{{flower_id}}/photos"
    name = f"api:{DOMAIN}:flower_photos"
    requires_auth = True

    async def post(self, request: web.Request, flower_id: str) -> web.Response:
        """Handle multipart/form-data photo upload for a flower."""
        hass: HomeAssistant = request.app["hass"]
        coordinator = _get_coordinator(hass)
        if coordinator is None:
            return web.json_response(
                {"error": "Flower Management integration is not loaded"},
                status=503,
            )

        try:
            safe_flower_id = validate_safe_id(flower_id, "flower_id")
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        if safe_flower_id not in coordinator.data.get("flowers", {}):
            return web.json_response(
                {"error": f"Unknown flower_id: {safe_flower_id}"},
                status=404,
            )

        raw_bytes, error_response = await _read_multipart_file(request)
        if error_response is not None or raw_bytes is None:
            return error_response or web.json_response(
                {"error": "Missing 'file' field in multipart upload"},
                status=400,
            )

        try:
            photo = await coordinator.photo_store.async_save_photo(
                hass,
                safe_flower_id,
                raw_bytes,
            )
        except PhotoTooLargeError as err:
            return web.json_response({"error": str(err)}, status=413)
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        try:
            saved = await coordinator.async_add_photo(safe_flower_id, photo)
        except KeyError:
            await coordinator.photo_store.async_delete_photo_files(hass, safe_flower_id, photo)
            return web.json_response(
                {"error": f"Unknown flower_id: {safe_flower_id}"},
                status=404,
            )
        except Exception:
            await coordinator.photo_store.async_delete_photo_files(hass, safe_flower_id, photo)
            raise

        return web.json_response(saved, status=201)


class FlowerPhotoItemView(HomeAssistantView):
    """Fetch or delete a stored status photo by photo_id."""

    url = f"/api/{DOMAIN}/photos/{{photo_id}}"
    name = f"api:{DOMAIN}:photo_item"
    requires_auth = True

    async def get(self, request: web.Request, photo_id: str) -> web.Response:
        """Serve a stored WebP photo (full or thumb) after Store verification."""
        hass: HomeAssistant = request.app["hass"]
        coordinator = _get_coordinator(hass)
        if coordinator is None:
            return web.json_response(
                {"error": "Flower Management integration is not loaded"},
                status=503,
            )

        try:
            safe_photo_id = validate_safe_id(photo_id, "photo_id")
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        size = request.query.get("size", "full")
        if size not in ("full", "thumb"):
            return web.json_response(
                {"error": "Invalid size parameter; expected 'full' or 'thumb'"},
                status=400,
            )

        found = coordinator.find_photo(safe_photo_id)
        if found is None:
            return web.json_response(
                {"error": f"Unknown photo_id: {safe_photo_id}"},
                status=404,
            )

        flower_id, photo = found
        filename = photo.get("thumb_filename") if size == "thumb" else photo.get("filename")
        if not filename:
            return web.json_response({"error": "Photo file missing"}, status=404)

        try:
            payload = await coordinator.photo_store.async_read_photo(
                hass,
                flower_id,
                str(filename),
            )
        except PhotoNotFoundError:
            return web.json_response({"error": "Photo file not found"}, status=404)
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        return web.Response(
            body=payload,
            content_type="image/webp",
            headers={"Cache-Control": _CACHE_CONTROL_HEADER},
        )

    async def delete(self, request: web.Request, photo_id: str) -> web.Response:
        """Delete a stored photo from metadata and disk."""
        hass: HomeAssistant = request.app["hass"]
        coordinator = _get_coordinator(hass)
        if coordinator is None:
            return web.json_response(
                {"error": "Flower Management integration is not loaded"},
                status=503,
            )

        try:
            safe_photo_id = validate_safe_id(photo_id, "photo_id")
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        try:
            flower_id, _removed = await coordinator.async_delete_photo(safe_photo_id)
        except KeyError:
            return web.json_response(
                {"error": f"Unknown photo_id: {safe_photo_id}"},
                status=404,
            )

        return web.json_response(
            {
                "deleted": True,
                "photo_id": safe_photo_id,
                "flower_id": flower_id,
            }
        )


class FloorBlueprintView(HomeAssistantView):
    """Upload or delete a floor's 2D blueprint overlay image."""

    url = f"/api/{DOMAIN}/floors/{{floor_id}}/blueprint"
    name = f"api:{DOMAIN}:floor_blueprint"
    requires_auth = True

    async def post(self, request: web.Request, floor_id: str) -> web.Response:
        """Handle multipart/form-data blueprint upload (replaces existing blueprint)."""
        hass: HomeAssistant = request.app["hass"]
        coordinator = _get_coordinator(hass)
        if coordinator is None:
            return web.json_response(
                {"error": "Flower Management integration is not loaded"},
                status=503,
            )

        try:
            safe_floor_id = validate_safe_id(floor_id, "floor_id")
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        if coordinator.get_floor(safe_floor_id) is None:
            return web.json_response(
                {"error": f"Unknown floor_id: {safe_floor_id}"},
                status=404,
            )

        raw_bytes, error_response = await _read_multipart_file(request)
        if error_response is not None or raw_bytes is None:
            return error_response or web.json_response(
                {"error": "Missing 'file' field in multipart upload"},
                status=400,
            )

        try:
            blueprint = await coordinator.blueprint_store.async_save_blueprint(
                hass,
                safe_floor_id,
                raw_bytes,
            )
        except PhotoTooLargeError as err:
            return web.json_response({"error": str(err)}, status=413)
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        try:
            saved = await coordinator.async_set_blueprint(safe_floor_id, blueprint)
        except KeyError:
            await coordinator.blueprint_store.async_delete_blueprint_file(
                hass, safe_floor_id, blueprint
            )
            return web.json_response(
                {"error": f"Unknown floor_id: {safe_floor_id}"},
                status=404,
            )
        except Exception:
            await coordinator.blueprint_store.async_delete_blueprint_file(
                hass, safe_floor_id, blueprint
            )
            raise

        return web.json_response(saved, status=201)

    async def delete(self, request: web.Request, floor_id: str) -> web.Response:
        """Delete a floor's stored blueprint from metadata and disk."""
        hass: HomeAssistant = request.app["hass"]
        coordinator = _get_coordinator(hass)
        if coordinator is None:
            return web.json_response(
                {"error": "Flower Management integration is not loaded"},
                status=503,
            )

        try:
            safe_floor_id = validate_safe_id(floor_id, "floor_id")
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        try:
            removed = await coordinator.async_delete_blueprint(safe_floor_id)
        except KeyError:
            return web.json_response(
                {"error": f"Unknown floor_id: {safe_floor_id}"},
                status=404,
            )

        return web.json_response(
            {
                "deleted": removed is not None,
                "floor_id": safe_floor_id,
            }
        )


class BlueprintItemView(HomeAssistantView):
    """Fetch a stored floor blueprint WebP image by blueprint_id."""

    url = f"/api/{DOMAIN}/blueprints/{{blueprint_id}}"
    name = f"api:{DOMAIN}:blueprint_item"
    requires_auth = True

    async def get(self, request: web.Request, blueprint_id: str) -> web.Response:
        """Serve a stored WebP blueprint after Store verification."""
        hass: HomeAssistant = request.app["hass"]
        coordinator = _get_coordinator(hass)
        if coordinator is None:
            return web.json_response(
                {"error": "Flower Management integration is not loaded"},
                status=503,
            )

        try:
            safe_blueprint_id = validate_safe_id(blueprint_id, "blueprint_id")
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        found = coordinator.find_blueprint(safe_blueprint_id)
        if found is None:
            return web.json_response(
                {"error": f"Unknown blueprint_id: {safe_blueprint_id}"},
                status=404,
            )

        floor_id, blueprint = found
        filename = blueprint.get("filename")
        if not filename:
            return web.json_response({"error": "Blueprint file missing"}, status=404)

        try:
            payload = await coordinator.blueprint_store.async_read_blueprint(
                hass,
                floor_id,
                str(filename),
            )
        except PhotoNotFoundError:
            return web.json_response({"error": "Blueprint file not found"}, status=404)
        except PhotoValidationError as err:
            return web.json_response({"error": str(err)}, status=400)

        return web.Response(
            body=payload,
            content_type="image/webp",
            headers={"Cache-Control": _CACHE_CONTROL_HEADER},
        )


def async_register_http_views(hass: HomeAssistant) -> None:
    """Register authenticated photo and blueprint HTTP views once per HA instance."""
    if hass.data.get(_HTTP_VIEWS_REGISTERED_KEY):
        return
    hass.http.register_view(FlowerPhotosUploadView())
    hass.http.register_view(FlowerPhotoItemView())
    hass.http.register_view(FloorBlueprintView())
    hass.http.register_view(BlueprintItemView())
    hass.data[_HTTP_VIEWS_REGISTERED_KEY] = True
