# HA Flower Management — Architecture Decision Records (ADRs)

Record every non-trivial technical or design choice here using the template in `.agents/skills/project-workflow/references/adr-template.md`.

---

## ADR-001: HACS Custom Integration with Built-In Sidebar Panel

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** Users need a full-screen 2D floorplan editor and interactive 3D Three.js canvas inside Home Assistant alongside native HA entities and automations, with zero-config HACS installation.
- **Decision:** Package as a HACS Custom Integration (`custom_components/flower_management`) that registers a built-in Sidebar Panel (`panel_custom`) and serves its pre-built frontend JS bundle from `custom_components/flower_management/frontend/` via `hass.http.async_register_static_paths`.
- **Consequences:**
  - *Positive:* One-click HACS installation; full-screen canvas real estate; native HA `sensor`, `button`, and `image` entities plus HA services.
  - *Trade-offs / Constraints:* Built frontend bundle must be regenerated (`npm run build`) and committed whenever `frontend/` changes.

---

## ADR-002: Meters as Canonical Spatial Coordinate System & Hybrid Planar Graph

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** Users enter exact wall lengths and flower footprints in meters in View 1, while View 2/3 render true-scale 3D walls (`2.5 m` tall, `0.15 m` thick) and detect which room the mouse cursor is hovering over.
- **Decision:** Persist all geometry and flower footprints strictly in meters (rounded to `0.001 m`), mapping 2D `(x, y)` directly to Three.js `(x, 0, y)`. Model each floor as a hybrid planar graph (`vertices`, `walls`, `rooms`) supporting both rectangular room placement and connected wall drawing, with automatic CCW closed-loop room extraction and overlap-based room ID preservation. Include multi-floor (`floors: Floor[]`) and future `placeables` collections in `schema_version: 1`.
- **Consequences:**
  - *Positive:* Exact meter measurements, stable HA room entity IDs across edits, zero pixel-to-meter drift between 2D and 3D, clean extensibility for decorations and other HA entities.
  - *Trade-offs / Constraints:* Geometry mutations must run through `frontend/src/geometry/planarGraph.ts` (vertex snapping, T-junction splitting, face extraction).

---

## ADR-003: Vanilla Three.js Imperative Controller (No R3F) & Shared Pixel Scene Pipeline

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** View 2 requires smooth per-frame exponential damping of room front-facing walls (`80%` → `30%`), deterministic floor/plant raycasting, and View 3 (Pixel Scene) requires a custom low-res nearest-neighbor + depth/normal outline + palette dithering post-processing pass.
- **Decision:** Use React 19 + TypeScript + Vite for UI chrome, but keep all Three.js rendering in a dedicated vanilla `three` imperative controller (`SceneController.ts`) shared identically by View 2 (`3d`) and View 3 (`pixel`, toggling `PixelPass.ts`).
- **Consequences:**
  - *Positive:* Deterministic per-frame updates, zero React reconciliation overhead in the 3D render loop, 100% interaction parity between 3D and Pixel views, fewer dependency version issues.
  - *Trade-offs / Constraints:* Must explicitly dispose all Three.js geometries, materials, textures, render targets, and listeners on rebuild and unmount.

---

## ADR-004: AskAI via Home Assistant Native `ai_task.generate_data` with Direct API Fallback

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** Users want `AskAI` to identify plants from status photos, assess plant health, generate care instructions, and suggest watering intervals in their active UI language (`en` or `de`) without mandatory duplicate API key setup.
- **Decision:** Use Home Assistant's native `ai_task.generate_data` service (structured output + multimodal image input) as primary backend, with an optional direct Gemini or OpenAI-compatible API fallback configured in the integration's Options Flow.
- **Consequences:**
  - *Positive:* Works seamlessly with any HA-configured AI provider (Google Gemini, OpenAI, Anthropic, Ollama); API keys never reach the frontend.
  - *Trade-offs / Constraints:* Must handle cases where no HA `ai_task` entity is configured with a clear localized error guiding the user to Options Flow or HA AI setup.

---

