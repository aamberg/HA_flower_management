# AGENTS.md — Home Assistant Flower Management

This file is the authoritative engineering guide for AI coding agents (primarily **Antigravity + Gemini Neon**) working on **HA Flower Management**. Read this file, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/UI_DESIGN.md](docs/UI_DESIGN.md), [docs/DECISIONS.md](docs/DECISIONS.md), and the workspace skill [.agents/skills/project-workflow/SKILL.md](.agents/skills/project-workflow/SKILL.md) before writing code. Active phases and tasks are tracked in **GitHub Milestones & Issues** via the `gh` CLI.

---

## 1. Project Mission & Product Summary

**HA Flower Management** is a **HACS-compatible Home Assistant Custom Integration** (`custom_components/flower_management`) with a dedicated **Home Assistant Sidebar Panel** (`<flower-management-panel>`). It lets users design their home floorplan in real-world meters, place flowers and furniture in rooms/zones, monitor plant watering status & optional soil moisture/climate sensors, keep a chronological status-photo timeline, ask AI (`AskAI`) for plant care & health analysis, and explore their home across two synchronized views:

1. **View 1 — 2D Editor Mode**: Top-down floorplan builder. Draw connected walls, drop rectangular rooms, add wall openings, zones, and furniture (with magnetic wall snapping and `z` elevation for wall-mountable items), and place/move/resize/delete circular flowers sized in meters (auto-snapping `flower.z` onto `can_place_flowers` furniture).
2. **View 2 — 3D Architectural View (Three.js)**: Interactive Three.js 3D view with `2.5 m` walls (`0.15 m` thick), plain softly illuminated aesthetic, full camera orbit/pan/zoom, default rendered wall height at **80%** (`2.0 m`), and smooth dynamic cutaway to **30%** (`0.75 m`) on **all camera-facing walls** (front exterior walls + non-parallel shared interior/freestanding walls) automatically as the user orbits.

In **both views**, clicking any flower opens a unified quick-action menu (Watered Now, Upload Status Photo, Rename, Show Details; plus Editor-only actions in View 1).

---

## 2. Locked-In Architecture & Tech Stack

Do **not** deviate from these decisions without explicit user confirmation:

| Layer | Technology / Choice | Rationale & Constraints |
| --- | --- | --- |
| **HA Packaging** | HACS Custom Integration + Built-in Sidebar Panel (`frontend.async_register_built_in_panel`, `panel_custom`) | Pre-built frontend JS/CSS assets are bundled inside `custom_components/flower_management/frontend/` and served via `hass.http.async_register_static_paths` so HACS installs work zero-config. |
| **Backend** | Python 3.12+ (Home Assistant Core async patterns, strict type hints, `Pillow` for WebP photo processing) | Persistence via `homeassistant.helpers.storage.Store` (`.storage/flower_management`). Photos stored under `<ha_config>/flower_management/photos/`. |
| **HA Entities** | Native per-flower `sensor`, `button`, `image` + per-room summary `sensor` | Auto-created & synced dynamically when floors/rooms/flowers change. Also exposes HA services `flower_management.water_flower` and `flower_management.ask_ai`. |
| **AI (`AskAI`)** | Primary: HA native `ai_task.generate_data` (structured output + multimodal image input). Fallback/Override: optional direct Gemini or OpenAI-compatible API key in Options Flow. | Zero API-key setup if user already has an HA AI integration; resilient fallback if not. Responses MUST match the active UI language (`en` or `de`). |
| **Frontend** | TypeScript (strict) + React 19 + Vite + **vanilla `three`** + `lucide-react` (managed via `pnpm`) | Mounted inside a thin Custom Element (`customElements.define("flower-management-panel", ...)`). **Do NOT use React Three Fiber (R3F)** — keep Three.js in a dedicated imperative controller (`three/SceneController.ts`) for deterministic raycasting and wall cutaway animation. |
| **Dev & Verification** | Standalone Dev/Mock Mode (`pnpm run dev`) via `ApiClient` abstraction (`HaApiClient` vs `MockApiClient`) | Allows full visual browser testing of all 3 views, photo uploads, watering, and AskAI without running a live Home Assistant server. |
| **Theming & i18n** | Automatic HA Light/Dark theme via HA CSS variables & `hass.themes.darkMode`; English (`en`) + German (`de`) translations | All user-facing strings MUST live in `frontend/src/i18n/en.ts` and `frontend/src/i18n/de.ts` (never hardcode UI strings). |

