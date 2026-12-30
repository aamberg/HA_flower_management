# Home Assistant Flower Management — UI/UX Design Specification

> **Purpose**: Authoritative UI/UX design guide governing **v0.5.0 (UI/UX Overhaul)**, **v0.6.0 (Effortless Daily Care)**, **v0.7.0 (Spatial Plant Intelligence)**, and **v0.8.5 (Flower AI Popover & Mass AI Action)**—and all subsequent frontend work. Read alongside [AGENTS.md](../AGENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md) before modifying frontend views, layout chrome, or plant drawers.

---

## 1. Core UX Principle: Progressive Disclosure ("Living" vs. "Building")

HA Flower Management serves both **Day-1 beginners** (3–5 plants, first floorplan) and **Home Assistant enthusiasts** (30–80+ plants, soil moisture sensors, NFC tags, climate sensors). Every screen has **one primary job**, and technical/infrequent controls stay one click away:

- **Living with Plants (`3D Home` & `Care`)**: Clean, calm, visual, and action-first. No CAD tools, sensor entity IDs, or meter coordinates in the default path.
- **Building the Home (`Edit`)**: Dedicated floorplan editor with Figma-style floating chrome and an auto-hiding Inspector.
- **Power-User Configuration (`Setup` tab inside Plant Details)**: Watering schedules, adaptive multipliers, moisture sensors, NFC tags, and physical dimensions live cleanly behind a single tab.

---

## 2. Navigation, TopBar & Landing Rules

### Desktop (`>= 768px`)
- **Single-row TopBar** (never wraps onto two lines):
  - **Left**: Brand icon + `Flower Management` + segmented 3-tab switcher: **`3D Home`** | **`Care (N)`** *(live badge when tasks are due)* | **`Edit`**.
  - **Center-Right**: Compact **Floor Switcher** dropdown pill (`Ground Floor ▾` in `3D Home` / `Edit`; defaults to `All Floors ▾` in `Care`). Clicking opens a clean popover containing the floor list, inline Rename, Delete, and `+ Add Floor`—eliminating permanent rename/delete/add buttons from the TopBar.
  - **Far Right**: Actionable **`Start Watering Run (N)`** pill (shown when at least one plant is due/overdue; jumps directly into 3D `Watering Run` lens). Dev-mode theme/language toggles stay compact in dev builds only.

### Mobile (`< 768px`)
- **Ultra-slim TopBar**: HA sidebar hamburger (`☰`) on the left, compact Floor dropdown (`Ground Floor ▾` / `All Floors ▾`) in the center, and compact Watering Run droplet badge on the right.
- **Fixed Bottom Tab Bar**: Thumb-friendly 3-tab bar (`3D Home` | `Care (N)` | `Edit`) pinned to the bottom edge (respecting `env(safe-area-inset-bottom)`).

### Default Landing & Empty State
- **Returning users** (at least 1 room or wall exists): Land on **`3D Home`**.
- **Brand-new users** (empty floorplan): Land directly in **`Edit`** with a friendly **3-step starter card** (*1. Draw a room → 2. Add windows → 3. Place your first plant*) instead of an empty 3D canvas.

---

## 3. View 1 — `3D Home` & Floating Lens Switcher

![3D Home with Spot Finder Heatmap and Bottom Lens Switcher](assets/design/3d-spot-finder.jpg)

