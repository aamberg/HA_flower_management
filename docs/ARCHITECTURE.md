# Home Assistant Flower Management — Technical Architecture & Specification

> **Purpose**: Living technical specification for the `flower_management` Home Assistant Custom Integration and Sidebar Panel (data schema, API contracts, and core algorithms). Read alongside [AGENTS.md](../AGENTS.md) and [DECISIONS.md](DECISIONS.md). Active phases and tasks are tracked in GitHub Milestones & Issues (see [.agents/skills/project-workflow/SKILL.md](../.agents/skills/project-workflow/SKILL.md)).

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
        V2["View 2: Three.js 3D\n(Procedural Plants + Furniture + Wall Cutaway)"]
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
    V1 & V2 --> UI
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
  north_angle_deg: number;  // clockwise degrees from top (-Y / 3D -Z), [0, 360), default: 0
  vertices: Record<string, Vertex2D>;
  walls: Record<string, WallSegment>;
  rooms: Record<string, Room>;
  zones: Record<string, Zone>;
  blueprint?: FloorBlueprint | null; // optional 2D trace-mode floorplan background image
}

export interface FloorBlueprint {
  id: string;
  filename: string;                // "<blueprint_id>.webp"
  width_px: number;                // encoded WebP width (<= 2560)
  height_px: number;               // encoded WebP height (<= 2560)
  meters_per_px: number;           // finite positive (0.0001..10.0); default 10.0 / max(width_px, height_px)
  offset_x_m: number;              // world X offset in meters (0.001 m), default 0.0
  offset_y_m: number;              // world Y offset in meters (0.001 m), default 0.0
  rotation_deg: 0 | 90 | 180 | 270; // quarter-turn rotation, default 0
  opacity: number;                 // 0.05..1.0, default 0.45
  visible: boolean;                // default true
  locked: boolean;                 // default false
  calibrated: boolean;             // default false
  uploaded_at: string;             // ISO 8601 UTC
}

export interface Vertex2D {
  id: string;
  x: number; // meters
  y: number; // meters
}

export type WallOpeningKind =
  | "window"
  | "door"
  | "terrace_single"
  | "terrace_double";

export interface WallOpening {
  id: string;
  kind: WallOpeningKind;
  offset_m: number;              // center distance from start_vertex_id in meters (0.001 m)
  width_m: number;               // opening width in meters (0.001 m)
  height_m?: number;             // optional height override in meters
  sill_height_m?: number;        // optional sill elevation override in meters
  swing_side?: "left" | "right"; // optional 2D door/terrace/hinged-window swing direction
  hinge?: "start" | "end";       // optional 2D door/terrace/hinged-window hinge end
  contact_entity_id?: string | null; // optional HA binary_sensor entity_id for open/closed state
}

export interface WallSegment {
  id: string;
  start_vertex_id: string;
  end_vertex_id: string;
  thickness_m?: number; // overrides floor default when set
  color?: string;       // optional hex color (#rrggbb; #RGB auto-expands)
  openings?: WallOpening[];
}

export interface Room {
  id: string;
  name: string;
  vertex_ids: string[];          // CCW ordered polygon vertices
  wall_ids: string[];            // boundary WallSegment IDs
  floor_color?: string;          // optional hex tint (#rrggbb; #RGB auto-expands)
  temperature_entity_id?: string | null; // optional HA temperature sensor entity_id
  humidity_entity_id?: string | null;    // optional HA humidity sensor entity_id
}

export interface ZonePoint {
  x: number; // meters
  y: number; // meters
}

export interface Zone {
  id: string;
  name: string;
  points: ZonePoint[];           // ordered polygon vertices in meters (min 3)
  floor_color?: string;          // optional hex tint (#rrggbb; #RGB auto-expands)
  temperature_entity_id?: string | null; // optional HA temperature sensor entity_id
  humidity_entity_id?: string | null;    // optional HA humidity sensor entity_id
}

