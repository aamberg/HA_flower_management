import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const officeChairItem: FurnitureCatalogItem = {
  id: "office_chair",
  labelKey: "furniture.item.office_chair",
  category: "seating",
  defaultWidthM: 0.62,
  defaultDepthM: 0.62,
  defaultHeightM: 1.05,
  defaultColor: "#4a525d",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const seatW = w * 0.78;
    const seatD = d * 0.74;
    const armW = Math.min(0.065, w * 0.12);
    const backD = Math.min(0.09, d * 0.16);
    return [
      // Base subtle star ring
      {
        kind: "circle",
        cx: 0,
        cy: 0,
        r: Math.min(w, d) * 0.44,
        fill: "none",
        stroke: strokeColor,
        strokeWidth: 0.012,
        opacity: 0.4,
      },
      // Seat cushion
      {
        kind: "rect",
        x: -seatW / 2,
        y: -seatD / 2 + 0.04,
        width: seatW,
        height: seatD,
        rx: 0.06,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      // Armrests
      {
        kind: "rect",
        x: -w / 2 + 0.02,
        y: -seatD * 0.32,
        width: armW,
        height: seatD * 0.62,
        rx: 0.02,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.012,
      },
      {
        kind: "rect",
        x: w / 2 - 0.02 - armW,
        y: -seatD * 0.32,
        width: armW,
        height: seatD * 0.62,
        rx: 0.02,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.012,
      },
      // Backrest at -Y
      {
        kind: "rect",
        x: -seatW * 0.46,
        y: -d / 2 + 0.02,
        width: seatW * 0.92,
        height: backD,
        rx: 0.03,
        fill: accentColor,
        stroke: strokeColor,
        strokeWidth: 0.016,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#4a525d", theme);
    const wheelR = 0.025;
    const baseY = wheelR * 2;
    const seatY = Math.min(0.48, h * 0.46);
    const seatThick = 0.07;
    const seatW = w * 0.78;
    const seatD = d * 0.74;
    const backH = Math.max(0.28, h - seatY - seatThick * 0.2);

    // 5-star caster base anchored at y = 0
    const legLen = Math.min(w, d) * 0.44;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const spoke = new THREE.Group();
      spoke.rotation.y = a;
      addBox(spoke, 0.036, 0.028, legLen, 0, baseY + 0.014, legLen / 2, rig.neutralDark);
      addCylinder(spoke, wheelR, wheelR, 0.026, 0, wheelR, legLen - 0.02, rig.neutralDark, 8);
      group.add(spoke);
    }

    // Center hydraulic column
    addCylinder(
      group,
      0.028,
      0.032,
      seatY - baseY - seatThick / 2,
      0,
      baseY + (seatY - baseY - seatThick / 2) / 2,
      0,
      rig.neutralDark,
      10,
    );

    // Seat cushion
    addBox(group, seatW, seatThick, seatD, 0, seatY, 0.02, rig.primary);

    // Armrests
    const armH = 0.2;
    for (const sx of [-1, 1]) {
      const ax = sx * (seatW / 2 + 0.035);
      addBox(group, 0.03, armH, 0.04, ax, seatY + armH / 2, -0.02, rig.neutralDark);
      addBox(group, 0.055, 0.028, seatD * 0.56, ax, seatY + armH, 0.01, rig.accent);
    }

    // Backrest spine + cushioned back flush at y = h on -Z side
    addBox(
      group,
      0.05,
      backH * 0.55,
      0.04,
      0,
      seatY + backH * 0.22,
      -seatD / 2 - 0.01,
      rig.neutralDark,
    );
    addBox(
      group,
      seatW * 0.88,
      backH * 0.86,
      0.065,
      0,
      h - backH * 0.43,
      -seatD / 2 + 0.01,
      rig.primary,
    );

    return finalizeFurnitureMesh(group, rig);
  },
};
