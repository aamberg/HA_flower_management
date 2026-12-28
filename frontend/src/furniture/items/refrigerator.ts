import * as THREE from "three";
import { addBox, createFurnitureMaterialRig, finalizeFurnitureMesh } from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const refrigeratorItem: FurnitureCatalogItem = {
  id: "refrigerator",
  labelKey: "furniture.item.refrigerator",
  category: "kitchen",
  defaultWidthM: 0.65,
  defaultDepthM: 0.68,
  defaultHeightM: 1.85,
  defaultColor: "#d9dde2",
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
        strokeWidth: 0.026,
      },
      // Door seam on +Y front edge
      {
        kind: "line",
        x1: -w / 2 + 0.02,
        y1: d / 2 - 0.06,
        x2: w / 2 - 0.02,
        y2: d / 2 - 0.06,
        stroke: accentColor,
        strokeWidth: 0.016,
      },
      // Handle indicator on right front
      {
        kind: "rect",
        x: w / 2 - 0.14,
        y: d / 2 - 0.02,
        width: 0.09,
        height: 0.03,
        rx: 0.01,
        fill: strokeColor,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#d9dde2", theme);
    const bodyD = d * 0.9;
    const doorD = d - bodyD;
    const freezerH = h * 0.34;
    const fridgeH = h - freezerH - 0.025;

    // Main cabinet body anchored at y = 0
    addBox(group, w, h, bodyD, 0, h / 2, -doorD / 2, rig.primary);

    // Lower freezer door
    addBox(
      group,
      w * 0.98,
      freezerH - 0.01,
      doorD * 0.85,
      0,
      freezerH / 2 + 0.005,
      bodyD / 2 - 0.005,
      rig.highlight,
    );
    // Upper fridge door
    addBox(
      group,
      w * 0.98,
      fridgeH,
      doorD * 0.85,
      0,
      freezerH + 0.02 + fridgeH / 2,
      bodyD / 2 - 0.005,
      rig.highlight,
    );

    // Vertical handles on left side of +Z face
    const hx = -w * 0.38;
    const hz = d / 2 - 0.005;
    addBox(
      group,
      0.022,
      Math.min(0.32, fridgeH * 0.38),
      0.028,
      hx,
      freezerH + 0.24,
      hz,
      rig.neutralDark,
    );
    addBox(
      group,
      0.022,
      Math.min(0.24, freezerH * 0.45),
      0.028,
      hx,
      freezerH * 0.62,
      hz,
      rig.neutralDark,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
