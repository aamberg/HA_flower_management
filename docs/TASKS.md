# HA Flower Management — Task Tracker

Active roadmap and task queue aligned with [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) and [AGENTS.md](../AGENTS.md). Follow `.agents/skills/coding-workflow/SKILL.md` for branching, verification, and completion.

---

## Phase 1 — Project Scaffold, HA Integration Core & Standalone Dev Shell (Completed)

- [x] **P1-01 — Backend Integration Scaffold & Storage Layer** (`backend`) — *completed on `feat/p1-01-backend-scaffold`*
  - **Goal:** Create HACS metadata (`hacs.json`), `custom_components/flower_management/` core (`manifest.json`, `const.py`, `storage.py`, `status.py`, `coordinator.py`, `config_flow.py`, `strings.json`, `translations/{en,de}.json`).
  - **Acceptance Criteria:**
    - `storage.py` persists `schema_version: 1` (`floors`, `flowers`, `placeables`) via HA `Store` and seeds 1 default floor on first run.
    - `status.py` implements pure watering + moisture status computation (`ok` | `due_soon` | `overdue` | `unknown`).
    - `config_flow.py` supports initial setup + Options Flow (optional direct Gemini/OpenAI-compatible AI fallback settings).
    - `pytest tests/test_status.py tests/test_storage.py -v` passes.

- [x] **P1-02 — Native HA Entities, WebSocket API & Panel Registration** (`entities`, `ws`) — *completed on `feat/p1-02-entities-ws-panel`*
  - **Goal:** Implement `websocket_api.py`, `sensor.py`, `button.py`, `image.py`, `services.yaml`, and `__init__.py` (built-in Sidebar Panel + static path registration).
  - **Acceptance Criteria:**
    - WebSocket commands (`get_state`, `subscribe`, `save_floorplan`, `floor/upsert|delete`, `flower/upsert|delete|water|unwater`) work and broadcast live updates.
    - Per-flower `sensor`, `button`, `image` and per-room `sensor` entities register and update dynamically.
    - `pytest tests/test_websocket_api.py tests/test_entities.py -v` passes.

- [x] **P1-03 — Frontend Scaffold, HA Panel Shell, i18n & MockApiClient** (`ui`, `i18n`) — *completed on `feat/p1-03-frontend-scaffold`*
  - **Goal:** Create `frontend/` managed with `pnpm` (`pnpm-workspace.yaml` with `minimumReleaseAge: 10080` and blocked lifecycle scripts; React 19 + TypeScript + Vite + Vitest + `three` + `lucide-react`), `<flower-management-panel>` Web Component wrapper, HA Light/Dark theme bridge, EN/DE i18n, and `ApiClient` (`HaApiClient` + seeded `MockApiClient`), and enable the `pnpm` ecosystem in `.github/dependabot.yml`.
  - **Acceptance Criteria:**
    - `pnpm audit --audit-level=moderate && pnpm run typecheck && pnpm test && pnpm run build` passes and emits `custom_components/flower_management/frontend/flower-management-panel.js`.
    - `pnpm run dev` renders the top bar (Editor | 3D | Pixel tabs, floor switcher, dev theme/language toggles) with zero console errors in Light & Dark and EN & DE.

---

## Phase 2 — View 1: 2D Floorplan Editor & Planar Room Engine (Completed)

- [x] **P2-01 — Pure Planar Graph & Room Extraction Engine** (`geometry`) — *completed on `feat/p2-01-planar-graph`*
  - **Goal:** Implement `frontend/src/geometry/planarGraph.ts` and `pointInPolygon.ts`.
  - **Acceptance Criteria:**
    - Vertex snapping (`0.02 m`), T-junction wall splitting, deduplication, exact meter length editing.
    - CCW minimal bounded cycle extraction (excluding unbounded outer face) with stable room ID/name preservation across edits.
    - Comprehensive `vitest` suite (`planarGraph.test.ts`, `statusParity.test.ts`) passes.