export type PlantArchetype =
  | "broadleaf"
  | "trailing"
  | "tree"
  | "palm_fern"
  | "succulent"
  | "orchid"
  | "bushy_herb";

export type PotStyle = "classic" | "cylinder" | "ribbed" | "raised_stand";

export type CareEventType =
  | "fertilize"
  | "rotate"
  | "repot"
  | "prune"
  | "pest_treatment";

export interface CareEvent {
  id: string;
  type: CareEventType;
  timestamp: string;      // ISO 8601 UTC
  note?: string;
}

export interface PestQuarantine {
  active: boolean;
  note?: string;
  flagged_at?: string;    // ISO 8601 UTC
}

export interface Flower {
  id: string;
  data_version: number;   // independent per-flower schema version (FLOWER_DATA_VERSION = 1; stamped on create & AI-apply only, NOT on normal updates; defaults to 1 if missing/invalid)
  floor_id: string;
  room_id: string | null; // auto-assigned via point-in-polygon
  zone_id: string | null; // auto-assigned via point-in-polygon (smallest-area tie-break)
  name: string;
  species?: string;
  x: number;              // center X in meters
  y: number;              // center Y in meters
  z: number;              // elevation above floor in meters (default: 0.0)
  diameter_m: number;     // circular footprint diameter in meters (default: 0.35)
  height_m?: number;      // optional explicit total plant height in meters (0.05–4.00)
  plant_archetype?: PlantArchetype; // optional 3D morphology archetype (auto-inferred when omitted)
  pot_style?: PotStyle;   // optional 3D pot style (defaults to "classic" when omitted)
  pot_color?: string;     // optional pot hex color (#rrggbb; #RGB auto-expands)
  watering_interval_days: number | null;
  adaptive_watering_enabled?: boolean; // opt-in seasonal + room/zone climate interval adjustment (default: false)
  auto_water_detection_enabled?: boolean; // opt-in moisture-jump auto-watering detection (default: false)
  due_soon_hours: number; // default: 24
  moisture_entity_id: string | null;
  moisture_low_threshold: number | null; // percentage e.g. 25
  watering_history: WateringEvent[]; // chronological; capped at latest 10 events
  photos: PlantPhoto[];   // chronological; latest 5 unpinned rolling + up to 12 pinned milestones; last element = latest status photo
  care_info: PlantCareInfo | null;
  sunlight_estimate?: PlantSunlightEstimate | null; // per-season daily direct sunlight in minutes (resets on move)
  snoozed_until?: string | null; // optional ISO 8601 UTC timestamp until which due/low-moisture alerts are snoozed
  fertilize_interval_days?: number | null; // optional fertilizing interval in days (1..365)
  fertilize_winter_pause?: boolean; // pause fertilizing during meteorological winter (default: true)
  rotate_interval_days?: number | null; // optional rotation interval in days (1..365)
  care_history?: CareEvent[]; // chronological non-watering care log; capped at latest 20 events
  pest_quarantine?: PestQuarantine | null; // optional Pest/Quarantine flag & note
  created_at: string;     // ISO 8601 UTC
  updated_at: string;     // ISO 8601 UTC
}

export interface PlantSunlightEstimate {
  spring_min: number;            // 0..1440 direct sun (Mar 20)
  summer_min: number;            // 0..1440 direct sun (Jun 21)
  autumn_min: number;            // 0..1440 direct sun (Sep 22)
  winter_min: number;            // 0..1440 direct sun (Dec 21)
  spring_indirect_min?: number;  // 0..1440 bright indirect daylight
  summer_indirect_min?: number;
  autumn_indirect_min?: number;
  winter_indirect_min?: number;
  light_level?: "full_sun" | "bright_indirect" | "medium_indirect" | "low_light";
  computed_at: string;           // ISO 8601 UTC
}

