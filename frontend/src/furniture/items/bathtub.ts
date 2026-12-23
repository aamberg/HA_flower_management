import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const bathtubItem: FurnitureCatalogItem = {
  id: "bathtub",
  labelKey: "furniture.item.bathtub",
  category: "bathroom",
  defaultWidthM: 0.8,
  defaultDepthM: 1.7,
  defaultHeightM: 0.58,
  defaultColor: "#f2f4f7",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const rim = Math.min(0.08, w * 0.12);
    return [
      // Outer tub shell
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.06,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.026,
      },
      // Inner recessed basin
      {
        kind: "rect",
        x: -w / 2 + rim,
        y: -d / 2 + rim,
        width: w - rim * 2,
        height: d - rim * 2,
        rx: 0.12,
        fill: "#d7e6f0",
        stroke: strokeColor,
        strokeWidth: 0.016,
      },
      // Drain near -Y end
      {
        kind: "circle",
        cx: 0,
        cy: -d * 0.32,
        r: 0.032,
        fill: accentColor,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#f2f4f7", theme);
    const chromeMat = rig.custom("#b0bac4");
    const waterMat = rig.custom("#cfe3f0");
    const rim = Math.min(0.08, w * 0.11);

    // Tub bottom base anchored at y = 0
    addBox(group, w, 0.12, d, 0, 0.06, 0, rig.primary);
    // 4 outer side walls forming recessed interior flush at y = h
    addBox(group, rim, h, d, -w / 2 + rim / 2, h / 2, 0, rig.primary);
    addBox(group, rim, h, d, w / 2 - rim / 2, h / 2, 0, rig.primary);
    addBox(group, w - rim * 2, h, rim, 0, h / 2, -d / 2 + rim / 2, rig.primary);
    addBox(group, w - rim * 2, h, rim, 0, h / 2, d / 2 - rim / 2, rig.primary);
    // Soft pale interior floor liner
    addBox(group, w - rim * 2, 0.02, d - rim * 2, 0, 0.13, 0, waterMat);
    // Drain
    addCylinder(group, 0.03, 0.03, 0.024, 0, 0.135, -d * 0.3, rig.neutralDark, 10);
    // Low chrome faucet at -Z rim
    addCylinder(group, 0.016, 0.018, 0.06, 0, h + 0.02, -d / 2 + rim / 2, chromeMat, 8);
    addBox(group, 0.024, 0.02, 0.1, 0, h + 0.045, -d / 2 + rim / 2 + 0.045, chromeMat);

    return finalizeFurnitureMesh(group, rig);
  },
};
