"""Tests for Flower Management diagnostics."""

from __future__ import annotations

from typing import Any

from custom_components.flower_management.const import (
    AI_PROVIDER_OPENAI,
    CONF_AI_API_KEY,
    CONF_AI_BASE_URL,
    CONF_AI_MODEL,
    CONF_AI_PROVIDER,
)
from custom_components.flower_management.coordinator import FlowerManagementCoordinator
from custom_components.flower_management.diagnostics import (
    async_get_config_entry_diagnostics,
)


async def test_diagnostics_redacts_secrets_and_summarizes_counts(
    hass: Any,
    config_entry: Any,
) -> None:
    """Diagnostics redacts sensitive options and reports structural counts."""
    config_entry.options = {
        CONF_AI_PROVIDER: AI_PROVIDER_OPENAI,
        CONF_AI_API_KEY: "super-secret-key-12345",
        CONF_AI_BASE_URL: "https://internal.example.local/v1",
        CONF_AI_MODEL: "gpt-4o-mini",
    }
    coordinator = FlowerManagementCoordinator(hass, config_entry)
    await coordinator.async_load()
    config_entry.runtime_data = coordinator

    diag = await async_get_config_entry_diagnostics(hass, config_entry)

    options = diag["entry"]["options"]
    assert options[CONF_AI_API_KEY] == "**REDACTED**"
    assert options[CONF_AI_BASE_URL] == "**REDACTED**"
    assert options[CONF_AI_PROVIDER] == AI_PROVIDER_OPENAI
    assert options[CONF_AI_MODEL] == "gpt-4o-mini"
    assert "super-secret-key-12345" not in str(diag)
    assert "internal.example.local" not in str(diag)

    storage = diag["storage"]
    assert storage["floor_count"] >= 1
    assert "flower_count" in storage
    assert "photo_count" in storage
    assert "flower_status_counts" in storage
