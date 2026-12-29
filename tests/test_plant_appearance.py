"""Tests for plant appearance schema, storage, WS API, and AskAI archetype suggestion."""

from __future__ import annotations

from typing import Any

import pytest
import voluptuous as vol

from custom_components.flower_management import async_setup_entry, async_unload_entry
from custom_components.flower_management.ai_service import (
    _GEMINI_RESPONSE_SCHEMA,
    AI_TASK_STRUCTURE,
    build_plant_prompt,
    parse_and_clamp_ai_result,
)
from custom_components.flower_management.const import (
    DEFAULT_FLOOR_ID,
    DOMAIN,
    PLANT_ARCHETYPES,
    POT_STYLES,
)
from custom_components.flower_management.coordinator import FlowerManagementCoordinator
from custom_components.flower_management.storage import FlowerManagementStorage
from tests.conftest import dispatch_ws_command


async def test_storage_normalizes_flower_appearance_and_preserves_backward_compat(
    hass: Any,
) -> None:
    """Storage normalizes valid appearance fields, strips invalid ones, and loads legacy flowers."""
    storage = FlowerManagementStorage(hass)
    data = await storage.async_load()

    data["flowers"] = {
        "f_valid": {
            "id": "f_valid",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Monstera",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.4,
            "plant_archetype": "broadleaf",
            "pot_style": "ribbed",
            "pot_color": "#aBc",
        },
        "f_invalid": {
            "id": "f_invalid",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Bad Appearance",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "plant_archetype": "bonsai_spaceship",
            "pot_style": "floating_orb",
            "pot_color": "not-a-hex",
        },
        "f_legacy": {
            "id": "f_legacy",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Legacy Fern",
            "x": 3.0,
            "y": 1.0,
            "diameter_m": 0.35,
        },
    }

    saved = await storage.async_save(data)
    valid = saved["flowers"]["f_valid"]
    assert valid["plant_archetype"] == "broadleaf"
    assert valid["pot_style"] == "ribbed"
    assert valid["pot_color"] == "#aabbcc"

    invalid = saved["flowers"]["f_invalid"]
    assert "plant_archetype" not in invalid
    assert "pot_style" not in invalid
    assert "pot_color" not in invalid

    legacy = saved["flowers"]["f_legacy"]
    assert legacy["name"] == "Legacy Fern"
    assert "plant_archetype" not in legacy
    assert "pot_style" not in legacy
    assert "pot_color" not in legacy


async def test_ws_flower_upsert_appearance_crud_and_validation(
    hass: Any,
    config_entry: Any,
    ws_connection: Any,
) -> None:
    """WS flower/upsert persists, updates, clears, and validates appearance fields."""
    assert await async_setup_entry(hass, config_entry) is True

    create_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 1,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_styled",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fiddle Leaf",
            "species": "Ficus lyrata",
            "x": 1.5,
            "y": 2.0,
            "diameter_m": 0.45,
            "plant_archetype": "tree",
            "pot_style": "raised_stand",
            "pot_color": "#C76",
        },
    )
    assert create_res["success"] is True
    created = create_res["result"]["flower"]
    assert created["plant_archetype"] == "tree"
    assert created["pot_style"] == "raised_stand"
    assert created["pot_color"] == "#cc7766"

    # Partial update without appearance keys preserves them
    preserve_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 2,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_styled",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fiddle Leaf Renamed",
            "x": 1.5,
            "y": 2.0,
            "diameter_m": 0.45,
        },
    )
    assert preserve_res["success"] is True
    preserved = preserve_res["result"]["flower"]
    assert preserved["plant_archetype"] == "tree"
    assert preserved["pot_style"] == "raised_stand"
    assert preserved["pot_color"] == "#cc7766"

    # Explicit null / empty string clears appearance fields
    clear_res = await dispatch_ws_command(
        hass,
        ws_connection,
        {
            "id": 3,
            "type": f"{DOMAIN}/flower/upsert",
            "flower_id": "f_styled",
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Fiddle Leaf Renamed",
            "x": 1.5,
            "y": 2.0,
            "diameter_m": 0.45,
            "plant_archetype": None,
            "pot_style": None,
            "pot_color": "",
        },
    )
    assert clear_res["success"] is True
    cleared = clear_res["result"]["flower"]
    assert "plant_archetype" not in cleared
    assert "pot_style" not in cleared
    assert "pot_color" not in cleared

    # Invalid values are rejected by schema
    for bad_fields in (
        {"plant_archetype": "not_an_archetype"},
        {"pot_style": "glass_dome"},
        {"pot_color": "terracotta"},
    ):
        with pytest.raises(vol.Invalid):
            await dispatch_ws_command(
                hass,
                ws_connection,
                {
                    "id": 4,
                    "type": f"{DOMAIN}/flower/upsert",
                    "floor_id": DEFAULT_FLOOR_ID,
                    "name": "Bad Plant",
                    "x": 1.0,
                    "y": 1.0,
                    "diameter_m": 0.35,
                    **bad_fields,
                },
            )

    assert await async_unload_entry(hass, config_entry) is True


