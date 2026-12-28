import * as THREE from "three";
import { addBox, createFurnitureMaterialRig, finalizeFurnitureMesh } from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const pcMonitorItem: FurnitureCatalogItem = {
  id: "pc_monitor",
  labelKey: "furniture.item.pc_monitor",
  category: "electronics",
  defaultWidthM: 0.6,
  defaultDepthM: 0.22,
  defaultHeightM: 0.45,
  defaultColor: "#333942",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  snapToFurnitureSurface: true,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const baseW = w * 0.42;
    const baseD = d * 0.78;
    const panelD = Math.min(0.04, d * 0.22);
    return [
      // Stand base
      {
        kind: "rect",
        x: -baseW / 2,
        y: -baseD / 2,
        width: baseW,
        height: baseD,
        rx: 0.015,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.012,
      },
      // Monitor panel
      {
        kind: "rect",
        x: -w / 2,
        y: -d * 0.28,
        width: w,
        height: panelD,
        rx: 0.01,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.015,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#333942", theme);
    const screenMat = rig.custom("#1f2b3a");
    const baseH = 0.014;
    const panelThick = 0.028;
    const panelH = h * 0.74;
    const panelCenterY = h - panelH / 2;

    // Base plate anchored at y = 0
    addBox(group, w * 0.4, baseH, d * 0.85, 0, baseH / 2, 0, rig.neutralDark);
    // Vertical stand arm at -Z side
    addBox(
      group,
      0.045,
      panelCenterY - baseH,
      0.028,
      0,
      baseH + (panelCenterY - baseH) / 2,
      -d * 0.24,
      rig.neutralDark,
    );
    // Monitor bezel flush at y = h
    addBox(group, w, panelH, panelThick, 0, panelCenterY, -d * 0.14, rig.primary);
    // Screen surface facing +Z
    addBox(
      group,
      w * 0.94,
      panelH * 0.9,
      0.006,
      0,
      panelCenterY,
      -d * 0.14 + panelThick / 2 + 0.002,
      screenMat,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
