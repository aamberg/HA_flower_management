"""The Flower Management Home Assistant integration."""

from __future__ import annotations

from pathlib import Path

import voluptuous as vol
from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from .ai_service import AiServiceError
from .const import (
    CARE_EVENT_TYPES,
    CONF_ENABLE_CALENDAR,
    CONF_ENABLE_TODO,
    DOMAIN,
    MAX_CARE_NOTE_LENGTH,
    PANEL_ICON,
    PANEL_MODULE_NAME,
    PANEL_TITLE,
    PANEL_URL_PATH,
    STATIC_FRONTEND_URL,
)
from .coordinator import FlowerManagementCoordinator
from .http_api import async_register_http_views
from .websocket_api import async_register_websocket_commands

BASE_PLATFORMS: list[Platform] = [
    Platform.SENSOR,
    Platform.BUTTON,
    Platform.IMAGE,
]

PLATFORMS: list[Platform] = [
    *BASE_PLATFORMS,
    Platform.TODO,
    Platform.CALENDAR,
]

_LOADED_PLATFORMS_KEY = f"{DOMAIN}_loaded_platforms"

_OPTIONAL_PLATFORM_UNIQUE_IDS: dict[Platform, tuple[str, ...]] = {
    Platform.TODO: (f"{DOMAIN}_care_todo",),
    Platform.CALENDAR: (f"{DOMAIN}_watering_calendar",),
}


