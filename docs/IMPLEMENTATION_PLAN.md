# Home Assistant Flower Management — Technical Specification & Implementation Plan

> **Purpose**: Persistent architecture specification and 5-phase implementation blueprint for building the `flower_management` Home Assistant Custom Integration and Sidebar Panel. Read alongside [AGENTS.md](../AGENTS.md).

---

## 1. Overview & Architecture

```mermaid
flowchart LR
    subgraph HA["Home Assistant Core"]
        CF["Config & Options Flow\n(AI fallback, defaults)"]
        STORE["Store (.storage/flower_management)\nFloors, Vertices, Walls, Rooms, Flowers"]
        MEDIA["Photo Storage\n(<config>/flower_management/photos/)"]
        WS["WebSocket API\n(flower_management/*)"]
        HTTP["Authenticated HTTP API\n(/api/flower_management/photos/*)"]
        AI["AI Service Adapter\n(ai_task.generate_data + direct API fallback)"]
        ENT["Native HA Entities\nsensor.*, button.*, image.*"]
    end

    subgraph FE["Sidebar Panel (<flower-management-panel>)"]
        SHELL["Web Component Wrapper\n(HA Theme + i18n EN/DE)"]
        API["ApiClient Interface\n(HaApiClient | MockApiClient)"]
        STATE["Floorplan & Plant Store\n(Meters as Canonical Coords)"]
        V1["View 1: 2D Editor\n(Canvas/SVG, Planar Graph)"]
        V2["View 2: Three.js 3D\n(Procedural Plants + Wall Cutaway)"]
        V3["View 3: Pixel Scene\n(Low-Res + Outlines + Palette Shader)"]
        UI["Shared Plant Menu & Details Drawer\n(Water, Photo Timeline, AskAI)"]
    end

    SHELL --> API
    API <--> WS
    API <--> HTTP
    WS --> STORE
    WS --> AI
    HTTP --> MEDIA
    STORE --> ENT
    MEDIA --> ENT
    API --> STATE
    STATE --> V1
    STATE --> V2
    STATE --> V3
    V1 & V2 & V3 --> UI
```

---

## 2. Canonical Data Schema (`schema_version: 1`)

Persisted in Home Assistant's `.storage/flower_management` via `homeassistant.helpers.storage.Store`. All coordinates and physical dimensions are in **meters** (rounded to `0.001 m`).

```typescript
export interface FlowerManagementData {
  schema_version: 1;
  floors: Floor[];
  flowers: Record<string, Flower>;
  /** Reserved for future iterations (decorations, furniture, HA light/climate entities) */
  placeables: Record<string, PlaceableItem>;
}

export interface Floor {
  id: string;
  name: string;
  order: number;
  wall_height_m: number;    // default: 2.5
  wall_thickness_m: number; // default: 0.15
  vertices: Record<string, Vertex2D>;
  walls: Record<string, WallSegment>;
  rooms: Record<string, Room>;
}

export interface Vertex2D {
  id: string;
  x: number; // meters
  y: number; // meters
}

export interface WallSegment {
  id: string;
  start_vertex_id: string;
  end_vertex_id: string;
  thickness_m?: number; // overrides floor default when set
}

export interface Room {
  id: string;
  name: string;
  vertex_ids: string[]; // CCW ordered polygon vertices
  wall_ids: string[];   // boundary WallSegment IDs
  floor_color?: string; // optional subtle tint
}

export interface Flower {
  id: string;
  floor_id: string;
  room_id: string | null; // auto-assigned via point-in-polygon
  name: string;
  species?: string;
  x: number;              // center X in meters
  y: number;              // center Y in meters
  z: number;              // elevation above floor in meters (default: 0.0)
  diameter_m: number;     // circular footprint diameter in meters (default: 0.35)
  watering_interval_days: number | null;
  due_soon_hours: number; // default: 24
  moisture_entity_id: string | null;
  moisture_low_threshold: number | null; // percentage e.g. 25
  watering_history: WateringEvent[];
  photos: PlantPhoto[];   // chronological; last element = latest status photo
  care_info: PlantCareInfo | null;
  created_at: string;     // ISO 8601 UTC
  updated_at: string;     // ISO 8601 UTC
}

export interface WateringEvent {
  id: string;
  timestamp: string;      // ISO 8601 UTC
  note?: string;
}

export interface PlantPhoto {
  id: string;
  timestamp: string;      // ISO 8601 UTC
  filename: string;       // "<photo_id>.webp"
  thumb_filename: string; // "<photo_id>_thumb.webp"
  ai_health_note?: string;
}

export interface PlantCareInfo {
  summary: string;
  light_needs?: string;
  watering_notes?: string;
  soil_needs?: string;
  suggested_watering_interval_days?: number;
  language: "en" | "de";
  updated_at: string;
  source: "ai" | "manual";
}

export interface PlaceableItem {
  id: string;
  kind: "decoration" | "ha_entity";
  floor_id: string;
  room_id: string | null;
  x: number;
  y: number;
  rotation_rad: number;
  width_m: number;
  depth_m: number;
  metadata: Record<string, unknown>;
}
```