def test_ai_service_parses_and_clamps_suggested_archetype() -> None:
    """AI parser accepts all 7 archetypes (normalizing spacing/hyphens) and ignores invalid ones."""
    assert "suggested_archetype" in AI_TASK_STRUCTURE
    assert _GEMINI_RESPONSE_SCHEMA["properties"]["suggested_archetype"]["enum"] == list(
        PLANT_ARCHETYPES
    )
    assert len(PLANT_ARCHETYPES) == 7
    assert len(POT_STYLES) == 4

    for archetype in PLANT_ARCHETYPES:
        parsed = parse_and_clamp_ai_result(
            {"care_summary": "Water weekly.", "suggested_archetype": archetype}
        )
        assert parsed["suggested_archetype"] == archetype

    normalized = parse_and_clamp_ai_result(
        {"care_summary": "Water weekly.", "suggested_archetype": "  Palm-Fern "}
    )
    assert normalized["suggested_archetype"] == "palm_fern"

    for bad_val in ("", "unknown_shape", 123, True, None):
        parsed = parse_and_clamp_ai_result(
            {"care_summary": "Water weekly.", "suggested_archetype": bad_val}
        )
        assert "suggested_archetype" not in parsed

    prompt = build_plant_prompt(
        flower={"name": "Pothos", "species": "Epipremnum aureum", "watering_history": []},
        room_name="Living Room",
        language="en",
        has_photo=False,
    )
    assert "suggested_archetype" in prompt
    for archetype in PLANT_ARCHETYPES:
        assert archetype in prompt


async def test_ask_ai_auto_applies_archetype_only_when_unset(
    hass: Any,
    config_entry: Any,
) -> None:
    """AskAI auto-applies suggested_archetype if unset, and preserves manual user choice."""
    coordinator = FlowerManagementCoordinator(hass, config_entry)
    await coordinator.async_load()

    f_auto = await coordinator.async_upsert_flower(
        {
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Golden Pothos",
            "species": "Epipremnum aureum",
            "x": 1.0,
            "y": 1.0,
            "diameter_m": 0.3,
        }
    )
    f_manual = await coordinator.async_upsert_flower(
        {
            "floor_id": DEFAULT_FLOOR_ID,
            "name": "Custom Orchid",
            "x": 2.0,
            "y": 1.0,
            "diameter_m": 0.3,
            "plant_archetype": "broadleaf",
        }
    )

    async def _fake_ai_task(call: Any) -> dict[str, Any]:
        return {
            "data": {
                "care_summary": "Keep evenly moist in bright indirect light.",
                "suggested_archetype": "trailing",
            }
        }

    hass.services.async_register("ai_task", "generate_data", _fake_ai_task)

    # 1. Unset flower: apply_care_info=False does not mutate plant_archetype
    dry_result = await coordinator.async_ask_ai(f_auto["id"], apply_care_info=False)
    assert dry_result["suggested_archetype"] == "trailing"
    assert "plant_archetype" not in coordinator.data["flowers"][f_auto["id"]]

    # 2. Unset flower: apply_care_info=True auto-applies suggested_archetype
    auto_result = await coordinator.async_ask_ai(f_auto["id"], apply_care_info=True)
    assert auto_result["suggested_archetype"] == "trailing"
    assert coordinator.data["flowers"][f_auto["id"]]["plant_archetype"] == "trailing"

    # 3. Manual flower: preserves existing plant_archetype while returning suggestion
    manual_result = await coordinator.async_ask_ai(f_manual["id"], apply_care_info=True)
    assert manual_result["suggested_archetype"] == "trailing"
    assert coordinator.data["flowers"][f_manual["id"]]["plant_archetype"] == "broadleaf"

    await coordinator.async_unload()
