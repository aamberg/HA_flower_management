import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const washingMachineItem: FurnitureCatalogItem = {
  id: "washing_machine",
  labelKey: "furniture.item.washing_machine",
  category: "bathroom",
  defaultWidthM: 0.6,
  defaultDepthM: 0.6,
  defaultHeightM: 0.85,
  defaultColor: "#f0f2f5",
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
        strokeWidth: 0.024,
      },
      // Inner drum circle hint
      {
        kind: "circle",
        cx: 0,
        cy: 0,
        r: Math.min(w, d) * 0.28,
        fill: "none",
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.5,
      },
      // Control panel edge at +Y front
      {
        kind: "line",
        x1: -w * 0.42,
        y1: d / 2 - 0.06,
        x2: w * 0.42,
        y2: d / 2 - 0.06,
        stroke: strokeColor,
        strokeWidth: 0.014,
        opacity: 0.5,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#f0f2f5", theme);
    const glassMat = rig.custom("#2a3542");

    // Main appliance cube anchored at y = 0..h
    addBox(group, w, h, d, 0, h / 2, 0, rig.primary);
    // Top detergent drawer seam & dial on +Z face
    addBox(group, w * 0.28, 0.09, 0.018, -w * 0.28, h - 0.09, d / 2 + 0.006, rig.highlight);
    addCylinder(
      group,
      0.032,
      0.032,
      0.024,
      0,
      h - 0.09,
      d / 2 + 0.008,
      rig.neutralDark,
      10,
    ).rotation.x = Math.PI / 2;
    addBox(group, w * 0.22, 0.06, 0.016, w * 0.28, h - 0.09, d / 2 + 0.006, rig.custom("#4c5d70"));

    // Front-loading drum ring & dark glass porthole
    const drumY = h * 0.42;
    addCylinder(
      group,
      w * 0.34,
      w * 0.34,
      0.03,
      0,
      drumY,
      d / 2 + 0.008,
      rig.neutralDark,
      14,
    ).rotation.x = Math.PI / 2;
    addCylinder(group, w * 0.26, w * 0.26, 0.036, 0, drumY, d / 2 + 0.01, glassMat, 14).rotation.x =
      Math.PI / 2;

    return finalizeFurnitureMesh(group, rig);
  },
};
