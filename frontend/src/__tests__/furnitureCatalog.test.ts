import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  FURNITURE_CATALOG,
  FURNITURE_CATALOG_LIST,
  FURNITURE_CATEGORIES,
  getFurnitureByCategory,
  getFurnitureItem,
} from "../furniture/catalog";
import { deriveFurniturePalette } from "../furniture/materials";
import { de } from "../i18n/de";
import { en } from "../i18n/en";

const EXPECTED_IDS = [
  "dining_table",
  "coffee_table",
  "sideboard",
  "tv_stand",
  "dresser",
  "wardrobe",
  "bookshelf",
  "wall_shelf",
  "plant_stand",
  "desk",
  "kitchen_counter",
  "refrigerator",
  "kitchen_stove",
  "kitchen_sink",
  "sofa",
  "armchair",
  "dining_chair",
  "office_chair",
  "bed",
  "double_bed",
  "nightstand",
  "toilet",
  "bathroom_sink",
  "shower",
  "bathtub",
  "bathroom_cabinet",
  "washing_machine",
  "tv",
  "pc_monitor",
  "laptop",
] as const;

describe("furniture catalog", () => {
  it("registers all 30 catalog items with unique IDs and translations", () => {
    expect(FURNITURE_CATALOG_LIST).toHaveLength(30);
    expect(FURNITURE_CATEGORIES).toHaveLength(7);
    for (const id of EXPECTED_IDS) {
      const item = getFurnitureItem(id);
      expect(item, `Missing catalog item: ${id}`).toBeDefined();
      expect(FURNITURE_CATALOG[id]).toBe(item);
      expect(en[item!.labelKey]).toBeTruthy();
      expect(de[item!.labelKey]).toBeTruthy();
    }
    for (const cat of FURNITURE_CATEGORIES) {
      expect(en[cat.labelKey]).toBeTruthy();
      expect(de[cat.labelKey]).toBeTruthy();
      expect(getFurnitureByCategory(cat.id).length).toBeGreaterThan(0);
    }
    expect(getFurnitureItem("non_existent")).toBeUndefined();
    expect(getFurnitureItem(undefined)).toBeUndefined();
  });

  it("uses smart per-item flower placement and wall-mount defaults", () => {
    for (const id of [
      "dining_table",
      "coffee_table",
      "sideboard",
      "tv_stand",
      "dresser",
      "wardrobe",
      "bookshelf",
      "wall_shelf",
      "plant_stand",
      "desk",
      "kitchen_counter",
      "refrigerator",
      "nightstand",
      "bathroom_cabinet",
      "washing_machine",
    ]) {
      expect(getFurnitureItem(id)?.defaultCanPlaceFlowers).toBe(true);
    }
    for (const id of [
      "sofa",
      "armchair",
      "dining_chair",
      "office_chair",
      "bed",
      "double_bed",
      "kitchen_stove",
      "kitchen_sink",
      "toilet",
      "bathroom_sink",
      "shower",
      "bathtub",
      "tv",
      "pc_monitor",
      "laptop",
    ]) {
      expect(getFurnitureItem(id)?.defaultCanPlaceFlowers).toBe(false);
    }
    expect(getFurnitureItem("bookshelf")?.defaultCanWallMount).toBe(true);
    expect(getFurnitureItem("wall_shelf")?.defaultCanWallMount).toBe(true);
    expect(getFurnitureItem("wall_shelf")?.defaultElevationM).toBe(1.4);
    expect(getFurnitureItem("bathroom_cabinet")?.defaultCanWallMount).toBe(true);
    expect(getFurnitureItem("bathroom_cabinet")?.defaultElevationM).toBe(1.25);
    expect(getFurnitureItem("tv")?.defaultCanWallMount).toBe(true);
    expect(getFurnitureItem("bed")?.defaultWidthM).toBe(1.0);
    expect(getFurnitureItem("double_bed")?.defaultWidthM).toBe(1.8);
    for (const id of ["tv", "pc_monitor", "laptop"]) {
      expect(getFurnitureItem(id)?.snapToFurnitureSurface).toBe(true);
    }
  });

  it("derives valid hex shades from custom or fallback color", () => {
    const p1 = deriveFurniturePalette("#A47", "#000000");
    expect(p1.primary).toBe("#aa4477");
    expect(p1.accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(p1.highlight).toMatch(/^#[0-9a-f]{6}$/);
    expect(p1.stroke).toMatch(/^#[0-9a-f]{6}$/);

    const fallback = deriveFurniturePalette("not-a-color", "#8c6d50");
    expect(fallback.primary).toBe("#8c6d50");
  });

  it("renders valid 2D parts and anchored, disposable 3D meshes for all items", () => {
    for (const item of FURNITURE_CATALOG_LIST) {
      expect(item.defaultWidthM).toBeGreaterThan(0);
      expect(item.defaultDepthM).toBeGreaterThan(0);
      expect(item.defaultHeightM).toBeGreaterThan(0);

      const palette = deriveFurniturePalette(item.defaultColor);
      const parts = item.render2D({
        width_m: item.defaultWidthM,
        depth_m: item.defaultDepthM,
        primaryColor: palette.primary,
        accentColor: palette.accent,
        highlightColor: palette.highlight,
        strokeColor: palette.stroke,
      });
      expect(parts.length).toBeGreaterThan(0);

      const built = item.build3D({
        width_m: item.defaultWidthM,
        depth_m: item.defaultDepthM,
        height_m: item.defaultHeightM,
        color: "#6b8e78",
        theme: "light",
      });
      const box = new THREE.Box3().setFromObject(built.group);
      expect(box.isEmpty()).toBe(false);
      // Planted at y = 0
      expect(box.min.y).toBeGreaterThanOrEqual(-0.005);
      // Matches requested height closely (faucets on sinks rise above countertop)
      expect(box.max.y).toBeGreaterThanOrEqual(item.defaultHeightM * 0.9);
      const maxRatio =
        item.id === "kitchen_sink" || item.id === "bathroom_sink" ? 1.25 : 1.1;
      expect(box.max.y).toBeLessThanOrEqual(item.defaultHeightM * maxRatio);

      built.applyTheme("dark");
      built.applyTheme("light");
      expect(() => built.dispose()).not.toThrow();
    }
  });
});
