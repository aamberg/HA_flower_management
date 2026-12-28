<p align="center">
  <img src="custom_components/flower_management/brand/icon@2x.png" alt="Flower Management icon" width="128" height="128" />
</p>

<h1 align="center">Flower Management for Home Assistant</h1>

<p align="center">
  <a href="https://github.com/aamberg/HA_flower_management/actions/workflows/ci.yml"><img src="https://github.com/aamberg/HA_flower_management/actions/workflows/ci.yml/badge.svg" alt="CI & Security Audit" /></a>
  <a href="https://github.com/aamberg/HA_flower_management/releases/latest"><img src="https://img.shields.io/github/v/release/aamberg/HA_flower_management" alt="Latest Release" /></a>
  <a href="https://github.com/hacs/integration"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS Custom" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/aamberg/HA_flower_management" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="https://my.home-assistant.io/redirect/hacs_repository/?owner=aamberg&repository=HA_flower_management&category=integration">
    <img src="https://my.home-assistant.io/badges/hacs_repository.svg" alt="Open your Home Assistant instance and open a repository inside the Home Assistant Community Store." />
  </a>
</p>

A **HACS-compatible Home Assistant Custom Integration** with a dedicated **Sidebar Panel** to map your home in real-world meters, place houseplants across rooms and floors, track watering schedules and optional soil moisture sensors, keep a private chronological status-photo timeline, and ask AI (`AskAI`) for plant identification and tailored care guides.

---

## Screenshots

| 3D Architectural View | 2D Floorplan Editor |
| :---: | :---: |
| ![3D Architectural View](docs/assets/view-3d.png) | ![2D Floorplan Editor](docs/assets/view-2d-editor.png) |

---

## Key Features

- **2D Floorplan Editor (Real-World Meters)**
  - Draw connected walls (with vertex snapping, T-junction splitting, and live exact meter entry) or drop rectangular rooms with exact `W × D` dimensions.
  - Add architectural **wall openings** (windows, doors, single/double terrace entries), draw custom **zones** (rectangle or polygon, inside rooms or open areas), and customize **wall, room, and zone colors**.
  - Link optional **temperature & humidity sensors** to rooms and zones with live readouts.
  - Browse and place items from an extensible **Furniture Catalog** (10 starter items) with drag-to-move, rotation, custom colors, dimensions, wall-mountable `z` elevation with magnetic wall snapping, and automatic flower-on-top `z` snapping.
  - Automatic closed-loop room detection with stable room IDs across edits and multi-floor support.
  - Place, drag, resize (`diameter_m`), and elevate (`z` height for tables, windowsills, shelves, and furniture) circular flower footprints, automatically assigned to their enclosing room and zone.
- **Interactive 3D Architectural View (Three.js)**
  - Full orbit/pan/zoom over `2.5 m` walls (`0.15 m` thick) with true hollow wall cutouts, frames, glass, custom colors (adapted for Dark Mode), and mobile-first rendering (idle-sleeping render loop, capped DPR, zero cast shadow-map overhead).
  - Smooth dynamic **wall cutaway (`80% → 30%`)** on all camera-facing walls automatically as you orbit, plus a **Walls: Auto / All Low** toggle and **Reset View** button.
  - Procedural 3D **furniture** and **potted plants** scaled to each flower's footprint and `z` elevation, grounded surface contact shadows for plants on furniture, room/zone labels with live **temperature & humidity chips**, and clickable floating water-droplet badges for overdue and due-soon plants.
- **Watering, Soil Moisture & Status Photo Timeline**
  - Unified quick-action menu and rich details drawer shared across views.
  - Schedule-based watering alerts (`ok`, `due_soon`, `overdue`, `unknown`) with full watering history and undo, plus optional Home Assistant soil moisture sensor linking.
  - Chronological status-update photo timeline processed server-side with `Pillow` (EXIF auto-orientation & metadata stripping, compact WebP full + thumbnail) and served exclusively over authenticated Home Assistant endpoints (`requires_auth = True`).
