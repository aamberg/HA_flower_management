import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const deskItem: FurnitureCatalogItem = {
  id: "desk",
  labelKey: "furniture.item.desk",
  category: "tables",
  defaultWidthM: 1.4,
  defaultDepthM: 0.7,
  defaultHeightM: 0.75,
  defaultColor: "#b5916b",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, highlightColor, strokeColor }) {
    const drawerW = w * 0.28;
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
      // Drawer pedestal hint on right side
      {
        kind: "rect",
        x: w / 2 - drawerW - 0.03,
        y: -d / 2 + 0.04,
        width: drawerW,
        height: Math.max(0.05, d - 0.08),
        rx: 0.015,
        fill: accentColor,
        opacity: 0.28,
      },
      // Subtle desk mat hint
      {
        kind: "rect",
        x: -w * 0.28,
        y: -d * 0.12,
        width: w * 0.36,
        height: d * 0.42,
        rx: 0.02,
        fill: highlightColor,
        opacity: 0.45,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#b5916b", theme);
    const topThick = Math.min(0.04, h * 0.09);
    const bodyH = h - topThick;
    const pedW = Math.min(0.4, w * 0.3);
    const legW = 0.042;
    const legInsetX = Math.min(0.07, w * 0.12);
    const legInsetZ = Math.min(0.07, d * 0.14);

    // Desktop flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.primary);
    // Right drawer pedestal anchored at y = 0
    addBox(
      group,
      pedW,
      bodyH,
      d * 0.9,
      w / 2 - pedW / 2 - 0.03,
      bodyH / 2,
      0,
      rig.accent,
    );
    // 2 drawer pulls on front (+Z)
    for (const frac of [0.35, 0.72]) {
      addBox(
        group,
        pedW * 0.38,
        0.016,
        0.02,
        w / 2 - pedW / 2 - 0.03,
        bodyH * frac,
        d * 0.45 + 0.01,
        rig.neutralDark,
      );
    }
    // 2 slim metal legs on left side
    for (const sz of [-1, 1]) {
      addBox(
        group,
        legW,
        bodyH,
        legW,
        -w / 2 + legInsetX,
        bodyH / 2,
        sz * (d / 2 - legInsetZ),
        rig.neutralDark,
      );
    }
    // Left cross-brace
    addBox(
      group,
      legW * 0.6,
      0.03,
      Math.max(0.05, d - legInsetZ * 2),
      -w / 2 + legInsetX,
      bodyH * 0.25,
      0,
      rig.neutralDark,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
