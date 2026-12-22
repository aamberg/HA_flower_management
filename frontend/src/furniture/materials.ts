/**
 * Shared color derivation, Dark Mode adaptation, lightweight geometry helpers,
 * and resource disposal utilities for procedural furniture items.
 */

import * as THREE from "three";
import { normalizeHexColor } from "../api/status";
import type { ThemeMode } from "../api/types";
import type { BuiltFurnitureMesh } from "./types";

export interface DerivedFurniturePalette {
  /** Normalized #rrggbb primary surface color (wood/upholstery). */
  primary: string;
  /** Darker shade for legs, frames, handles, and structural trim. */
  accent: string;
  /** Lighter tint for tabletop sheen, pillows, cushions, or countertops. */
  highlight: string;
  /** Subtle neutral stroke for 2D top-down architectural symbols. */
  stroke: string;
  /** Subtle secondary fabric/detail color (e.g. bedding sheet, metal frame). */
  neutralLight: string;
  /** Dark neutral metal/foot color. */
  neutralDark: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Blend two hex colors (`t = 0` → `a`, `t = 1` → `b`). */
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const clamped = Math.max(0, Math.min(1, t));
  return rgbToHex(
    ar + (br - ar) * clamped,
    ag + (bg - ag) * clamped,
    ab + (bb - ab) * clamped,
  );
}

/** Derive harmonious primary, accent, highlight, and stroke hex colors from a base hex. */
export function deriveFurniturePalette(
  rawColor: string | undefined,
  fallbackHex: string = "#a47a51",
): DerivedFurniturePalette {
  const primary =
    normalizeHexColor(rawColor) ?? normalizeHexColor(fallbackHex) ?? "#a47a51";
  return {
    primary,
    accent: mixHex(primary, "#2b241e", 0.34),
    highlight: mixHex(primary, "#ffffff", 0.22),
    stroke: mixHex(primary, "#1c1917", 0.58),
    neutralLight: "#efeae2",
    neutralDark: "#454c54",
  };
}

/**
 * Compute light and gently dampened Dark Mode Three.js colors so custom
 * furniture colors remain recognizable without glaring in dark themes.
 */
function adaptColorForTheme(hex: string, theme: ThemeMode): THREE.Color {
  const light = new THREE.Color(hex);
  if (theme === "light") {
    return light;
  }
  const darkBase = new THREE.Color(0x2d333d);
  return darkBase.clone().lerp(light, 0.58);
}

export interface FurnitureMaterialRig {
  primary: THREE.MeshLambertMaterial;
  accent: THREE.MeshLambertMaterial;
  highlight: THREE.MeshLambertMaterial;
  neutralLight: THREE.MeshLambertMaterial;
  neutralDark: THREE.MeshLambertMaterial;
  /** Create an additional themed MeshLambertMaterial tracked for theme updates and disposal. */
  custom: (hex: string) => THREE.MeshLambertMaterial;
  applyTheme: (theme: ThemeMode) => void;
  dispose: () => void;
}

/**
 * Create a lightweight set of shared `MeshLambertMaterial`s for one furniture item.
 * Keeps draw calls low and ensures deterministic theme switching and disposal.
 */
export function createFurnitureMaterialRig(
  color: string,
  fallbackHex: string,
  initialTheme: ThemeMode,
): FurnitureMaterialRig {
  const palette = deriveFurniturePalette(color, fallbackHex);
  const tracked: Array<{ mat: THREE.MeshLambertMaterial; hex: string }> = [];

  const register = (hex: string): THREE.MeshLambertMaterial => {
    const mat = new THREE.MeshLambertMaterial({
      color: adaptColorForTheme(hex, initialTheme),
    });
    tracked.push({ mat, hex });
    return mat;
  };

  const primary = register(palette.primary);
  const accent = register(palette.accent);
  const highlight = register(palette.highlight);
  const neutralLight = register(palette.neutralLight);
  const neutralDark = register(palette.neutralDark);

  return {
    primary,
    accent,
    highlight,
    neutralLight,
    neutralDark,
    custom: (hex: string) => register(hex),
    applyTheme(theme: ThemeMode) {
      for (const entry of tracked) {
        entry.mat.color.copy(adaptColorForTheme(entry.hex, theme));
      }
    },
    dispose() {
      for (const entry of tracked) {
        entry.mat.dispose();
      }
      tracked.length = 0;
    },
  };
}

/** Helper to add a box mesh to a group, positioned by its center coordinates. */
export function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  yCenter: number,
  z: number,
  material: THREE.Material,
): THREE.Mesh {
  const geom = new THREE.BoxGeometry(
    Math.max(0.005, w),
    Math.max(0.005, h),
    Math.max(0.005, d),
  );
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.set(x, yCenter, z);
  parent.add(mesh);
  return mesh;
}

/** Helper to add a cylinder mesh to a group, positioned by its center coordinates. */
export function addCylinder(
  parent: THREE.Object3D,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  x: number,
  yCenter: number,
  z: number,
  material: THREE.Material,
  radialSegments: number = 10,
): THREE.Mesh {
  const geom = new THREE.CylinderGeometry(
    Math.max(0.004, radiusTop),
    Math.max(0.004, radiusBottom),
    Math.max(0.005, height),
    radialSegments,
  );
  const mesh = new THREE.Mesh(geom, material);
  mesh.position.set(x, yCenter, z);
  parent.add(mesh);
  return mesh;
}

/** Dispose all geometries inside a `THREE.Group` tree and call material rig disposal. */
export function finalizeFurnitureMesh(
  group: THREE.Group,
  rig: FurnitureMaterialRig,
): BuiltFurnitureMesh {
  return {
    group,
    applyTheme: (theme: ThemeMode) => rig.applyTheme(theme),
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      rig.dispose();
    },
  };
}