export interface WateringEvent {
  id: string;
  timestamp: string;      // ISO 8601 UTC
  note?: string;
  source?: "manual" | "auto" | "nfc"; // defaults to "manual" for legacy/manual events
}

export interface PlantPhoto {
  id: string;
  timestamp: string;      // ISO 8601 UTC
  filename: string;       // "<photo_id>.webp"
  thumb_filename: string; // "<photo_id>_thumb.webp"
  ai_health_note?: string;
  is_milestone?: boolean;   // default: false; exempt from the 5-photo rolling cap (separate cap: 12)
  milestone_label?: string; // optional trimmed label (max 60 chars); omitted when empty or unpinned
}

export interface PlantCareInfo {
  summary: string;
  light_needs?: string;
  light_level?: "full_sun" | "bright_indirect" | "medium_indirect" | "low_light";
  temp_min_c?: number;     // -10..45 °C
  temp_max_c?: number;     // -10..50 °C (>= temp_min_c)
  humidity_min_pct?: number; // 0..100 %
  humidity_max_pct?: number; // 0..100 % (>= humidity_min_pct)
  watering_notes?: string;
  soil_needs?: string;
  suggested_watering_interval_days?: number;
  language: "en" | "de";
  updated_at: string;
  source: "ai" | "manual";
}

export type PlaceableKind = "furniture" | "decoration" | "ha_entity";

export interface PlaceableItem {
  id: string;
  kind: PlaceableKind;
  floor_id: string;
  room_id: string | null;
  catalog_id?: string;
  x: number;
  y: number;
  z: number;
  rotation_rad: number;
  width_m: number;
  depth_m: number;
  height_m: number;
  color?: string; // optional hex color (#rrggbb; #RGB auto-expands)
  can_place_flowers: boolean;
  can_wall_mount: boolean;
  label?: string;
  metadata: Record<string, unknown>;
}
```

### Computed Runtime Status Payload (Not Persisted)

```typescript
export type FlowerStatusState = "ok" | "due_soon" | "overdue" | "unknown";

export type CareTaskStatusState =
  | "ok"
  | "due_soon"
  | "overdue"
  | "paused_winter"
  | "unconfigured";

export interface ComputedCareTaskStatus {
  state: CareTaskStatusState;
  last_at: string | null;
  next_at: string | null;
  hours_until: number | null;
}

