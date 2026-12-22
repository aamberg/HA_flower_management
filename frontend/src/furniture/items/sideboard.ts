import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { Furniture2DPart, FurnitureCatalogItem } from "../types";

export const sideboardItem: FurnitureCatalogItem = {
  id: "sideboard",
  labelKey: "furniture.item.sideboard",
  category: "storage",
  defaultWidthM: 1.6,
  defaultDepthM: 0.45,
  defaultHeightM: 0.85,
  defaultColor: "#8c6d50",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const divisions = 3;
    const parts: Furniture2DPart[] = [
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
      // Front edge strip indicating cabinet doors face +Y
      {
        kind: "rect",
        x: -w / 2 + 0.02,
        y: d / 2 - 0.045,
        width: Math.max(0.05, w - 0.04),
        height: 0.035,
        fill: accentColor,
        opacity: 0.55,
      },
    ];
    for (let i = 1; i < divisions; i++) {
      const x = -w / 2 + (w / divisions) * i;
      parts.push({
        kind: "line",
        x1: x,
        y1: -d / 2 + 0.03,
        x2: x,
        y2: d / 2 - 0.03,
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.65,
      });
    }
    return parts;
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#8c6d50", theme);
    const legH = Math.min(0.14, h * 0.22);
    const topThick = Math.min(0.035, h * 0.07);
    const bodyH = Math.max(0.06, h - legH - topThick);
    const bodyCenterY = legH + bodyH / 2;

    // 4 low cabinet legs
    const legW = 0.045;
    const insetX = Math.min(0.09, w * 0.14);
    const insetZ = Math.min(0.07, d * 0.18);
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
          rig.neutralDark,
        );
      }
    }

    // Main cabinet carcass
    addBox(group, w * 0.98, bodyH, d * 0.96, 0, bodyCenterY, 0, rig.primary);
    // Slightly overhanging top slab flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);

    // 3 subtle cabinet door fronts + handles on +Z face
    const doorCount = 3;
    const doorW = (w * 0.94) / doorCount;
    const doorGap = 0.012;
    for (let i = 0; i < doorCount; i++) {
      const dx = -w * 0.47 + doorW * (i + 0.5);
      addBox(
        group,
        Math.max(0.04, doorW - doorGap),
        bodyH * 0.9,
        0.016,
        dx,
        bodyCenterY,
        d * 0.48 + 0.008,
        rig.accent,
      );
      addBox(
        group,
        0.06,
        0.014,
        0.02,
        dx,
        bodyCenterY + bodyH * 0.12,
        d * 0.48 + 0.024,
        rig.neutralDark,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
