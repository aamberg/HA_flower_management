import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const kitchenStoveItem: FurnitureCatalogItem = {
  id: "kitchen_stove",
  labelKey: "furniture.item.kitchen_stove",
  category: "kitchen",
  defaultWidthM: 0.6,
  defaultDepthM: 0.62,
  defaultHeightM: 0.9,
  defaultColor: "#d6cfc4",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const bx = w * 0.22;
    const bz = d * 0.2;
    const burners: Array<[number, number, number]> = [
      [-bx, -bz, 0.09],
      [bx, -bz, 0.075],
      [-bx, bz, 0.075],
      [bx, bz, 0.095],
    ];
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
      // Glass cooktop inset
      {
        kind: "rect",
        x: -w * 0.44,
        y: -d * 0.42,
        width: w * 0.88,
        height: d * 0.82,
        rx: 0.02,
        fill: "#2c3137",
        stroke: accentColor,
        strokeWidth: 0.012,
      },
      ...burners.map(([cx, cy, r]) => ({
        kind: "circle" as const,
        cx,
        cy,
        r: Math.min(r, w * 0.17),
        fill: "none",
        stroke: "#98a2ad",
        strokeWidth: 0.016,
      })),
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#d6cfc4", theme);
    const glassMat = rig.custom("#2a2f36");
    const ringMat = rig.custom("#6b7480");
    const plinthH = Math.min(0.1, h * 0.12);
    const topThick = 0.035;
    const bodyH = Math.max(0.1, h - plinthH - topThick);
    const bodyCenterY = plinthH + bodyH / 2;

    // Toe-kick plinth anchored at y = 0
    addBox(group, w * 0.98, plinthH, d * 0.86, 0, plinthH / 2, -d * 0.05, rig.neutralDark);
    // Main stove body
    addBox(group, w, bodyH, d, 0, bodyCenterY, 0, rig.primary);
    // Dark glass cooktop flush at y = h
    addBox(group, w * 0.96, topThick, d * 0.94, 0, h - topThick / 2, -0.01, glassMat);

    // 4 subtle burner rings
    const bx = w * 0.22;
    const bz = d * 0.2;
    const burnerCoords: Array<[number, number, number]> = [
      [-bx, -bz, 0.09],
      [bx, -bz, 0.072],
      [-bx, bz, 0.072],
      [bx, bz, 0.095],
    ];
    for (const [x, z, r] of burnerCoords) {
      addCylinder(group, r, r, 0.008, x, h + 0.001, z, ringMat, 12);
    }

    // Oven door window + handle on +Z face
    const doorH = bodyH * 0.68;
    addBox(group, w * 0.84, doorH, 0.02, 0, plinthH + doorH * 0.52, d / 2 + 0.005, rig.neutralDark);
    addBox(group, w * 0.68, doorH * 0.55, 0.025, 0, plinthH + doorH * 0.5, d / 2 + 0.008, glassMat);
    addBox(group, w * 0.7, 0.02, 0.032, 0, plinthH + doorH * 0.88, d / 2 + 0.028, rig.highlight);

    // Control knobs row
    for (let i = 0; i < 4; i++) {
      const kx = -w * 0.3 + i * w * 0.2;
      addCylinder(
        group,
        0.016,
        0.016,
        0.024,
        kx,
        h - 0.09,
        d / 2 + 0.01,
        rig.neutralDark,
        8,
      ).rotation.x = Math.PI / 2;
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