## ADR-005: Chronological Status-Update Photo Timeline via Authenticated HTTP & Pillow WebP

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** Every uploaded plant photo is a status update photo; users want to track plant progress over time without exposing private home photos publicly under `/local/`.
- **Decision:** Store photos under `<ha_config>/flower_management/photos/<flower_id>/`, processed server-side with `Pillow` (auto-orient from EXIF, strip EXIF, save `1280 px` full + `320 px` thumb WebP), and serve exclusively via authenticated HA HTTP views (`requires_auth = True`) plus each flower's HA `image` entity.
- **Consequences:**
  - *Positive:* Private by default, compact WebP storage, fast thumbnail timelines, native HA `image` entity support.
  - *Trade-offs / Constraints:* Frontend image loading must pass HA auth headers/signed URLs (and `MockApiClient` simulates this using Data URLs in dev mode).

---

## ADR-006: Standalone Dev/Mock Mode (`ApiClient` Abstraction) for Browser Verification

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** AI coding agents (Antigravity + Gemini Neon) need to visually inspect and verify the 2D Editor, Three.js 3D cutaway, Pixel Scene, theming, and i18n in a live browser without spinning up a full Home Assistant server on every edit.
- **Decision:** Abstract all backend calls behind `ApiClient` with `HaApiClient` (production HA WebSocket + authenticated HTTP) and `MockApiClient` (seeded multi-room apartment + sample flowers in `localStorage` + simulated photo upload & AskAI) used by `npm run dev`.
- **Consequences:**
  - *Positive:* Instant visual and interactive verification of every phase in a real browser.
  - *Trade-offs / Constraints:* Status computation in `MockApiClient.ts` must stay strictly in parity with `custom_components/flower_management/status.py` (enforced by unit tests).

---

## ADR-007: Supply-Chain Security (`uv` + `pnpm`, 7-Day Cooldown) & HA Runtime Hardening

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** The project spans Python (Home Assistant integration + test/dev tooling), Node/TypeScript (Three.js frontend bundled into the repo for HACS), and GitHub Actions CI. Freshly published compromised packages, npm `postinstall` scripts, mutable GitHub Action tags, leaked AI API keys, and untrusted photo/AI inputs pose material security risks to users' Home Assistant instances.
- **Decision:**
  - Enforce a **7-day minimum release age** natively across all ecosystems: `uv` (`[tool.uv] exclude-newer = "7 days"` + hashed `uv.lock`) for Python, `pnpm` (`minimumReleaseAge: 10080` + blocked lifecycle scripts by default) for Frontend, SHA-pinned GitHub Actions (`>= 7 days` old, `permissions: contents: read`), and `.github/dependabot.yml` with `cooldown: default-days: 7`.
  - Allow explicit zero-day CVE-patch cooldown exceptions only with user approval; require pre-install vetting and user approval before adding any new direct dependency outside the locked stack; keep HA `manifest.json` runtime `requirements` minimal (`Pillow>=10.0.0` only).
  - Run automated local & CI security gates (`ruff` S-rules SAST, `pip-audit`, `pnpm audit --audit-level=moderate`, `scripts/security_check.py` secret/manifest/bundle scan, and HACS bundle reproducibility check), blocking merges on Moderate+ CVEs, SAST errors, or secret leaks.
  - Codify HA runtime defenses (Pillow `MAX_IMAGE_PIXELS` decompression-bomb limits, magic-byte validation, EXIF stripping, UUID filenames, bounded WS `voluptuous` schemas, API key redaction, redirect auth-stripping + timeouts/size caps on AI HTTP requests while allowing local LAN HTTP for Ollama, and zero `dangerouslySetInnerHTML` for AI output) in `AGENTS.md` and `.agents/skills/security-audit/SKILL.md`.
- **Consequences:**
  - *Positive:* Strong defense-in-depth against supply-chain compromises, malicious install scripts, secret leaks, and HA runtime attacks across local dev and CI.
  - *Trade-offs / Constraints:* Contributors and agents use `uv` and `pnpm` instead of raw `pip`/`npm`, and newly released packages wait 7 days unless explicitly waived for a published CVE fix.

---

