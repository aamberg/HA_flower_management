/**
 * Imperative Three.js builder for placed furniture items in View 2 (3D).
 *
 * Coordinate mapping (2D plan -> Three.js):
 * - 2D `(x, y)` -> 3D `(x, z)`
 * - Elevation `item.z` (default 0) -> 3D `y`
 * - 2D clockwise screen rotation `rotation_rad` -> Three.js `rotation.y = -rotation_rad`
 *
 * Furniture meshes are intentionally NOT added to flower raycasting hit lists
 * so clicking any flower (including flowers resting on top of tables/stands)
 * always opens `FlowerQuickMenu` without interference.
 */

import * as THREE from "three";
import type { PlaceableItem, ThemeMode } from "../../api/types";
import { getFurnitureItem } from "../../furniture/catalog";
import type { BuiltFurnitureMesh } from "../../furniture/types";

export interface FurnitureSceneHandles {
  root: THREE.Group;
  setShadowsEnabled: (enabled: boolean) => void;
  applyTheme: (theme: ThemeMode) => void;
  dispose: () => void;
}

export function buildFurnitureMeshes(
  placeables: readonly PlaceableItem[],
  initialTheme: ThemeMode,
): FurnitureSceneHandles {
  const root = new THREE.Group();
  root.name = "furniture_root";

  const builtItems: BuiltFurnitureMesh[] = [];

  for (const item of placeables) {
    if (item.kind !== "furniture") {
      continue;
    }
    const catalog = getFurnitureItem(item.catalog_id);
    if (!catalog) {
      continue;
    }

    const built = catalog.build3D({
      width_m: item.width_m,
      depth_m: item.depth_m,
      height_m: item.height_m,
      color: item.color ?? catalog.defaultColor,
      theme: initialTheme,
    });
    built.group.name = `furniture_${item.id}`;
    built.group.position.set(item.x, item.z ?? 0, item.y);
    built.group.rotation.y = -item.rotation_rad;

    root.add(built.group);
    builtItems.push(built);
  }

  return {
    root,
    setShadowsEnabled: (enabled: boolean) => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = enabled;
          obj.receiveShadow = enabled;
        }
      });
    },
    applyTheme: (theme: ThemeMode) => {
      for (const built of builtItems) {
        built.applyTheme(theme);
      }
    },
    dispose: () => {
      for (const built of builtItems) {
        built.dispose();
      }
      builtItems.length = 0;
    },
  };
}