---

## 3. Target Repository Layout

```text
HA_flower_management/
├── AGENTS.md                                  # This file
├── hacs.json                                  # HACS metadata
├── README.md                                  # User & developer documentation
├── docs/
│   ├── ARCHITECTURE.md                        # Living technical spec (schemas, APIs, algorithms)
│   ├── UI_DESIGN.md                           # Authoritative UI/UX design spec & reference mockups
│   └── DECISIONS.md                           # Architecture Decision Records (ADRs)
├── custom_components/
│   └── flower_management/
│       ├── __init__.py                        # Integration setup, panel & static path registration, services
│       ├── manifest.json                      # Domain, version, dependencies, Pillow requirement
│       ├── const.py                           # Domain constants, defaults (2.5m, 0.15m, etc.)
│       ├── config_flow.py                     # Config Flow + Options Flow (AI fallback settings, defaults)
│       ├── coordinator.py                     # Central data manager, event dispatcher, moisture listener
│       ├── storage.py                         # Async HA Store wrapper + schema validation/migrations
│       ├── status.py                          # Pure watering & moisture status computation
│       ├── photo_store.py                     # Pillow WebP resize/orient/thumbnail + filesystem storage
│       ├── ai_service.py                      # ai_task.generate_data adapter + Gemini/OpenAI HTTP fallback
│       ├── websocket_api.py                   # flower_management/* WebSocket commands & subscriptions
│       ├── http_api.py                        # Authenticated /api/flower_management/photos/* views
│       ├── sensor.py                          # Flower status sensors + Room summary sensors
│       ├── button.py                          # Per-flower "Water" button entities
│       ├── image.py                           # Per-flower latest status photo image entities
│       ├── services.yaml                      # HA service schemas
│       ├── strings.json                       # HA Config/Options Flow strings
│       ├── translations/
│       │   ├── en.json
│       │   └── de.json
│       └── frontend/                          # Vite build output (committed/bundled for HACS)
│           └── flower-management-panel.js
├── tests/                                     # Backend pytest suite
│   ├── conftest.py
│   ├── test_status.py
│   ├── test_storage.py
│   ├── test_photo_store.py
│   ├── test_ai_service.py
│   ├── test_websocket_api.py
│   ├── test_http_api.py
│   └── test_entities.py
└── frontend/                                  # TypeScript + React + Vite + Three.js source
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts                         # Builds library bundle -> ../custom_components/flower_management/frontend/
    ├── index.html                             # Standalone dev/mock entry point
    └── src/
        ├── main.tsx                           # Dev-mode bootstrap (MockApiClient)
        ├── panel.tsx                          # HA Web Component wrapper (<flower-management-panel>)
        ├── App.tsx                            # Root app shell, view switcher, floor switcher, theme bridge
        ├── api/
        │   ├── types.ts                       # Shared TypeScript interfaces matching backend schema
        │   ├── ApiClient.ts                   # Transport interface
        │   ├── HaApiClient.ts                 # hass.callWS + authenticated photo fetch
        │   └── MockApiClient.ts               # Seeded apartment floorplan + localStorage persistence
        ├── state/
        │   └── useFlowerStore.ts              # Client state & real-time sync hook
        ├── geometry/
        │   ├── planarGraph.ts                 # Vertex snap, T-junction split, wall length edit, CCW room extraction
        │   ├── pointInPolygon.ts              # Point-in-polygon + room overlap identity preservation
        │   └── wallCutaway.ts                 # Pure math for outward room normals & front-wall cutaway detection
        ├── i18n/
        │   ├── index.ts                       # Typed t() hook
        │   ├── en.ts
        │   └── de.ts
        ├── components/
        │   ├── TopBar.tsx                     # View tabs (Editor | 3D | Pixel), Floor switcher, Dev controls
        │   ├── editor/
        │   │   ├── FloorplanEditor2D.tsx      # 2D pan/zoom canvas/SVG editor (80 px/m base)
        │   │   ├── EditorToolbar.tsx          # Select, Room, Wall, Flower tools + grid snap toggle
        │   │   └── InspectorPanel.tsx         # Exact meter length editor, room name, flower diameter
        │   ├── three/
        │   │   ├── SceneView3D.tsx            # React mount wrapper + hover tooltip + touch handling
        │   │   ├── SceneController.ts         # Three.js Scene, Camera, OrbitControls, raycasting, cutaway loop
        │   │   ├── FloorplanMeshBuilder.ts    # Walls (2.5m/0.15m), corner pillars, room floors
        │   │   ├── ProceduralPlantBuilder.ts  # Deterministic 3D potted plants scaled to diameter_m + status ring
        │   │   └── PixelPass.ts               # View 3 pixel-art post-processing (low-res + outlines + palette)
        │   └── plant/
        │       ├── FlowerQuickMenu.tsx        # Unified click popover across all 3 views
        │       ├── FlowerDetailsDrawer.tsx    # Photo hero/timeline, Name + AskAI, Care info, Watering history
        │       └── PhotoTimeline.tsx          # Chronological status photo viewer + AI health notes
        └── __tests__/                         # Vitest unit tests
            ├── planarGraph.test.ts
            ├── wallCutaway.test.ts
            └── statusParity.test.ts
```

