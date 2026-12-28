"""Shared pytest fixtures and lightweight Home Assistant runtime stubs.

Allows running the full backend test suite quickly and deterministically without
requiring a full Home Assistant Core installation in the local dev environment.
"""

from __future__ import annotations

import asyncio
import importlib
import json
import sys
import types
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime
from enum import IntFlag, StrEnum
from pathlib import Path
from typing import Any

import pytest
import voluptuous as vol


def _install_ha_stubs() -> None:
    """Install minimal homeassistant.* stub modules if HA Core is not installed."""
    if "homeassistant" in sys.modules:
        return

    ha = types.ModuleType("homeassistant")
    ha_const = types.ModuleType("homeassistant.const")
    ha_core = types.ModuleType("homeassistant.core")
    ha_exceptions = types.ModuleType("homeassistant.exceptions")
    ha_config_entries = types.ModuleType("homeassistant.config_entries")
    ha_components = types.ModuleType("homeassistant.components")
    ha_ws = types.ModuleType("homeassistant.components.websocket_api")
    ha_frontend = types.ModuleType("homeassistant.components.frontend")
    ha_panel_custom = types.ModuleType("homeassistant.components.panel_custom")
    ha_http = types.ModuleType("homeassistant.components.http")
    ha_sensor = types.ModuleType("homeassistant.components.sensor")
    ha_button = types.ModuleType("homeassistant.components.button")
    ha_image = types.ModuleType("homeassistant.components.image")
    ha_todo = types.ModuleType("homeassistant.components.todo")
    ha_calendar = types.ModuleType("homeassistant.components.calendar")
    ha_diagnostics = types.ModuleType("homeassistant.components.diagnostics")
    ha_helpers = types.ModuleType("homeassistant.helpers")
    ha_storage = types.ModuleType("homeassistant.helpers.storage")
    ha_dispatcher = types.ModuleType("homeassistant.helpers.dispatcher")
    ha_event = types.ModuleType("homeassistant.helpers.event")
    ha_selector = types.ModuleType("homeassistant.helpers.selector")
    ha_device_registry = types.ModuleType("homeassistant.helpers.device_registry")
    ha_entity_platform = types.ModuleType("homeassistant.helpers.entity_platform")
    ha_entity_registry = types.ModuleType("homeassistant.helpers.entity_registry")
    ha_aiohttp_client = types.ModuleType("homeassistant.helpers.aiohttp_client")

    # homeassistant.const
    class Platform(StrEnum):
        SENSOR = "sensor"
        BUTTON = "button"
        IMAGE = "image"
        TODO = "todo"
        CALENDAR = "calendar"

    ha_const.Platform = Platform

    # homeassistant.exceptions
    class HomeAssistantError(Exception):
        pass

    ha_exceptions.HomeAssistantError = HomeAssistantError

    # homeassistant.core
    def callback(func: Callable[..., Any]) -> Callable[..., Any]:
        return func

    @dataclass
    class State:
        entity_id: str
        state: str
        attributes: dict[str, Any] = field(default_factory=dict)

    @dataclass
    class Event:
        event_type: str
        data: dict[str, Any] = field(default_factory=dict)

    @dataclass
    class ServiceCall:
        domain: str
        service: str
        data: dict[str, Any] = field(default_factory=dict)

    class StateMachine:
        def __init__(self) -> None:
            self._states: dict[str, State] = {}
            self._listeners: list[tuple[set[str], Callable[[Event], None]]] = []

        def get(self, entity_id: str) -> State | None:
            return self._states.get(entity_id)

        def async_set(
            self,
            entity_id: str,
            new_state: str,
            attributes: dict[str, Any] | None = None,
        ) -> None:
            old = self._states.get(entity_id)
            state = State(entity_id, str(new_state), attributes or {})
            self._states[entity_id] = state
            event = Event(
                "state_changed",
                {"entity_id": entity_id, "old_state": old, "new_state": state},
            )
            for entity_ids, listener in list(self._listeners):
                if entity_id in entity_ids:
                    listener(event)

    class ServiceRegistry:
        def __init__(self) -> None:
            self._handlers: dict[tuple[str, str], tuple[Callable[..., Any] | None, Any]] = {}

        def async_register(
            self,
            domain: str,
            service: str,
            handler: Callable[..., Any] | None = None,
            schema: Any = None,
        ) -> None:
            self._handlers[(domain, service)] = (handler, schema)

        def async_remove(self, domain: str, service: str) -> None:
            self._handlers.pop((domain, service), None)

        def has_service(self, domain: str, service: str) -> bool:
            return (domain, service) in self._handlers

        async def async_call(
            self,
            domain: str,
            service: str,
            service_data: dict[str, Any] | None = None,
            *,
            blocking: bool = False,
            return_response: bool = False,
        ) -> Any:
            if (domain, service) not in self._handlers:
                raise HomeAssistantError(f"Service {domain}.{service} not found")
            handler, schema = self._handlers[(domain, service)]
            data = service_data or {}
            if schema is not None:
                data = schema(data)
            if handler is None:
                return None
            call = ServiceCall(domain, service, data)
            result = handler(call)
            if asyncio.iscoroutine(result):
                return await result
            return result

    class FakeHttp:
        def __init__(self) -> None:
            self.static_paths: list[Any] = []
            self.views: list[Any] = []

        async def async_register_static_paths(self, configs: list[Any]) -> None:
            self.static_paths.extend(configs)

        def register_view(self, view: Any) -> None:
            self.views.append(view)

    class Config:
        def __init__(self, config_dir: Path) -> None:
            self._config_dir = config_dir

        def path(self, *parts: str) -> str:
            return str(self._config_dir.joinpath(*parts))

    class ConfigEntriesManager:
        def __init__(self, hass: HomeAssistant) -> None:
            self._hass = hass
            self.loaded_platforms: dict[str, list[Platform]] = {}
            self.entities: dict[str, list[Any]] = {}

        async def async_forward_entry_setups(self, entry: Any, platforms: list[Platform]) -> None:
            self.loaded_platforms[entry.entry_id] = list(platforms)
            for platform in platforms:
                mod = importlib.import_module(f"custom_components.{entry.domain}.{platform.value}")
                platform_entities = self.entities.setdefault(platform.value, [])

                def _make_adder(bucket: list[Any], domain_name: str) -> Callable[..., None]:
                    def _add_entities(new_entities: list[Any]) -> None:
                        for entity in new_entities:
                            entity.hass = self._hass
                            if not entity.entity_id:
                                slug = (entity.unique_id or "entity").lower()
                                entity.entity_id = f"{domain_name}.{slug}"
                            bucket.append(entity)
                            ent_reg = ha_entity_registry.async_get(self._hass)
                            ent_reg.entities[entity.entity_id] = entity
                            entity.async_write_ha_state()

                    return _add_entities

                await mod.async_setup_entry(
                    self._hass,
                    entry,
                    _make_adder(platform_entities, platform.value),
                )

        async def async_unload_platforms(self, entry: Any, platforms: list[Platform]) -> bool:
            self.loaded_platforms.pop(entry.entry_id, None)
            for unsub in list(entry._unload_callbacks):
                unsub()
            entry._unload_callbacks.clear()
            for platform in platforms:
                self.entities.pop(platform.value, None)
            return True

    class EventBus:
        def __init__(self) -> None:
            self._listeners: dict[str, list[Callable[[Event], None]]] = {}
            self.fired_events: list[Event] = []

        def async_listen(
            self,
            event_type: str,
            listener: Callable[[Event], None],
        ) -> Callable[[], None]:
            bucket = self._listeners.setdefault(event_type, [])
            bucket.append(listener)

            def _unsub() -> None:
                if listener in bucket:
                    bucket.remove(listener)

            return _unsub

        def async_fire(
            self,
            event_type: str,
            event_data: dict[str, Any] | None = None,
        ) -> None:
            event = Event(event_type, dict(event_data or {}))
            self.fired_events.append(event)
            for listener in list(self._listeners.get(event_type, [])):
                listener(event)

    class HomeAssistant:
        def __init__(self, config_dir: Path | None = None) -> None:
            self.config = Config(config_dir or Path("/tmp/ha_flower_test"))
            self.states = StateMachine()
            self.bus = EventBus()
            self.services = ServiceRegistry()
            self.http = FakeHttp()
            self.config_entries = ConfigEntriesManager(self)
            self.data: dict[str, Any] = {}
            self._dispatcher_signals: dict[str, list[Callable[..., Any]]] = {}
            self._ws_commands: dict[str, Callable[..., Any]] = {}
            self._panels: dict[str, dict[str, Any]] = {}
            self._entity_registry = EntityRegistry()
            self._tasks: list[asyncio.Task[Any]] = []

        def async_create_task(self, coro: Any) -> asyncio.Task[Any]:
            task = asyncio.create_task(coro)
            self._tasks.append(task)
            return task

        async def async_add_executor_job(self, func: Callable[..., Any], *args: Any) -> Any:
            return func(*args)

    ha_core.HomeAssistant = HomeAssistant
    ha_core.Event = Event
    ha_core.State = State
    ha_core.ServiceCall = ServiceCall
    ha_core.callback = callback

    # homeassistant.config_entries
    class ConfigEntry:
        def __init__(
            self,
            *,
            entry_id: str = "entry_1",
            domain: str = "flower_management",
            title: str = "Flower Management",
            data: dict[str, Any] | None = None,
            options: dict[str, Any] | None = None,
        ) -> None:
            self.entry_id = entry_id
            self.domain = domain
            self.title = title
            self.data = data or {}
            self.options = options or {}
            self.runtime_data: Any = None
            self._unload_callbacks: list[Callable[[], None]] = []
            self._update_listeners: list[Callable[..., Any]] = []

        def async_on_unload(self, func: Callable[[], None]) -> None:
            self._unload_callbacks.append(func)

        def add_update_listener(self, listener: Callable[..., Any]) -> Callable[[], None]:
            self._update_listeners.append(listener)

            def _remove() -> None:
                if listener in self._update_listeners:
                    self._update_listeners.remove(listener)

            return _remove

    class AbortFlow(Exception):
        def __init__(self, reason: str) -> None:
            super().__init__(reason)
            self.reason = reason

    class ConfigFlow:
        def __init_subclass__(cls, *, domain: str | None = None, **kwargs: Any) -> None:
            super().__init_subclass__(**kwargs)
            cls.DOMAIN = domain

        def __init__(self) -> None:
            self._unique_id: str | None = None
            self._configured_ids: set[str] = set()

        async def async_set_unique_id(self, unique_id: str) -> None:
            self._unique_id = unique_id

        def _abort_if_unique_id_configured(self) -> None:
            if self._unique_id and self._unique_id in self._configured_ids:
                raise AbortFlow("already_configured")

        def async_create_entry(self, *, title: str, data: dict[str, Any]) -> dict[str, Any]:
            return {"type": "create_entry", "title": title, "data": data}

        def async_show_form(
            self,
            *,
            step_id: str,
            data_schema: Any = None,
            errors: dict[str, str] | None = None,
        ) -> dict[str, Any]:
            return {
                "type": "form",
                "step_id": step_id,
                "data_schema": data_schema,
                "errors": errors or {},
            }

    class OptionsFlow:
        def async_create_entry(self, *, title: str, data: dict[str, Any]) -> dict[str, Any]:
            return {"type": "create_entry", "title": title, "data": data}

        def async_show_form(
            self,
            *,
            step_id: str,
            data_schema: Any = None,
            errors: dict[str, str] | None = None,
            description_placeholders: dict[str, str] | None = None,
        ) -> dict[str, Any]:
            return {
                "type": "form",
                "step_id": step_id,
                "data_schema": data_schema,
                "errors": errors or {},
                "description_placeholders": description_placeholders or {},
            }

        def async_show_menu(
            self,
            *,
            step_id: str,
            menu_options: list[str],
            description_placeholders: dict[str, str] | None = None,
        ) -> dict[str, Any]:
            return {
                "type": "menu",
                "step_id": step_id,
                "menu_options": menu_options,
                "description_placeholders": description_placeholders or {},
            }

    ha_config_entries.ConfigEntry = ConfigEntry
    ha_config_entries.ConfigFlow = ConfigFlow
    ha_config_entries.OptionsFlow = OptionsFlow
    ha_config_entries.ConfigFlowResult = dict[str, Any]
    ha_config_entries.AbortFlow = AbortFlow

    # homeassistant.components.websocket_api
    class ActiveConnection:
        def __init__(self) -> None:
            self.sent_messages: list[dict[str, Any]] = []
            self.subscriptions: dict[int, Callable[[], None]] = {}

        def send_result(self, msg_id: int, result: Any = None) -> None:
            self.sent_messages.append(
                {"id": msg_id, "type": "result", "success": True, "result": result}
            )

        def send_error(self, msg_id: int, code: str, message: str) -> None:
            self.sent_messages.append(
                {
                    "id": msg_id,
                    "type": "result",
                    "success": False,
                    "error": {"code": code, "message": message},
                }
            )

        def send_message(self, message: dict[str, Any]) -> None:
            self.sent_messages.append(message)

    def websocket_command(
        schema: dict[Any, Any],
    ) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
        full_schema = vol.Schema({vol.Required("id"): int, **schema})
        cmd_type = None
        for key, val in schema.items():
            if getattr(key, "schema", key) == "type":
                cmd_type = val
                break

        def _decorator(func: Callable[..., Any]) -> Callable[..., Any]:
            func._ws_command = cmd_type
            func._ws_schema = full_schema
            return func

        return _decorator

    def async_response(func: Callable[..., Any]) -> Callable[..., Any]:
        func._ws_async = True
        return func

    def async_register_command(hass: HomeAssistant, handler: Callable[..., Any]) -> None:
        hass._ws_commands[handler._ws_command] = handler

    def event_message(msg_id: int, event: Any) -> dict[str, Any]:
        return {"id": msg_id, "type": "event", "event": event}

    ha_ws.ActiveConnection = ActiveConnection
    ha_ws.websocket_command = websocket_command
    ha_ws.async_response = async_response
    ha_ws.async_register_command = async_register_command
    ha_ws.event_message = event_message

    # homeassistant.components.frontend & panel_custom & http
    def async_remove_panel(hass: HomeAssistant, url_path: str) -> None:
        hass._panels.pop(url_path, None)

    ha_frontend.async_remove_panel = async_remove_panel

    async def async_register_panel(hass: HomeAssistant, **kwargs: Any) -> None:
        hass._panels[kwargs["frontend_url_path"]] = kwargs

    ha_panel_custom.async_register_panel = async_register_panel

    @dataclass
    class StaticPathConfig:
        url_path: str
        path: str
        cache_headers: bool = True

    class HomeAssistantView:
        url: str = ""
        name: str = ""
        requires_auth: bool = True

    ha_http.StaticPathConfig = StaticPathConfig
    ha_http.HomeAssistantView = HomeAssistantView

    # Entity base classes (sensor, button, image, todo, calendar)
    class Entity:
        hass: HomeAssistant | None = None
        entity_id: str | None = None
        _attr_name: str | None = None
        _attr_unique_id: str | None = None
        _attr_device_info: Any = None
        _attr_icon: str | None = None
        _attr_should_poll: bool = False
        removed: bool = False

        @property
        def name(self) -> str | None:
            return self._attr_name

        @property
        def unique_id(self) -> str | None:
            return self._attr_unique_id

        @property
        def device_info(self) -> Any:
            return self._attr_device_info

        @property
        def icon(self) -> str | None:
            return self._attr_icon

        @property
        def extra_state_attributes(self) -> dict[str, Any]:
            return {}

        def async_write_ha_state(self) -> None:
            if self.hass is None or not self.entity_id:
                return
            state_val = getattr(self, "native_value", "unknown")
            if state_val is None:
                state_val = "unknown"
            self.hass.states.async_set(
                self.entity_id,
                str(state_val),
                dict(self.extra_state_attributes),
            )

        async def async_remove(self, *, force_remove: bool = False) -> None:
            self.removed = True

    class SensorStateClass(StrEnum):
        MEASUREMENT = "measurement"
        TOTAL = "total"
        TOTAL_INCREASING = "total_increasing"

    class SensorEntity(Entity):
        _attr_state_class: SensorStateClass | None = None
        _attr_native_unit_of_measurement: str | None = None

        @property
        def state_class(self) -> SensorStateClass | None:
            return self._attr_state_class

        @property
        def native_unit_of_measurement(self) -> str | None:
            return self._attr_native_unit_of_measurement

    class ButtonEntity(Entity):
        async def async_press(self) -> None:
            raise NotImplementedError

    class ImageEntity(Entity):
        _attr_content_type: str = "image/jpeg"

        def __init__(self, hass: HomeAssistant) -> None:
            self.hass = hass

        @property
        def content_type(self) -> str:
            return self._attr_content_type

    class TodoItemStatus(StrEnum):
        NEEDS_ACTION = "needs_action"
        COMPLETED = "completed"

    class TodoListEntityFeature(IntFlag):
        CREATE_TODO_ITEM = 1
        DELETE_TODO_ITEM = 2
        UPDATE_TODO_ITEM = 4
        MOVE_TODO_ITEM = 8
        SET_DUE_DATE_ON_ITEM = 16
        SET_DUE_DATETIME_ON_ITEM = 32
        SET_DESCRIPTION_ON_ITEM = 64

    @dataclass
    class TodoItem:
        summary: str | None = None
        uid: str | None = None
        status: TodoItemStatus | None = None
        due: date | datetime | None = None
        description: str | None = None

    class TodoListEntity(Entity):
        _attr_supported_features: TodoListEntityFeature = TodoListEntityFeature(0)

        @property
        def supported_features(self) -> TodoListEntityFeature:
            return self._attr_supported_features

        @property
        def todo_items(self) -> list[TodoItem] | None:
            return None

        @property
        def native_value(self) -> int:
            items = self.todo_items or []
            return sum(1 for item in items if item.status == TodoItemStatus.NEEDS_ACTION)

    @dataclass
    class CalendarEvent:
        start: date | datetime
        end: date | datetime
        summary: str
        description: str | None = None
        location: str | None = None
        uid: str | None = None

    class CalendarEntity(Entity):
        @property
        def event(self) -> CalendarEvent | None:
            return None

        async def async_get_events(
            self,
            hass: HomeAssistant,
            start_date: datetime,
            end_date: datetime,
        ) -> list[CalendarEvent]:
            raise NotImplementedError

        @property
        def native_value(self) -> str:
            return "on" if self.event is not None else "off"

    ha_sensor.SensorEntity = SensorEntity
    ha_sensor.SensorStateClass = SensorStateClass
    ha_button.ButtonEntity = ButtonEntity
    ha_image.ImageEntity = ImageEntity
    ha_todo.TodoItem = TodoItem
    ha_todo.TodoItemStatus = TodoItemStatus
    ha_todo.TodoListEntity = TodoListEntity
    ha_todo.TodoListEntityFeature = TodoListEntityFeature
    ha_calendar.CalendarEntity = CalendarEntity
    ha_calendar.CalendarEvent = CalendarEvent

    def async_redact_data(data: Any, to_redact: Any) -> Any:
        if isinstance(data, dict):
            return {
                key: "**REDACTED**" if key in to_redact else async_redact_data(val, to_redact)
                for key, val in data.items()
            }
        return data

    ha_diagnostics.async_redact_data = async_redact_data

    # homeassistant.helpers.device_registry / entity_platform / entity_registry
    class DeviceInfo(dict[str, Any]):
        pass

    class EntityRegistry:
        def __init__(self) -> None:
            self.entities: dict[str, Any] = {}

        def async_get_entity_id(self, domain: str, platform: str, unique_id: str) -> str | None:
            prefix = f"{domain}."
            for entity_id, entity in self.entities.items():
                if entity_id.startswith(prefix) and getattr(entity, "unique_id", None) == unique_id:
                    return entity_id
            return None

        def async_remove(self, entity_id: str) -> None:
            self.entities.pop(entity_id, None)

    def async_get_entity_registry(hass: HomeAssistant) -> EntityRegistry:
        return hass._entity_registry

    ha_device_registry.DeviceInfo = DeviceInfo
    ha_entity_platform.AddEntitiesCallback = Callable[..., None]
    ha_entity_registry.EntityRegistry = EntityRegistry
    ha_entity_registry.async_get = async_get_entity_registry

    # homeassistant.helpers.storage
    class Store:
        def __init__(
            self,
            hass: HomeAssistant,
            version: int,
            key: str,
        ) -> None:
            self.hass = hass
            self.version = version
            self.key = key
            self._path = Path(hass.config.path(".storage", key))

        def __class_getitem__(cls, _item: Any) -> type[Store]:
            return cls

        async def async_load(self) -> Any:
            if not self._path.exists():
                return None
            payload = json.loads(self._path.read_text(encoding="utf-8"))
            return payload.get("data")

        async def async_save(self, data: Any) -> None:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            envelope = {
                "version": self.version,
                "key": self.key,
                "data": data,
            }
            self._path.write_text(json.dumps(envelope, indent=2), encoding="utf-8")

    ha_storage.Store = Store

    # homeassistant.helpers.dispatcher
    def async_dispatcher_send(hass: HomeAssistant, signal: str, *args: Any) -> None:
        for listener in list(hass._dispatcher_signals.get(signal, [])):
            listener(*args)

    def async_dispatcher_connect(
        hass: HomeAssistant, signal: str, target: Callable[..., Any]
    ) -> Callable[[], None]:
        listeners = hass._dispatcher_signals.setdefault(signal, [])
        listeners.append(target)

        def _unsub() -> None:
            if target in listeners:
                listeners.remove(target)

        return _unsub

    ha_dispatcher.async_dispatcher_send = async_dispatcher_send
    ha_dispatcher.async_dispatcher_connect = async_dispatcher_connect

    # homeassistant.helpers.event
    def async_track_state_change_event(
        hass: HomeAssistant,
        entity_ids: list[str],
        action: Callable[[Event], None],
    ) -> Callable[[], None]:
        entry = (set(entity_ids), action)
        hass.states._listeners.append(entry)

        def _unsub() -> None:
            if entry in hass.states._listeners:
                hass.states._listeners.remove(entry)

        return _unsub

    def async_track_point_in_time(
        hass: HomeAssistant,
        action: Callable[[datetime], None],
        point_in_time: datetime,
    ) -> Callable[[], None]:
        bucket: list[tuple[datetime, Callable[[datetime], None]]] = getattr(
            hass, "_point_in_time_listeners", None
        )
        if bucket is None:
            bucket = []
            hass._point_in_time_listeners = bucket
        entry = (point_in_time, action)
        bucket.append(entry)

        def _unsub() -> None:
            if entry in bucket:
                bucket.remove(entry)

        return _unsub

    ha_event.async_track_state_change_event = async_track_state_change_event
    ha_event.async_track_point_in_time = async_track_point_in_time

    # homeassistant.helpers.selector
    class SelectSelectorMode:
        DROPDOWN = "dropdown"

    class SelectSelectorConfig:
        def __init__(self, **kwargs: Any) -> None:
            self.config = kwargs

    class SelectSelector:
        def __init__(self, config: SelectSelectorConfig | None = None) -> None:
            self.config = config

        def __call__(self, value: Any) -> Any:
            return value

    class TextSelectorType:
        TEXT = "text"
        PASSWORD = "password"
        URL = "url"

    class TextSelectorConfig:
        def __init__(self, **kwargs: Any) -> None:
            self.config = kwargs

    class TextSelector:
        def __init__(self, config: TextSelectorConfig | None = None) -> None:
            self.config = config

        def __call__(self, value: Any) -> Any:
            return value

    class NumberSelectorMode:
        BOX = "box"
        SLIDER = "slider"

    class NumberSelectorConfig:
        def __init__(self, **kwargs: Any) -> None:
            self.config = kwargs

    class NumberSelector:
        def __init__(self, config: NumberSelectorConfig | None = None) -> None:
            self.config = config

        def __call__(self, value: Any) -> Any:
            return value

    ha_selector.SelectSelector = SelectSelector
    ha_selector.SelectSelectorConfig = SelectSelectorConfig
    ha_selector.SelectSelectorMode = SelectSelectorMode
    ha_selector.TextSelector = TextSelector
    ha_selector.TextSelectorConfig = TextSelectorConfig
    ha_selector.TextSelectorType = TextSelectorType
    ha_selector.NumberSelector = NumberSelector
    ha_selector.NumberSelectorConfig = NumberSelectorConfig
    ha_selector.NumberSelectorMode = NumberSelectorMode

    def async_get_clientsession(hass: HomeAssistant) -> Any:
        return getattr(hass, "_http_session", None)

    ha_aiohttp_client.async_get_clientsession = async_get_clientsession

    ha.const = ha_const
    ha.core = ha_core
    ha.exceptions = ha_exceptions
    ha.config_entries = ha_config_entries
    ha.components = ha_components
    ha_components.websocket_api = ha_ws
    ha_components.frontend = ha_frontend
    ha_components.panel_custom = ha_panel_custom
    ha_components.http = ha_http
    ha_components.sensor = ha_sensor
    ha_components.button = ha_button
    ha_components.image = ha_image
    ha_components.todo = ha_todo
    ha_components.calendar = ha_calendar
    ha_components.diagnostics = ha_diagnostics
    ha.helpers = ha_helpers
    ha_helpers.storage = ha_storage
    ha_helpers.dispatcher = ha_dispatcher
    ha_helpers.event = ha_event
    ha_helpers.selector = ha_selector
    ha_helpers.device_registry = ha_device_registry
    ha_helpers.entity_platform = ha_entity_platform
    ha_helpers.entity_registry = ha_entity_registry
    ha_helpers.aiohttp_client = ha_aiohttp_client

    sys.modules["homeassistant"] = ha
    sys.modules["homeassistant.const"] = ha_const
    sys.modules["homeassistant.core"] = ha_core
    sys.modules["homeassistant.exceptions"] = ha_exceptions
    sys.modules["homeassistant.config_entries"] = ha_config_entries
    sys.modules["homeassistant.components"] = ha_components
    sys.modules["homeassistant.components.websocket_api"] = ha_ws
    sys.modules["homeassistant.components.frontend"] = ha_frontend
    sys.modules["homeassistant.components.panel_custom"] = ha_panel_custom
    sys.modules["homeassistant.components.http"] = ha_http
    sys.modules["homeassistant.components.sensor"] = ha_sensor
    sys.modules["homeassistant.components.button"] = ha_button
    sys.modules["homeassistant.components.image"] = ha_image
    sys.modules["homeassistant.components.todo"] = ha_todo
    sys.modules["homeassistant.components.calendar"] = ha_calendar
    sys.modules["homeassistant.components.diagnostics"] = ha_diagnostics
    sys.modules["homeassistant.helpers"] = ha_helpers
    sys.modules["homeassistant.helpers.storage"] = ha_storage
    sys.modules["homeassistant.helpers.dispatcher"] = ha_dispatcher
    sys.modules["homeassistant.helpers.event"] = ha_event
    sys.modules["homeassistant.helpers.selector"] = ha_selector
    sys.modules["homeassistant.helpers.device_registry"] = ha_device_registry
    sys.modules["homeassistant.helpers.entity_platform"] = ha_entity_platform
    sys.modules["homeassistant.helpers.entity_registry"] = ha_entity_registry
    sys.modules["homeassistant.helpers.aiohttp_client"] = ha_aiohttp_client