### Layout & Controls
- **Top-Right Utility Pill**: `Walls: Auto` / `All Low` + `Reset` view.
- **Bottom-Center Floating Lens Switcher**:
  - **`Overview`** *(v0.5.0 / v0.8.0)*: Calm default 3D apartment with room/zone climate chips, clickable water-droplet alerts, and — for quarantined plants — a distinct violet **quarantine ring** around the pot base paired with a clickable floating **Quarantine badge** (bug icon; opens the Plant Details Drawer). Fertilize/Rotate reminders stay out of 3D floating badges so `3D Home` remains calm.
  - **`Sun`** *(v0.5.0)*: Opens the live Date/Time scrubber + desktop Realistic Lighting toggle.
  - **`Watering Run`** *(v0.6.0)*: Dims healthy plants, highlights only due/overdue plants, and displays a compact progress pill (*"3 of 7 watered"*).
  - **`Spot Finder`** *(v0.7.0)*: Opens a compact floating card to pick an existing plant or species and renders a translucent suitability heatmap (emerald = best match, amber = harsh sun / too dark / dry) with ranked floating pins (`Best Spot · 95%`).
- **Single Active Overlay Rule**: At most **one** lens overlay panel is open at a time (Sun scrubber, Watering Run progress bar, or Spot Finder card), preventing overlapping chrome on desktop and mobile.

### Plant Click Behavior in `3D Home`
- In **`Overview`**: Clicking a plant opens the **Plant Details Drawer** directly (no intermediate floating quick-menu popover).
- In **`Watering Run`**: Clicking a due plant **logs watering immediately in 1 tap** and shows a brief Undo toast.

---

## 4. View 2 — `Care` View (Daily Plant Rounds)

![New Care View with Room/Zone Queue, Still Moist Snooze, and Placement Health](assets/design/care-view.jpg)

### Grouping & Scope Rules
- **Default Scope**: **`All Floors`** (filterable to a single floor via the TopBar dropdown) so thirsty plants on other floors are never missed.
- **Mutually Exclusive Grouping (Zone → Room → Unassigned)**:
  1. If `flower.zone_id` is set → grouped **only** under that **Zone** (with a subtle dashed-zone icon and muted parent room subtitle when nested inside a room, e.g. `Window Nook · Living Room`, or standalone for outdoor zones like `Balcony`).
  2. Else if `flower.room_id` is set → grouped under that **Room** (containing only plants *not* inside a zone).
  3. Else → grouped under **`Unassigned`**.
  - *Invariant*: Every plant appears **exactly once** so batch counts (`Water All Due (N)`) are always accurate.

### Layout & Release Progression
- **Main Column (`Today's Care`)**:
  - Single Pill-Selector dropdown *(v0.8.5, replacing the earlier horizontal filter chip row — see Section 9)*: `All Due (N)` · `Overdue (N)` · `Due Soon (N)` · `Healthy` *(v0.5.0)* + `Snoozed (N)` *(v0.6.0)* + `Quarantine (N)` *(v0.8.0, when > 0)* + `Unconfigured (N)` *(when > 0)* + divider + `Mass AI Action (N)`. `All Due (N)` and the TopBar/Mobile `Care (N)` badge count each unique plant once when watering (not snoozed), fertilize, or rotate is due/overdue.
  - Group cards with per-group **`Water All Due (N)`** batch button *(v0.6.0)*, strictly scoped to watering-due plants.
  - Plant rows show thumbnail, name, zone/room, status pill, inline lifecycle pills (`Quarantine`, `Fertilize due`, `Rotate due` *(v0.8.0)*), schedule/sensor hint, and 1-tap **`Water`** *(v0.5.0)*, **`Still Moist +2d`** *(v0.6.0)*, and inline **`Fertilize`** / **`Rotate`** buttons with Undo toast *(v0.8.0)*. Clicking a row opens the Plant Details Drawer.
  - Collapsed **`Auto-Watered Today`** summary bar *(v0.7.0)* when moisture sensors auto-log watering.
  - When nothing is due: calm **"All caught up"** empty state alongside the 7-Day Forecast.
- **Right Column (Desktop) / Stacked Below (Mobile)**:
  - **`Placement Health`** card *(v0.7.0)*: Surfaces mismatched plants (e.g. too dry / harsh sun) with a direct **`Find Better Spot in 3D →`** button that jumps straight into the 3D `Spot Finder` lens for that plant.
  - **`7-Day Forecast`** card *(v0.5.0 / v0.6.0)*: Compact Mon–Sun watering load strip.