---

## 4. Non-Negotiable Engineering Invariants

Follow these strictly across every phase:

### A. Spatial & Coordinate System Invariants
1. **Meters as Single Source of Truth**: Every vertex `(x, y)`, wall thickness/height, flower center `(x, y)`, and flower `diameter_m` is persisted in **meters** (rounded to `0.001 m`). **Never persist pixel coordinates.**
2. **2D → 3D Mapping**: 2D `(x, y)` maps directly to Three.js `(x, 0, y)`. Three.js `+Y` is vertical height (`0` = floor, `2.5` = ceiling).
3. **2D Editor Projection**: `BASE_PX_PER_METER = 80` at `zoom = 1.0`, zoom clamped to `[0.25, 4.0]`. Grid snap defaults to `0.1 m` (`0.01 m` with Shift held); vertex/endpoint snap radius is `12 px` in screen space.
4. **Planar Room Stability**: Whenever walls change, extract minimal bounded cycles (excluding the unbounded outer face) with CCW vertex winding, and match new polygons to existing `Room` records by maximum polygon overlap / centroid containment so `room.id`, `room.name`, and HA `sensor.<room>_flower_status` entity IDs stay stable across edits.
5. **Multi-Floor & Future Placeables**: Always preserve `floors: Floor[]` (defaulting to 1 floor) and `placeables: Record<string, PlaceableItem>` in both backend storage and frontend types so decorations and other HA entities plug in cleanly in later iterations.

