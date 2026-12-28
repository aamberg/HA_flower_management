import * as THREE from "three";
import { addBox, createFurnitureMaterialRig, finalizeFurnitureMesh } from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const tvItem: FurnitureCatalogItem = {
  id: "tv",
  labelKey: "furniture.item.tv",
  category: "electronics",
  defaultWidthM: 1.2,
  defaultDepthM: 0.1,
  defaultHeightM: 0.72,
  defaultColor: "#2c3138",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: true,
  snapToFurnitureSurface: true,
  render2D({ width_m: w, depth_m: d, primaryColor, strokeColor }) {
    const panelD = Math.min(0.05, d * 0.5);
    return [
      // Stand footprint
      {
        kind: "rect",
        x: -w * 0.26,
        y: -d / 2,
        width: w * 0.52,
        height: d,
        rx: 0.015,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.012,
        opacity: 0.65,
      },
      // Wide slim TV panel near -Y back
      {
        kind: "rect",
        x: -w / 2,
        y: -panelD / 2,
        width: w,
        height: panelD,
        rx: 0.012,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.018,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#2c3138", theme);
    const screenMat = rig.custom("#1a2029");
    const panelThick = Math.min(0.045, d * 0.45);
    const footH = 0.018;
    const standNeckH = Math.min(0.08, h * 0.12);
    const panelH = Math.max(0.18, h - footH - standNeckH * 0.6);
    const panelCenterY = h - panelH / 2;

    // Low base foot anchored at y = 0
    addBox(group, w * 0.46, footH, d, 0, footH / 2, 0, rig.neutralDark);
    // Neck supporting the TV panel
    addBox(
      group,
      w * 0.1,
      standNeckH,
      panelThick,
      0,
      footH + standNeckH / 2,
      -d * 0.1,
      rig.neutralDark,
    );
    // Outer bezel panel flush at y = h
    addBox(group, w, panelH, panelThick, 0, panelCenterY, -d * 0.1, rig.primary);
    // Recessed screen surface facing +Z
    addBox(
      group,
      w * 0.96,
      panelH * 0.92,
      0.008,
      0,
      panelCenterY,
      -d * 0.1 + panelThick / 2 + 0.002,
      screenMat,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
