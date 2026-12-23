import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const wallShelfItem: FurnitureCatalogItem = {
  id: "wall_shelf",
  labelKey: "furniture.item.wall_shelf",
  category: "storage",
  defaultWidthM: 0.9,
  defaultDepthM: 0.24,
  defaultHeightM: 0.05,
  defaultColor: "#b8956f",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: true,
  defaultElevationM: 1.4,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.012,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.02,
      },
      // Subtle bracket lines at -Y back edge
      {
        kind: "line",
        x1: -w * 0.34,
        y1: -d / 2,
        x2: -w * 0.34,
        y2: d * 0.2,
        stroke: accentColor,
        strokeWidth: 0.018,
      },
      {
        kind: "line",
        x1: w * 0.34,
        y1: -d / 2,
        x2: w * 0.34,
        y2: d * 0.2,
        stroke: accentColor,
        strokeWidth: 0.018,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#b8956f", theme);
    const plankH = Math.max(0.028, h);

    // Shelf plank flush from y = 0 to y = plankH
    addBox(group, w, plankH, d, 0, plankH / 2, 0, rig.primary);

    // Subtle thin under-shelf brackets on -Z wall side
    for (const sx of [-1, 1]) {
      const bx = sx * w * 0.34;
      addBox(group, 0.022, 0.018, d * 0.72, bx, 0.009, -d * 0.14, rig.neutralDark);
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
