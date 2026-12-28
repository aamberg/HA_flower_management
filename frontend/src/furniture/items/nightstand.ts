import * as THREE from "three";
import { addBox, createFurnitureMaterialRig, finalizeFurnitureMesh } from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const nightstandItem: FurnitureCatalogItem = {
  id: "nightstand",
  labelKey: "furniture.item.nightstand",
  category: "bedroom",
  defaultWidthM: 0.48,
  defaultDepthM: 0.42,
  defaultHeightM: 0.55,
  defaultColor: "#a47a51",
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
        rx: 0.025,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      // Drawer front edge indicator on +Y
      {
        kind: "line",
        x1: -w * 0.4,
        y1: d / 2 - 0.035,
        x2: w * 0.4,
        y2: d / 2 - 0.035,
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.7,
      },
      {
        kind: "rect",
        x: -w * 0.12,
        y: d / 2 - 0.018,
        width: w * 0.24,
        height: 0.025,
        rx: 0.008,
        fill: strokeColor,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#a47a51", theme);
    const legH = Math.min(0.14, h * 0.26);
    const bodyH = h - legH;
    const topThick = 0.03;

    // 4 short legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.035,
          legH,
          0.035,
          sx * (w / 2 - 0.05),
          legH / 2,
          sz * (d / 2 - 0.05),
          rig.accent,
        );
      }
    }

    // Cabinet body
    addBox(
      group,
      w * 0.96,
      bodyH - topThick,
      d * 0.94,
      0,
      legH + (bodyH - topThick) / 2,
      -0.005,
      rig.primary,
    );
    // Top surface flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);

    // Two drawer fronts + handles on +Z face
    const drawerH = (bodyH - topThick - 0.04) / 2;
    for (let i = 0; i < 2; i++) {
      const dy = legH + 0.015 + drawerH * (i + 0.5) + i * 0.01;
      addBox(group, w * 0.88, drawerH, 0.016, 0, dy, d * 0.47 + 0.006, rig.accent);
      addBox(group, w * 0.24, 0.014, 0.022, 0, dy, d * 0.47 + 0.022, rig.neutralDark);
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