### B. 3D Wall Cutaway & Rendering Invariants
1. **Wall Dimensions**: Default height `2.5 m`, thickness `0.15 m`.
2. **Height Ratios**: Default rendered wall height is **`0.80`** (`2.0 m`). All camera-facing walls smoothly animate to **`0.30`** (`0.75 m`) automatically as the camera orbits.
3. **Anchor & Damping**: Translate wall `BoxGeometry` by `+height / 2` along Y so `mesh.scale.y` anchors cleanly at `y = 0`. Smoothly interpolate each frame using frame-rate-independent exponential damping: `scaleY += (target - scaleY) * (1 - Math.exp(-14 * dt))` (snapping within `0.002`, or instant when `prefers-reduced-motion: reduce` is enabled).
4. **Outward Normal Test**: Exterior walls (1 adjacent room) cut away to `0.30` iff $\vec{n}_{\text{out}} \cdot \vec{v}_{\text{cam}} > 0.15$, where $\vec{n}_{\text{out}}$ is the wall's unit outward normal in XZ and $\vec{v}_{\text{cam}} = \text{normalize}(\text{cam}_{xz} - \text{wallMid}_{xz})$ (back exterior walls remain at `0.80`). Shared interior walls (2+ rooms) and freestanding walls (0 rooms) cut away when either face satisfies $\vec{n} \cdot \vec{v}_{\text{cam}} > 0.15$ (staying `0.80` when edge-on). Corner pillars at vertices scale to the **minimum** height ratio of their incident walls.
5. **Memory Safety**: Dispose all Three.js geometries, materials, textures, `WebGLRenderTarget`s, `OrbitControls`, `ResizeObserver`s, and `requestAnimationFrame` loops on floorplan rebuild and component unmount.
6. **Zero per-frame React/compositor stalls**: Never call React `setState` inside `tick()`; update projected HTML overlay positions via imperative DOM `style.transform` only when the camera moves, and never apply `backdrop-filter: blur(...)` to overlays positioned over a live WebGL `<canvas>`. Precompute static per-floorplan geometry caches (e.g., `FloorCutawayCache`) outside the render loop.

### C. Flower Status, Photos & AI Invariants
1. **Status Logic Parity**: Status (`ok` | `due_soon` | `overdue` | `unknown`) must follow identical rules in `custom_components/flower_management/status.py` and `frontend/src/api/MockApiClient.ts`:
   - Linked HA moisture sensor numeric value `< moisture_low_threshold` → `overdue` (reason: `low_moisture`).
   - Else if `watering_interval_days` & `last_watered_at` exist: remaining `<= 0` → `overdue`, remaining `<= due_soon_hours` (default `24`) → `due_soon`, else `ok`.
   - Else → `unknown`.
2. **Status Update Photos**: Every uploaded photo is **appended** to `flower.photos` as a timestamped status update (never silently overwriting history). Server-side Pillow pipeline MUST validate MIME & size (<= 15 MB), auto-orient from EXIF, strip EXIF metadata, and save WebP full (`max 1280px`) + thumb (`max 320px`). Serve strictly through authenticated HA HTTP views (`requires_auth = True`).
3. **AskAI Safety & UX**:
   - Primary backend: `hass.services.async_call("ai_task", "generate_data", ...)` passing structured schema + latest photo attachment (when present).
   - Fallback: direct Gemini or OpenAI-compatible HTTP call only when configured in Options Flow (never expose API keys to the frontend!).
   - Never overwrite user's custom plant name or watering interval without consent — update `care_info` & `ai_health_note` directly, and surface `suggested_name` / `suggested_watering_interval_days` as 1-click apply suggestions (unless name is blank/default).
4. **HA Panel Styling & Host Lifecycle**: Never leak global CSS into Home Assistant. Render styles inside the Custom Element's Shadow Root (or strictly scoped root container), set `:host { height: 100vh; height: 100dvh; }` (because HA's `ha-panel-custom` may have `height: auto`), gate `set hass(value)` in `panel.tsx` so React `root.render()` only runs on initial mount or when `theme`/`language` actually changes, and consume HA CSS custom properties (`--primary-background-color`, `--card-background-color`, `--primary-text-color`, `--secondary-text-color`, `--primary-color`, `--divider-color`) with sensible standalone dev-mode fallbacks. Keep `frontend/src/styles/panel.css` as an `@import`-only manifest — place all CSS rules in the matching domain partial under `frontend/src/styles/` and keep each partial `<= 800` lines (split if one grows larger).

