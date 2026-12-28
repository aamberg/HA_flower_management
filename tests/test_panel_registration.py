"""Tests for frontend panel registration and cache-busting."""

from __future__ import annotations

import os
from pathlib import Path

from custom_components.flower_management import _panel_module_url
from custom_components.flower_management.const import STATIC_FRONTEND_URL


def test_panel_module_url_appends_mtime_when_bundle_exists(tmp_path: Path) -> None:
    """Append ?v=<mtime> when flower-management-panel.js is present."""
    bundle = tmp_path / "flower-management-panel.js"
    bundle.write_text("console.log('ok');", encoding="utf-8")
    os.utime(bundle, (1_700_000_000, 1_700_000_123))

    url = _panel_module_url(tmp_path)

    assert url == f"{STATIC_FRONTEND_URL}/flower-management-panel.js?v=1700000123"


def test_panel_module_url_falls_back_when_bundle_missing(tmp_path: Path) -> None:
    """Fall back cleanly to the plain module URL when the bundle file is absent."""
    url = _panel_module_url(tmp_path)

    assert url == f"{STATIC_FRONTEND_URL}/flower-management-panel.js"