def _cleanup_disabled_optional_entities(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Remove orphaned Calendar/To-Do entity registry entries when disabled in options."""
    enabled = set(_platforms_for_entry(entry))
    ent_reg = er.async_get(hass)
    for platform, unique_ids in _OPTIONAL_PLATFORM_UNIQUE_IDS.items():
        if platform in enabled:
            continue
        for unique_id in unique_ids:
            entity_id = ent_reg.async_get_entity_id(platform.value, DOMAIN, unique_id)
            if entity_id:
                ent_reg.async_remove(entity_id)


def _platforms_for_entry(entry: ConfigEntry) -> list[Platform]:
    """Return enabled HA platforms for a config entry based on its options."""
    platforms = list(BASE_PLATFORMS)
    if bool(entry.options.get(CONF_ENABLE_TODO, True)):
        platforms.append(Platform.TODO)
    if bool(entry.options.get(CONF_ENABLE_CALENDAR, True)):
        platforms.append(Platform.CALENDAR)
    return platforms


SERVICE_WATER_FLOWER = "water_flower"
SERVICE_LOG_CARE = "log_care"
SERVICE_ASK_AI = "ask_ai"

_STATIC_REGISTERED_KEY = f"{DOMAIN}_static_registered"
_PANEL_REGISTERED_KEY = f"{DOMAIN}_panel_registered"

WATER_FLOWER_SCHEMA = vol.Schema(
    {
        vol.Required("flower_id"): vol.All(str, vol.Length(min=1, max=64)),
        vol.Optional("note"): vol.All(str, vol.Length(max=500)),
    }
)

LOG_CARE_SCHEMA = vol.Schema(
    {
        vol.Required("flower_id"): vol.All(str, vol.Length(min=1, max=64)),
        vol.Required("care_type"): vol.In(CARE_EVENT_TYPES),
        vol.Optional("note"): vol.All(str, vol.Length(max=MAX_CARE_NOTE_LENGTH)),
    }
)

ASK_AI_SCHEMA = vol.Schema(
    {
        vol.Required("flower_id"): vol.All(str, vol.Length(min=1, max=64)),
        vol.Optional("language", default="en"): vol.In(["en", "de"]),
    }
)


def _get_active_coordinator(hass: HomeAssistant) -> FlowerManagementCoordinator:
    """Return the first active FlowerManagementCoordinator or raise HomeAssistantError."""
    domain_data = hass.data.get(DOMAIN, {})
    for value in domain_data.values():
        if isinstance(value, FlowerManagementCoordinator):
            return value
    raise HomeAssistantError("Flower Management integration is not loaded")


def _panel_module_url(frontend_dir: Path) -> str:
    """Return panel module URL with an mtime cache-buster when the bundle exists."""
    base_url = f"{STATIC_FRONTEND_URL}/flower-management-panel.js"
    bundle_path = frontend_dir / "flower-management-panel.js"
    try:
        mtime = int(bundle_path.stat().st_mtime)
    except OSError:
        return base_url
    return f"{base_url}?v={mtime}"


async def _async_register_frontend(hass: HomeAssistant) -> None:
    """Register bundled static frontend assets and the built-in Sidebar Panel."""
    frontend_dir = Path(__file__).parent / "frontend"
    if not hass.data.get(_STATIC_REGISTERED_KEY) and frontend_dir.is_dir():
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    STATIC_FRONTEND_URL,
                    str(frontend_dir),
                    cache_headers=False,
                )
            ]
        )
        hass.data[_STATIC_REGISTERED_KEY] = True

    if not hass.data.get(_PANEL_REGISTERED_KEY):
        await panel_custom.async_register_panel(
            hass,
            webcomponent_name=PANEL_MODULE_NAME,
            frontend_url_path=PANEL_URL_PATH,
            sidebar_title=PANEL_TITLE,
            sidebar_icon=PANEL_ICON,
            module_url=_panel_module_url(frontend_dir),
            require_admin=False,
        )
        hass.data[_PANEL_REGISTERED_KEY] = True


def _register_services(hass: HomeAssistant) -> None:
    """Register Home Assistant domain services for Flower Management."""
    if not hass.services.has_service(DOMAIN, SERVICE_WATER_FLOWER):

        async def _handle_water_flower(call: ServiceCall) -> None:
            coordinator = _get_active_coordinator(hass)
            try:
                await coordinator.async_water_flower(
                    flower_id=call.data["flower_id"],
                    note=call.data.get("note"),
                )
            except KeyError as err:
                raise HomeAssistantError(str(err)) from err

        hass.services.async_register(
            DOMAIN,
            SERVICE_WATER_FLOWER,
            _handle_water_flower,
            schema=WATER_FLOWER_SCHEMA,
        )

    if not hass.services.has_service(DOMAIN, SERVICE_LOG_CARE):

        async def _handle_log_care(call: ServiceCall) -> None:
            coordinator = _get_active_coordinator(hass)
            try:
                await coordinator.async_log_care_event(
                    flower_id=call.data["flower_id"],
                    care_type=call.data["care_type"],
                    note=call.data.get("note"),
                )
            except (KeyError, ValueError) as err:
                raise HomeAssistantError(str(err)) from err

        hass.services.async_register(
            DOMAIN,
            SERVICE_LOG_CARE,
            _handle_log_care,
            schema=LOG_CARE_SCHEMA,
        )

    if not hass.services.has_service(DOMAIN, SERVICE_ASK_AI):

        async def _handle_ask_ai(call: ServiceCall) -> None:
            coordinator = _get_active_coordinator(hass)
            try:
                await coordinator.async_ask_ai(
                    flower_id=call.data["flower_id"],
                    language=call.data.get("language", "en"),
                    apply_care_info=True,
                )
            except (KeyError, AiServiceError) as err:
                raise HomeAssistantError(str(err)) from err

        hass.services.async_register(
            DOMAIN,
            SERVICE_ASK_AI,
            _handle_ask_ai,
            schema=ASK_AI_SCHEMA,
        )


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload if enabled platforms changed, otherwise refresh state broadcasts."""
    loaded_map = hass.data.get(_LOADED_PLATFORMS_KEY, {})
    prev_platforms = loaded_map.get(entry.entry_id)
    next_platforms = _platforms_for_entry(entry)
    if prev_platforms is not None and list(prev_platforms) != list(next_platforms):
        reload_fn = getattr(hass.config_entries, "async_reload", None)
        if callable(reload_fn):
            await reload_fn(entry.entry_id)
            return

    coordinator = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if isinstance(coordinator, FlowerManagementCoordinator):
        coordinator._notify_listeners()


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Flower Management from a config entry."""
    coordinator = FlowerManagementCoordinator(hass, entry)
    await coordinator.async_load()

    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
    entry.runtime_data = coordinator

    enabled_platforms = _platforms_for_entry(entry)
    hass.data.setdefault(_LOADED_PLATFORMS_KEY, {})[entry.entry_id] = enabled_platforms
    try:
        async_register_websocket_commands(hass)
        async_register_http_views(hass)
        await _async_register_frontend(hass)
        _register_services(hass)
        await hass.config_entries.async_forward_entry_setups(entry, enabled_platforms)
    except Exception:
        hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
        hass.data.get(_LOADED_PLATFORMS_KEY, {}).pop(entry.entry_id, None)
        entry.runtime_data = None
        await coordinator.async_unload()
        raise

    _cleanup_disabled_optional_entities(hass, entry)
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    coordinator._notify_listeners()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a Flower Management config entry."""
    loaded_map = hass.data.get(_LOADED_PLATFORMS_KEY, {})
    platforms = loaded_map.pop(entry.entry_id, _platforms_for_entry(entry))
    unload_ok = await hass.config_entries.async_unload_platforms(entry, platforms)
    if not unload_ok:
        loaded_map[entry.entry_id] = platforms
        return False

    domain_data = hass.data.get(DOMAIN, {})
    coordinator = domain_data.pop(entry.entry_id, None)
    if isinstance(coordinator, FlowerManagementCoordinator):
        await coordinator.async_unload()

    remaining_coordinators = [
        v for v in domain_data.values() if isinstance(v, FlowerManagementCoordinator)
    ]
    if not remaining_coordinators:
        if hass.data.get(_PANEL_REGISTERED_KEY):
            frontend.async_remove_panel(hass, PANEL_URL_PATH)
            hass.data[_PANEL_REGISTERED_KEY] = False
        if hass.services.has_service(DOMAIN, SERVICE_WATER_FLOWER):
            hass.services.async_remove(DOMAIN, SERVICE_WATER_FLOWER)
        if hass.services.has_service(DOMAIN, SERVICE_ASK_AI):
            hass.services.async_remove(DOMAIN, SERVICE_ASK_AI)

    return True
