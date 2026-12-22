import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const armchairItem: FurnitureCatalogItem = {
  id: "armchair",
  labelKey: "furniture.item.armchair",
  category: "seating",
  defaultWidthM: 0.86,
  defaultDepthM: 0.86,
  defaultHeightM: 0.82,
  defaultColor: "#b8825e",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, highlightColor, strokeColor }) {
    const armW = Math.min(0.14, w * 0.18);
    const backD = Math.min(0.2, d * 0.24);
    const innerW = Math.max(0.12, w - armW * 2);
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.1,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.024,
      },
      {
        kind: "rect",
        x: -w / 2 + armW * 0.7,
        y: -d / 2 + 0.03,
        width: Math.max(0.1, w - armW * 1.4),
        height: backD,
        rx: 0.06,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      {
        kind: "rect",
        x: -innerW / 2 + 0.01,
        y: -d / 2 + backD + 0.02,
        width: Math.max(0.08, innerW - 0.02),
        height: Math.max(0.12, d - backD - 0.06),
        rx: 0.05,
        fill: highlightColor,
        stroke: strokeColor,
        strokeWidth: 0.012,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#b8825e", theme);
    const legH = Math.min(0.12, h * 0.16);
    const armW = Math.min(0.14, w * 0.18);
    const armH = h * 0.68;
    const backD = Math.min(0.2, d * 0.24);
    const baseH = h * 0.2;
    const innerW = Math.max(0.12, w - armW * 2);

    // 4 short angled-feel feet anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.05,
          legH,
          0.05,
          sx * (w / 2 - 0.08),
          legH / 2,
          sz * (d / 2 - 0.08),
          rig.neutralDark,
        );
      }
    }

    addBox(group, w, baseH, d, 0, legH + baseH / 2, 0, rig.accent);
    addBox(
      group,
      armW,
      armH - legH,
      d * 0.94,
      -w / 2 + armW / 2,
      legH + (armH - legH) / 2,
      0,
      rig.accent,
    );
    addBox(
      group,
      armW,
      armH - legH,
      d * 0.94,
      w / 2 - armW / 2,
      legH + (armH - legH) / 2,
      0,
      rig.accent,
    );
    const backH = Math.max(0.12, h - legH - baseH);
    addBox(
      group,
      innerW + 0.02,
      backH,
      backD,
      0,
      legH + baseH + backH / 2,
      -d / 2 + backD / 2,
      rig.primary,
    );
    // Seat cushion
    addBox(
      group,
      innerW - 0.02,
      h * 0.15,
      Math.max(0.1, d - backD - 0.04),
      0,
      legH + baseH + h * 0.075,
      backD / 2 - 0.01,
      rig.highlight,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