---

## 5. View 3 — `Edit` (2D Floorplan Editor)

![Redesigned 2D Editor with Floating Left Rail and Tabbed Plant Details Drawer](assets/design/editor-and-drawer.jpg)

### Floating Chrome (No Full-Width Top Toolbar)
- **Left Floating Vertical Tool Rail** *(Desktop)* / **Compact Scrollable Bottom Strip** *(Mobile)*, organized into 3 visual groups:
  1. **Select** (`Pointer`)
  2. **Build** (`Room`, `Wall`, `Opening`, `Zone`)
  3. **Place** (`Furniture`, `Plant`)
- **Contextual Sub-Pills**: Tool-specific options appear only when that tool is active:
  - `Room` → `Draw` + **`Add Exact Room (W × D)`** inline popover.
  - `Opening` → `Window` / `Door` / `Terrace Single` / `Terrace Double`.
  - `Zone` → `Rectangle` / `Polygon`.
  - `Furniture` → Compact catalog picker.
- **Bottom-Left Floating Canvas Pill**: `Undo` · `Redo` · `Grid Snap` · `- 100% +` zoom + Fit.
- **Top-Right Canvas Corner**: Floating **Compass / North Angle** widget.
- **Auto-Hiding Right Inspector**: Hidden by default when nothing is selected so the floorplan canvas stays wide and welcoming. Opens automatically when selecting any wall, opening, room, zone, furniture item, or plant (with `×` / empty-canvas click to dismiss). Selecting a plant shows position/size/delete controls plus an **"Open Plant Details"** button.

---

## 6. Plant Details Drawer (Desktop Slide-Over & Mobile Sheet)

### Responsive Container
- **Desktop (`>= 768px`)**: Right-side slide-over drawer (`~32%` width, min `360px`, max `460px`).
- **Mobile (`< 768px`)**: **92%-height slide-up sheet** with rounded top corners, dimmed backdrop, and crisp `×` + backdrop-tap to close (avoiding multi-stage gesture conflicts with WebGL orbit and HA Companion App navigation).

### Internal Structure (Sticky Header + 3 Tabs)
1. **Sticky Hero Header** *(always visible above tab scroll)*:
   - Rounded hero photo (tap to expand lightbox or upload new photo), Plant Name + Species, `Zone · Room` subtitle, and Status Pill.
   - Primary Action Row: **`Water Now`** (solid Botanical Emerald) · **`Still Moist ▾`** (+1d / +2d / +3d, *v0.6.0*) · **`AskAI`**.
   - *(v0.7.0, when applicable)* Slim amber **Placement Warning** strip linking to 3D `Spot Finder`.
2. **Tab 1 — `Overview`** *(Default)*:
   - **Spot Match & Microclimate Card**: Seasonal sunlight bars (`Spring`, `Summer`, `Autumn`, `Winter`), live room/zone temp & humidity chip, and *(v0.7.0)* Spot Match badge (`Great Spot · 92%`).
   - **Care Guide Card**: Concise AI/manual summary.
   - **Recent Watering**: Compact chronological list with Undo and *(v0.7.0)* `Auto-detected` badges.
3. **Tab 2 — `Photos (N)`**:
   - Rolling status-photo timeline with AI health notes & upload button *(v0.5.0)*.
   - Pinned **Milestone Photos** strip + **Before / After comparison slider** *(v0.6.0)*.
4. **Tab 3 — `Setup`**:
   - Watering interval + `due_soon_hours` *(v0.5.0)* + **Adaptive Seasonal Watering** toggle *(v0.7.0)*.
   - Linked **HA Moisture Sensor** + low threshold *(v0.5.0)* + **Auto-detect watering** toggle *(v0.7.0)*.
   - **NFC Tag** binding *(v0.6.0)*.
   - Physical dimensions (`diameter_m`, `height_m`, `z` elevation) *(v0.5.0)*.

