"""Shared pytest fixtures and lightweight Home Assistant runtime stubs.

Allows running the full backend test suite quickly and deterministically without
requiring a full Home Assistant Core installation in the local dev environment.
"""

from __future__ import annotations

import json
import sys
import types
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest


def _install_ha_stubs() -> None:
    """Install minimal homeassistant.* stub modules if HA Core is not installed."""
    if "homeassistant" in sys.modules:
        return

    ha = types.ModuleType("homeassistant")
    ha_core = types.ModuleType("homeassistant.core")
    ha_config_entries = types.ModuleType("homeassistant.config_entries")
    ha_helpers = types.ModuleType("homeassistant.helpers")
    ha_storage = types.ModuleType("homeassistant.helpers.storage")
    ha_dispatcher = types.ModuleType("homeassistant.helpers.dispatcher")
    ha_event = types.ModuleType("homeassistant.helpers.event")
    ha_selector = types.ModuleType("homeassistant.helpers.selector")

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
            self._services: set[tuple[str, str]] = set()

        def async_register(self, domain: str, service: str, _handler: Any = None) -> None:
            self._services.add((domain, service))

        def has_service(self, domain: str, service: str) -> bool:
            return (domain, service) in self._services

    class Config:
        def __init__(self, config_dir: Path) -> None:
            self._config_dir = config_dir

        def path(self, *parts: str) -> str:
            return str(self._config_dir.joinpath(*parts))

    class HomeAssistant:
        def __init__(self, config_dir: Path | None = None) -> None:
            self.config = Config(config_dir or Path("/tmp/ha_flower_test"))
            self.states = StateMachine()
            self.services = ServiceRegistry()
            self.data: dict[str, Any] = {}
            self._dispatcher_signals: dict[str, list[Callable[..., Any]]] = {}

    ha_core.HomeAssistant = HomeAssistant
    ha_core.Event = Event
    ha_core.State = State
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

        def async_create_entry(
            self, *, title: str, data: dict[str, Any]
        ) -> dict[str, Any]:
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
        def async_create_entry(
            self, *, title: str, data: dict[str, Any]
        ) -> dict[str, Any]:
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

    ha_config_entries.ConfigEntry = ConfigEntry
    ha_config_entries.ConfigFlow = ConfigFlow
    ha_config_entries.OptionsFlow = OptionsFlow
    ha_config_entries.ConfigFlowResult = dict[str, Any]
    ha_config_entries.AbortFlow = AbortFlow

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
    def async_dispatcher_send(
        hass: HomeAssistant, signal: str, *args: Any
    ) -> None:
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

    ha_event.async_track_state_change_event = async_track_state_change_event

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

    ha_selector.SelectSelector = SelectSelector
    ha_selector.SelectSelectorConfig = SelectSelectorConfig
    ha_selector.SelectSelectorMode = SelectSelectorMode
    ha_selector.TextSelector = TextSelector
    ha_selector.TextSelectorConfig = TextSelectorConfig
    ha_selector.TextSelectorType = TextSelectorType

    ha.core = ha_core
    ha.config_entries = ha_config_entries
    ha.helpers = ha_helpers
    ha_helpers.storage = ha_storage
    ha_helpers.dispatcher = ha_dispatcher
    ha_helpers.event = ha_event
    ha_helpers.selector = ha_selector

    sys.modules["homeassistant"] = ha
    sys.modules["homeassistant.core"] = ha_core
    sys.modules["homeassistant.config_entries"] = ha_config_entries
    sys.modules["homeassistant.helpers"] = ha_helpers
    sys.modules["homeassistant.helpers.storage"] = ha_storage
    sys.modules["homeassistant.helpers.dispatcher"] = ha_dispatcher
    sys.modules["homeassistant.helpers.event"] = ha_event
    sys.modules["homeassistant.helpers.selector"] = ha_selector


_install_ha_stubs()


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