export interface ComputedFlowerStatus {
  state: FlowerStatusState;
  reason: "schedule" | "low_moisture" | "snoozed" | "unconfigured";
  last_watered_at: string | null;
  next_water_at: string | null;
  hours_until_water: number | null;
  moisture_value: number | null;
  is_snoozed: boolean;
  snoozed_until: string | null;
  effective_interval_days?: number | null;
  adaptive_season?: "spring" | "summer" | "autumn" | "winter" | null;
  adaptive_climate_applied?: boolean;
  fertilize_status?: ComputedCareTaskStatus;
  rotate_status?: ComputedCareTaskStatus;
  is_quarantined?: boolean;
  quarantine_note?: string | null;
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

export type ComputedZoneStatus = ComputedRoomStatus;
```

---

## 3. Backend API & Home Assistant Entity Contracts

### 3.1 WebSocket Commands (`websocket_api.py`)

| Command Type | Payload | Response |
| --- | --- | --- |
| `flower_management/get_state` | `{}` | `{ data: FlowerManagementData, flower_statuses, room_statuses, zone_statuses, room_climate, zone_climate, opening_states, ai_available: boolean, panel_theme, last_scanned_tag, location: { latitude, longitude, time_zone, configured } }` |
| `flower_management/subscribe` | `{}` | Subscribes client to live state-change push events (watering, moisture/climate changes, edits from other tabs) |
| `flower_management/save_floorplan` | `{ floor_id, vertices, walls, rooms, zones?, north_angle_deg? }` | Saves floor geometry (preserving existing `zones` / `north_angle_deg` when omitted), recomputes `flower.room_id` & `flower.zone_id`, syncs room/zone HA entities, returns updated state |
| `flower_management/floor/upsert` | `{ floor_id?, name, order?, wall_height_m?, wall_thickness_m?, north_angle_deg? }` | Creates/updates floor |
| `flower_management/floor/delete` | `{ floor_id }` | Deletes floor (refuses if last remaining floor) |
| `flower_management/flower/upsert` | `{ flower_id?, floor_id, name, species?, x, y, z?, diameter_m, height_m?, plant_archetype?, pot_style?, pot_color?, watering_interval_days?, adaptive_watering_enabled?, auto_water_detection_enabled?, due_soon_hours?, moisture_entity_id?, moisture_low_threshold?, care_info?, nfc_tag_id?, fertilize_interval_days?, fertilize_winter_pause?, rotate_interval_days?, pest_quarantine? }` | Creates/updates flower, computes `room_id`, enforces unique `nfc_tag_id` (max 128 chars), validates optional appearance & care lifecycle fields, dynamically registers/updates HA entities |
| `flower_management/flower/delete` | `{ flower_id }` | Deletes flower, its photos, and removes HA entities |
| `flower_management/placeable/upsert` | `{ placeable_id?, kind?, floor_id, catalog_id?, x, y, z?, rotation_rad?, width_m?, depth_m?, height_m?, color?, can_place_flowers?, can_wall_mount?, label?, metadata? }` | Creates/updates a placeable item (furniture/decoration/HA entity), auto-assigns `room_id`, broadcasts updated state |
| `flower_management/placeable/delete` | `{ placeable_id }` | Deletes a placeable item and broadcasts updated state |
| `flower_management/flower/water` | `{ flower_id, timestamp?, note? }` | Appends `WateringEvent`, clears `snoozed_until`, updates status & HA entities |
| `flower_management/flower/unwater` | `{ flower_id, event_id }` | Removes a watering event (undo accidental click) |
| `flower_management/flower/log_care` | `{ flower_id, care_type, timestamp?, note? }` | Appends a non-watering `CareEvent` (`fertilize` \| `rotate` \| `repot` \| `prune` \| `pest_treatment`, capped at 20), updates status & HA entities |
| `flower_management/flower/delete_care_event` | `{ flower_id, event_id }` | Removes a non-watering `CareEvent` by ID |
| `flower_management/flower/snooze` | `{ flower_id, days?: 1..30, clear?: boolean }` | Sets `snoozed_until = now + days` or clears it; broadcasts updated state |
| `flower_management/flower/water_batch` | `{ flower_ids: string[], timestamp?, note? }` | Atomically waters multiple flowers (clearing `snoozed_until`) in a single persist/notify cycle; returns `{ watered: [{ flower_id, event_id }], ...state }` |
| `flower_management/flower/unwater_batch` | `{ events: [{ flower_id, event_id }] }` | Atomically removes multiple watering events in a single persist/notify cycle (batch Undo) |
| `flower_management/photo/update` | `{ photo_id, is_milestone?: boolean, milestone_label?: string \| null }` | Updates a photo's milestone pin flag (enforcing max 12 milestones per flower) and optional label (trimmed, max 60 chars; cleared when empty or unpinned); returns `{ photo, ...state }` |
| `flower_management/update_blueprint` | `{ floor_id, meters_per_px?, offset_x_m?, offset_y_m?, rotation_deg?, opacity?, visible?, locked?, calibrated? }` | Updates persisted 2D blueprint overlay transform/display settings with bounded validation; broadcasts via `SIGNAL_STATE_UPDATED` and returns `{ blueprint, ...state }` |
| `flower_management/flower/ask_ai` | `{ flower_id, language?: "en" \| "de", apply_care_info?: boolean, hint_name?: string \| null, hint_species?: string \| null }` | Invokes `ai_service.py` with name, room, watering history, optional temporary prompt hints, and latest photo; returns structured `AiPlantResult` (including `analyzed_photo_id` when a photo was read, and optional `suggested_archetype`, auto-applied only when `flower.plant_archetype` is unset and `apply_care_info=true`) |
| `flower_management/flower/apply_ai_result` | `{ flower_id, care_info, ai_health_note?, analyzed_photo_id?, name?, species?, watering_interval_days?, plant_archetype? }` | Atomically persists approved `care_info`, attaches `ai_health_note` strictly to `analyzed_photo_id` (safe no-op if deleted), and applies explicitly included plant fields; returns `{ flower, ...state }` |
| `flower_management/export_backup` | `{ backup_kind?: "full" \| "floorplan" \| "inventory", floor_id? }` | Returns `{ backup: BackupEnvelope }` (`format: "ha_flower_management_backup"`, `schema_version: 1`, `app_version`, `exported_at`, `payload`) |
| `flower_management/import_backup` | `{ backup, mode?: "merge" \| "replace", conflict_strategy?: "keep" \| "overwrite", dry_run?: boolean }` | Validates backup (max 2 MB, strict IDs/enums/finite numbers/hex colors), strips missing disk photo/blueprint refs with warnings, reports counts/conflicts/errors; commits atomically & broadcasts state when `dry_run: false` |

### 3.2 Authenticated HTTP Photo & Blueprint Endpoints (`http_api.py`)

All endpoints set `requires_auth = True`.

- `POST /api/flower_management/flowers/{flower_id}/photos`
  - Accepts `multipart/form-data` field `file` (JPEG/PNG/WebP/HEIC, max `15 MB`).
  - Uses `Pillow` (`ImageOps.exif_transpose`), strips EXIF, saves:
    - `<ha_config>/flower_management/photos/<flower_id>/<photo_id>.webp` (max `1280 px` longest side, quality `84`)
    - `<ha_config>/flower_management/photos/<flower_id>/<photo_id>_thumb.webp` (max `320 px` longest side, quality `78`)
  - Appends `PlantPhoto` to `flower.photos` (retaining latest 5 unpinned photos per flower while exempting pinned milestones up to 12 per flower, deleting evicted files on disk), updates `image.<flower>_latest`, broadcasts WS update, returns created `PlantPhoto`.
- `GET /api/flower_management/photos/{photo_id}` (`?size=full|thumb`)
  - Validates `photo_id` exists in store (prevents path traversal), returns `image/webp` with `Cache-Control: private, max-age=31536000, immutable`.
- `DELETE /api/flower_management/photos/{photo_id}`
  - Removes files on disk + metadata entry, updates `image.<flower>_latest`.
- `POST /api/flower_management/floors/{floor_id}/blueprint`
  - Accepts `multipart/form-data` field `file` (JPEG/PNG/WebP/HEIC, max `15 MB`).
  - Reuses Pillow hardening (`Image.MAX_IMAGE_PIXELS`, EXIF auto-orient & strip) and encodes a high-resolution WebP (max `2560 px` longest side, quality `88`) under `<ha_config>/flower_management/blueprints/<floor_id>/<blueprint_id>.webp`.
  - Replaces any existing blueprint on that floor (cleaning up the previous file after persistence), broadcasts WS update, and returns the created `FloorBlueprint` (`201`).
- `GET /api/flower_management/blueprints/{blueprint_id}`
  - Validates `blueprint_id` exists in store (prevents path traversal), returns `image/webp` with `Cache-Control: private, max-age=31536000, immutable`.
- `DELETE /api/flower_management/floors/{floor_id}/blueprint`
  - Removes the floor's stored blueprint file on disk and clears `floor.blueprint`, broadcasting WS update. Deleting a floor also removes its stored blueprint directory.

### 3.3 AI Adapter Contract (`ai_service.py`)

Structured JSON output requested from both `ai_task.generate_data` and direct API fallbacks:

```json
{
  "identified_species": "Monstera deliciosa",
  "suggested_name": "Monstera",
  "care_summary": "Bright indirect light; allow top 2-3 cm of soil to dry between waterings.",
  "light_needs": "Bright indirect light",
  "light_level": "bright_indirect",
  "temp_min_c": 18,
  "temp_max_c": 29,
  "humidity_min_pct": 50,
  "humidity_max_pct": 80,
  "watering_notes": "Water thoroughly every 7-10 days; reduce in winter.",
  "soil_needs": "Well-draining aroid mix",
  "suggested_watering_interval_days": 7,
  "suggested_archetype": "broadleaf",
  "photo_health_assessment": "Foliage appears vibrant with no visible yellowing or pests."
}
```

> Note: `analyzed_photo_id` is **not** requested from the AI provider; `coordinator_plants_ai.py` appends it server-side to the returned `AiPlantResult` strictly when a photo file was resolved and read for analysis.

Execution order:
1. If user configured a direct provider override in Options Flow (Gemini API key or OpenAI-compatible base URL + API key + model), use it.
2. Otherwise call HA native `ai_task.generate_data` (attaching latest photo file path/bytes when available) using the user's configured `ai_task` entity (or default HA AI task entity).
3. If neither is available, return a clear, localized error guiding the user to configure either a Home Assistant AI integration or an API key in the integration's Options.

### 3.4 Native Home Assistant Entities & Services

- Hub-Level Summary, To-Do & Calendar Entities (attached to the integration hub device):
  - `sensor.flower_management_overdue_count`: numeric `MEASUREMENT` sensor reporting total overdue plants (`flower_ids`, `flower_names`).
  - `sensor.flower_management_due_soon_count`: numeric `MEASUREMENT` sensor reporting total due-soon plants (`flower_ids`, `flower_names`).
  - `sensor.flower_management_total_plants`: numeric `MEASUREMENT` sensor reporting total tracked plants (`overdue_count`, `due_soon_count`, `ok_count`, `unknown_count`, `snoozed_count`, `flower_ids`).
  - `todo.flower_management_care`: native HA `TodoListEntity` (`UPDATE_TODO_ITEM`) exposing all currently `overdue` and `due_soon` watering tasks plus due/overdue Fertilize (when not winter-paused) and Rotate tasks as `NEEDS_ACTION` items; marking an item `COMPLETED` logs the corresponding watering or care event.
  - `calendar.flower_management`: native HA `CalendarEntity` projecting all-day watering, fertilizing (skipping winter months when `fertilize_winter_pause` is enabled), and rotation events across `[start_date, end_date]` (clamping overdue tasks to today for their first occurrence).
- Per Flower (grouped under a HA Device or integration hub):
  - `sensor.<flower_slug>_status`: state `ok | due_soon | overdue | unknown`, attributes: `flower_id`, `room_id`, `room_name`, `zone_id`, `zone_name`, `floor_id`, `species`, `last_watered_at`, `next_water_at`, `hours_until_water`, `watering_interval_days`, `moisture_entity_id`, `moisture_value`, `is_snoozed`, `snoozed_until`, `nfc_tag_id`, `ai_health_note`, `fertilize_status`, `next_fertilize_at`, `rotate_status`, `next_rotate_at`, `is_quarantined`, `quarantine_note`.
  - `button.<flower_slug>_water`: pressing logs a watering event immediately.
  - `image.<flower_slug>_latest`: serves the latest uploaded status photo (`content_type = "image/webp"`).
- Per Room:
  - `sensor.<room_slug>_flower_status`: state `overdue | due_soon | ok | empty` (worst severity among flowers in that room), attributes: `room_id`, `room_name`, `floor_id`, `total_flowers`, `overdue_count`, `due_soon_count`, `ok_count`, `unknown_count`, `flower_ids`.
- Per Zone:
  - `sensor.<zone_slug>_flower_status`: state `overdue | due_soon | ok | empty` (worst severity among flowers in that zone), attributes: `zone_id`, `zone_name`, `floor_id`, `total_flowers`, `overdue_count`, `due_soon_count`, `ok_count`, `unknown_count`, `flower_ids`.
- Services:
  - `flower_management.water_flower` (`flower_id`, optional `note`)
  - `flower_management.log_care` (`flower_id`, `care_type`, optional `note`)
  - `flower_management.ask_ai` (`flower_id`, optional `language`)
- Events:
  - Listens to Home Assistant `tag_scanned` events (updating in-memory `last_scanned_tag` in state payload for UI capture).
  - Fires `flower_management_tag_scanned` with `{ flower_id, flower_name, tag_id, panel_url, auto_watered }` when a scanned tag matches a flower's `nfc_tag_id` (auto-watering with note `"NFC tag scan"` when Options Flow `nfc_auto_water` is enabled).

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

### 4.2 Dynamic 3D Camera-Facing Wall Cutaway (`frontend/src/geometry/wallCutaway.ts` & `SceneController.ts`)

- World constants:
  - `WALL_HEIGHT_M = 2.5`
  - `WALL_THICKNESS_M = 0.15`
  - `DEFAULT_HEIGHT_RATIO = 0.80` (`2.00 m`)
  - `CUTAWAY_HEIGHT_RATIO = 0.30` (`0.75 m`)
  - `FRONT_DOT_THRESHOLD = 0.15`
  - `CUTAWAY_DAMPING_RATE = 14`, `CUTAWAY_SNAP_EPSILON = 0.002`
- Mobile-first rendering budget (~5-year-old tablets & ~3-year-old smartphones):
  - Coarse-pointer touch devices: `antialias: false`, `renderer.setPixelRatio(Math.min(dpr, 1.0))`; desktop: `antialias: true`, `renderer.setPixelRatio(Math.min(dpr, 1.5))`; `powerPreference: "high-performance"`, `renderer.shadowMap.enabled = false` (fake radial contact-shadow discs under pots), `MeshLambertMaterial` + shared geometries/materials, and an **on-demand RAF loop** that sleeps completely when idle.
  - Elevated flowers (`z > 0`) render pot + status ring at `y = z`. When resting flush on a `can_place_flowers` furniture item (`z == furniture.z + furniture.height_m`), the contact shadow sits directly on the furniture surface and the floor guide line is hidden; free-floating/hanging flowers retain the guide line down to `y = 0`.
  - Room/zone labels and overdue/due-soon water-droplet badges are rendered once by React and positioned via imperative DOM `transform` updates in `SceneController` only when the camera moves (zero per-frame React re-renders, no `backdrop-filter` over the WebGL canvas), alongside padded invisible plant hit cylinders (`min 0.35 m` radius).
  - Compact 3D HUD provides **Reset Camera** and **Walls: Auto / All Low**.
- Each wall mesh uses `BoxGeometry(length, WALL_HEIGHT_M, thickness)` translated by `(0, WALL_HEIGHT_M / 2, 0)` so scaling `mesh.scale.y` keeps the wall planted on `y = 0`.
- Static wall midpoints, outward normals, and vertex topology are precomputed once per floorplan in `buildFloorCutawayCache(floor)`:
  - Exterior walls (1 adjacent room) cut to `0.30` iff $\vec{n}_{\text{out}} \cdot \vec{v}_{\text{cam}} > 0.15$ (back exterior walls stay `0.80`).
  - Shared interior walls (2+ rooms) and freestanding walls (0 rooms) cut to `0.30` iff either face satisfies $\vec{n} \cdot \vec{v}_{\text{cam}} > 0.15$ (staying `0.80` when edge-on).
  - Targets recompute with zero heap allocations only when `wallMode` or camera XZ changes; wall & corner-pillar `scale.y` smoothly damp at rate `14` (or snap immediately when `prefers-reduced-motion: reduce` is enabled).