### Computed Runtime Status Payload (Not Persisted)

```typescript
export type FlowerStatusState = "ok" | "due_soon" | "overdue" | "unknown";

export interface ComputedFlowerStatus {
  state: FlowerStatusState;
  reason: "schedule" | "low_moisture" | "unconfigured";
  last_watered_at: string | null;
  next_water_at: string | null;
  hours_until_water: number | null;
  moisture_value: number | null;
}

export interface ComputedRoomStatus {
  state: "ok" | "due_soon" | "overdue" | "empty";
  total_flowers: number;
  overdue_count: number;
  due_soon_count: number;
  ok_count: number;
  unknown_count: number;
  flower_ids: string[];
}
```

---

## 3. Backend API & Home Assistant Entity Contracts

### 3.1 WebSocket Commands (`websocket_api.py`)

| Command Type | Payload | Response |
| --- | --- | --- |
| `flower_management/get_state` | `{}` | `{ data: FlowerManagementData, flower_statuses, room_statuses, ai_available: boolean }` |
| `flower_management/subscribe` | `{}` | Subscribes client to live state-change push events (watering, moisture changes, edits from other tabs) |
| `flower_management/save_floorplan` | `{ floor_id, vertices, walls, rooms }` | Saves floor geometry, recomputes `flower.room_id`, syncs room HA entities, returns updated state |
| `flower_management/floor/upsert` | `{ floor_id?, name, order?, wall_height_m?, wall_thickness_m? }` | Creates/updates floor |
| `flower_management/floor/delete` | `{ floor_id }` | Deletes floor (refuses if last remaining floor) |
| `flower_management/flower/upsert` | `{ flower_id?, floor_id, name, species?, x, y, z?, diameter_m, watering_interval_days?, due_soon_hours?, moisture_entity_id?, moisture_low_threshold?, care_info? }` | Creates/updates flower, computes `room_id`, dynamically registers/updates HA entities |
| `flower_management/flower/delete` | `{ flower_id }` | Deletes flower, its photos, and removes HA entities |
| `flower_management/flower/water` | `{ flower_id, timestamp?, note? }` | Appends `WateringEvent`, updates status & HA entities |
| `flower_management/flower/unwater` | `{ flower_id, event_id }` | Removes a watering event (undo accidental click) |
| `flower_management/flower/ask_ai` | `{ flower_id, language?: "en" \| "de", apply_care_info?: boolean }` | Invokes `ai_service.py` with name, room, watering history, and latest photo; returns structured `AiPlantResult` |

### 3.2 Authenticated HTTP Photo Endpoints (`http_api.py`)

All endpoints set `requires_auth = True`.

