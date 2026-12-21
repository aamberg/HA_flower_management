/**
 * Offline procedural pixel-art texture and 2.5D sprite factory for View 3 (Pixel).
 *
 * Generates crisp `THREE.NearestFilter` CanvasTextures with zero external asset
 * URLs or network requests:
 * - Classic terracotta running-bond brick wall tile (64x64) + stone/mortar top cap (32x32)
 * - Classic honey-oak horizontal wooden plank floor tile (64x64)
 * - Subtle pixel courtyard ground mats (Light & Dark)
 * - 32x40 pixel-art plant sprites for all 4 archetypes x 4 pot colors x healthy/overdue
 * - Extensible `PixelSpriteRegistry` so future PlaceableItems (furniture, lamps, sensors)
 *   plug cleanly into the same 2.5D billboard pipeline.
 */

import * as THREE from "three";
import type { PlantArchetype } from "./ProceduralPlantBuilder";

export const BRICK_TILE_METERS = 1.0;
export const WOOD_TILE_METERS = 1.2;
export const GROUND_TILE_METERS = 1.0;
export const PLANT_SPRITE_W = 32;
export const PLANT_SPRITE_H = 40;

export type PixelSpritePainter = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) => void;

export interface PlantSpriteDescriptor {
  archetype: PlantArchetype;
  potIndex: number;
  isOverdue: boolean;
}

interface PotShades {
  light: string;
  mid: string;
  dark: string;
}

const POT_PALETTES: readonly PotShades[] = [
  // Terracotta
  { light: "#df865e", mid: "#c76a43", dark: "#914528" },
  // Cream ceramic
  { light: "#ece6db", mid: "#d4ccc0", dark: "#a39a8c" },
  // Sage ceramic
  { light: "#a8bca9", mid: "#849c86", dark: "#5b715d" },
  // Charcoal slate
  { light: "#77818d", mid: "#58616c", dark: "#3a4048" },
];

interface FoliageShades {
  light: string;
  mid: string;
  dark: string;
  accent: string;
}

const FOLIAGE_HEALTHY_PALETTES: Record<PlantArchetype, FoliageShades> = {
  leafy: {
    light: "#6cc468",
    mid: "#3f944b",
    dark: "#246033",
    accent: "#88da7d",
  },
  tall: {
    light: "#5eb864",
    mid: "#358046",
    dark: "#1f532d",
    accent: "#7fd27c",
  },
  succulent: {
    light: "#7ece94",
    mid: "#4ca06c",
    dark: "#2d6d49",
    accent: "#e58f88",
  },
  trailing: {
    light: "#72c96c",
    mid: "#45994d",
    dark: "#286435",
    accent: "#94df86",
  },
};

const FOLIAGE_OVERDUE_PALETTE: FoliageShades = {
  light: "#c4bc54",
  mid: "#969037",
  dark: "#635f23",
  accent: "#d6cd6e",
};

const OUTLINE_COLOR = "#231b18";