- [x] **P2-02 — Interactive 2D Floorplan Editor UI** (`editor`) — *completed on `feat/p2-02-editor-2d`*
  - **Goal:** Build `FloorplanEditor2D.tsx`, `EditorToolbar.tsx`, and `InspectorPanel.tsx` (`80 px/m` base scale, pan/zoom, adaptive meter grid).
  - **Acceptance Criteria:**
    - Place rectangular rooms (drag or exact `W × D` meters), draw connected walls with live meter input, edit selected wall length in meters, rename rooms.
    - Place/drag/resize (`diameter_m`)/remove circular flowers, auto-assigned to enclosing rooms.
    - Multi-floor switcher (add/rename/delete floors) persists via `ApiClient`.
    - Verified visually in browser (`pnpm run dev`).

---

## Phase 3 — Unified Plant Menu, Details Drawer, Status Photos & AskAI (Completed)

- [x] **P3-01 — Photo Store & Authenticated HTTP API** (`photos`) — *completed on `feat/p3-01-photo-store-http-api`*
  - **Goal:** Implement `photo_store.py` (Pillow `MAX_IMAGE_PIXELS` bomb guard, magic-byte validation, EXIF auto-orient + strip, WebP `1280px` full + `320px` thumb, `15 MB` cap, UUID-only paths) and `http_api.py` (`POST`/`GET`/`DELETE` with `requires_auth = True`).
  - **Acceptance Criteria:**
    - Uploading a photo always appends to `flower.photos` and updates `image.<flower>_latest`.
    - Path traversal, oversized uploads, and decompression bombs rejected; `uv run pytest tests/test_photo_store.py tests/test_http_api.py -v` passes.

- [x] **P3-02 — AskAI Service Adapter (`ai_task` + Direct Fallback)** (`ai`) — *completed on `feat/p3-02-ask-ai-adapter`*
  - **Goal:** Implement `ai_service.py` + `flower_management/flower/ask_ai` WS command + `flower_management.ask_ai` HA service (with strict output schema clamping, key redaction, timeouts/size caps, and redirect auth stripping while allowing local LAN HTTP for Ollama).
  - **Acceptance Criteria:**
    - Primary path invokes `ai_task.generate_data` with structured schema, active language (`en`/`de`), and latest photo when present.
    - Fallback path supports configured Gemini or OpenAI-compatible API key from Options Flow without leaking keys to frontend or logs.
    - `uv run pytest tests/test_ai_service.py -v` passes.

- [x] **P3-03 — Unified Flower Quick Menu & Details Drawer** (`ui`) — *completed on `feat/p3-03-plant-menu-drawer`*
  - **Goal:** Implement `FlowerQuickMenu.tsx`, `FlowerDetailsDrawer.tsx`, and `PhotoTimeline.tsx` shared across all 3 views.
  - **Acceptance Criteria:**
    - Clicking any flower opens Quick Menu (Watered Now, Upload Status Photo, Rename, Show Details, plus Editor-only actions).
    - Details Drawer displays hero photo + upload + chronological timeline, Name + `AskAI` button, Floating Care Info card (with empty-state Ask AI CTA), watering interval + 1-click AI suggestion apply, optional moisture sensor link, and watering history with undo.
    - Verified visually in browser in Light/Dark + EN/DE.

---

## Phase 4 — View 2: Three.js 3D Architectural View & Dynamic Wall Cutaway (Completed)

- [x] **P4-01 — Wall Cutaway Math, Floorplan 3D Mesh Builder & Flower `z` Elevation** (`geometry`, `3d`, `backend`, `editor`) — *completed on `feat/p4-01-cutaway-meshes-and-z-elevation`*
  - **Goal:** Add backward-compatible `z` elevation (meters, default `0.0`) across backend storage/WS, `MockApiClient`, 2D Editor Inspector, and Details Drawer (with 1-click presets & 2D elevation badge); implement `geometry/wallCutaway.ts` (with `wallCutaway.test.ts`) and `FloorplanMeshBuilder.ts` (`2.5 m` height, `0.15 m` thick, bottom-anchored geometry, corner pillars, subtle room floors, mobile-first `MeshLambertMaterial`).
  - **Acceptance Criteria:**
    - Legacy flowers without `z` normalize to `0.0`; `z` edits round to `0.001 m` and persist across backend WS + `MockApiClient`, editable in 2D Inspector & Details Drawer with presets (`0 m`, `0.75 m`, `0.90 m`, `1.50 m`).
    - Pure math tests verify front-facing outward normals (`dot > 0.15`) from all camera quadrants, shared interior walls, non-convex L-shaped rooms, `all_low` override, and corner pillar min-ratio scaling.
    - Walls default to `80%` (`2.0 m`) and corner pillars scale to min height of incident walls.

