import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const coffeeTableItem: FurnitureCatalogItem = {
  id: "coffee_table",
  labelKey: "furniture.item.coffee_table",
  category: "tables",
  defaultWidthM: 1.1,
  defaultDepthM: 0.6,
  defaultHeightM: 0.42,
  defaultColor: "#b89066",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, highlightColor, strokeColor }) {
    const inset = Math.min(w, d) * 0.14;
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.05,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      {
        kind: "rect",
        x: -w / 2 + inset,
        y: -d / 2 + inset,
        width: Math.max(0.05, w - inset * 2),
        height: Math.max(0.05, d - inset * 2),
        rx: 0.03,
        fill: highlightColor,
        opacity: 0.35,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#b89066", theme);
    const topThick = Math.min(0.04, h * 0.14);
    const shelfThick = Math.min(0.028, h * 0.1);
    const legH = h - topThick;
    const legW = Math.min(0.045, Math.min(w, d) * 0.1);
    const insetX = Math.min(0.09, w * 0.15);
    const insetZ = Math.min(0.09, d * 0.15);

    // Top surface flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.primary);
    // Lower storage shelf
    addBox(
      group,
      Math.max(0.05, w - insetX * 1.6),
      shelfThick,
      Math.max(0.05, d - insetZ * 1.6),
      0,
      h * 0.32,
      0,
      rig.accent,
    );
    // 4 slender legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          legW,
          legH,
          legW,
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
