import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const laptopItem: FurnitureCatalogItem = {
  id: "laptop",
  labelKey: "furniture.item.laptop",
  category: "electronics",
  defaultWidthM: 0.35,
  defaultDepthM: 0.25,
  defaultHeightM: 0.24,
  defaultColor: "#9ba3ad",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  snapToFurnitureSurface: true,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    return [
      // Base deck
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.015,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      // Keyboard inset
      {
        kind: "rect",
        x: -w * 0.42,
        y: -d * 0.2,
        width: w * 0.84,
        height: d * 0.44,
        rx: 0.01,
        fill: accentColor,
        opacity: 0.7,
      },
      // Trackpad
      {
        kind: "rect",
        x: -w * 0.14,
        y: d * 0.28,
        width: w * 0.28,
        height: d * 0.16,
        rx: 0.006,
        fill: strokeColor,
        opacity: 0.3,
      },
      // Hinge edge at -Y
      {
        kind: "line",
        x1: -w / 2 + 0.015,
        y1: -d / 2 + 0.02,
        x2: w / 2 - 0.015,
        y2: -d / 2 + 0.02,
        stroke: strokeColor,
        strokeWidth: 0.016,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#9ba3ad", theme);
    const keyMat = rig.custom("#2e343d");
    const screenMat = rig.custom("#1f2c3d");
    const baseH = 0.016;
    const lidLen = Math.max(0.14, (h - baseH) * 1.02);

    // Lower chassis anchored at y = 0
    addBox(group, w, baseH, d, 0, baseH / 2, 0, rig.primary);
    // Keyboard area
    addBox(group, w * 0.84, 0.004, d * 0.42, 0, baseH + 0.001, -d * 0.06, keyMat);

    // Hinged lid tilted slightly open near -Z edge
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, baseH, -d / 2 + 0.012);
    lidPivot.rotation.x = -0.18;
    addBox(lidPivot, w, lidLen, 0.012, 0, lidLen / 2, 0, rig.primary);
    addBox(lidPivot, w * 0.92, lidLen * 0.88, 0.004, 0, lidLen / 2, 0.006, screenMat);
    group.add(lidPivot);

    return finalizeFurnitureMesh(group, rig);
  },
};
