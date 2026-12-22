import * as THREE from "three";
import {
  addBox,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const bookshelfItem: FurnitureCatalogItem = {
  id: "bookshelf",
  labelKey: "furniture.item.bookshelf",
  category: "storage",
  defaultWidthM: 0.9,
  defaultDepthM: 0.34,
  defaultHeightM: 1.8,
  defaultColor: "#7a5e44",
  defaultCanPlaceFlowers: true,
  defaultCanWallMount: true,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const innerH = Math.max(0.06, d - 0.06);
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
        strokeWidth: 0.024,
      },
      // Back panel hint at -Y
      {
        kind: "rect",
        x: -w / 2 + 0.02,
        y: -d / 2 + 0.015,
        width: Math.max(0.04, w - 0.04),
        height: 0.03,
        fill: accentColor,
      },
      // Subtle book spine blocks inside top view
      {
        kind: "rect",
        x: -w * 0.36,
        y: -d / 2 + 0.06,
        width: w * 0.24,
        height: innerH * 0.6,
        fill: "#6e8772",
        opacity: 0.65,
      },
      {
        kind: "rect",
        x: w * 0.08,
        y: -d / 2 + 0.06,
        width: w * 0.26,
        height: innerH * 0.55,
        fill: "#b87c60",
        opacity: 0.65,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#7a5e44", theme);
    const panelT = Math.min(0.03, w * 0.06);
    const backT = 0.018;
    const bookSage = rig.custom("#6e8772");
    const bookClay = rig.custom("#b87c60");
    const bookSlate = rig.custom("#62778c");

    // Left & right upright side panels
    addBox(group, panelT, h, d, -w / 2 + panelT / 2, h / 2, 0, rig.primary);
    addBox(group, panelT, h, d, w / 2 - panelT / 2, h / 2, 0, rig.primary);
    // Back panel (-Z)
    addBox(
      group,
      w - panelT * 2,
      h,
      backT,
      0,
      h / 2,
      -d / 2 + backT / 2,
      rig.accent,
    );

    // 5 horizontal shelves (bottom plinth to top cap flush at y = h)
    const shelfCount = 5;
    const innerW = Math.max(0.05, w - panelT * 2);
    for (let i = 0; i < shelfCount; i++) {
      const yTop = ((i + 1) / shelfCount) * h;
      const shelfY = i === 0 ? panelT / 2 : yTop - panelT / 2;
      addBox(
        group,
        innerW,
        panelT,
        d - backT,
        0,
        shelfY,
        backT / 2,
        i === shelfCount - 1 ? rig.highlight : rig.primary,
      );
      // Add a small low-poly cluster of books on middle shelves
      if (i > 0 && i < shelfCount - 1) {
        const shelfFloorY = yTop - panelT - ((1 / shelfCount) * h - panelT);
        const bookH = Math.min(0.24, (h / shelfCount) * 0.68);
        const bookMat = i === 1 ? bookSage : i === 2 ? bookClay : bookSlate;
        const bx = i % 2 === 0 ? -innerW * 0.22 : innerW * 0.2;
        addBox(
          group,
          innerW * 0.34,
          bookH,
          d * 0.62,
          bx,
          shelfFloorY + bookH / 2 + panelT,
          0.01,
          bookMat,
        );
      }
    }

    return finalizeFurnitureMesh(group, rig);
  },
};