_install_ha_stubs()


def _install_aiohttp_stubs() -> None:
    """Install minimal aiohttp.web stubs if aiohttp is not installed."""
    if "aiohttp" in sys.modules:
        return

    aiohttp_mod = types.ModuleType("aiohttp")
    web_mod = types.ModuleType("aiohttp.web")

    class Request:
        """Minimal aiohttp.web.Request stub for unit tests."""

        def __init__(
            self,
            *,
            app: dict[str, Any],
            query: dict[str, str] | None = None,
            content_length: int | None = None,
            multipart_reader: Any = None,
        ) -> None:
            self.app = app
            self.query = query or {}
            self.content_length = content_length
            self._multipart_reader = multipart_reader

        async def multipart(self) -> Any:
            if self._multipart_reader is None:
                raise ValueError("Request is not multipart/form-data")
            return self._multipart_reader

    class Response:
        """Minimal aiohttp.web.Response stub."""

        def __init__(
            self,
            *,
            body: bytes | None = None,
            text: str | None = None,
            status: int = 200,
            content_type: str | None = None,
            headers: dict[str, str] | None = None,
        ) -> None:
            if body is not None:
                self.body = body
            elif text is not None:
                self.body = text.encode("utf-8")
            else:
                self.body = b""
            self.status = status
            self.content_type = content_type
            self.headers = dict(headers or {})

        def json_data(self) -> Any:
            return json.loads(self.body.decode("utf-8"))

    def json_response(
        data: Any,
        *,
        status: int = 200,
        headers: dict[str, str] | None = None,
    ) -> Response:
        return Response(
            body=json.dumps(data).encode("utf-8"),
            status=status,
            content_type="application/json",
            headers=headers,
        )

    class ClientTimeout:
        def __init__(self, *, total: float | None = None) -> None:
            self.total = total

    class ClientError(Exception):
        pass

    web_mod.Request = Request
    web_mod.Response = Response
    web_mod.json_response = json_response
    aiohttp_mod.web = web_mod
    aiohttp_mod.ClientTimeout = ClientTimeout
    aiohttp_mod.ClientError = ClientError

    sys.modules["aiohttp"] = aiohttp_mod
    sys.modules["aiohttp.web"] = web_mod


_install_aiohttp_stubs()


async def dispatch_ws_command(
    hass: Any,
    connection: Any,
    msg: dict[str, Any],
) -> dict[str, Any]:
    """Validate and invoke a registered HA WebSocket command in tests."""
    handler = hass._ws_commands[msg["type"]]
    validated = handler._ws_schema(msg)
    before = len(connection.sent_messages)
    result = handler(hass, connection, validated)
    if asyncio.iscoroutine(result):
        await result
    assert len(connection.sent_messages) > before
    return connection.sent_messages[-1]


@pytest.fixture
def hass(tmp_path: Path) -> Any:
    """Create a fresh fake HomeAssistant instance backed by a temporary config dir."""
    from homeassistant.core import HomeAssistant

    return HomeAssistant(config_dir=tmp_path)


@pytest.fixture
def config_entry() -> Any:
    """Create a fresh ConfigEntry for Flower Management."""
    from homeassistant.config_entries import ConfigEntry

    return ConfigEntry(entry_id="test_entry", data={}, options={})


@pytest.fixture
def ws_connection() -> Any:
    """Create a fresh fake WebSocket ActiveConnection."""
    from homeassistant.components.websocket_api import ActiveConnection

    return ActiveConnection()
