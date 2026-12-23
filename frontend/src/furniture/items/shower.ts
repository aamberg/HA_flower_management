import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const showerItem: FurnitureCatalogItem = {
  id: "shower",
  labelKey: "furniture.item.shower",
  category: "bathroom",
  defaultWidthM: 0.9,
  defaultDepthM: 0.9,
  defaultHeightM: 2.1,
  defaultColor: "#e4ebf0",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    return [
      // Floor tray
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
      // Glass enclosure corner lines (+X and +Y)
      {
        kind: "line",
        x1: w / 2 - 0.02,
        y1: -d / 2,
        x2: w / 2 - 0.02,
        y2: d / 2 - 0.02,
        stroke: "#6ba4c4",
        strokeWidth: 0.028,
      },
      {
        kind: "line",
        x1: -w / 2,
        y1: d / 2 - 0.02,
        x2: w / 2 - 0.02,
        y2: d / 2 - 0.02,
        stroke: "#6ba4c4",
        strokeWidth: 0.028,
      },
      // Drain crosslines
      {
        kind: "line",
        x1: -w * 0.42,
        y1: -d * 0.42,
        x2: w * 0.42,
        y2: d * 0.42,
        stroke: accentColor,
        strokeWidth: 0.012,
        opacity: 0.45,
      },
      {
        kind: "line",
        x1: w * 0.42,
        y1: -d * 0.42,
        x2: -w * 0.42,
        y2: d * 0.42,
        stroke: accentColor,
        strokeWidth: 0.012,
        opacity: 0.45,
      },
      // Drain
      {
        kind: "circle",
        cx: 0,
        cy: 0,
        r: 0.04,
        fill: accentColor,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#e4ebf0", theme);
    const chromeMat = rig.custom("#b0bac4");
    const glassMat = rig.custom("#b9d8e8");
    glassMat.transparent = true;
    glassMat.opacity = theme === "dark" ? 0.28 : 0.34;
    glassMat.depthWrite = false;

    const trayH = 0.09;
    const glassH = Math.max(0.4, h - trayH);
    const glassCenterY = trayH + glassH / 2;

    // Shower tray anchored at y = 0
    addBox(group, w, trayH, d, 0, trayH / 2, 0, rig.primary);
    // Drain
    addCylinder(group, 0.04, 0.04, 0.01, 0, trayH + 0.002, 0, rig.neutralDark, 10);

    // Semi-transparent low-poly glass panels on +X and +Z sides
    addBox(group, 0.018, glassH, d - 0.02, w / 2 - 0.015, glassCenterY, 0, glassMat);
    addBox(group, w - 0.02, glassH, 0.018, 0, glassCenterY, d / 2 - 0.015, glassMat);

    // Slim aluminum top frame rails & corner post
    addBox(group, 0.026, 0.026, d, w / 2 - 0.015, h - 0.013, 0, chromeMat);
    addBox(group, w, 0.026, 0.026, 0, h - 0.013, d / 2 - 0.015, chromeMat);
    addBox(group, 0.026, glassH, 0.026, w / 2 - 0.015, glassCenterY, d / 2 - 0.015, chromeMat);

    // Showerhead column on -Z wall side
    addCylinder(group, 0.014, 0.014, h * 0.78, 0, trayH + h * 0.39, -d / 2 + 0.04, chromeMat, 8);
    addBox(group, 0.02, 0.02, 0.24, 0, h - 0.16, -d / 2 + 0.15, chromeMat);
    addCylinder(group, 0.075, 0.075, 0.018, 0, h - 0.175, -d / 2 + 0.26, chromeMat, 12);

    return finalizeFurnitureMesh(group, rig);
  },
};