- `POST /api/flower_management/flowers/{flower_id}/photos`
  - Accepts `multipart/form-data` field `file` (JPEG/PNG/WebP/HEIC, max `15 MB`).
  - Uses `Pillow` (`ImageOps.exif_transpose`), strips EXIF, saves:
    - `<ha_config>/flower_management/photos/<flower_id>/<photo_id>.webp` (max `1280 px` longest side, quality `84`)
    - `<ha_config>/flower_management/photos/<flower_id>/<photo_id>_thumb.webp` (max `320 px` longest side, quality `78`)
  - Appends `PlantPhoto` to `flower.photos`, updates `image.<flower>_latest`, broadcasts WS update, returns created `PlantPhoto`.
- `GET /api/flower_management/photos/{photo_id}` (`?size=full|thumb`)
  - Validates `photo_id` exists in store (prevents path traversal), returns `image/webp` with `Cache-Control: private, max-age=31536000, immutable`.
- `DELETE /api/flower_management/photos/{photo_id}`
  - Removes files on disk + metadata entry, updates `image.<flower>_latest`.

### 3.3 AI Adapter Contract (`ai_service.py`)

Structured JSON output requested from both `ai_task.generate_data` and direct API fallbacks:

```json
{
  "identified_species": "Monstera deliciosa",
  "suggested_name": "Monstera",
  "care_summary": "Bright indirect light; allow top 2-3 cm of soil to dry between waterings.",
  "light_needs": "Bright indirect light",
  "watering_notes": "Water thoroughly every 7-10 days; reduce in winter.",
  "soil_needs": "Well-draining aroid mix",
  "suggested_watering_interval_days": 7,
  "photo_health_assessment": "Foliage appears vibrant with no visible yellowing or pests."
}
```

Execution order:
1. If user configured a direct provider override in Options Flow (Gemini API key or OpenAI-compatible base URL + API key + model), use it.
2. Otherwise call HA native `ai_task.generate_data` (attaching latest photo file path/bytes when available) using the user's configured `ai_task` entity (or default HA AI task entity).
3. If neither is available, return a clear, localized error guiding the user to configure either a Home Assistant AI integration or an API key in the integration's Options.

### 3.4 Native Home Assistant Entities & Services

- Per Flower (grouped under a HA Device or integration hub):
  - `sensor.<flower_slug>_status`: state `ok | due_soon | overdue | unknown`, attributes: `flower_id`, `room_id`, `room_name`, `floor_id`, `species`, `last_watered_at`, `next_water_at`, `hours_until_water`, `watering_interval_days`, `moisture_entity_id`, `moisture_value`, `ai_health_note`.
  - `button.<flower_slug>_water`: pressing logs a watering event immediately.
  - `image.<flower_slug>_latest`: serves the latest uploaded status photo (`content_type = "image/webp"`).
- Per Room:
  - `sensor.<room_slug>_flower_status`: state `overdue | due_soon | ok | empty` (worst severity among flowers in that room), attributes: `room_id`, `room_name`, `floor_id`, `total_flowers`, `overdue_count`, `due_soon_count`, `ok_count`, `flower_ids`.
- Services:
  - `flower_management.water_flower` (`flower_id`, optional `note`)
  - `flower_management.ask_ai` (`flower_id`, optional `language`)

---

## 4. Key Algorithms

### 4.1 Hybrid Planar Graph & Room Extraction (`frontend/src/geometry/planarGraph.ts`)

1. **Snapping & Merging**:
   - Vertices within `SNAP_EPSILON_M = 0.02` merge into a single vertex.
   - Placing a vertex onto the interior of an existing wall splits that wall into two segments (T-junction support).
   - Zero-length walls and duplicate walls sharing the same endpoints are deduplicated.
2. **Closed-Loop Face Detection**:
   - Convert every undirected wall `(u, v)` into two directed half-edges `u -> v` and `v -> u`.
   - At each vertex `v`, sort outgoing half-edges by angle `atan2(dy, dx)`.
   - Traverse faces by always turning to the next half-edge with minimum interior counter-clockwise angle.
   - Compute signed area of every cycle using the Shoelace formula; discard the outer unbounded face (negative/largest-magnitude exterior cycle) and degenerate zero-area cycles.
   - Resulting cycles are minimal enclosed **Rooms** in CCW order.
