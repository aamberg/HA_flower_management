# Frontend Engineering Rules (`frontend/`)

Applies to all TypeScript, React 19, Three.js, CSS, and Vitest code under `frontend/`.

---

## 1. Spatial & 2D Editor Invariants
1. **Meters Only**: Persist vertices `(x, y)`, walls, openings, zones, furniture, and flowers in meters (`0.001 m` precision). 2D `(x, y)` maps directly to Three.js `(x, 0, y)` with `+Y` up.
2. **2D Projection & Snapping**: `BASE_PX_PER_METER = 80` at `zoom = 1.0`, zoom clamped to `[0.25, 4.0]`. Grid snap defaults to `0.1 m` (`0.01 m` with Shift); vertex/endpoint snap radius is `12 px` in screen space and is skipped while `Shift` is held.
3. **Planar Room Stability**: On wall edits, extract minimal bounded cycles (excluding the unbounded outer face) with CCW winding, and match new polygons to existing `Room` records by max overlap / centroid containment so `room.id`, `room.name`, and HA entity IDs stay stable.

---

## 2. 3D Architectural View & Three.js Invariants
1. **Imperative Three.js**: Keep Three.js in `components/three/SceneController.ts` (never use React Three Fiber).
2. **Walls & Dynamic Cutaway**: Default wall height `2.5 m`, thickness `0.15 m`. Default rendered height ratio is `0.80` (`2.0 m`), smoothly animating to `0.30` (`0.75 m`) on camera-facing walls. Translate wall `BoxGeometry` by `+height / 2` along Y so `scale.y` anchors at `y = 0`. Use exponential damping `scaleY += (target - scaleY) * (1 - Math.exp(-14 * dt))` (snap within `0.002`; instant under `prefers-reduced-motion: reduce`).
3. **Outward Normal Test**: Exterior walls (1 room) cut away iff $\vec{n}_{\text{out}} \cdot \vec{v}_{\text{cam}} > 0.15$. Shared interior (2+ rooms) and freestanding (0 rooms) walls cut away if either face satisfies $\vec{n} \cdot \vec{v}_{\text{cam}} > 0.15$. Corner pillars scale to the minimum ratio of their incident walls.
4. **Memory & Lifecycle Safety**: Dispose all geometries, materials, textures, `WebGLRenderTarget`s, `OrbitControls`, `ResizeObserver`s, and `requestAnimationFrame` loops on rebuild and unmount. Guard GPU mutators when `webglcontextlost` is active and fully recover render targets/shadows on `webglcontextrestored`.
5. **Zero Per-Frame React/Compositor Stalls**: Never call React `setState` inside `tick()`; update HTML overlay positions imperatively via `style.transform` only when the camera moves. Never apply `backdrop-filter: blur(...)` to overlays positioned over a live WebGL `<canvas>`.

---

## 3. State Machine, Async & Media Cache Invariants
1. **Discriminated Unions Over Parallel Booleans**: Model 3+ mutually exclusive modes or async phases (e.g., 2D pointer/drag/draw interactions, 3D lifecycle/lighting, AskAI requests, store load state) as a single discriminated union with one unified `cancel()`/`reset()` path that clears transient state, pending rAFs, timers, and imperative DOM transforms.
2. **Guard Every Async Continuation**: Verify target identity (`flowerId`, `photoId`, active lens/floor, monotonic revision) and mounted/active status after every `await`. Always re-check cancellation *after* `await client.subscribe(...)` and immediately unsubscribe if already unmounted.
3. **Protect User Drafts & Photo Caches**: Never reset editable form drafts in `useEffect(..., [entity])` on object-reference churn (background WS pushes will wipe unsaved edits) — key resets on `(entity.id, entity.updated_at)` or dirty tracking. Never put a fetched cache map (`thumbUrls`) in the `useEffect` deps that populates it; deduplicate in-flight `getPhotoUrl` fetches and let `HaApiClient` own/revoke cached `ObjectURL`s (callers must never call `URL.revokeObjectURL` on URLs returned by `getPhotoUrl`).
4. **No Silent Success on Failure**: Propagate API errors before playing success UI (`WaterNowButton`) or committing optimistic undo/redo stack pops.
5. **Controller-Ref Effect Order**: Keep `useEffect` calls that sync state into an imperative controller ref (e.g., `SceneController`) declared *after* the parent's mount `useEffect` initializes the ref — never move them into a child hook invoked earlier, or initial mount syncs are silently dropped.

---

## 4. HA Panel Shadow DOM, Styling & i18n
1. **Scoped Shadow DOM**: Render styles strictly inside `<flower-management-panel>`'s Shadow Root (never leak global CSS into HA). Set `:host { height: 100vh; height: 100dvh; }`, consume HA CSS variables with standalone fallbacks, and gate `set hass(value)` in `panel.tsx` so React renders only on mount or when `theme`/`language` actually changes.
2. **Modular CSS**: Keep `frontend/src/styles/panel.css` as an `@import`-only manifest; place rules in domain partials under `frontend/src/styles/` and keep each partial `<= 800` lines.
3. **Modular Mock API**: Keep `frontend/src/api/MockApiClient.ts` focused on client orchestration/mutations (`<= 800` lines) and re-exporting public constants/helpers; place static sensor fixtures/readers in `frontend/src/api/mock/sensors.ts`, seeded demo data/photos in `frontend/src/api/mock/seedData.ts` (and `mockLargeFloor.ts`), `localStorage` persistence/normalization in `frontend/src/api/mock/storage.ts`, payload assembly in `frontend/src/api/mock/payload.ts`, and mock AskAI templates in `frontend/src/api/mock/ai.ts`.
4. **i18n & XSS Safety**: Put all user-facing strings in domain modules under `src/i18n/en/<domain>.ts` and `src/i18n/de/<domain>.ts` (`core`, `editor`, `furniture`, `inspector`, `plant`, `scene3d`, `care`, `backup`, `sitter`), aggregated by `src/i18n/en.ts` and `de.ts`. Each `de/<domain>.ts` is typed with `Record<keyof typeof en<Domain>, string>`. Never render AI output, room names, or flower names via `dangerouslySetInnerHTML`.

---

## 5. Verification, Lint Ceilings & Test Conventions (from `frontend/`)
- **Format before checking:** Run `pnpm exec biome format --write src/` before `pnpm run check`.
- **Biome & Vitest gotchas:** Keep new/refactored functions at cognitive complexity `<= 25` (`noExcessiveCognitiveComplexity`, split parsers/branches early). Vitest runs in the **`node` environment** (no `FileReader`, `window`, or DOM APIs unless stubbed — use `arrayBuffer()` / pure byte helpers with `FileReader` fallback in mock utilities), and `@types/node` is not configured in `tsconfig.json` (avoid `node:*` / `process` imports in `src/__tests__/`).
- **Commands:**
  - `pnpm run check` (`biome lint --diagnostic-level=error`, `biome format`, `tsc --noEmit`, `vitest run`)
  - `pnpm run build` (must match committed `custom_components/flower_management/frontend/flower-management-panel.js`)
  - `pnpm audit --audit-level=moderate`
  - **Browser verification (mandatory before opening any UI/2D/3D/CSS PR):** Run `pnpm run dev` and verify via the `browser` subagent (Light & Dark, EN & DE, core flow, 0 console errors), then stop the dev server and record a `Browser verification:` line in the PR body and summary (see `.agents/skills/project-workflow/references/pre-review-gate.md`).
