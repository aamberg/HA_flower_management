/**
 * Strongly typed contract for the extensible Furniture Catalog registry.
 *
 * Each starter or custom furniture item lives in its own module under
 * `frontend/src/furniture/items/<id>.ts` and exports a `FurnitureCatalogItem`.
 *
 * Coordinate conventions:
 * - 2D `render2D`: local meter space centered at `(0, 0)`, spanning
 *   `x ∈ [-width_m / 2, width_m / 2]`, `y ∈ [-depth_m / 2, depth_m / 2]`.
 * - 3D `build3D`: Three.js local meter space anchored at `y = 0`, spanning
 *   `x ∈ [-width_m / 2, width_m / 2]`, `y ∈ [0, height_m]`,
 *   `z ∈ [-depth_m / 2, depth_m / 2]`.
 */

import type * as THREE from "three";
import type { ThemeMode } from "../api/types";
import type { TranslationKey } from "../i18n/en";

export type FurnitureCategory =
  | "tables"
  | "storage"
  | "seating"
  | "bedroom"
  | "kitchen"
  | "bathroom"
  | "electronics";

export type Furniture2DPart =
  | {
      kind: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: "circle";
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: "ellipse";
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    };

export interface Furniture2DRenderContext {
  width_m: number;
  depth_m: number;
  primaryColor: string;
  accentColor: string;
  highlightColor: string;
  strokeColor: string;
}

export interface Furniture3DBuildOptions {
  width_m: number;
  depth_m: number;
  height_m: number;
  color: string;
  theme: ThemeMode;
}

export interface BuiltFurnitureMesh {
  group: THREE.Group;
  applyTheme: (theme: ThemeMode) => void;
  dispose: () => void;
}

export interface FurnitureCatalogItem {
  id: string;
  labelKey: TranslationKey;
  category: FurnitureCategory;
  defaultWidthM: number;
  defaultDepthM: number;
  defaultHeightM: number;
  defaultColor: string;
  defaultCanPlaceFlowers: boolean;
  defaultCanWallMount: boolean;
  /** Optional initial elevation (z, meters) when newly placed on the floorplan. */
  defaultElevationM?: number;
  /** When true, auto-snaps elevation onto underlying flat furniture surfaces. */
  snapToFurnitureSurface?: boolean;
  render2D: (ctx: Furniture2DRenderContext) => Furniture2DPart[];
  build3D: (options: Furniture3DBuildOptions) => BuiltFurnitureMesh;
}