- [x] **P4-02 — Procedural 3D Potted Plants & Mobile-First SceneController** (`3d`) — *completed on `feat/p4-02-procedural-plants-scene-controller`*
  - **Goal:** Implement `ProceduralPlantBuilder.ts` (4 low-poly silhouettes `< 250` tris each, shared geo/mat cache, `z` elevation + vertical guide line + floor contact shadow, status ring, padded `>= 0.35 m` hit cylinder), `SceneController.ts` (DPR `<= 1.5`, no shadow maps, on-demand idle-sleeping RAF loop, `OrbitControls`, smooth `80% -> 30%` hover/tap-to-pin cutaway, raycast priority plants > rooms, `webglcontextlost` recovery, full GPU disposal), and `SceneView3D.tsx` (compact HUD with Reset Camera & Walls Auto/All Low, projected HTML room labels & clickable overdue/due-soon droplet badges).
  - **Acceptance Criteria:**
    - Orbit/pan/zoom smoothly with zero idle WebGL loop; hovering (desktop) or tapping (touch) any room lowers only its front-facing walls to `30%` (`0.75 m`) with exponential damping; `Walls: All Low` lowers all walls.
    - Elevated plants (`z > 0`) render pot + status ring at height `z` with subtle vertical guide line to floor shadow.
    - Clicking a 3D potted plant or its floating droplet badge opens `FlowerQuickMenu`.
    - Verified visually in browser across Light & Dark themes, EN & DE, and mobile viewport with zero console errors.

---

## Phase 5 — View 3 (Bonus): Pixel Scene Post-Processing & HACS Polish (Completed)

- [x] **P5-01 — Hybrid HD-2D Pixel Scene (`PixelAssetFactory`, `PixelPlantBuilder`, `PixelPass`)** (`pixel`) — *completed on `feat/p5-01-pixel-scene`*
  - **Goal:** Implement offline procedural pixel-art brick walls (non-squishing world-Y cutaway + stone top cap), honey-oak wooden plank floors, 2.5D pixel-art plant billboard sprites (with extensible `PixelSpriteRegistry`), and lightweight single-pass `PixelPass` (`2x / 3x / 4x` HUD cycle) wired into `SceneController.ts` and `App.tsx`.
  - **Acceptance Criteria:**
    - Switching between `3D` and `Pixel` views reuses the exact same scene, camera, room cutaway, and flower raycasting without rebuilding geometry.
    - Verified visually in browser across Light/Dark themes, EN/DE locales, room cutaway, `2x/3x/4x` pixel scales, plant click menu, and mobile viewport with zero console errors.

- [x] **P5-02 — Mobile/Touch Polish, Final HACS Verification & README** (`ui`, `docs`) — *completed on `feat/p5-02-polish-readme-hacs`*
  - **Goal:** Gate/hide the Pixel View tab toggle (`PIXEL_VIEW_ENABLED = false`), polish mobile portrait 3D camera framing and touch tap/target ergonomics, write user/developer `README.md` with HACS installation instructions, and run full end-to-end verification.
  - **Acceptance Criteria:**
    - Pixel view toggle button is hidden in `TopBar` (`Editor` and `3D View` only).
    - `uv run pytest tests/ -v`, `uv run ruff check custom_components tests`, `cd frontend && pnpm run typecheck && pnpm test && pnpm run build`, and `python3 scripts/security_check.py` all pass cleanly.
    - Fresh HACS bundle verified in `custom_components/flower_management/frontend/flower-management-panel.js` and visually inspected in browser.
