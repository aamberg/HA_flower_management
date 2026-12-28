import * as THREE from "three";
import { addBox, createFurnitureMaterialRig, finalizeFurnitureMesh } from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const diningTableItem: FurnitureCatalogItem = {
  id: "dining_table",
  labelKey: "furniture.item.dining_table",
  category: "tables",
  defaultWidthM: 1.6,
  defaultDepthM: 0.9,
  defaultHeightM: 0.75,
  defaultColor: "#a47a51",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const legInset = Math.min(w, d) * 0.14;
    const legR = Math.min(0.04, Math.min(w, d) * 0.05);
    return [
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.04,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.025,
      },
      // Inner subtle tabletop plank lines
      {
        kind: "line",
        x1: -w / 2 + 0.04,
        y1: -d * 0.17,
        x2: w / 2 - 0.04,
        y2: -d * 0.17,
        stroke: accentColor,
        strokeWidth: 0.012,
        opacity: 0.45,
      },
      {
        kind: "line",
        x1: -w / 2 + 0.04,
        y1: d * 0.17,
        x2: w / 2 - 0.04,
        y2: d * 0.17,
        stroke: accentColor,
        strokeWidth: 0.012,
        opacity: 0.45,
      },
      // 4 subtle corner leg hints
      {
        kind: "circle",
        cx: -w / 2 + legInset,
        cy: -d / 2 + legInset,
        r: legR,
        fill: accentColor,
        opacity: 0.5,
      },
      {
        kind: "circle",
        cx: w / 2 - legInset,
        cy: -d / 2 + legInset,
        r: legR,
        fill: accentColor,
        opacity: 0.5,
      },
      {
        kind: "circle",
        cx: -w / 2 + legInset,
        cy: d / 2 - legInset,
        r: legR,
        fill: accentColor,
        opacity: 0.5,
      },
      {
        kind: "circle",
        cx: w / 2 - legInset,
        cy: d / 2 - legInset,
        r: legR,
        fill: accentColor,
        opacity: 0.5,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#a47a51", theme);
    const topThick = Math.min(0.055, h * 0.12);
    const apronH = Math.min(0.07, h * 0.14);
    const legH = h - topThick;
    const legW = Math.min(0.065, Math.min(w, d) * 0.1);
    const insetX = Math.min(0.11, w * 0.14);
    const insetZ = Math.min(0.11, d * 0.14);

    // Tabletop flush at y = h
    addBox(group, w, topThick, d, 0, h - topThick / 2, 0, rig.primary);
    // Apron rails
    addBox(
      group,
      Math.max(0.04, w - insetX * 2),
      apronH,
      Math.max(0.04, d - insetZ * 2),
      0,
      h - topThick - apronH / 2,
      0,
      rig.accent,
    );
    // 4 tapered-feel corner legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          legW,
          legH,
          legW,
          sx * (w / 2 - insetX),
          legH / 2,
          sz * (d / 2 - insetZ),
          rig.accent,
        );
      }
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
