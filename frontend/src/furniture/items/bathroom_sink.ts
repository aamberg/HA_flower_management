import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const bathroomSinkItem: FurnitureCatalogItem = {
  id: "bathroom_sink",
  labelKey: "furniture.item.bathroom_sink",
  category: "bathroom",
  defaultWidthM: 0.6,
  defaultDepthM: 0.48,
  defaultHeightM: 0.85,
  defaultColor: "#e8ecef",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.03,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.024,
      },
      // Ceramic basin
      {
        kind: "ellipse",
        cx: 0,
        cy: 0.03,
        rx: w * 0.36,
        ry: d * 0.3,
        fill: "#ffffff",
        stroke: strokeColor,
        strokeWidth: 0.016,
      },
      // Drain
      {
        kind: "circle",
        cx: 0,
        cy: 0.03,
        r: 0.028,
        fill: accentColor,
      },
      // Faucet
      {
        kind: "line",
        x1: 0,
        y1: -d * 0.38,
        x2: 0,
        y2: -d * 0.14,
        stroke: strokeColor,
        strokeWidth: 0.026,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#e8ecef", theme);
    const chromeMat = rig.custom("#b8c2cc");
    const plinthH = 0.08;
    const topThick = 0.045;
    const bodyH = h - plinthH - topThick;

    // Vanity plinth anchored at y = 0
    addBox(group, w * 0.94, plinthH, d * 0.84, 0, plinthH / 2, -d * 0.05, rig.neutralDark);
    // Under-sink cabinet
    addBox(group, w * 0.96, bodyH, d * 0.92, 0, plinthH + bodyH / 2, -0.01, rig.primary);
    // Double doors seam + handles on +Z face
    for (const sx of [-1, 1]) {
      addBox(
        group,
        w * 0.45,
        bodyH * 0.88,
        0.016,
        sx * w * 0.23,
        plinthH + bodyH / 2,
        d * 0.45 + 0.008,
        rig.accent,
      );
      addBox(
        group,
        0.014,
        0.08,
        0.022,
        sx * 0.04,
        plinthH + bodyH * 0.65,
        d * 0.45 + 0.024,
        chromeMat,
      );
    }
    // Ceramic countertop flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.highlight);
    // Subtle recessed basin rim
    const basin = addCylinder(
      group,
      w * 0.32,
      w * 0.26,
      0.014,
      0,
      h + 0.003,
      0.02,
      rig.custom("#d8e3ec"),
      14,
    );
    basin.scale.set(1, 1, 0.78);
    // Drain dot
    addCylinder(group, 0.024, 0.024, 0.016, 0, h + 0.004, 0.02, rig.neutralDark, 8);
    // Faucet
    const fz = -d * 0.32;
    addCylinder(group, 0.014, 0.016, 0.12, 0, h + 0.06, fz, chromeMat, 8);
    addBox(group, 0.02, 0.018, 0.11, 0, h + 0.11, fz + 0.05, chromeMat);

    return finalizeFurnitureMesh(group, rig);
  },
};