- **AskAI Plant Care & Health Analysis**
  - Uses Home Assistant's native `ai_task.generate_data` service (with structured output and latest status photo attachment) out of the box—no duplicate API keys needed if you already have an HA AI integration.
  - Optional direct Gemini or OpenAI-compatible (including local Ollama) fallback configurable in the integration's Options Flow.
- **Native Home Assistant Integration**
  - Automatically syncs per-flower `sensor`, `button`, and `image` entities plus per-room summary `sensor` entities.
  - Automatic Home Assistant Light & Dark theme support and **English (`en`)** + **German (`de`)** localization.

---

## Installation

### Option 1: HACS (Recommended)

1. Open **HACS** in Home Assistant.
2. Open the three-dot menu (`⋮`) in the top-right corner and select **Custom repositories**.
3. Add `https://github.com/aamberg/HA_flower_management` with category **Integration**, then click **Add**.
4. Search for **Flower Management**, click **Download**, and restart Home Assistant.

### Option 2: Manual Installation

1. Copy `custom_components/flower_management/` into your Home Assistant `<config>/custom_components/flower_management/` directory.
2. Restart Home Assistant.

---

## Configuration

1. In Home Assistant, go to **Settings → Devices & Services → Add Integration**.
2. Search for **Flower Management** and complete the setup.
3. A **Flower Management** panel appears in your Home Assistant sidebar automatically (with zero frontend configuration required).
4. *(Optional)* Open **Configure** on the Flower Management integration card to set up a direct **Gemini** or **OpenAI-compatible** API fallback for `AskAI` if you do not have a Home Assistant `ai_task` entity configured.

---

## Home Assistant Entities & Services

### Entities

| Entity | Description |
| --- | --- |
| `sensor.<flower>_status` | Plant watering state (`ok`, `due_soon`, `overdue`, `unknown`) with attributes for room, floor, species, watering timestamps, moisture sensor value, and AI health note. |
| `button.<flower>_water` | Logs a watering event immediately when pressed (great for dashboards, NFC tags, and automations). |
| `image.<flower>_latest` | Serves the latest uploaded status photo (`image/webp`). |
| `sensor.<room>_flower_status` | Worst watering severity across all plants in the room (`overdue`, `due_soon`, `ok`, `empty`) with per-status counts. |
| `sensor.<zone>_flower_status` | Worst watering severity across all plants in the zone (`overdue`, `due_soon`, `ok`, `empty`) with per-status counts. |

### Services

- `flower_management.water_flower`: Log a watering event (`flower_id`, optional `note`).
- `flower_management.ask_ai`: Trigger AI plant identification, photo health assessment, and care guide generation (`flower_id`, optional `language`).

---

## Development

The frontend includes a standalone **Dev/Mock Mode** (`MockApiClient` backed by `localStorage`) so you can test the 2D Editor, 3D View, watering, photo uploads, and `AskAI` in a browser without running a live Home Assistant instance.

### Prerequisites

- Python `3.12+` with [`uv`](https://docs.astral.sh/uv/)
- Node.js `20+` with [`pnpm`](https://pnpm.io/)

### Backend Tests & Linting

```bash
uv run pytest tests/ -v
uv run ruff check custom_components tests
```

### Frontend Dev Server, Tests & HACS Bundle Build

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm run dev          # Standalone dev mode at http://127.0.0.1:5173/
pnpm run typecheck    # Strict TypeScript check
pnpm test             # Vitest unit test suite
pnpm run build        # Emits ../custom_components/flower_management/frontend/flower-management-panel.js
```

### Security & Bundle Hygiene Check

```bash
python3 scripts/security_check.py
```

### Local Home Assistant Testing (Docker)

To test backend Python and frontend bundle changes live inside a real local Home Assistant instance (reachable from your browser and smartphone on the same Wi-Fi) without cutting a release, see [docs/LOCAL_HA_TESTING.md](docs/LOCAL_HA_TESTING.md):

```powershell
.\scripts\ha-dev.ps1 up      # Start local HA at http://localhost:8123
.\scripts\ha-dev.ps1 watch   # Live-rebuild frontend bundle on save
.\scripts\ha-dev.ps1 restart # Reload Python backend changes
```

---

## License

MIT
