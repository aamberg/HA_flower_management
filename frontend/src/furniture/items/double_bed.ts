import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const doubleBedItem: FurnitureCatalogItem = {
  id: "double_bed",
  labelKey: "furniture.item.double_bed",
  category: "bedroom",
  defaultWidthM: 1.8,
  defaultDepthM: 2.0,
  defaultHeightM: 0.95,
  defaultColor: "#7e8fa6",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, highlightColor, strokeColor }) {
    const pillowW = Math.min(0.68, w * 0.39);
    const pillowD = Math.min(0.36, d * 0.19);
    const headD = Math.min(0.14, d * 0.075);
    return [
      // Bed frame outer
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: d,
        rx: 0.05,
        fill: "#efeae2",
        stroke: strokeColor,
        strokeWidth: 0.028,
      },
      // Wide padded headboard bar at -Y
      {
        kind: "rect",
        x: -w / 2,
        y: -d / 2,
        width: w,
        height: headD,
        rx: 0.025,
        fill: accentColor,
      },
      // 2 pillows near headboard
      {
        kind: "rect",
        x: -w * 0.44,
        y: -d / 2 + headD + 0.05,
        width: pillowW,
        height: pillowD,
        rx: 0.04,
        fill: "#ffffff",
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      {
        kind: "rect",
        x: w * 0.44 - pillowW,
        y: -d / 2 + headD + 0.05,
        width: pillowW,
        height: pillowD,
        rx: 0.04,
        fill: "#ffffff",
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      // Blanket covering lower 62% of bed
      {
        kind: "rect",
        x: -w / 2 + 0.03,
        y: -d * 0.08,
        width: Math.max(0.1, w - 0.06),
        height: d * 0.56,
        rx: 0.03,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.014,
      },
      // Folded sheet cuff
      {
        kind: "rect",
        x: -w / 2 + 0.03,
        y: -d * 0.08,
        width: Math.max(0.1, w - 0.06),
        height: Math.min(0.18, d * 0.1),
        fill: highlightColor,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#7e8fa6", theme);
    const frameH = Math.min(0.28, h * 0.34);
    const legH = Math.min(0.1, h * 0.12);
    const mattressH = Math.min(0.22, h * 0.28);
    const headD = Math.min(0.12, d * 0.07);
    const mattressTopY = legH + frameH * 0.72 + mattressH;

    // 4 frame legs anchored at y = 0
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          group,
          0.07,
          legH,
          0.07,
          sx * (w / 2 - 0.1),
          legH / 2,
          sz * (d / 2 - 0.1),
          rig.neutralDark,
        );
      }
    }

    // Bed frame box
    addBox(group, w, frameH, d, 0, legH + frameH / 2, 0, rig.accent);
    // Wider headboard flush at y = h on -Z side
    addBox(group, w + 0.08, h, headD, 0, h / 2, -d / 2 + headD / 2, rig.accent);
    // White mattress
    addBox(
      group,
      w - 0.08,
      mattressH,
      d - headD - 0.06,
      0,
      mattressTopY - mattressH / 2,
      headD / 2,
      rig.neutralLight,
    );
    // Blanket layer over lower 60%
    addBox(
      group,
      w - 0.04,
      0.045,
      d * 0.6,
      0,
      mattressTopY + 0.015,
      d * 0.18,
      rig.primary,
    );
    // Folded cuff
    addBox(
      group,
      w - 0.03,
      0.05,
      Math.min(0.18, d * 0.1),
      0,
      mattressTopY + 0.022,
      -d * 0.06,
      rig.highlight,
    );
    // 2 pillows near headboard
    const pillowW = Math.min(0.64, w * 0.36);
    const pillowD = Math.min(0.34, d * 0.18);
    for (const sx of [-1, 1]) {
      addBox(
        group,
        pillowW,
        0.1,
        pillowD,
        sx * (w * 0.22),
        mattressTopY + 0.05,
        -d / 2 + headD + pillowD * 0.65,
        rig.neutralLight,
      );
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
