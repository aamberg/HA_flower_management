"""Config Flow and Options Flow for Flower Management."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.helpers import selector

from .const import (
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_HA_TASK,
    AI_PROVIDER_OPENAI,
    AI_PROVIDERS,
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    CONF_AI_MODEL,
    CONF_AI_PROVIDER,
    CONF_AI_TASK_ENTITY_ID,
    CONF_DEFAULT_DUE_SOON_HOURS,
    CONF_DEFAULT_WALL_HEIGHT_M,
    CONF_DEFAULT_WALL_THICKNESS_M,
    CONF_NFC_AUTO_WATER,
    DEFAULT_DUE_SOON_HOURS,
    DEFAULT_OPENAI_BASE_URL,
    DEFAULT_WALL_HEIGHT_M,
    DEFAULT_WALL_THICKNESS_M,
    DOMAIN,
    PANEL_TITLE,
)


def validate_options_input(user_input: dict[str, Any]) -> dict[str, str]:
    """Validate Options Flow input and return a dict of field errors (empty if valid)."""
    errors: dict[str, str] = {}
    provider = user_input.get(CONF_AI_PROVIDER, AI_PROVIDER_HA_TASK)
    api_key = str(user_input.get(CONF_AI_API_KEY) or "").strip()
    base_url = str(user_input.get(CONF_AI_BASE_URL) or "").strip()

    if provider in (AI_PROVIDER_GEMINI, AI_PROVIDER_OPENAI) and not api_key:
        errors[CONF_AI_API_KEY] = "api_key_required"

    if base_url and not (
        base_url.startswith("http://") or base_url.startswith("https://")
    ):
        errors[CONF_AI_BASE_URL] = "invalid_base_url"

    return errors


class FlowerManagementConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Flower Management."""

    VERSION = 1

    async def async_step_user(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Handle the initial user setup step."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()

        if user_input is not None:
            return self.async_create_entry(title=PANEL_TITLE, data={})

        return self.async_show_form(step_id="user", data_schema=vol.Schema({}))

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: ConfigEntry,
    ) -> FlowerManagementOptionsFlow:
        """Return the Options Flow handler."""
        return FlowerManagementOptionsFlow(config_entry)


class FlowerManagementOptionsFlow(OptionsFlow):
    """Handle Flower Management options (AI provider fallback and defaults)."""

    def __init__(self, config_entry: ConfigEntry) -> None:
        """Initialize options flow."""
        self._config_entry = config_entry

    async def async_step_init(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Manage the integration options."""
        errors: dict[str, str] = {}
        current = dict(self._config_entry.options)

        if user_input is not None:
            errors = validate_options_input(user_input)
            if not errors:
                cleaned = dict(user_input)
                provider = cleaned.get(CONF_AI_PROVIDER, AI_PROVIDER_HA_TASK)
                if provider == AI_PROVIDER_OPENAI and not str(
                    cleaned.get(CONF_AI_BASE_URL) or ""
                ).strip():
                    cleaned[CONF_AI_BASE_URL] = DEFAULT_OPENAI_BASE_URL
                return self.async_create_entry(title="", data=cleaned)
            current = {**current, **user_input}

        schema = vol.Schema(
            {
                vol.Required(
                    CONF_AI_PROVIDER,
                    default=current.get(CONF_AI_PROVIDER, AI_PROVIDER_HA_TASK),
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=AI_PROVIDERS,
                        translation_key="ai_provider",
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(
                    CONF_AI_TASK_ENTITY_ID,
                    default=current.get(CONF_AI_TASK_ENTITY_ID, ""),
                ): selector.TextSelector(),
                vol.Optional(
                    CONF_AI_API_KEY,
                    default=current.get(CONF_AI_API_KEY, ""),
                ): selector.TextSelector(
                    selector.TextSelectorConfig(
                        type=selector.TextSelectorType.PASSWORD
                    )
                ),
                vol.Optional(
                    CONF_AI_BASE_URL,
                    default=current.get(CONF_AI_BASE_URL, ""),
                ): selector.TextSelector(
                    selector.TextSelectorConfig(type=selector.TextSelectorType.URL)
                ),
                vol.Optional(
                    CONF_AI_MODEL,
                    default=current.get(CONF_AI_MODEL, ""),
                ): selector.TextSelector(),
                vol.Optional(
                    CONF_DEFAULT_DUE_SOON_HOURS,
                    default=int(
                        current.get(
                            CONF_DEFAULT_DUE_SOON_HOURS, DEFAULT_DUE_SOON_HOURS
                        )
                    ),
                ): vol.All(vol.Coerce(int), vol.Range(min=1, max=168)),
                vol.Optional(
                    CONF_DEFAULT_WALL_HEIGHT_M,
                    default=float(
                        current.get(
                            CONF_DEFAULT_WALL_HEIGHT_M, DEFAULT_WALL_HEIGHT_M
                        )
                    ),
                ): vol.All(vol.Coerce(float), vol.Range(min=1.0, max=6.0)),
                vol.Optional(
                    CONF_DEFAULT_WALL_THICKNESS_M,
                    default=float(
                        current.get(
                            CONF_DEFAULT_WALL_THICKNESS_M, DEFAULT_WALL_THICKNESS_M
                        )
                    ),
                ): vol.All(vol.Coerce(float), vol.Range(min=0.05, max=0.5)),
                vol.Optional(
                    CONF_NFC_AUTO_WATER,
                    default=bool(current.get(CONF_NFC_AUTO_WATER, False)),
                ): bool,
            }
        )

        return self.async_show_form(
            step_id="init",
            data_schema=schema,
            errors=errors,
        )
