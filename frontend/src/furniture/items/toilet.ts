import * as THREE from "three";
import {
  addBox,
  addCylinder,
  createFurnitureMaterialRig,
  finalizeFurnitureMesh,
} from "../materials";
import type { FurnitureCatalogItem } from "../types";

export const toiletItem: FurnitureCatalogItem = {
  id: "toilet",
  labelKey: "furniture.item.toilet",
  category: "bathroom",
  defaultWidthM: 0.4,
  defaultDepthM: 0.68,
  defaultHeightM: 0.78,
  defaultColor: "#f0f2f4",
  defaultCanPlaceFlowers: false,
  defaultCanWallMount: false,
  render2D({ width_m: w, depth_m: d, primaryColor, accentColor, strokeColor }) {
    const tankD = d * 0.28;
    return [
      // Cistern tank at -Y
      {
        kind: "rect",
        x: -w * 0.46,
        y: -d / 2,
        width: w * 0.92,
        height: tankD,
        rx: 0.03,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      // Bowl / seat ellipse extending toward +Y
      {
        kind: "ellipse",
        cx: 0,
        cy: d * 0.1,
        rx: w * 0.46,
        ry: d * 0.38,
        fill: primaryColor,
        stroke: strokeColor,
        strokeWidth: 0.022,
      },
      // Inner seat ring
      {
        kind: "ellipse",
        cx: 0,
        cy: d * 0.11,
        rx: w * 0.31,
        ry: d * 0.25,
        fill: accentColor,
        opacity: 0.22,
        stroke: strokeColor,
        strokeWidth: 0.012,
      },
    ];
  },
  build3D({ width_m: w, depth_m: d, height_m: h, color, theme }) {
    const group = new THREE.Group();
    const rig = createFurnitureMaterialRig(color, "#f0f2f4", theme);
    const seatH = Math.min(0.42, h * 0.54);
    const tankD = d * 0.26;

    // Pedestal base anchored at y = 0
    addCylinder(
      group,
      w * 0.3,
      w * 0.26,
      seatH - 0.06,
      0,
      (seatH - 0.06) / 2,
      d * 0.06,
      rig.primary,
      12,
    );
    // Bowl body
    const bowl = addCylinder(
      group,
      w * 0.44,
      w * 0.32,
      0.22,
      0,
      seatH - 0.11,
      d * 0.1,
      rig.primary,
      14,
    );
    bowl.scale.set(1, 1, 1.2);
    // Closed lid/seat cap
    const lid = addCylinder(
      group,
      w * 0.46,
      w * 0.46,
      0.035,
      0,
      seatH + 0.015,
      d * 0.1,
      rig.highlight,
      14,
    );
    lid.scale.set(1, 1, 1.22);
    // Cistern tank at -Z flush to y = h
    addBox(
      group,
      w * 0.9,
      h - 0.22,
      tankD,
      0,
      0.22 + (h - 0.22) / 2,
      -d / 2 + tankD / 2,
      rig.primary,
    );
    // Flush button on top
    addCylinder(group, 0.025, 0.025, 0.012, 0, h + 0.002, -d / 2 + tankD / 2, rig.neutralDark, 8);

    return finalizeFurnitureMesh(group, rig);
  },
};
