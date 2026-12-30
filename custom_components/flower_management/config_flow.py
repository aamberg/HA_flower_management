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

from .ai_service import (
    AiServiceError,
    async_list_openai_models,
    async_test_ai_connection,
    clamp_ai_timeout_seconds,
)
from .const import (
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_HA_TASK,
    AI_PROVIDER_OPENAI,
    AI_PROVIDERS,
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    CONF_AI_IS_LOCAL,
    CONF_AI_MODEL,
    CONF_AI_PROVIDER,
    CONF_AI_TASK_ENTITY_ID,
    CONF_AI_TIMEOUT_SECONDS,
    CONF_DEFAULT_DUE_SOON_HOURS,
    CONF_DEFAULT_WALL_HEIGHT_M,
    CONF_DEFAULT_WALL_THICKNESS_M,
    CONF_ENABLE_CALENDAR,
    CONF_ENABLE_TODO,
    CONF_NFC_AUTO_WATER,
    CONF_PANEL_THEME,
    DEFAULT_AI_TIMEOUT_SECONDS,
    DEFAULT_DUE_SOON_HOURS,
    DEFAULT_OPENAI_BASE_URL,
    DEFAULT_WALL_HEIGHT_M,
    DEFAULT_WALL_THICKNESS_M,
    DOMAIN,
    MAX_AI_TIMEOUT_SECONDS,
    MIN_AI_TIMEOUT_SECONDS,
    PANEL_THEME_AUTO,
    PANEL_THEMES,
    PANEL_TITLE,
)

_AI_SETTINGS_OPTIONAL_TEXT_KEYS = (
    CONF_AI_TASK_ENTITY_ID,
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    CONF_AI_MODEL,
)


def _optional_suggested(key: str, value: Any) -> vol.Optional:
    """Return a vol.Optional key pre-filled via suggested_value so clearing persists."""
    text = str(value or "").strip()
    if text:
        return vol.Optional(key, description={"suggested_value": text})
    return vol.Optional(key)


def validate_options_input(user_input: dict[str, Any]) -> dict[str, str]:
    """Validate AI Options Flow input and return a dict of field errors (empty if valid)."""
    errors: dict[str, str] = {}
    provider = user_input.get(CONF_AI_PROVIDER, AI_PROVIDER_HA_TASK)
    api_key = str(user_input.get(CONF_AI_API_KEY) or "").strip()
    base_url = str(user_input.get(CONF_AI_BASE_URL) or "").strip()

    if provider in (AI_PROVIDER_GEMINI, AI_PROVIDER_OPENAI) and not api_key:
        errors[CONF_AI_API_KEY] = "api_key_required"

    if base_url and not (base_url.startswith("http://") or base_url.startswith("https://")):
        errors[CONF_AI_BASE_URL] = "invalid_base_url"

    return errors