3. **Stable Room Identity Matching**:
   - Match newly extracted room polygons to previous `Room` records using centroid-in-polygon + bounding-box IoU / polygon overlap score so renaming walls or splitting adjacent rooms preserves existing room IDs & names.
4. **Exact Meter Wall Editing**:
   - **While drawing**: User can type digits + `.` (e.g. `3.5`) + `Enter` to lock the wall along the current cursor angle at exact length `3.500 m`.
   - **After selection**: Selecting a wall displays its exact length in meters; editing the value moves the selected/free endpoint along the wall's unit vector (with an optional "Keep rectangle aligned" behavior when editing one edge of a 4-vertex orthogonal room).

### 4.2 Dynamic 3D Room-Hover Wall Cutaway (`frontend/src/geometry/wallCutaway.ts` & `SceneController.ts`)

- World constants:
  - `WALL_HEIGHT_M = 2.5`
  - `WALL_THICKNESS_M = 0.15`
  - `DEFAULT_HEIGHT_RATIO = 0.80` (`2.00 m`)
  - `CUTAWAY_HEIGHT_RATIO = 0.30` (`0.75 m`)
  - `FRONT_DOT_THRESHOLD = 0.15`
- Mobile-first rendering budget (~5-year-old tablets & ~3-year-old smartphones):
  - `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))`, `renderer.shadowMap.enabled = false` (fake radial contact-shadow discs on `y = 0` under pots instead of shadow maps), `MeshLambertMaterial` + shared geometries/materials, and an **on-demand RAF loop** that sleeps completely when idle (only running while `OrbitControls` damps or walls animate).
  - Elevated flowers (`z > 0`) render pot + status ring at `y = z`, connected to the floor contact shadow at `y = 0` via a subtle vertical guide line.
  - Overdue/due-soon plants display clickable 2D HTML/CSS water-droplet badges projected to screen space (keeping any subtle pulse off the WebGL render loop), alongside subtle projected HTML room-name labels and padded invisible plant hit cylinders (`min 0.35 m` radius) with raycast priority over walls.
  - Desktop hovers a room to cut away front-facing walls; touch taps a room floor to pin/unpin cutaway; a compact 3D HUD provides **Reset Camera** and **Walls: Auto / All Low**.
- Each wall mesh uses `BoxGeometry(length, WALL_HEIGHT_M, thickness)` translated by `(0, WALL_HEIGHT_M / 2, 0)` so scaling `mesh.scale.y` keeps the wall planted on `y = 0`.
- Each frame:
  1. Raycast pointer to `y = 0` plane → `activeRoomId = findContainingRoom(hit.x, hit.z, rooms)` (on touch screens, tapping a room sets `activeRoomId`).
  2. For each wall `w`:
     - Start with `targetRatio = 0.80`.
     - If `activeRoomId` is active and `w.id` is in `activeRoom.wall_ids`:
       - Compute `w`'s unit outward normal $\vec{n}_{\text{out}}$ facing **away** from `activeRoom`'s interior in the XZ plane.
       - Compute camera horizontal direction $\vec{v}_{\text{cam}} = \text{normalize}(cam_x - mid_x,\; cam_z - mid_z)$.
       - If $\vec{n}_{\text{out}} \cdot \vec{v}_{\text{cam}} > 0.15$, set `targetRatio = 0.30`.
     - Smoothly update `scale.y`: `scaleY += (targetRatio - scaleY) * (1 - Math.exp(-10 * dt))`.
  3. Corner pillars at vertex `v` set their target height ratio to `min(targetRatio of walls incident to v)`.

### 4.3 View 3 — Hybrid HD-2D Pixel Scene Pipeline (`PixelAssetFactory.ts`, `PixelPlantBuilder.ts`, `PixelPass.ts`)

