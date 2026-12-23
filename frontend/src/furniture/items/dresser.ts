import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const dresserItem: FurnitureCatalogItem = {
  id: "dresser",
  labelKey: "furniture.item.dresser",
  category: "storage",
  defaultWidthM: 1.0,
  defaultDepthM: 0.48,
  defaultHeightM: 0.85,
  defaultColor: "#b58d63",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.02,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.024,
      },
      // Front drawer seam line
      {
        kind: "line",
        x1: -w / 2 + 0.03,
        y1: d / 2 - 0.04,
        x2: w / 2 - 0.03,
        y2: d / 2 - 0.04,
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.65,
      },
      // Pair of subtle knobs
      {
        kind: "circle",
        cx: -w * 0.2,
        cy: d / 2 - 0.015,
        r: 0.02,
        fill: strokeColor,
      },
      {
        kind: "circle",
        cx: w * 0.2,
        cy: d / 2 - 0.015,
        r: 0.02,
        fill: strokeColor,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#b58d63", theme);
    const legH = Math.min(0.1, h * 0.14);
    const topThick = 0.032;
    const bodyH = h - legH - topThick;

    // 4 legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.04,
          legH,
          0.04,
          sx * (w / 2 - 0.06),
          legH / 2,
          sz * (d / 2 - 0.06),
          rig.accent,
        );
      }
    }

    // Main cabinet body
    addBox(group, w * 0.96, bodyH, d * 0.94, 0, legH + bodyH / 2, -0.006, rig.primary);
    // Top surface flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);

    // 3 stacked wide drawers + dual handles on +Z face
    const rows = 3;
    const drawerH = (bodyH - 0.05) / rows;
    for (let i = 0; i < rows; i++) {
      const dy = legH + 0.015 + drawerH * (i + 0.5) + i * 0.01;
      addBox(group, w * 0.9, drawerH, 0.018, 0, dy, d * 0.47 + 0.006, rig.accent);
      for (const sx of [-1, 1]) {
        addBox(
          group,
          0.09,
          0.015,
          0.022,
          sx * w * 0.2,
          dy,
          d * 0.47 + 0.024,
          rig.neutralDark,
        );
      }
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
