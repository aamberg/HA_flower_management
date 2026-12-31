# Backend Engineering Rules (`custom_components/flower_management/`)

Applies to all Python 3.12+ Home Assistant integration code under `custom_components/flower_management/` and tests under `tests/`.

---

## 1. Status & Time-Driven Transition Invariants
1. **Strict Parity**: `status.py` (`ok` | `due_soon` | `overdue` | `unknown`) MUST match `frontend/src/api/status.ts`:
   - Linked moisture sensor numeric value (finite only, `math.isfinite`) `< moisture_low_threshold` (outside 1h moisture grace & unsnoozed) → `overdue` (`low_moisture`).
   - Else if `watering_interval_days` & `last_watered_at` exist: remaining `<= 0` → `overdue`, remaining `<= due_soon_hours` (default `24`) → `due_soon`, else `ok`.
   - Else → `unknown`.
2. **Explicit Time-Driven Scheduling**: Because HA entities set `_attr_should_poll = False`, any time-driven state transition (`due_soon`, `overdue`, `snoozed_until` expiry, moisture-grace expiry, midnight Calendar rollover) MUST be scheduled via `async_track_point_in_time` in `FlowerManagementCoordinator` and cancelled on unload.

---

## 2. HA Coordinator Lifecycle, Locks & Reload Invariants
1. **Lock-Protected Teardown**: `coordinator.async_unload()` MUST acquire `self._lock`, set an `_unloaded` flag, and unsubscribe all timers/listeners so in-flight writes cannot re-attach listeners post-unload. Wrap `async_forward_entry_setups` with rollback cleanup on failure.
2. **Reload-Safe WebSocket Subscriptions**: Route `ws_subscribe` updates through HA's dispatcher (`SIGNAL_STATE_UPDATED`) looking up the active coordinator dynamically so config-entry reloads (e.g., toggling Calendar/To-Do) never sever connected browser clients.
3. **Dynamic Entity Hygiene**: Check entity existence in `async_added_to_hass` (self-remove if deleted before registration completed) and clean up orphaned registry entries when platforms/entities are disabled or removed.
4. **No Blocking I/O on Event Loop**: Never call blocking `Path` / Pillow / disk operations inside `async def` — always offload via `hass.async_add_executor_job(...)` (enforced by Ruff `ASYNC`).

---

## 3. Photo Pipeline & Dual-Store Integrity
1. **Append-Only History**: Every uploaded photo appends to `flower.photos` as a timestamped status update.
2. **Server-Side Hardening**: Enforce `requires_auth = True` on all HTTP views, `15 MB` upload cap before buffering, Pillow `Image.MAX_IMAGE_PIXELS`, magic-byte validation, EXIF auto-orient + metadata stripping, WebP full (`max 1280px`) + thumb (`max 320px`), and UUID-only filenames verified against `Store` (zero path traversal).
3. **Transactional Rollback**: Never leave disk photo files or in-memory `self.data` diverged from HA `Store` if `async_save` fails; stage/roll back on error and clean up uploaded files on any exception.

---

## 4. AskAI, WebSocket & Options Flow Hardening
1. **Provider & Language**: Primary backend is `ai_task.generate_data` (structured output + photo attachment); direct Gemini / OpenAI-compatible HTTP is fallback-only when configured in Options Flow. Match active UI language (`en` / `de`).
2. **Non-Destructive & Identity-Safe Updates**: Write `ai_health_note` to the specific `analyzed_photo_id` (never blindly `photos[-1]`). Never overwrite a custom plant name or watering interval without consent — return `suggested_name` / `suggested_watering_interval_days` for 1-click apply.
3. **Secrets & Input Validation**: Store `ai_api_key` strictly in `entry.options`, never expose it to WS clients or logs, disable redirect auth-header forwarding, and validate all WS payloads with finite/bounded `voluptuous` schemas.
4. **Clearable Options Flow Fields**: On clearable optional `OptionsFlow` text fields, use `description={"suggested_value": ...}` (never `default=`) and explicitly normalize omitted keys to `""`, because HA `ha-form` omits cleared keys and Voluptuous otherwise re-injects the old default.
5. **Independent Flower Data Version (`FLOWER_DATA_VERSION`)**: Whenever the `Flower` object schema or AI-populated flower fields change, increment `FLOWER_DATA_VERSION` in `const.py` (and mirror it in `frontend/src/api/types.ts`). Keep it independent from `SCHEMA_VERSION` and `manifest.json`. Stamp `data_version = FLOWER_DATA_VERSION` only on **create** and **AI-apply** (`async_apply_ai_result` / `async_update_care_info`); normal updates must preserve the existing `data_version`, and `normalize_flower_data_version()` must keep defaulting missing/invalid values to literal `1`.

---

## 5. Verification, Lint Ceilings & Test Harness Conventions (from repo root)
- **Format before checking:** Run `uv run --no-sync ruff format custom_components tests scripts` before `ruff check` / `mypy` / `pytest`.
- **Ruff strict ceilings:** `max-args = 7` (`PLR0913` — group optional update fields into a dict/TypedDict), no `assert` in production code (`S101`), never `pytest.raises(Exception)` (`B017`/`PT011` — assert specific types like `vol.Invalid`), `max-complexity = 20` (`C901`), `max-statements = 80` (`PLR0915`).
- **HA test stub (`tests/conftest.py`):** Invoke WebSocket commands via `dispatch_ws_command(hass, ws_connection, msg)` and inspect pushed WS events via `ws_connection.sent_messages` (never access `hass.data["ws_commands"]` or `.events`). When adding new HTTP views, update the view-count assertion in `tests/test_http_api.py`.
- **Commands:**
  - `uv run --no-sync ruff format custom_components tests scripts`
  - `uv run --no-sync ruff check custom_components tests scripts`
  - `uv run --no-sync mypy` (targets Python `3.12` to match `requires-python`)
  - `uv run --no-sync pytest tests/ -q`
  - `uv run --no-sync python scripts/security_check.py` & `uv run pip-audit --strict --desc`