- Shares the exact same `THREE.Scene`, `Camera`, `OrbitControls`, wall cutaway updates, flower elevation `z`, and raycasting (`SceneView3D` stays mounted across `3d` and `pixel` tabs).
- Pipeline:
  1. **Offline Procedural Pixel-Art Textures (`PixelAssetFactory.ts`)**: `NearestFilter` `CanvasTexture`s with zero external URLs — classic running-bond terracotta brick walls (world-space Y UV shader hook prevents vertical squishing during `80% → 30%` cutaway) + warm stone/mortar top caps, honey-oak wooden plank floors tiled in world meters, courtyard ground mat, and an extensible `PixelSpriteRegistry`.
  2. **2.5D Pixel-Art Plant Sprites (`PixelPlantBuilder.ts`)**: `32×40` procedural pixel-art sprites for all 4 archetypes (`leafy`, `tall`, `succulent`, `trailing`) × 4 pot colors × healthy/overdue variants rendered as upright Y-axis cylindrical billboards with `alphaTest: 0.5`.
  3. **Single-Pass Lightweight `PixelPass` (`PixelPass.ts`)**: Renders once into a low-res `WebGLRenderTarget` (`NearestFilter` + `DepthTexture`) scaled by `pixelSize` (`2 | 3 | 4`, default `2`, cycled via HUD), then applies ACESFilmic + sRGB tone mapping, linearized 4-neighbor depth-edge silhouette outlines, and subtle 4×4 ordered Bayer dithering/quantization.
  4. **Theme Lighting**: Daylight in Light mode; cozy dimmed evening indoor lighting in Dark mode so brick and wood keep their natural warmth.

---

## 5. Five-Phase Execution Checklist

Check off each phase only after all unit tests, builds, and browser visual checks pass.

### Phase 1 — Project Scaffold, HA Integration Core & Standalone Dev Shell (Completed)
- [x] Create `hacs.json`, `custom_components/flower_management/manifest.json`, `const.py`, `strings.json`, `translations/{en,de}.json`.
- [x] Implement `storage.py`, `status.py`, `coordinator.py`, `config_flow.py`, `websocket_api.py`, `sensor.py`, `button.py`, `image.py`, `__init__.py`, `services.yaml` (`http_api.py` and `photo_store.py` tracked in Phase 3 / `P3-01`).
- [x] Register Sidebar Panel (`flower-management`, icon `mdi:flower`, title `"Flower Management"`) and static path serving bundled frontend JS.
- [x] Create `frontend/` (pnpm + Vite + React 19 + TypeScript + Vitest + Three.js + `lucide-react`) with `<flower-management-panel>` Web Component wrapper, HA Light/Dark theme bridge, EN/DE i18n, and `ApiClient` (`HaApiClient` + seeded `MockApiClient`).
- [x] Write backend pytest suite (`tests/test_status.py`, `test_storage.py`, `test_websocket_api.py`, `test_entities.py`).
- [x] **Verify**: `uv run pytest tests/ -v`, `cd frontend && pnpm audit --audit-level=moderate && pnpm run typecheck && pnpm test && pnpm run build`, `python3 scripts/security_check.py`, and `pnpm run dev` renders shell with floor & view tabs in Light/Dark + EN/DE.

### Phase 2 — View 1: 2D Floorplan Editor & Planar Room Engine (Completed)
- [x] Implement `geometry/planarGraph.ts` and `geometry/pointInPolygon.ts` with comprehensive Vitest tests (vertex snapping, T-junction wall splitting, CCW cycle extraction, room ID preservation, exact length editing).
- [x] Implement `FloorplanEditor2D.tsx` (`80 px/m` base scale, pan/zoom, adaptive meter grid, rulers/dimension labels in meters).
- [x] Implement Editor tools: Select/Pan, Place Rectangular Room (drag or exact `W × D` meters), Draw Wall (snap + live meter input), Place Flower (circular footprint scaled to `diameter_m`), Drag/Move/Resize/Delete Flower, Rename Room.
- [x] Implement multi-floor switcher bar (add/rename/delete floors) and auto-save / debounced persistence to backend.
- [x] **Verify**: `pnpm test` (geometry suite passes) + visual browser test creating rooms, editing wall lengths to exact meters, placing/moving/resizing/deleting flowers.

