import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const bathroomCabinetItem: FurnitureCatalogItem = {
  id: "bathroom_cabinet",
  labelKey: "furniture.item.bathroom_cabinet",
  category: "bathroom",
  defaultWidthM: 0.6,
  defaultDepthM: 0.22,
  defaultHeightM: 0.7,
  defaultColor: "#e6eaef",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: true,
  defaultElevationM: 1.25,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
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
        strokeWidth: 0.02,
      },
      // Mirror front band along +Y face
      {
        kind: "line",
        x1: -w * 0.46,
        y1: d / 2 - 0.025,
        x2: w * 0.46,
        y2: d / 2 - 0.025,
        stroke: "#7aa9c7",
        strokeWidth: 0.024,
      },
      // Center door split
      {
        kind: "line",
        x1: 0,
        y1: d / 2 - 0.06,
        x2: 0,
        y2: d / 2,
        stroke: accentColor,
        strokeWidth: 0.014,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#e6eaef", theme);
    const mirrorMat = rig.custom(theme === "dark" ? "#5c758a" : "#c6dae8");

    // Cabinet box anchored at y = 0..h
    addBox(group, w, h, d * 0.9, 0, h / 2, -d * 0.05, rig.primary);
    // Double mirror-front doors on +Z face
    const doorW = (w * 0.96) / 2;
    for (const sx of [-1, 1]) {
      addBox(
        group,
        doorW - 0.012,
        h - 0.02,
        0.018,
        sx * (doorW / 2),
        h / 2,
        d * 0.4 + 0.01,
        mirrorMat,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
