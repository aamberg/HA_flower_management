---
name: furniture-catalog
description: >-
  Guide and checklist for adding new 2D/3D furniture items to HA Flower
  Management's extensible Furniture Catalog registry. Use this skill whenever
  creating, modifying, or reviewing furniture catalog items, their 2D top-down
  symbols, procedural 3D meshes, surface-height/wall-mount defaults, or EN/DE
  catalog labels.
---

# Adding Items to the Furniture Catalog

HA Flower Management uses a modular, zero-JSX furniture registry under `frontend/src/furniture/`. Every catalog item lives in its own TypeScript file and automatically appears in the 2D Editor catalog browser, the 2D floorplan canvas, the Inspector, flower-on-top `z` snapping, and the 3D Architectural View.

## Repository Layout

- `frontend/src/furniture/types.ts` — Strongly typed `FurnitureCatalogItem`, `FurnitureCategory`, `Furniture2DPart`, and `BuiltFurnitureMesh` contracts.
- `frontend/src/furniture/materials.ts` — Shared color derivation (`deriveFurniturePalette`), Dark Mode-aware `MeshLambertMaterial` rig (`createFurnitureMaterialRig`), lightweight geometry helpers (`addBox`, `addCylinder`), and disposal (`finalizeFurnitureMesh`).
- `frontend/src/furniture/catalog.ts` — Central registry exporting `FURNITURE_CATEGORIES`, `FURNITURE_CATALOG_LIST`, `FURNITURE_CATALOG`, `getFurnitureItem()`, and `getFurnitureByCategory()`.
- `frontend/src/furniture/items/<id>.ts` — One self-contained module per furniture item.
- `frontend/src/i18n/en/furniture.ts` & `frontend/src/i18n/de/furniture.ts` — Localized item and category names (re-exported via `en.ts`/`de.ts`).
- `frontend/src/__tests__/furnitureCatalog.test.ts` — Automated contract tests covering registration, i18n, defaults, 2D parts, 3D bounding boxes, theming, and disposal.

## Coordinate & Orientation Conventions

Use **meters** everywhere — never hardcode pixel values.

- **2D Top-Down (`render2D`)**:
  - Local meter space centered at `(0, 0)`:
    - `x ∈ [-width_m / 2, width_m / 2]`
    - `y ∈ [-depth_m / 2, depth_m / 2]`
  - **Back side** is `-Y` (snaps flush against walls when `defaultCanWallMount` is `true`).
  - **Front side** (doors, drawers, seating opening) is `+Y`.
  - Return pure `Furniture2DPart[]` descriptors (`"rect"`, `"circle"`, `"ellipse"`, `"line"`). Do **not** import React or JSX inside `items/<id>.ts`.
- **3D Procedural Mesh (`build3D`)**:
  - Three.js local meter space anchored cleanly at **`y = 0`**:
    - `x ∈ [-width_m / 2, width_m / 2]`
    - `y ∈ [0, height_m]` (keep top resting surface flush at `y = height_m`)
    - `z ∈ [-depth_m / 2, depth_m / 2]`
  - **Back side** is `-Z`; **front side** is `+Z` (matches 2D `-Y` / `+Y` after `rotation.y = -rotation_rad` in `FurnitureSceneBuilder.ts`).
  - Place any legs, plinths, or feet so the bounding box starts at `min.y ≈ 0` (`>= -0.005`).

## Smart Defaults & Placement Behavior

| Field | Guidance |
| --- | --- |
| `id` | Lowercase `snake_case` identifier (matches filename `items/<id>.ts`). |
| `labelKey` | `"furniture.item.<id>"` — must exist in both `en/furniture.ts` and `de/furniture.ts`. |
| `category` | One of `"tables" \| "storage" \| "seating" \| "bedroom" \| "kitchen" \| "bathroom" \| "electronics"`. |
| `defaultWidthM` / `defaultDepthM` / `defaultHeightM` | Realistic real-world dimensions in meters (e.g., Dining Table `1.6 × 0.9 × 0.75`). |
| `defaultColor` | Normalized `#rrggbb` primary surface color (wood/fabric/stone). |
| `defaultCanPlaceFlowers` | `true` for flat tabletops, shelves, sideboards, desks, counters, and plant stands; `false` for soft seating/beds (`sofa`, `armchair`, `bed`). |
| `defaultCanWallMount` | `true` for bookshelves, wall shelves, or cabinets meant to snap flush against a wall and allow `z` elevation above the floor. |

> **Elevation & flower snapping:** A placed item's top resting surface is computed as `item.z + item.height_m`. When `can_place_flowers` is `true`, flowers dropped on top automatically snap to `z + height_m` and ground their contact shadow directly on the surface without a floor vertical guide line.

## Material, Color & Performance Rules

1. **Always use `createFurnitureMaterialRig(color, fallbackHex, theme)`** — this keeps materials lightweight (`MeshLambertMaterial`), derives harmonious `accent`, `highlight`, and `stroke` shades from the user's custom `color`, adapts colors gently for Dark Mode, and tracks all materials for disposal.
2. Use `rig.custom("#rrggbb")` only when an item genuinely needs a fixed secondary accent color (such as book spines on a bookshelf) so theme adaptation and disposal remain automatic.
3. **Mobile-first low-poly budget:** Build simple silhouettes with `addBox()` and `addCylinder()` (default 8–16 radial segments). Never add external textures, network URLs, or real-time shadows.
4. **Always return `finalizeFurnitureMesh(group, rig)`** so every geometry and material is properly disposed on rebuild, floor switch, or unmount.

## Step-by-Step Procedure

1. **Create `frontend/src/furniture/items/<id>.ts`** exporting a `FurnitureCatalogItem`.
2. **Register it in `frontend/src/furniture/catalog.ts`** by importing and adding it to `FURNITURE_CATALOG_LIST`.
3. **Add EN & DE translations** for `"furniture.item.<id>"` in both:
   - `frontend/src/i18n/en/furniture.ts`
   - `frontend/src/i18n/de/furniture.ts`
4. **Update `frontend/src/__tests__/furnitureCatalog.test.ts`**:
   - Add `<id>` to `EXPECTED_IDS`.
   - Update the expected catalog count (`toHaveLength(...)`).
   - Add `<id>` to the appropriate `defaultCanPlaceFlowers` / `defaultCanWallMount` assertion lists.
5. **Run verification & rebuild the HACS bundle:**
   ```bash
   cd frontend && pnpm run typecheck && pnpm test && pnpm run build
   cd .. && uv run python scripts/security_check.py
   ```
6. **Quick visual check:** Open the 2D Editor **Furniture** tool, place the new item, verify custom colors, rotation, and wall-snap (if `can_wall_mount`), then switch to the **3D View** in both Light and Dark themes.

## Minimal Skeleton (`frontend/src/furniture/items/side_table.ts`)

```ts
import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const sideTableItem: FurnitureCatalogItem = {
  id: "side_table",
  labelKey: "furniture.item.side_table",
  category: "tables",
  defaultWidthM: 0.5,
  defaultDepthM: 0.5,
  defaultHeightM: 0.55,
  defaultColor: "#a47a51",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, strokeColor }) {
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.03,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#a47a51", theme);
    const topThick = Math.min(0.04, h * 0.12);
    const legH = h - topThick;
    const insetX = Math.min(0.06, w * 0.18);
    const insetZ = Math.min(0.06, d * 0.18);

    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.primary);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.035,
          legH,
          0.035,
          sx * (w / 2 - insetX),
          legH / 2,
          sz * (d / 2 - insetZ),
          rig.accent,
        );
      }
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
```
