import * as THREE from "three";
import { addBox, createFurnitureMaterialRig, finalizeFurnitureMesh } from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const tvStandItem: FurnitureCatalogItem = {
  id: "tv_stand",
  labelKey: "furniture.item.tv_stand",
  category: "storage",
  defaultWidthM: 1.5,
  defaultDepthM: 0.45,
  defaultHeightM: 0.5,
  defaultColor: "#8c6d50",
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
      // Center open media bay dividers
      {
        kind: "line",
        x1: -w * 0.18,
        y1: -d / 2 + 0.03,
        x2: -w * 0.18,
        y2: d / 2 - 0.03,
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.65,
      },
      {
        kind: "line",
        x1: w * 0.18,
        y1: -d / 2 + 0.03,
        x2: w * 0.18,
        y2: d / 2 - 0.03,
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.65,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#8c6d50", theme);
    const legH = Math.min(0.12, h * 0.25);
    const topThick = 0.032;
    const bodyH = h - legH - topThick;
    const bodyCenterY = legH + bodyH / 2;

    // 4 short legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.038,
          legH,
          0.038,
          sx * (w / 2 - 0.08),
          legH / 2,
          sz * (d / 2 - 0.06),
          rig.neutralDark,
        );
      }
    }

    // Bottom plank & side cabinet compartments
    addBox(group, w, 0.028, d, 0, legH + 0.014, 0, rig.primary);
    // Back panel
    addBox(group, w * 0.96, bodyH, 0.02, 0, bodyCenterY, -d / 2 + 0.015, rig.accent);
    // Left & right closed doors
    const sideW = w * 0.32;
    for (const sx of [-1, 1]) {
      const cx = sx * (w / 2 - sideW / 2);
      addBox(group, sideW, bodyH, d * 0.94, cx, bodyCenterY, -0.01, rig.primary);
      addBox(
        group,
        sideW * 0.92,
        bodyH * 0.88,
        0.016,
        cx,
        bodyCenterY,
        d * 0.46 + 0.008,
        rig.accent,
      );
      addBox(
        group,
        0.08,
        0.014,
        0.02,
        cx,
        bodyCenterY + bodyH * 0.12,
        d * 0.46 + 0.024,
        rig.neutralDark,
      );
    }
    // Center open shelf divider
    addBox(group, w * 0.36, 0.02, d * 0.88, 0, bodyCenterY, -0.01, rig.highlight);
    // Top surface flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);

    return finalizeFurnitureMesh(group, rig);
  },
};
