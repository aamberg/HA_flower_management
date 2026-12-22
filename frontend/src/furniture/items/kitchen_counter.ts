import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const kitchenCounterItem: FurnitureCatalogItem = {
  id: "kitchen_counter",
  labelKey: "furniture.item.kitchen_counter",
  category: "kitchen",
  defaultWidthM: 1.8,
  defaultDepthM: 0.65,
  defaultHeightM: 0.9,
  defaultColor: "#d6cfc4",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const sinkW = Math.min(0.48, w * 0.32);
    const sinkD = Math.min(0.38, d * 0.6);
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
      // Subtle front overhang seam
      {
        kind: "line",
        x1: -w / 2 + 0.02,
        y1: d / 2 - 0.04,
        x2: w / 2 - 0.02,
        y2: d / 2 - 0.04,
        stroke: accentColor,
        strokeWidth: 0.014,
        opacity: 0.55,
      },
      // Minimal sink basin outline on left half
      {
        kind: "rect",
        x: -w * 0.35,
        y: -sinkD / 2,
        width: sinkW,
        height: sinkD,
        rx: 0.03,
        fill: accentColor,
        opacity: 0.25,
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      {
        kind: "circle",
        cx: -w * 0.35 + sinkW / 2,
        cy: 0,
        r: 0.035,
        fill: strokeColor,
        opacity: 0.55,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#d6cfc4", theme);
    const plinthH = Math.min(0.1, h * 0.14);
    const topThick = Math.min(0.045, h * 0.08);
    const bodyH = Math.max(0.08, h - plinthH - topThick);
    const bodyCenterY = plinthH + bodyH / 2;

    // Recessed toe-kick plinth anchored at y = 0
    addBox(
      group,
      w * 0.98,
      plinthH,
      d * 0.84,
      0,
      plinthH / 2,
      -d * 0.06,
      rig.neutralDark,
    );
    // Lower cabinet body
    addBox(group, w * 0.98, bodyH, d * 0.94, 0, bodyCenterY, -0.01, rig.primary);
    // Countertop slab flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);

    // Subtle cabinet door divisions & handles on +Z face
    const doors = 3;
    const doorW = (w * 0.94) / doors;
    for (let i = 0; i < doors; i++) {
      const dx = -w * 0.47 + doorW * (i + 0.5);
      addBox(
        group,
        Math.max(0.05, doorW - 0.014),
        bodyH * 0.9,
        0.015,
        dx,
        bodyCenterY,
        d * 0.46 + 0.008,
        rig.accent,
      );
      addBox(
        group,
        0.08,
        0.014,
        0.02,
        dx,
        bodyCenterY + bodyH * 0.25,
        d * 0.46 + 0.024,
        rig.neutralDark,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