## ADR-008: Mobile-First 3D Rendering Budget & Flower Z-Elevation

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** Home Assistant dashboards frequently run on ~5-year-old tablets (wall panels, Fire tablets, older iPads) and ~3-year-old smartphones inside Companion App WebViews. Real-time shadow maps, uncapped DPR, and continuous 60 fps idle WebGL loops cause thermal throttling, battery drain, and dropped frames. Additionally, indoor plants often sit on tables, windowsills, or shelves rather than directly on the floor (`z = 0`).
- **Decision:**
  - Adopt a **mobile-first 3D rendering budget**: `HemisphereLight` + 1 `DirectionalLight`, `renderer.shadowMap.enabled = false` (using shared fake radial contact-shadow discs on `y = 0`), `MeshLambertMaterial` with shared geometries/materials, lazy Pixel-mode texture creation, `powerPreference: "high-performance"`, `antialias: false` & DPR capped at `1.0` on coarse-pointer touch devices (`antialias: true` & DPR `1.5` on desktop), and an **on-demand `requestAnimationFrame` loop** that sleeps completely once `OrbitControls` damping and wall cutaway animations settle.
  - Render overdue/due-soon status badges and room labels once in React and update their screen-space `transform` imperatively inside `SceneController` only when the camera moves (zero per-frame React re-renders, no `backdrop-filter` over the WebGL canvas), gate `panel.tsx` `set hass` re-renders on actual `theme`/`language` changes, and use padded invisible hit cylinders (`min 0.35 m` radius) for effortless touch tapping.
  - Automatically cut all camera-facing walls (front exterior walls + non-parallel shared interior/freestanding walls) to `30%` on orbit via a zero-allocation precomputed `FloorCutawayCache` (damping rate `14`, snap epsilon `0.002`, respecting `prefers-reduced-motion: reduce`), paired with a compact 3D HUD (**Reset Camera**, **Walls: Auto / All Low**).
  - Add backward-compatible `z: number` (meters above floor, default `0.0`, rounded to `0.001 m`) to `Flower` within `schema_version: 1`. In 3D, elevated plants (`z > 0`) render their pot and status ring at `y = z` with a subtle vertical guide line down to their floor contact shadow at `y = 0`.
- **Consequences:**
  - *Positive:* Smooth 3D interaction on older mobile/tablet GPUs, zero idle power/heat drain on wall-mounted tablets, accurate vertical plant placement, and effortless touch tapping.
  - *Trade-offs / Constraints:* No dynamic cast wall shadows in 3D view; any future animation in Three.js must call `requestRender()` to wake the loop rather than assuming continuous 60 fps rendering.

---

## ADR-009: Hybrid HD-2D Pixel Scene — Procedural Brick/Wood Textures, 2.5D Plant Sprites & Lightweight PixelPass

- **Date:** 2026-12-21
- **Status:** Accepted
- **Context:** View 3 (Pixel Scene) reuses the interactive 3D scene (`SceneController`, camera, `80% → 30%` room cutaway, flower elevation `z`, and raycasting), and should render walls as classic terracotta brick, floors as classic honey-oak wood planks, and flowers (plus future placeables) in a cohesive pixel-art style without blowing the mobile-first GPU budget or requiring external asset URLs.
- **Decision:**
  - Use a **Hybrid HD-2D** approach combining offline procedural `NearestFilter` `CanvasTexture`s (`PixelAssetFactory.ts`) with a single-pass low-res `PixelPass` (`PixelPass.ts`, default `pixelSize = 2`, HUD cycle `2x / 3x / 4x`):
    - **Brick walls & stone top caps** (`FloorplanMeshBuilder.ts`): world-meter UVs + a minimal `onBeforeCompile` world-Y UV hook so brick courses never squash vertically during `80% → 30%` wall cutaway animations.
    - **Honey-oak wooden floors**: world-meter tiled planks with subtle warm highlight on active/hovered rooms, and cozy dimmed evening lighting in Dark mode (preserving warm brick & wood tones).
    - **2.5D Pixel-Art Plant Sprites** (`PixelPlantBuilder.ts`): `32×40` procedural pixel-art sprites for all 4 archetypes (`leafy`, `tall`, `succulent`, `trailing`) × 4 pot colors × healthy/overdue variants rendered as upright Y-axis cylindrical billboards with `alphaTest: 0.5` (full depth-buffer & silhouette outline participation), backed by an extensible `PixelSpriteRegistry` for future `PlaceableItem`s.
    - **Single-pass `PixelPass`**: renders once into a low-res `WebGLRenderTarget` with `DepthTexture` (avoiding a second `MeshNormalMaterial` scene pass that doubles draw calls and breaks `alphaTest` plant silhouettes), applying ACESFilmic + sRGB output, linearized depth-edge silhouette outlines, and subtle 4×4 Bayer dithering.
