import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const diningChairItem: FurnitureCatalogItem = {
  id: "dining_chair",
  labelKey: "furniture.item.dining_chair",
  category: "seating",
  defaultWidthM: 0.46,
  defaultDepthM: 0.48,
  defaultHeightM: 0.85,
  defaultColor: "#a47a51",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const backD = Math.min(0.08, d * 0.18);
    return [
      // Seat pan
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2 + backD * 0.4,
        width: w,
        height: d - backD * 0.4,
        rx: 0.04,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      // Backrest rail at -Y
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: backD,
        rx: 0.02,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.016,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#a47a51", theme);
    const seatH = Math.min(0.46, h * 0.54);
    const seatThick = 0.045;
    const legH = seatH - seatThick;
    const legSize = 0.032;
    const insetX = Math.min(0.045, w * 0.12);
    const insetZ = Math.min(0.045, d * 0.12);
    const backThick = 0.038;
    const backH = Math.max(0.15, h - seatH);

    // 4 legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          legSize,
          legH,
          legSize,
          sx * (w / 2 - insetX),
          legH / 2,
          sz * (d / 2 - insetZ),
          rig.accent,
        );
      }
    }

    // Seat
    addBox(group, w, seatThick, d, 0, seatH - seatThick / 2, 0, rig.primary);

    // Rear stiles + backrest panel at -Z
    for (const sx of [-1, 1]) {
      addBox(
        group,
        legSize,
        backH,
        legSize,
        sx * (w / 2 - insetX),
        seatH + backH / 2,
        -d / 2 + legSize / 2,
        rig.accent,
      );
    }
    addBox(
      group,
      w * 0.94,
      backH * 0.52,
      backThick,
      0,
      h - backH * 0.26,
      -d / 2 + backThick / 2,
      rig.primary,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