---

## 7. Mobile Reference Layout

![Mobile UI Mockup: 3D Home, Care View, and 92%-Height Plant Details Sheet](assets/design/mobile-layout.jpg)

---

## 8. Theming, Dark Mode & Performance Rules

- **HA-Native Surfaces + Botanical Accent**:
  - Consume Home Assistant CSS custom properties (`--primary-background-color`, `--card-background-color`, `--primary-text-color`, `--secondary-text-color`, `--divider-color`) for all backgrounds, cards, drawers, and text so Light Mode, Dark Mode, and custom HA themes work automatically.
  - Use **Botanical Emerald** (`#2E7D4F` in Light Mode / `#4CAF76` in Dark Mode) as the dedicated brand & plant-action accent (active tab pill, `Water Now`, healthy badges, Spot Finder optimal zones).
  - Semantic alert colors: soft coral-red for `overdue`, warm amber for `due_soon` and placement warnings.
- **WebGL & Compositor Safety**:
  - **Never** apply `backdrop-filter: blur(...)` to floating pills, cards, drawers, or sheets positioned over the live Three.js `<canvas>`. Use opaque or subtle solid elevated surfaces (`--card-background-color`) with crisp 1px borders and soft drop shadows.
- **Typography & Casing**:
  - **Never use ALL CAPS (`text-transform: uppercase`)** for section headings, group headers, or card titles. Use natural sentence case or title case (e.g., `Milestones (1/12)`, `Recent photos (1/5)`, `Care guide`) for a calm, modern, human feel.
- **Localization**:
  - Every new UI label, tab title, lens name, and empty-state string MUST be added to both `frontend/src/i18n/en/<domain>.ts` and `frontend/src/i18n/de/<domain>.ts` (re-exported by `en.ts`/`de.ts`).

---

## 9. Flower AI Popover & Mass AI Action *(v0.8.5)*

### Flower AI Accordion Popover
![Flower AI Accordion Popover Mockup](assets/design/flower-ai-popover.jpg)

- **No Automatic Saving**: Every AI call runs with `apply_care_info: false`. Returned care advice, climate targets, soil needs, and photo health notes are previewed separately inside the expanded accordion item and persisted **only** when the user clicks **`Save`**.
- **Accordion Row States**:
  - **Collapsed**: Rounded thumbnail on the left, plant name (+ muted room/zone subtitle), live status pill (`Queued`, `Analyzing...`, `Finished` / `Ready to review`, or `Failed`), and right-aligned collapse/expand chevron (**disabled** while `Queued` or `Analyzing...`, **enabled** once `Finished` or `Failed`).
  - **Expanded**: Header repeats thumbnail, name, location, status pill, and collapse chevron; body displays each AI field cleanly separated (care summary, 2×2 light/watering/temperature/humidity tiles, soil, photo health note) plus **explicit opt-in checkboxes** for `suggested_name`, `identified_species`, `suggested_watering_interval_days`, and `suggested_archetype` (defaulting unchecked when overwriting an existing custom value; auto-checked when matching a user-supplied `Ask again` hint).
  - **Item Footer**: **`Ask again`** (left, outlined violet AI button), **`Cancel`** (removes item without saving), and **`Save`** (solid Botanical Emerald; hidden on `Failed` items). Closing the last open item via **`Save`** or **`Cancel`** closes the popover and refreshes the Plant Details Drawer when opened from it.
- **Sequential, Non-Interrupting Queue**: Only one flower analyzes at a time. Background completions update status and enable chevrons without auto-expanding or auto-collapsing anything (single-flower mode auto-expands only its own item when it completes). Failed items show an error status and automatically allow the queue to continue.
- **Safe Dismissal**: Backdrop clicks are ignored. Clicking `×` or pressing `Esc` prompts confirmation whenever items are still queued, analyzing, or unsaved.
- *Mockup note*: The concept image header reads `"1 of 3 analyzed"` with 2 finished rows and shows `"Kitchen Basil"` under Living Room; production UI computes counts strictly from live completed items and real room/zone assignments.