class FlowerManagementConfigFlow(ConfigFlow, domain=DOMAIN):  # type: ignore[call-arg]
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
    """Handle Flower Management options via a menu separating AI and general settings."""

    def __init__(self, config_entry: ConfigEntry) -> None:
        """Initialize options flow."""
        self._config_entry = config_entry
        self._pending_ai_options: dict[str, Any] = {}

    def _current_options(self) -> dict[str, Any]:
        return dict(self._config_entry.options)

    def _ui_language(self) -> str:
        hass = getattr(self, "hass", None)
        lang = getattr(getattr(hass, "config", None), "language", "en") or "en"
        return "de" if str(lang).lower().startswith("de") else "en"

    async def async_step_init(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Show top-level options menu separating AI, Test AI, and general settings."""
        return self.async_show_menu(
            step_id="init",
            menu_options=["ai_settings", "test_ai", "general_settings"],
        )

    async def async_step_ai_settings(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Configure AI provider, credentials, base URL, and local mode."""
        errors: dict[str, str] = {}
        current = self._current_options()

        if user_input is not None:
            normalized_input = {**user_input}
            for key in _AI_SETTINGS_OPTIONAL_TEXT_KEYS:
                normalized_input[key] = str(user_input.get(key) or "").strip()
            errors = validate_options_input(normalized_input)
            if not errors:
                merged = {**current, **normalized_input}
                provider = merged.get(CONF_AI_PROVIDER, AI_PROVIDER_HA_TASK)
                is_local = bool(merged.get(CONF_AI_IS_LOCAL, False))
                if (
                    provider == AI_PROVIDER_OPENAI
                    and not str(merged.get(CONF_AI_BASE_URL) or "").strip()
                ):
                    merged[CONF_AI_BASE_URL] = DEFAULT_OPENAI_BASE_URL

                if provider == AI_PROVIDER_OPENAI and is_local:
                    self._pending_ai_options = merged
                    return await self.async_step_ai_local()

                merged[CONF_AI_TIMEOUT_SECONDS] = clamp_ai_timeout_seconds(
                    merged.get(CONF_AI_TIMEOUT_SECONDS),
                    default=DEFAULT_AI_TIMEOUT_SECONDS,
                )
                return self.async_create_entry(title="", data=merged)
            current = {**current, **normalized_input}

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
                    CONF_AI_IS_LOCAL,
                    default=bool(current.get(CONF_AI_IS_LOCAL, False)),
                ): bool,
                _optional_suggested(
                    CONF_AI_TASK_ENTITY_ID,
                    current.get(CONF_AI_TASK_ENTITY_ID),
                ): selector.TextSelector(),
                _optional_suggested(
                    CONF_AI_API_KEY,
                    current.get(CONF_AI_API_KEY),
                ): selector.TextSelector(
                    selector.TextSelectorConfig(type=selector.TextSelectorType.PASSWORD)
                ),
                _optional_suggested(
                    CONF_AI_BASE_URL,
                    current.get(CONF_AI_BASE_URL),
                ): selector.TextSelector(
                    selector.TextSelectorConfig(type=selector.TextSelectorType.URL)
                ),
                _optional_suggested(
                    CONF_AI_MODEL,
                    current.get(CONF_AI_MODEL),
                ): selector.TextSelector(),
            }
        )

        return self.async_show_form(
            step_id="ai_settings",
            data_schema=schema,
            errors=errors,
        )

    async def async_step_ai_local(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Fetch local model list and configure local model selection & timeout."""
        base_options = self._pending_ai_options or self._current_options()

        if user_input is not None:
            merged = {**base_options, **user_input}
            merged[CONF_AI_MODEL] = str(user_input.get(CONF_AI_MODEL) or "").strip()
            merged[CONF_AI_TIMEOUT_SECONDS] = clamp_ai_timeout_seconds(
                merged.get(CONF_AI_TIMEOUT_SECONDS),
                default=DEFAULT_AI_TIMEOUT_SECONDS,
            )
            self._pending_ai_options = {}
            return self.async_create_entry(title="", data=merged)

        models: list[str] = []
        fetch_status = ""
        hass = getattr(self, "hass", None)
        if hass is not None:
            try:
                models = await async_list_openai_models(
                    hass,
                    base_url=str(base_options.get(CONF_AI_BASE_URL) or "").strip() or None,
                    api_key=str(base_options.get(CONF_AI_API_KEY) or "").strip(),
                )
            except AiServiceError as err:
                fetch_status = (
                    f"Could not fetch models ({err}). You can type a model name manually."
                )
            else:
                if models:
                    fetch_status = f"Found {len(models)} model(s) on the local server."
                else:
                    fetch_status = "No models returned by /v1/models. Enter a model name manually."

        current_model = str(base_options.get(CONF_AI_MODEL) or "").strip()
        if models:
            options = (
                models if not current_model or current_model in models else [current_model, *models]
            )
            model_field: Any = selector.SelectSelector(
                selector.SelectSelectorConfig(
                    options=options,
                    custom_value=True,
                    mode=selector.SelectSelectorMode.DROPDOWN,
                )
            )
        else:
            model_field = selector.TextSelector()

        timeout_default = clamp_ai_timeout_seconds(
            base_options.get(CONF_AI_TIMEOUT_SECONDS),
            default=DEFAULT_AI_TIMEOUT_SECONDS,
        )

        schema = vol.Schema(
            {
                _optional_suggested(
                    CONF_AI_MODEL,
                    current_model,
                ): model_field,
                vol.Required(
                    CONF_AI_TIMEOUT_SECONDS,
                    default=timeout_default,
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=MIN_AI_TIMEOUT_SECONDS,
                        max=MAX_AI_TIMEOUT_SECONDS,
                        step=5,
                        mode=selector.NumberSelectorMode.BOX,
                    )
                ),
            }
        )

        return self.async_show_form(
            step_id="ai_local",
            data_schema=schema,
            description_placeholders={"models_status": fetch_status},
        )

    async def async_step_test_ai(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Run a live AI connection test and show status or actionable troubleshooting hints."""
        if user_input is not None:
            return await self.async_step_init()

        lang = self._ui_language()
        hass = getattr(self, "hass", None)
        options = self._current_options()

        if hass is None:
            result_text = (
                "Home Assistant runtime is not available for testing."
                if lang == "en"
                else "Home-Assistant-Laufzeit für den Test nicht verfügbar."
            )
            return self.async_show_form(
                step_id="test_ai",
                data_schema=vol.Schema({}),
                description_placeholders={"test_result": result_text},
            )

        try:
            res = await async_test_ai_connection(hass, options=options, language=lang)
        except AiServiceError as err:
            result_text = f"❌ {err}"
        else:
            if lang == "de":
                result_text = (
                    f"✅ Verbindung erfolgreich! Anbieter: {res['provider']} · "
                    f"Modell: {res['model']} · Antwortzeit: {res['latency_ms']} ms"
                )
            else:
                result_text = (
                    f"✅ Connection succeeded! Provider: {res['provider']} · "
                    f"Model: {res['model']} · Latency: {res['latency_ms']} ms"
                )

        return self.async_show_form(
            step_id="test_ai",
            data_schema=vol.Schema({}),
            description_placeholders={"test_result": result_text},
        )

    async def async_step_general_settings(
        self,
        user_input: dict[str, Any] | None = None,
    ) -> ConfigFlowResult:
        """Configure floorplan defaults, watering threshold, NFC, Calendar & To-Do."""
        current = self._current_options()

        if user_input is not None:
            merged = {**current, **user_input}
            merged[CONF_DEFAULT_DUE_SOON_HOURS] = round(
                float(merged.get(CONF_DEFAULT_DUE_SOON_HOURS, DEFAULT_DUE_SOON_HOURS))
            )
            merged[CONF_DEFAULT_WALL_HEIGHT_M] = float(
                merged.get(CONF_DEFAULT_WALL_HEIGHT_M, DEFAULT_WALL_HEIGHT_M)
            )
            merged[CONF_DEFAULT_WALL_THICKNESS_M] = float(
                merged.get(CONF_DEFAULT_WALL_THICKNESS_M, DEFAULT_WALL_THICKNESS_M)
            )
            merged[CONF_ENABLE_CALENDAR] = bool(merged.get(CONF_ENABLE_CALENDAR, True))
            merged[CONF_ENABLE_TODO] = bool(merged.get(CONF_ENABLE_TODO, True))
            raw_theme = str(merged.get(CONF_PANEL_THEME, PANEL_THEME_AUTO) or PANEL_THEME_AUTO)
            merged[CONF_PANEL_THEME] = raw_theme if raw_theme in PANEL_THEMES else PANEL_THEME_AUTO
            return self.async_create_entry(title="", data=merged)

        current_theme = str(current.get(CONF_PANEL_THEME, PANEL_THEME_AUTO) or PANEL_THEME_AUTO)
        if current_theme not in PANEL_THEMES:
            current_theme = PANEL_THEME_AUTO

        schema = vol.Schema(
            {
                vol.Optional(
                    CONF_PANEL_THEME,
                    default=current_theme,
                ): selector.SelectSelector(
                    selector.SelectSelectorConfig(
                        options=PANEL_THEMES,
                        translation_key="panel_theme",
                        mode=selector.SelectSelectorMode.DROPDOWN,
                    )
                ),
                vol.Optional(
                    CONF_DEFAULT_DUE_SOON_HOURS,
                    default=int(current.get(CONF_DEFAULT_DUE_SOON_HOURS, DEFAULT_DUE_SOON_HOURS)),
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=1,
                        max=168,
                        step=1,
                        mode=selector.NumberSelectorMode.BOX,
                    )
                ),
                vol.Optional(
                    CONF_DEFAULT_WALL_HEIGHT_M,
                    default=float(current.get(CONF_DEFAULT_WALL_HEIGHT_M, DEFAULT_WALL_HEIGHT_M)),
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=1.0,
                        max=6.0,
                        step=0.05,
                        mode=selector.NumberSelectorMode.BOX,
                    )
                ),
                vol.Optional(
                    CONF_DEFAULT_WALL_THICKNESS_M,
                    default=float(
                        current.get(CONF_DEFAULT_WALL_THICKNESS_M, DEFAULT_WALL_THICKNESS_M)
                    ),
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=0.05,
                        max=0.5,
                        step=0.01,
                        mode=selector.NumberSelectorMode.BOX,
                    )
                ),
                vol.Optional(
                    CONF_NFC_AUTO_WATER,
                    default=bool(current.get(CONF_NFC_AUTO_WATER, False)),
                ): bool,
                vol.Optional(
                    CONF_ENABLE_CALENDAR,
                    default=bool(current.get(CONF_ENABLE_CALENDAR, True)),
                ): bool,
                vol.Optional(
                    CONF_ENABLE_TODO,
                    default=bool(current.get(CONF_ENABLE_TODO, True)),
                ): bool,
            }
        )

        return self.async_show_form(
            step_id="general_settings",
            data_schema=schema,
        )