### Phase 3 — Unified Plant Menu, Details Drawer, Watering, Status Photos & AskAI (Completed)
- [x] Implement `FlowerQuickMenu.tsx` (Watered Now, Upload Status Photo, Rename, Show Details, plus Editor-only Size/Moisture/Delete actions).
- [x] Implement `FlowerDetailsDrawer.tsx` & `PhotoTimeline.tsx`:
  - Latest status photo hero + Upload Status Photo button + chronological timeline with timestamps & AI health notes.
  - Plant name + inline edit + `AskAI` button right next to the name.
  - Floating/prominent Care Info card (with empty-state `"Ask AI"` CTA).
  - Watering schedule interval input (with 1-click AI suggestion apply), optional HA moisture sensor picker & threshold, and chronological watering log with undo.
- [x] Implement `ai_service.py` (`ai_task.generate_data` primary + Gemini/OpenAI-compatible fallback) and realistic mock responses in `MockApiClient.ts`.
- [x] Write backend tests `tests/test_photo_store.py`, `tests/test_http_api.py`, `tests/test_ai_service.py`.
- [x] **Verify**: `pytest tests/ -v` + browser E2E test of watering, status photo upload/timeline, and `AskAI` flow.

### Phase 4 — View 2: Three.js 3D Architectural View & Dynamic Wall Cutaway (Completed)
- [x] Implement `geometry/wallCutaway.ts` + unit tests verifying front-facing vs back-facing outward normals from every camera quadrant, shared interior walls, and non-convex L-shaped rooms.
- [x] Implement `FloorplanMeshBuilder.ts` (`2.5 m` height, `0.15 m` thickness, bottom-anchored geometry, corner pillars, plain warm illuminated walls, subtle room floors & room hover tint).
- [x] Implement `ProceduralPlantBuilder.ts` (4 deterministic low-poly silhouettes `< 250` tris each, shared geo/mat cache, `z` elevation + vertical guide line + floor contact shadow, status ring, padded `>= 0.35 m` touch hit cylinder).
- [x] Implement `SceneController.ts` & `SceneView3D.tsx` (mobile-first DPR `<= 1.5`, no shadow maps, on-demand idle-sleeping RAF loop, `OrbitControls`, smooth `80%` → `30%` hover/tap-to-pin cutaway, portrait-aware camera framing, projected HTML room labels & clickable overdue/due-soon droplet badges, clean GPU disposal, HA Light/Dark lighting presets).
- [x] **Verify**: `pnpm test` + visual browser test orbiting 360° around multi-room floorplan, hovering each room to confirm smooth 30% front-wall cutaway, clicking 3D flowers & droplet badges to water/inspect, and verifying Light/Dark, EN/DE, and `390×844` mobile portrait layout.

### Phase 5 — View 3 (Bonus): Pixel Scene Post-Processing & HACS Polish (Completed)
- [x] Implement Hybrid HD-2D Pixel Scene (`PixelAssetFactory.ts`, `PixelPlantBuilder.ts`, `PixelPass.ts`) with classic terracotta brick walls (non-squishing cutaway + stone top cap), honey-oak wooden floors, 2.5D pixel-art plant billboard sprites, and lightweight single-pass `PixelPass` (`2x / 3x / 4x` HUD cycle).
- [x] Wire `Pixel` mode toggle into `SceneController.ts` and `App.tsx` (currently gated behind `PIXEL_VIEW_ENABLED = false` in `frontend/src/config/features.ts` so the UI shows `Editor` and `3D View` only).
- [x] Polish mobile/touch ergonomics (portrait camera framing, touch-forgiving tap thresholds, touch-sized HUD & droplet targets), write `README.md` with HACS install & usage instructions.
- [x] **Final Verification**: Full `uv run pytest tests/ -v`, `uv run ruff check custom_components tests`, `cd frontend && pnpm run typecheck && pnpm test && pnpm run build`, `python3 scripts/security_check.py`, verify clean HACS bundle in `custom_components/flower_management/frontend/`, and visually inspect in Light/Dark + EN/DE + mobile portrait.