### "Ask again" Sub-Popover
![Ask again Sub-Popover Mockup](assets/design/flower-ai-ask-again.jpg)

- Layered over the Flower AI popover with optional **Plant name** and **Guessed species** inputs prefilled from the previous hint or current plant values (never mutating the plant record before `Save`).
- Submits hints strictly as temporary prompt context and re-queues the item **priority-next** (right after any currently in-flight call) without interrupting the active request. Pressing `Esc` closes only the sub-popover.

### Care View Pill-Selector & Mass AI Action
![Care View Mass AI Action Mockup with Right-Aligned Checkboxes](assets/design/care-mass-ai-action.jpg)

- **Single Pill-Selector Dropdown**: Replaces the horizontal filter chip row in `Care` with one compact dropdown pill covering all care filters (`All Due`, `Overdue`, `Due Soon`, `Healthy`, `Snoozed`, `Quarantine`, `Unconfigured`) plus **`Mass AI Action (N)`** where `N` is the total number of plants in the current floor scope.
- **No `Ask AI for All` in `Unconfigured`**: Batch AI analysis lives exclusively under **`Mass AI Action`**.
- **Checkbox-Only Selection Mode**: Hides `Water`, `Still Moist`, `Fertilize`, and `Rotate` buttons. Renders **right-aligned** checkboxes in one vertical column—a Select-All checkbox (checked / indeterminate / unchecked) in each room/zone header and a toggle checkbox on every row (clicking anywhere on a row toggles it; plants without photos remain selectable with a `No photo` indicator).
- **Bottom Action Bar**: Floating sticky bar displaying selection count, **`Clear selection`**, and **`Ask AI for selected (N)`** (bottom list padding prevents overlapping the last card).
- *Mockup note*: The right-hand sidebar (`Placement Health` / `7-Day Forecast`) rendered in this mockup differs from the current implementation and is **out of scope** for v0.8.5—existing sidebar cards remain unchanged.

---

## 10. Release Alignment Map

| Release | Milestone | Design Spec Elements Shipped |
| --- | --- | --- |
| **v0.5.0** | UI/UX Overhaul *(Frontend-only)* | Single-row TopBar + Floor Switcher popover, Mobile bottom tab bar, 3D Lens Switcher (`Overview \| Sun`), Care View v1 (Zone → Room → Unassigned grouping, `All Floors` default), Floating 2D Editor rail + auto-hiding Inspector + `Add Exact Room` popover, Tabbed Plant Details Drawer (`Overview \| Photos \| Setup`) + 92% mobile slide-up sheet, Direct drawer click in 3D `Overview`. |
| **v0.6.0** | Effortless Daily Care | `Still Moist` snooze, `Water All Due` batch actions, `Watering Run` 3D lens (1-tap water + Undo toast), Pinned Milestone Photos + Before/After slider in `Photos` tab, NFC Tag binding in `Setup` tab, HA `todo` & `calendar` entities + global summary sensors. |
| **v0.7.0** | Spatial Plant Intelligence | `Spot Finder` 3D lens (suitability heatmap + ranked pins), `Placement Health` card in Care view + warning banner in Plant Details header, Adaptive Seasonal Watering + Auto-Watering Detection in `Setup` tab & backend coordinator. |
| **v0.8.5** | Flower AI Popover & Mass AI Action | Sequential non-interrupting `Flower AI` accordion popover with selective opt-in `Save` checkboxes, atomic `apply_ai_result` backend command (`analyzed_photo_id`-safe), `Ask again` priority-next sub-popover, `Care` view Pill-Selector dropdown, and `Mass AI Action` right-aligned checkbox selection mode with bottom action bar. |
