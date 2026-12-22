import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const plantStandItem: FurnitureCatalogItem = {
  id: "plant_stand",
  labelKey: "furniture.item.plant_stand",
  category: "tables",
  defaultWidthM: 0.45,
  defaultDepthM: 0.45,
  defaultHeightM: 0.75,
  defaultColor: "#5c646e",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, highlightColor, strokeColor }) {
    const r = Math.min(w, d) / 2;
    return [
      // Cross-frame base hints
      {
        kind: "line",
        x1: -r * 0.72,
        y1: -r * 0.72,
        x2: r * 0.72,
        y2: r * 0.72,
        stroke: accentColor,
        strokeWidth: 0.025,
      },
      {
        kind: "line",
        x1: -r * 0.72,
        y1: r * 0.72,
        x2: r * 0.72,
        y2: -r * 0.72,
        stroke: accentColor,
        strokeWidth: 0.025,
      },
      // Circular top tray
      {
        kind: "circle",
        cx: 0,
        cy: 0,
        r: r * 0.9,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      // Inner recessed rim
      {
        kind: "circle",
        cx: 0,
        cy: 0,
        r: r * 0.65,
        fill: highlightColor,
        opacity: 0.4,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#5c646e", theme);
    const radius = Math.min(w, d) / 2;
    const topThick = Math.min(0.032, h * 0.08);
    const legH = h - topThick;
    const legR = Math.min(0.018, radius * 0.12);
    const legOffset = radius * 0.64;

    // Circular tray top flush at y = h
    addCylinder(
      group,
      radius * 0.96,
      radius * 0.92,
      topThick,
      0,
      h - topThick / 2,
      0,
      rig.primary,
      16,
    );
    // Cross brace near middle
    addBox(group, legOffset * 1.9, 0.02, 0.02, 0, h * 0.35, 0, rig.accent);
    addBox(group, 0.02, 0.02, legOffset * 1.9, 0, h * 0.35, 0, rig.accent);
    // 4 slender legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCylinder(
          group,
          legR,
          legR,
          legH,
          sx * legOffset * 0.72,
          legH / 2,
          sz * legOffset * 0.72,
          rig.accent,
          8,
        );
      }
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
