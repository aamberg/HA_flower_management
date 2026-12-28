import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const kitchenSinkItem: FurnitureCatalogItem = {
  id: "kitchen_sink",
  labelKey: "furniture.item.kitchen_sink",
  category: "kitchen",
  defaultWidthM: 0.8,
  defaultDepthM: 0.62,
  defaultHeightM: 0.9,
  defaultColor: "#d6cfc4",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const basinW = w * 0.68;
    const basinD = d * 0.64;
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.015,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.025,
      },
      // Sink basin
      {
        kind: "rect",
        x: -basinW / 2,
        y: -basinD / 2 + 0.03,
        width: basinW,
        height: basinD,
        rx: 0.035,
        fill: "#bfc7d0",
        stroke: strokeColor,
        strokeWidth: 0.016,
      },
      // Drain
      {
        kind: "circle",
        cx: 0,
        cy: 0.03,
        r: 0.032,
        fill: accentColor,
      },
      // Faucet stem
      {
        kind: "line",
        x1: 0,
        y1: -d * 0.36,
        x2: 0,
        y2: -d * 0.14,
        stroke: strokeColor,
        strokeWidth: 0.028,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#d6cfc4", theme);
    const steelMat = rig.custom("#b8c0c8");
    const plinthH = Math.min(0.1, h * 0.12);
    const topThick = 0.04;
    const bodyH = Math.max(0.1, h - plinthH - topThick);
    const bodyCenterY = plinthH + bodyH / 2;

    // Toe-kick plinth anchored at y = 0
    addBox(group, w * 0.98, plinthH, d * 0.85, 0, plinthH / 2, -d * 0.05, rig.neutralDark);
    // Cabinet body
    addBox(group, w * 0.98, bodyH, d * 0.94, 0, bodyCenterY, -0.01, rig.primary);
    // Countertop slab flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);
    // Recessed stainless basin look on top
    addBox(group, w * 0.68, 0.014, d * 0.62, 0, h + 0.002, 0.03, steelMat);
    addCylinder(group, 0.032, 0.032, 0.016, 0, h + 0.003, 0.03, rig.neutralDark, 10);

    // Faucet gooseneck
    const faucetZ = -d * 0.34;
    addCylinder(group, 0.015, 0.018, 0.18, 0, h + 0.09, faucetZ, steelMat, 8);
    addBox(group, 0.022, 0.022, 0.16, 0, h + 0.17, faucetZ + 0.075, steelMat);

    // 2 cabinet doors + handles on +Z face
    const doorW = (w * 0.92) / 2;
    for (const sx of [-1, 1]) {
      const dx = sx * (doorW / 2);
      addBox(
        group,
        doorW - 0.014,
        bodyH * 0.9,
        0.016,
        dx,
        bodyCenterY,
        d * 0.46 + 0.008,
        rig.accent,
      );
      addBox(
        group,
        0.016,
        0.09,
        0.024,
        sx * 0.05,
        bodyCenterY + bodyH * 0.2,
        d * 0.46 + 0.026,
        rig.neutralDark,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
