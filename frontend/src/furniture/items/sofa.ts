import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const sofaItem: FurnitureCatalogItem = {
  id: "sofa",
  labelKey: "furniture.item.sofa",
  category: "seating",
  defaultWidthM: 2.1,
  defaultDepthM: 0.92,
  defaultHeightM: 0.82,
  defaultColor: "#6d8278",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, highlightColor, strokeColor }) {
    const armW = Math.min(0.18, w * 0.12);
    const backD = Math.min(0.22, d * 0.26);
    const innerW = Math.max(0.2, w - armW * 2);
    const seatD = Math.max(0.15, d - backD - 0.04);
    const cushionW = innerW / 3;
    return [
      // Outer shell
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.08,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.025,
      },
      // Backrest cushion bar along -Y
      {
        kind: "rect",
        x: -w / 2 + armW * 0.85,
        y: -d / 2 + 0.03,
        width: Math.max(0.1, w - armW * 1.7),
        height: backD,
        rx: 0.05,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      // 3 seat cushions
      ...[0, 1, 2].map((i) => ({
        kind: "rect" as const,
        x: -innerW / 2 + i * cushionW + 0.015,
        y: -d / 2 + backD + 0.02,
        width: Math.max(0.05, cushionW - 0.03),
        height: seatD,
        rx: 0.04,
        fill: highlightColor,
        stroke: strokeColor,
        strokeWidth: 0.012,
      })),
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#6d8278", theme);
    const legH = Math.min(0.1, h * 0.14);
    const armW = Math.min(0.18, w * 0.12);
    const armH = h * 0.68;
    const backD = Math.min(0.22, d * 0.26);
    const seatH = h * 0.34;
    const baseH = h * 0.2;
    const innerW = Math.max(0.2, w - armW * 2);

    // 4 short wooden feet anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.055,
          legH,
          0.055,
          sx * (w / 2 - 0.09),
          legH / 2,
          sz * (d / 2 - 0.09),
          rig.neutralDark,
        );
      }
    }

    // Seat frame base
    addBox(group, w, baseH, d, 0, legH + baseH / 2, 0, rig.accent);
    // Left & right armrests
    addBox(
      group,
      armW,
      armH - legH,
      d * 0.96,
      -w / 2 + armW / 2,
      legH + (armH - legH) / 2,
      0,
      rig.accent,
    );
    addBox(
      group,
      armW,
      armH - legH,
      d * 0.96,
      w / 2 - armW / 2,
      legH + (armH - legH) / 2,
      0,
      rig.accent,
    );
    // Backrest top flush at y = h
    const backH = Math.max(0.12, h - legH - baseH);
    addBox(
      group,
      innerW + 0.02,
      backH,
      backD,
      0,
      legH + baseH + backH / 2,
      -d / 2 + backD / 2,
      rig.primary,
    );

    // 3 plush seat cushions
    const cushionW = innerW / 3;
    const cushionD = Math.max(0.1, d - backD - 0.04);
    for (let i = 0; i < 3; i++) {
      const cx = -innerW / 2 + cushionW * (i + 0.5);
      addBox(
        group,
        cushionW - 0.025,
        seatH * 0.5,
        cushionD,
        cx,
        legH + baseH + seatH * 0.25,
        backD / 2 - 0.01,
        rig.highlight,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