/** Deterministic tiny pseudo-random helper in [0, 1). */
function detRand(seed: number): number {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function configurePixelTexture(
  canvas: HTMLCanvasElement,
  repeat: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function makeCanvas(
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/**
 * Classic running-bond terracotta red brick texture (64x64 px -> 1.0 m x 1.0 m).
 * 8 courses x 4 bricks per tile = 16 px wide x 8 px tall bricks with 1 px mortar.
 */
export function createBrickWallTexture(): THREE.CanvasTexture | null {
  const created = makeCanvas(64, 64);
  if (!created) return null;
  const { canvas, ctx } = created;

  // Base warm lime mortar
  ctx.fillStyle = "#d4c5b2";
  ctx.fillRect(0, 0, 64, 64);

  // Subtle mortar speckle
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const r = detRand(x * 73 + y * 137);
      if (r < 0.16) {
        ctx.fillStyle = "#c5b5a1";
        ctx.fillRect(x, y, 1, 1);
      } else if (r > 0.88) {
        ctx.fillStyle = "#e0d3c2";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  const brickColors = [
    "#b8533b",
    "#aa4833",
    "#c25c42",
    "#9d402f",
    "#b14c37",
    "#be563e",
  ];

  const rows = 8;
  const cols = 4;
  const rowH = 8; // 7px brick + 1px mortar
  const colW = 16; // 15px brick + 1px mortar

  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 1 ? colW / 2 : 0;
    const y = row * rowH;

    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset;
      const wrappedCol = ((col % cols) + cols) % cols;
      const seed = row * 31 + wrappedCol * 17 + 5;
      const color = brickColors[Math.floor(detRand(seed) * brickColors.length)]!;

      // Draw brick body (clipped automatically to 64x64 canvas)
      ctx.fillStyle = color;
      ctx.fillRect(bx, y, colW - 1, rowH - 1);

      // Subtle top highlight & bottom shadow for pixel-art depth
      ctx.fillStyle = "rgba(255, 226, 198, 0.2)";
      ctx.fillRect(bx, y, colW - 1, 1);
      ctx.fillStyle = "rgba(56, 18, 12, 0.26)";
      ctx.fillRect(bx, y + rowH - 2, colW - 1, 1);
      ctx.fillRect(bx + colW - 2, y, 1, rowH - 1);

      // Deterministic pixel grain inside each brick
      for (let g = 0; g < 4; g++) {
        const gx = bx + 1 + Math.floor(detRand(seed + g * 11) * (colW - 3));
        const gy = y + 1 + Math.floor(detRand(seed + g * 23) * (rowH - 3));
        ctx.fillStyle =
          g % 2 === 0
            ? "rgba(255, 214, 184, 0.16)"
            : "rgba(62, 20, 12, 0.22)";
        ctx.fillRect(gx, gy, 1, 1);
      }
    }
  }

  return configurePixelTexture(canvas, true);
}

/**
 * Crisp warm stone/mortar top cross-section texture for wall caps & corner pillars.
 */
export function createWallTopCapTexture(): THREE.CanvasTexture | null {
  const created = makeCanvas(32, 32);
  if (!created) return null;
  const { canvas, ctx } = created;

  ctx.fillStyle = "#6c635c";
  ctx.fillRect(0, 0, 32, 32);

  const tones = ["#786f67", "#625a54", "#847b72", "#58514b"];
  for (let y = 0; y < 32; y += 2) {
    for (let x = 0; x < 32; x += 2) {
      const r = detRand(x * 41 + y * 89 + 7);
      if (r < 0.45) {
        ctx.fillStyle = tones[Math.floor(detRand(x * 13 + y * 59) * tones.length)]!;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  return configurePixelTexture(canvas, true);
}

/**
 * Classic warm honey-oak horizontal wooden plank floor texture (64x64 px -> 1.2 m x 1.2 m).
 */
export function createWoodFloorTexture(): THREE.CanvasTexture | null {
  const created = makeCanvas(64, 64);
  if (!created) return null;
  const { canvas, ctx } = created;

  const plankPalette = ["#c88e54", "#bd8248", "#d0985d", "#b47840"];
  const plankCount = 4;
  const plankH = 16; // 15px wood + 1px dark seam
  const jointOffsets = [8, 36, 20, 50];

  for (let row = 0; row < plankCount; row++) {
    const y = row * plankH;
    const jointX = jointOffsets[row]!;

    // Left plank segment & right plank segment with subtle tone variation
    const leftColor = plankPalette[row % plankPalette.length]!;
    const rightColor = plankPalette[(row + 2) % plankPalette.length]!;

    ctx.fillStyle = leftColor;
    ctx.fillRect(0, y, jointX, plankH - 1);
    ctx.fillStyle = rightColor;
    ctx.fillRect(jointX, y, 64 - jointX, plankH - 1);

    // Subtle top bevel & bottom shadow on each plank
    ctx.fillStyle = "rgba(255, 232, 194, 0.22)";
    ctx.fillRect(0, y, 64, 1);
    ctx.fillStyle = "rgba(82, 44, 18, 0.22)";
    ctx.fillRect(0, y + plankH - 2, 64, 1);

    // Horizontal pixel wood grain streaks
    for (let s = 0; s < 10; s++) {
      const sy = y + 2 + Math.floor(detRand(row * 97 + s * 19) * (plankH - 5));
      const sx = Math.floor(detRand(row * 53 + s * 37) * 52);
      const sw = 6 + Math.floor(detRand(row * 29 + s * 61) * 14);
      ctx.fillStyle =
        s % 2 === 0
          ? "rgba(255, 224, 178, 0.16)"
          : "rgba(104, 58, 26, 0.2)";
      ctx.fillRect(sx, sy, Math.min(sw, 64 - sx), 1);
    }

    // Dark horizontal plank seam
    ctx.fillStyle = "#6c4223";
    ctx.fillRect(0, y + plankH - 1, 64, 1);

    // Vertical plank butt-joint + tiny dowel pegs
    ctx.fillStyle = "#6c4223";
    ctx.fillRect(jointX, y, 1, plankH - 1);
    ctx.fillStyle = "#543118";
    ctx.fillRect((jointX + 2) % 64, y + 3, 1, 1);
    ctx.fillRect((jointX + 2) % 64, y + plankH - 5, 1, 1);
    ctx.fillRect((jointX + 61) % 64, y + 3, 1, 1);
    ctx.fillRect((jointX + 61) % 64, y + plankH - 5, 1, 1);
  }

  const tex = configurePixelTexture(canvas, true);
  tex.repeat.set(1 / WOOD_TILE_METERS, 1 / WOOD_TILE_METERS);
  return tex;
}

/**
 * Subtle dithered courtyard/ground texture surrounding the floorplan in Pixel mode.
 */
export function createPixelGroundTexture(
  theme: "light" | "dark",
): THREE.CanvasTexture | null {
  const created = makeCanvas(32, 32);
  if (!created) return null;
  const { canvas, ctx } = created;

  const base = theme === "dark" ? "#1a2029" : "#c0ccb4";
  const accentA = theme === "dark" ? "#161b23" : "#b5c2a8";
  const accentB = theme === "dark" ? "#212834" : "#cad5bf";

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 32, 32);

  for (let y = 0; y < 32; y += 2) {
    for (let x = 0; x < 32; x += 2) {
      const r = detRand(x * 67 + y * 101 + (theme === "dark" ? 19 : 3));
      if (r < 0.22) {
        ctx.fillStyle = accentA;
        ctx.fillRect(x, y, 2, 2);
      } else if (r > 0.8) {
        ctx.fillStyle = accentB;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  return configurePixelTexture(canvas, true);
}

// ---------------------------------------------------------------------------
// 2.5D Pixel-Art Plant Sprite Painter & Extensible Sprite Registry
// ---------------------------------------------------------------------------

/** Deterministic composite cache key for a plant sprite texture. */
export function getPlantSpriteKey(desc: PlantSpriteDescriptor): string {
  const potIdx = ((desc.potIndex % POT_PALETTES.length) + POT_PALETTES.length) % POT_PALETTES.length;
  return `plant:${desc.archetype}:pot${potIdx}:${desc.isOverdue ? "overdue" : "ok"}`;
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawPixelBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
): void {
  ctx.fillStyle = color;
  const x0 = Math.floor(cx - rx);
  const x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / Math.max(0.5, rx);
      const ny = (y - cy) / Math.max(0.5, ry);
      if (nx * nx + ny * ny <= 1.0) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

/** Add a crisp 1-px pixel-art outline around all opaque pixels in the canvas. */
function applyPixelOutline(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  outlineHex: string,
): void {
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data;
  const toOutline: Array<[number, number]> = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (src[idx + 3]! > 128) continue;

      const hasNeighbor =
        (x > 0 && src[(y * w + (x - 1)) * 4 + 3]! > 128) ||
        (x < w - 1 && src[(y * w + (x + 1)) * 4 + 3]! > 128) ||
        (y > 0 && src[((y - 1) * w + x) * 4 + 3]! > 128) ||
        (y < h - 1 && src[((y + 1) * w + x) * 4 + 3]! > 128);

      if (hasNeighbor) {
        toOutline.push([x, y]);
      }
    }
  }

  ctx.fillStyle = outlineHex;
  for (const [x, y] of toOutline) {
    ctx.fillRect(x, y, 1, 1);
  }
}

function drawPot(
  ctx: CanvasRenderingContext2D,
  pot: PotShades,
): void {
  // Soil peeking inside rim
  px(ctx, 11, 25, 10, 2, "#4b3626");
  px(ctx, 13, 25, 4, 1, "#634935");

  // Pot rim (y = 26..28)
  px(ctx, 9, 26, 14, 3, pot.mid);
  px(ctx, 9, 26, 4, 3, pot.light);
  px(ctx, 19, 26, 4, 3, pot.dark);
  px(ctx, 9, 28, 14, 1, pot.dark);

  // Tapered pot body (y = 29..37)
  px(ctx, 10, 29, 12, 3, pot.mid);
  px(ctx, 10, 29, 3, 3, pot.light);
  px(ctx, 19, 29, 3, 3, pot.dark);

  px(ctx, 11, 32, 10, 3, pot.mid);
  px(ctx, 11, 32, 3, 3, pot.light);
  px(ctx, 18, 32, 3, 3, pot.dark);

  px(ctx, 12, 35, 8, 3, pot.mid);
  px(ctx, 12, 35, 2, 3, pot.light);
  px(ctx, 18, 35, 2, 3, pot.dark);
}

function drawPlantFoliage(
  ctx: CanvasRenderingContext2D,
  archetype: PlantArchetype,
  pal: FoliageShades,
  isOverdue: boolean,
): void {
  const droop = isOverdue ? 2 : 0;

  if (archetype === "tall") {
    // Sturdy woody stem
    px(ctx, 15, 13 + droop, 2, 13 - droop, "#6b4f35");
    px(ctx, 15, 13 + droop, 1, 13 - droop, "#876647");

    // 3-tier leafy indoor tree canopy
    drawPixelBlob(ctx, 16, 16 + droop, 7.5, 3.6, pal.dark);
    drawPixelBlob(ctx, 15, 15 + droop, 6.5, 3.0, pal.mid);
    drawPixelBlob(ctx, 13, 14 + droop, 3.5, 1.8, pal.light);

    drawPixelBlob(ctx, 16, 11 + droop, 6.2, 3.4, pal.dark);
    drawPixelBlob(ctx, 15, 10 + droop, 5.4, 2.8, pal.mid);
    drawPixelBlob(ctx, 13, 9 + droop, 3.0, 1.6, pal.light);

    drawPixelBlob(ctx, 16, 6 + droop, 4.2, 2.8, pal.mid);
    drawPixelBlob(ctx, 15, 5 + droop, 2.8, 1.8, pal.light);
    px(ctx, 14, 4 + droop, 2, 1, pal.accent);
    return;
  }

  if (archetype === "succulent") {
    // Compact chunky succulent rosette
    const baseY = 23 + droop;
    // Outer petals
    drawPixelBlob(ctx, 9, baseY, 3.2, 2.2, pal.dark);
    drawPixelBlob(ctx, 9, baseY - 1, 2.4, 1.5, pal.mid);
    drawPixelBlob(ctx, 23, baseY, 3.2, 2.2, pal.dark);
    drawPixelBlob(ctx, 23, baseY - 1, 2.4, 1.5, pal.mid);

    // Mid upward petals
    drawPixelBlob(ctx, 12, baseY - 3, 3.2, 3.6, pal.mid);
    drawPixelBlob(ctx, 11, baseY - 4, 1.8, 2.2, pal.light);
    drawPixelBlob(ctx, 20, baseY - 3, 3.2, 3.6, pal.mid);
    drawPixelBlob(ctx, 19, baseY - 4, 1.8, 2.2, pal.light);

    // Center tall rosette spear
    drawPixelBlob(ctx, 16, baseY - 5, 2.8, 4.8, pal.mid);
    drawPixelBlob(ctx, 15, baseY - 6, 1.6, 3.2, pal.light);
    if (!isOverdue) {
      px(ctx, 15, baseY - 10, 2, 1, pal.accent);
      px(ctx, 11, baseY - 7, 1, 1, pal.accent);
      px(ctx, 20, baseY - 7, 1, 1, pal.accent);
    }
    return;
  }

  if (archetype === "trailing") {
    // Full crown on top of pot
    drawPixelBlob(ctx, 16, 20 + droop, 7.5, 4.2, pal.dark);
    drawPixelBlob(ctx, 15, 19 + droop, 6.8, 3.6, pal.mid);
    drawPixelBlob(ctx, 13, 17 + droop, 4.2, 2.2, pal.light);
    px(ctx, 12, 16 + droop, 3, 1, pal.accent);

    // Cascading vines draping over the front/sides of the pot
    // Left vine
    px(ctx, 8, 22 + droop, 3, 5, pal.mid);
    px(ctx, 7, 26 + droop, 3, 5, pal.dark);
    px(ctx, 8, 23 + droop, 1, 3, pal.light);
    px(ctx, 8, 30 + droop, 2, 3, pal.mid);

    // Center-front vine
    px(ctx, 14, 24 + droop, 3, 4, pal.mid);
    px(ctx, 15, 27 + droop, 3, 4, pal.light);
    px(ctx, 16, 30 + droop, 2, 4, pal.dark);

    // Right vine
    px(ctx, 21, 22 + droop, 3, 5, pal.mid);
    px(ctx, 22, 26 + droop, 3, 4, pal.dark);
    px(ctx, 21, 29 + droop, 2, 4, pal.mid);
    return;
  }

  // Default: "leafy" (Monstera / bushy houseplant)
  // Stems
  px(ctx, 15, 20 + droop, 2, 6 - droop, pal.dark);
  px(ctx, 12, 18 + droop, 2, 6, pal.dark);
  px(ctx, 18, 18 + droop, 2, 6, pal.dark);

  // Back/side broad leaves
  drawPixelBlob(ctx, 9, 17 + droop, 4.6, 3.6, pal.dark);
  drawPixelBlob(ctx, 9, 16 + droop, 3.8, 2.8, pal.mid);
  drawPixelBlob(ctx, 8, 15 + droop, 2.2, 1.4, pal.light);

  drawPixelBlob(ctx, 23, 17 + droop, 4.6, 3.6, pal.dark);
  drawPixelBlob(ctx, 23, 16 + droop, 3.8, 2.8, pal.mid);
  drawPixelBlob(ctx, 22, 15 + droop, 2.0, 1.4, pal.light);

  // Upper center broad leaves
  drawPixelBlob(ctx, 16, 12 + droop, 5.2, 4.4, pal.dark);
  drawPixelBlob(ctx, 15, 11 + droop, 4.4, 3.6, pal.mid);
  drawPixelBlob(ctx, 14, 10 + droop, 2.6, 2.0, pal.light);
  px(ctx, 13, 9 + droop, 2, 1, pal.accent);

  // Front lower leaf cluster
  drawPixelBlob(ctx, 16, 20 + droop, 4.8, 2.8, pal.mid);
  drawPixelBlob(ctx, 15, 19 + droop, 3.0, 1.6, pal.light);
}

/**
 * Extensible pixel sprite registry for 2.5D plants and future PlaceableItems.
 */
export class PixelSpriteRegistry {
  private readonly textures = new Map<string, THREE.CanvasTexture>();
  private readonly painters = new Map<string, PixelSpritePainter>();

  /** Register a custom sprite painter (e.g., for future furniture, lamps, sensors). */
  registerPainter(key: string, painter: PixelSpritePainter): void {
    this.painters.set(key, painter);
  }

  /** Get or lazily paint a 32x40 pixel-art plant sprite texture. */
  getPlantSprite(desc: PlantSpriteDescriptor): THREE.CanvasTexture | null {
    const key = getPlantSpriteKey(desc);
    const existing = this.textures.get(key);
    if (existing) return existing;

    const created = makeCanvas(PLANT_SPRITE_W, PLANT_SPRITE_H);
    if (!created) return null;
    const { canvas, ctx } = created;

    const potIdx =
      ((desc.potIndex % POT_PALETTES.length) + POT_PALETTES.length) %
      POT_PALETTES.length;
    const pot = POT_PALETTES[potIdx]!;
    const pal = desc.isOverdue
      ? FOLIAGE_OVERDUE_PALETTE
      : FOLIAGE_HEALTHY_PALETTES[desc.archetype];

    // Trailing vines drape in front of the pot; other archetypes sit behind/above rim
    if (desc.archetype === "trailing") {
      drawPot(ctx, pot);
      drawPlantFoliage(ctx, desc.archetype, pal, desc.isOverdue);
    } else {
      drawPlantFoliage(ctx, desc.archetype, pal, desc.isOverdue);
      drawPot(ctx, pot);
    }

    applyPixelOutline(ctx, PLANT_SPRITE_W, PLANT_SPRITE_H, OUTLINE_COLOR);

    const texture = configurePixelTexture(canvas, false);
    this.textures.set(key, texture);
    return texture;
  }

  /** Get or lazily paint a registered custom item sprite. */
  getCustomSprite(
    key: string,
    width = PLANT_SPRITE_W,
    height = PLANT_SPRITE_H,
  ): THREE.CanvasTexture | null {
    const existing = this.textures.get(key);
    if (existing) return existing;
    const painter = this.painters.get(key);
    if (!painter) return null;

    const created = makeCanvas(width, height);
    if (!created) return null;
    const { canvas, ctx } = created;
    painter(ctx, width, height);
    applyPixelOutline(ctx, width, height, OUTLINE_COLOR);

    const texture = configurePixelTexture(canvas, false);
    this.textures.set(key, texture);
    return texture;
  }

  dispose(): void {
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
  }
}