- **Consequences:**
  - *Positive:* Zero external assets/URLs, instant zero-rebuild switching between View 2 (`3D`) and View 3 (`Pixel`), non-squishing brick cutaway, easy extensibility for future pixel items, and low mobile/tablet GPU cost.
  - *Trade-offs / Constraints:* 2.5D billboard sprites face the camera horizontally rather than having full 3D top-down geometry when viewed from directly overhead; `PixelAssetFactory` textures and `PixelPass` render targets must be explicitly disposed on rebuild/unmount.

---

## ADR-010: Remove View 3 (Pixel Scene)

- **Date:** 2026-12-22
- **Status:** Accepted (supersedes ADR-009)
- **Context:** View 3 (Pixel Scene) was previously hidden behind `PIXEL_VIEW_ENABLED = false`. Maintaining separate pixel textures, billboard sprites, shaders, post-processing targets, and tests added ongoing complexity for every new architectural and furniture feature.
- **Decision:** Remove the Pixel Scene feature completely (`PixelPass.ts`, `PixelPlantBuilder.ts`, `PixelAssetFactory.ts`, `pixelScene.test.ts`, `config/features.ts`, mode switches, i18n keys, and pixel-specific CSS), streamlining the product around the two synchronized core views: **View 1 (2D Editor)** and **View 2 (3D Architectural View)**.
- **Consequences:**
  - *Positive:* Smaller HACS frontend bundle, simpler `SceneController` and `FloorplanMeshBuilder` maintenance, and faster feature iteration for furniture and floorplan capabilities.
  - *Trade-offs:* Removes the stylized pixel-art rendering mode (recoverable from git history if ever wanted again).

---

## ADR-011: Mobile-First 2D SVG Editor Performance Architecture

- **Date:** 2026-12-24
- **Status:** Accepted
- **Context:** On mobile devices (e.g., Pixel 8 Pro inside the Home Assistant Companion App WebView), the 3D Architectural View runs smoothly under ADR-008, while the 2D SVG Floorplan Editor dropped to ~15–20 FPS on dense layouts (43+ walls, 6 zones, 25+ furniture items) and would degrade further with 40+ flowers. Root causes were per-frame full-tree React re-renders during pan/zoom/drag, 200–350+ individual grid `<line>` DOM nodes, uncoalesced pointer events with `setCursorWorld` in `select` mode, expensive SVG `drop-shadow` filters and text labels at low zoom, missing 2-finger pinch-to-zoom, and tiny touch hit targets.
- **Decision:** Keep and optimize the existing **SVG renderer** (no `<canvas>` rewrite) using the same mobile-first principles as ADR-008:
  - **Imperative SVG camera `<g>` transform**: render floorplan layers in canvas space (`wx * scale, wy * scale`) inside `<g ref={cameraGroupRef}>` and update pan, 2-finger pinch-to-zoom, and wheel zoom via `requestAnimationFrame` with **0 React re-renders** during gestures, committing `{ pan, zoom }` on gesture end / 120 ms wheel idle.
  - **SVG `<pattern>` grid**: replace 200–350+ grid `<line>` nodes with minor + major SVG `<pattern>` elements shifted imperatively via `patternTransform`, plus lightweight major edge ruler `<text>` labels.
  - **Memoization & imperative item drag**: wrap all 5 SVG layers, `FurnitureSymbol2D`, `WallOpeningSymbol2D`, `EditorToolbar`, `CompassWidget`, and `InspectorPanel` in `React.memo`; extract memoized per-item `FlowerItemNode` / `FurnitureItemNode` subcomponents; drive single flower and non-wall-snapping furniture drags via direct `<g>` `transform` mutation in `rAF`.
  - **Zoom LOD, coarse-pointer touch targets & CSS hygiene**: hide non-selected wall dimension pills (`< 0.55×`), elevation pills (`< 0.55×`), and flower labels (`< 0.45×`) when zoomed out; add transparent coarse-pointer hit circles (`r = 18` px / `min r = 20` px for small flowers / `18 / scale` for rotate handles); replace `filter: drop-shadow(...)` on selected flowers with a crisp vector halo ring.
- **Consequences:**
  - *Positive:* Smooth 60 FPS panning, pinch-zooming, dragging, and selection on mobile WebViews with 50+ flowers while preserving all procedural 2D furniture symbols, wall openings, crisp vector scaling, and accessibility.
  - *Trade-offs / Constraints:* Mid-gesture strokes and text scale visually until gesture commit re-renders crisp vector sizes; any new draggable SVG element should avoid per-`pointermove` React state updates.
