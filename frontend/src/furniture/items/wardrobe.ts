import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const wardrobeItem: FurnitureCatalogItem = {
  id: "wardrobe",
  labelKey: "furniture.item.wardrobe",
  category: "storage",
  defaultWidthM: 1.2,
  defaultDepthM: 0.6,
  defaultHeightM: 2.1,
  defaultColor: "#c2a27d",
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
        strokeWidth: 0.026,
      },
      // Center door split near +Y front
      {
        kind: "line",
        x1: 0,
        y1: d / 2 - 0.08,
        x2: 0,
        y2: d / 2,
        stroke: strokeColor,
        strokeWidth: 0.018,
      },
      // Hanging rod motif
      {
        kind: "line",
        x1: -w * 0.42,
        y1: 0,
        x2: w * 0.42,
        y2: 0,
        stroke: accentColor,
        strokeWidth: 0.018,
        opacity: 0.55,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#c2a27d", theme);
    const plinthH = Math.min(0.08, h * 0.05);
    const bodyH = h - plinthH;
    const bodyCenterY = plinthH + bodyH / 2;

    // Toe-kick plinth anchored at y = 0
    addBox(group, w * 0.98, plinthH, d * 0.9, 0, plinthH / 2, -d * 0.04, rig.neutralDark);
    // Main wardrobe box flush at y = h
    addBox(group, w, bodyH, d * 0.95, 0, bodyCenterY, -d * 0.025, rig.primary);

    // Double doors + vertical handles on +Z face
    const doorW = (w * 0.96) / 2;
    for (const sx of [-1, 1]) {
      addBox(
        group,
        doorW - 0.012,
        bodyH - 0.03,
        0.02,
        sx * (doorW / 2),
        bodyCenterY,
        d * 0.45 + 0.01,
        rig.highlight,
      );
      addBox(
        group,
        0.018,
        Math.min(0.28, bodyH * 0.16),
        0.028,
        sx * 0.06,
        bodyCenterY,
        d * 0.45 + 0.03,
        rig.neutralDark,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