### D. Supply-Chain & Application Security Invariants
Follow [.agents/skills/security-audit/SKILL.md](.agents/skills/security-audit/SKILL.md) before installing/upgrading any package and during every Pre-Merge Gate:
1. **Newest Cooldown-Eligible Versions & 7-Day Release Cooldown**: Always install the **newest stable, CVE-free version** that satisfies the **7-day minimum release age** — enforced natively via `uv` (`[tool.uv] exclude-newer = "7 days"` + hashed `uv.lock`) for Python and `pnpm` (`minimumReleaseAge: 10080` + blocked lifecycle `postinstall` scripts) for Frontend. **Never hand-write version numbers in `package.json` or `pyproject.toml` from memory**; add packages via `pnpm add <pkg>` / `uv add <pkg>` (without pinning stale versions) so the cooldown-enforcing resolver selects the latest eligible release automatically. Never bypass cooldown except for verified zero-day CVE patches with explicit user approval.
2. **Pre-Install Vetting & Minimal Dependencies**: Never add a new direct dependency outside the locked stack without pre-install vetting and explicit user approval. Keep `manifest.json` runtime `requirements` empty (`[]`) — reuse HA Core's built-in `Pillow`, `aiohttp`, and `voluptuous` (Hassfest forbids listing HA Core dependencies in custom integration manifests).
3. **Security Audit Gate**: Block merges/CI on **Moderate+** CVEs (`uv run pip-audit`, `pnpm audit --audit-level=moderate`), any `ruff` security (`S`) error, any leaked secret, or any unexpected external URL in the built HACS JS bundle (`scripts/security_check.py`). Pin all GitHub Actions to full 40-char commit SHAs.
4. **HA Runtime Hardening**: Enforce Pillow `Image.MAX_IMAGE_PIXELS`, magic-byte validation, EXIF stripping, and UUID-only filenames on photo uploads; enforce finite/bounded `voluptuous` WS schemas; redact `ai_api_key` from logs/errors/state; disable redirect auth-header forwarding and enforce timeouts/size caps on direct AI HTTP calls (allowing local LAN HTTP for Ollama); never render AI output via `dangerouslySetInnerHTML`.

---

## 5. Workflow & Verification

Follow [.agents/skills/project-workflow/SKILL.md](.agents/skills/project-workflow/SKILL.md) and [.agents/skills/security-audit/SKILL.md](.agents/skills/security-audit/SKILL.md) for all GitHub Milestones/Issues planning, branching, ADR updates (`docs/DECISIONS.md`), conventional commits, and mandatory Testing/QA + Security Audit + Code Review + browser verification gates before merging to `main`.

### Branch & Pull Request Rule (No Direct Commits to `main`)
- **Never commit or push directly to `main`** — this applies to **every** change without exception, including ad-hoc edits outside an Issue or Milestone (skills, `AGENTS.md`, docs, CI/config, release bumps, and quick fixes).
- Before committing any change, create a branch off `main` (`<type>/<short-kebab-description>` or `<type>/<issue-number>-<short-kebab-description>`), commit there, push the branch, open a Pull Request (`gh pr create`), and merge into `main` **only via PR** (`gh pr merge`). GitHub branch protection enforces this on `main`.

### Git & `gh` Command Execution Note
- **Use `BypassSandbox: true` on the first attempt** for any `gh` CLI command (requires network access) and any Git command that mutates `.git` or accesses the network (`git add`, `git commit`, `git checkout -b`, `git switch`, `git merge`, `git branch -d`, `git push`, `git pull`, `git fetch`). Do **not** try these sandboxed first—this workspace path is accessed via a symlink (`/home/aamberg/Desktop/repos` -> `/home/aamberg/Documents/repos`), so sandboxed Git writes fail with exit code `128` (`Read-only file system` on `.git/index.lock`), and sandboxed network calls fail DNS resolution.
- Keep **read-only Git commands** (`git status`, `git diff`, `git log`, `git branch -a`) and all **build/test commands** (`uv run pytest`, `uv run ruff`, `pnpm`) inside the standard sandbox (`BypassSandbox: false`).
- **Never pass Markdown bodies with backticks via `gh ... --body "..."` in PowerShell.** Backticks are PowerShell's escape character in double-quoted strings (e.g., `` `north_angle_deg` `` becomes a newline + `orth_angle_deg`) and can truncate the body. Always pipe a single-quoted here-string (`@' ... '@`) to `--body-file -` for `gh pr create`, `gh pr edit`, `gh issue create`, and `gh api` payloads.
- On Windows PowerShell 5.1, chain dependent commands with `;` and check `$?` / `$LASTEXITCODE` (not `&&` / `||`).
