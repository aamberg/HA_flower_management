/**
 * Imperative Three.js suitability heatmap renderer for the 3D Spot Finder lens.
 *
 * Renders:
 * 1. A smooth Gaussian-splatted emerald-to-amber floor heatmap CanvasTexture
 *    clipped strictly to room & zone polygons so glow never bleeds outside walls.
 * 2. Tinted rounded-rectangle surface overlays + subtle borders on elevated
 *    `can_place_flowers` furniture items with scored furniture samples.
 * 3. A subtle ground/surface highlight ring under the currently inspected plant
 *    (when searching for a better spot for an existing plant on this floor).
 *
 * All GPU resources (CanvasTexture, BufferGeometries, Materials) are tracked and
 * cleanly disposed on update, floor/lens switch, or unmount.
 */

import * as THREE from "three";
import type { Floor, Flower, PlaceableItem, ThemeMode } from "../../api/types";
import { getFurnitureSurfaceZ } from "../../geometry/furnitureSnap";
import { getRoomPolygon } from "../../geometry/pointInPolygon";
import type { FloorSpotMap, ScoredSpotSample } from "../../geometry/spotSampler";

export const FLOOR_HEATMAP_Y = 0.015;
export const FURNITURE_OVERLAY_Y_OFFSET = 0.008;
export const TARGET_PLANT_RING_Y_OFFSET = 0.02;

const MAX_HEATMAP_TEX_DIM = 512;
const MIN_HEATMAP_TEX_DIM = 64;
const MAX_FIELD_DIM = 128;
const MIN_FIELD_DIM = 24;
const BOUNDS_PADDING_M = 0.35;

export interface SpotHeatmapColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface HeatmapBounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  widthM: number;
  depthM: number;
  canvasWidth: number;
  canvasHeight: number;
  fieldWidth: number;
  fieldHeight: number;
}

export interface FurnitureSpotAggregate {
  placeableId: string;
  score: number;
  avgScore: number;
  maxScore: number;
  sampleCount: number;
}

export interface SpotHeatmapSceneHandles {
  root: THREE.Group;
  floorId: string;
  furnitureOverlayCount: number;
  hasFloorHeatmap: boolean;
  hasTargetRing: boolean;
  applyTheme: (theme: ThemeMode) => void;
  dispose: () => void;
}

interface ColorStop {
  score: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

const LIGHT_COLOR_STOPS: readonly ColorStop[] = [
  { score: 0, r: 224, g: 122, b: 48, a: 0.56 },
  { score: 50, r: 236, g: 178, b: 54, a: 0.48 },
  { score: 75, r: 120, g: 190, b: 92, a: 0.52 },
  { score: 100, r: 46, g: 158, b: 92, a: 0.62 },
];

const DARK_COLOR_STOPS: readonly ColorStop[] = [
  { score: 0, r: 236, g: 136, b: 64, a: 0.52 },
  { score: 50, r: 244, g: 192, b: 72, a: 0.44 },
  { score: 75, r: 130, g: 204, b: 106, a: 0.48 },
  { score: 100, r: 76, g: 194, b: 124, a: 0.58 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Pure score-to-RGBA mapper for the suitability heatmap (0..100 -> amber..emerald).
 * Exported for deterministic Vitest coverage without WebGL.
 */
export function scoreToHeatmapColor(score: number, theme: ThemeMode): SpotHeatmapColor {
  const clamped = clamp(Number.isFinite(score) ? score : 0, 0, 100);
  const stops = theme === "dark" ? DARK_COLOR_STOPS : LIGHT_COLOR_STOPS;

  for (let i = 0; i < stops.length - 1; i++) {
    const low = stops[i]!;
    const high = stops[i + 1]!;
    if (clamped <= high.score) {
      const span = Math.max(1e-6, high.score - low.score);
      const t = clamp((clamped - low.score) / span, 0, 1);
      return {
        r: Math.round(lerp(low.r, high.r, t)),
        g: Math.round(lerp(low.g, high.g, t)),
        b: Math.round(lerp(low.b, high.b, t)),
        a: Number(lerp(low.a, high.a, t).toFixed(3)),
      };
    }
  }

  const last = stops[stops.length - 1]!;
  return { r: last.r, g: last.g, b: last.b, a: last.a };
}

/**
 * Aggregate scored furniture samples per `placeable_id`.
 * Weighted toward the best spot on the surface (`0.65 * max + 0.35 * avg`)
 * so large tables/sideboards highlight their usable plant potential accurately.
 */
export function aggregateFurnitureScores(
  samples: readonly ScoredSpotSample[],
): Map<string, FurnitureSpotAggregate> {
  const buckets = new Map<string, { sum: number; max: number; count: number }>();

  for (const sample of samples) {
    if (sample.surface !== "furniture" || !sample.placeable_id) continue;
    const score = sample.suitability.score;
    if (score === null) continue;

    const existing = buckets.get(sample.placeable_id);
    if (existing) {
      existing.sum += score;
      existing.max = Math.max(existing.max, score);
      existing.count += 1;
    } else {
      buckets.set(sample.placeable_id, { sum: score, max: score, count: 1 });
    }
  }

  const result = new Map<string, FurnitureSpotAggregate>();
  for (const [placeableId, bucket] of buckets.entries()) {
    const avgScore = bucket.sum / bucket.count;
    const weighted = Math.round(bucket.max * 0.65 + avgScore * 0.35);
    result.set(placeableId, {
      placeableId,
      score: clamp(weighted, 0, 100),
      avgScore: Number(avgScore.toFixed(1)),
      maxScore: bucket.max,
      sampleCount: bucket.count,
    });
  }

  return result;
}

function collectClipPolygons(floor: Floor): Array<Array<{ x: number; y: number }>> {
  const polygons: Array<Array<{ x: number; y: number }>> = [];
  for (const room of Object.values(floor.rooms)) {
    const poly = getRoomPolygon(room, floor.vertices);
    if (poly.length >= 3) {
      polygons.push(poly);
    }
  }
  for (const zone of Object.values(floor.zones ?? {})) {
    if (zone.points && zone.points.length >= 3) {
      polygons.push(zone.points);
    }
  }
  return polygons;
}

/**
 * Compute tight 2D heatmap bounds and texture/field dimensions for a floor.
 * Returns `null` when there are no scored floor samples.
 */
export function computeHeatmapBounds(
  floor: Floor,
  floorSamples: readonly ScoredSpotSample[],
): HeatmapBounds2D | null {
  const validSamples = floorSamples.filter(
    (s) => s.surface === "floor" && s.suitability.score !== null,
  );
  if (validSamples.length === 0) {
    return null;
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const includePoint = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const poly of collectClipPolygons(floor)) {
    for (const pt of poly) {
      includePoint(pt.x, pt.y);
    }
  }
  for (const sample of validSamples) {
    includePoint(sample.x, sample.y);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null;
  }

  minX -= BOUNDS_PADDING_M;
  maxX += BOUNDS_PADDING_M;
  minY -= BOUNDS_PADDING_M;
  maxY += BOUNDS_PADDING_M;

  const widthM = Math.max(0.5, maxX - minX);
  const depthM = Math.max(0.5, maxY - minY);
  const maxSpan = Math.max(widthM, depthM);

  const canvasWidth = clamp(
    Math.round((widthM / maxSpan) * MAX_HEATMAP_TEX_DIM),
    MIN_HEATMAP_TEX_DIM,
    MAX_HEATMAP_TEX_DIM,
  );
  const canvasHeight = clamp(
    Math.round((depthM / maxSpan) * MAX_HEATMAP_TEX_DIM),
    MIN_HEATMAP_TEX_DIM,
    MAX_HEATMAP_TEX_DIM,
  );

  const fieldWidth = clamp(
    Math.round((widthM / maxSpan) * MAX_FIELD_DIM),
    MIN_FIELD_DIM,
    MAX_FIELD_DIM,
  );
  const fieldHeight = clamp(
    Math.round((depthM / maxSpan) * MAX_FIELD_DIM),
    MIN_FIELD_DIM,
    MAX_FIELD_DIM,
  );

  return {
    minX,
    maxX,
    minY,
    maxY,
    widthM,
    depthM,
    canvasWidth,
    canvasHeight,
    fieldWidth,
    fieldHeight,
  };
}

/**
 * Pure Gaussian-splatted RGBA field builder for smooth order-independent
 * heatmap interpolation. Produces `fieldWidth * fieldHeight * 4` bytes without
 * touching the DOM or WebGL so Vitest can test pixel values directly.
 */
export function computeHeatmapFieldRgba(
  floorSamples: readonly ScoredSpotSample[],
  bounds: HeatmapBounds2D,
  gridSpacingM: number,
  theme: ThemeMode,
): Uint8ClampedArray {
  const { fieldWidth: w, fieldHeight: h, minX, minY, widthM, depthM } = bounds;
  const totalPixels = w * h;
  const sumR = new Float32Array(totalPixels);
  const sumG = new Float32Array(totalPixels);
  const sumB = new Float32Array(totalPixels);
  const sumA = new Float32Array(totalPixels);
  const sumW = new Float32Array(totalPixels);

  const spacing = Math.max(0.25, gridSpacingM);
  const sigmaM = spacing * 1.15;
  const radiusM = sigmaM * 2.6;
  const invTwoSigmaSq = 1 / (2 * sigmaM * sigmaM);

  const pxPerMeterX = w / widthM;
  const pxPerMeterY = h / depthM;
  const radPxX = Math.ceil(radiusM * pxPerMeterX);
  const radPxY = Math.ceil(radiusM * pxPerMeterY);

  for (const sample of floorSamples) {
    if (sample.surface !== "floor" || sample.suitability.score === null) continue;
    const color = scoreToHeatmapColor(sample.suitability.score, theme);
    const cx = (sample.x - minX) * pxPerMeterX;
    const cy = (sample.y - minY) * pxPerMeterY;

    const x0 = Math.max(0, Math.floor(cx) - radPxX);
    const x1 = Math.min(w - 1, Math.ceil(cx) + radPxX);
    const y0 = Math.max(0, Math.floor(cy) - radPxY);
    const y1 = Math.min(h - 1, Math.ceil(cy) + radPxY);

    for (let py = y0; py <= y1; py++) {
      const worldY = minY + ((py + 0.5) / h) * depthM;
      const dy = worldY - sample.y;
      const dySq = dy * dy;
      const rowOffset = py * w;

      for (let px = x0; px <= x1; px++) {
        const worldX = minX + ((px + 0.5) / w) * widthM;
        const dx = worldX - sample.x;
        const distSq = dx * dx + dySq;
        if (distSq > radiusM * radiusM) continue;

        const weight = Math.exp(-distSq * invTwoSigmaSq);
        const idx = rowOffset + px;
        sumR[idx]! += color.r * weight;
        sumG[idx]! += color.g * weight;
        sumB[idx]! += color.b * weight;
        sumA[idx]! += color.a * weight;
        sumW[idx]! += weight;
      }
    }
  }

  const rgba = new Uint8ClampedArray(totalPixels * 4);
  for (let i = 0; i < totalPixels; i++) {
    const wSum = sumW[i]!;
    if (wSum <= 1e-4) continue;
    const invW = 1 / wSum;
    // Softly ramp alpha from 0 at sample outskirts up to full base alpha inside rooms
    const coverage = clamp(wSum / 0.55, 0, 1);
    const baseAlpha = sumA[i]! * invW;
    const outIdx = i * 4;
    rgba[outIdx] = Math.round(clamp(sumR[i]! * invW, 0, 255));
    rgba[outIdx + 1] = Math.round(clamp(sumG[i]! * invW, 0, 255));
    rgba[outIdx + 2] = Math.round(clamp(sumB[i]! * invW, 0, 255));
    rgba[outIdx + 3] = Math.round(clamp(baseAlpha * coverage * 255, 0, 255));
  }

  return rgba;
}

function paintFloorHeatmapCanvas(
  canvas: HTMLCanvasElement,
  floor: Floor,
  floorSamples: readonly ScoredSpotSample[],
  bounds: HeatmapBounds2D,
  gridSpacingM: number,
  theme: ThemeMode,
): boolean {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  canvas.width = bounds.canvasWidth;
  canvas.height = bounds.canvasHeight;
  ctx.clearRect(0, 0, bounds.canvasWidth, bounds.canvasHeight);

  const rgba = computeHeatmapFieldRgba(floorSamples, bounds, gridSpacingM, theme);

  // Paint low-res smooth field to an offscreen scratch canvas, then upscale smoothly
  // onto the polygon-clipped target canvas.
  const fieldCanvas = document.createElement("canvas");
  fieldCanvas.width = bounds.fieldWidth;
  fieldCanvas.height = bounds.fieldHeight;
  const fieldCtx = fieldCanvas.getContext("2d");
  if (!fieldCtx) return false;

  const imgData = fieldCtx.createImageData(bounds.fieldWidth, bounds.fieldHeight);
  imgData.data.set(rgba);
  fieldCtx.putImageData(imgData, 0, 0);

  const polygons = collectClipPolygons(floor);
  ctx.save();
  if (polygons.length > 0) {
    ctx.beginPath();
    for (const poly of polygons) {
      for (let i = 0; i < poly.length; i++) {
        const pt = poly[i]!;
        const px = ((pt.x - bounds.minX) / bounds.widthM) * bounds.canvasWidth;
        const py = ((pt.y - bounds.minY) / bounds.depthM) * bounds.canvasHeight;
        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.closePath();
    }
    ctx.clip();
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(fieldCanvas, 0, 0, bounds.canvasWidth, bounds.canvasHeight);
  ctx.restore();
  return true;
}

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

function rgbToHex(r: number, g: number, b: number): number {
  return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

interface BuiltFurnitureOverlay {
  score: number;
  fillMat: THREE.MeshBasicMaterial;
  borderMat: THREE.LineBasicMaterial;
}

function buildFurnitureOverlays(
  root: THREE.Group,
  floorId: string,
  placeables: readonly PlaceableItem[],
  furnitureScores: ReadonlyMap<string, FurnitureSpotAggregate>,
  initialTheme: ThemeMode,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): BuiltFurnitureOverlay[] {
  const overlays: BuiltFurnitureOverlay[] = [];

  for (const item of placeables) {
    if (item.floor_id !== floorId || item.kind !== "furniture" || !item.can_place_flowers) {
      continue;
    }
    const agg = furnitureScores.get(item.id);
    if (!agg) continue;

    const insetW = Math.max(0.12, item.width_m - 0.04);
    const insetD = Math.max(0.12, item.depth_m - 0.04);
    const shape = createRoundedRectShape(insetW, insetD, 0.04);

    const fillGeom = new THREE.ShapeGeometry(shape);
    geometries.push(fillGeom);

    const color = scoreToHeatmapColor(agg.score, initialTheme);
    const hex = rgbToHex(color.r, color.g, color.b);

    const fillMat = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: clamp(color.a + 0.04, 0.35, 0.68),
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    materials.push(fillMat);

    const surfaceY = getFurnitureSurfaceZ(item) + FURNITURE_OVERLAY_Y_OFFSET;

    const group = new THREE.Group();
    group.name = `spot_heatmap_furniture_${item.id}`;
    group.position.set(item.x, surfaceY, item.y);
    group.rotation.y = -item.rotation_rad;

    const fillMesh = new THREE.Mesh(fillGeom, fillMat);
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.renderOrder = 3;
    group.add(fillMesh);

    const outlinePoints = shape.getPoints(16);
    const borderPositions = new Float32Array(outlinePoints.length * 3);
    for (let i = 0; i < outlinePoints.length; i++) {
      const pt = outlinePoints[i]!;
      borderPositions[i * 3] = pt.x;
      borderPositions[i * 3 + 1] = 0.002;
      borderPositions[i * 3 + 2] = -pt.y;
    }
    const borderGeom = new THREE.BufferGeometry();
    borderGeom.setAttribute("position", new THREE.BufferAttribute(borderPositions, 3));
    geometries.push(borderGeom);

    const borderMat = new THREE.LineBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    materials.push(borderMat);

    const borderLine = new THREE.LineLoop(borderGeom, borderMat);
    borderLine.renderOrder = 3;
    group.add(borderLine);

    root.add(group);
    overlays.push({ score: agg.score, fillMat, borderMat });
  }

  return overlays;
}

interface BuiltTargetRing {
  ringMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
}

function buildTargetPlantRing(
  root: THREE.Group,
  floorId: string,
  flowers: readonly Flower[],
  highlightFlowerId: string | null | undefined,
  initialTheme: ThemeMode,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): BuiltTargetRing | null {
  if (!highlightFlowerId) return null;
  const targetFlower = flowers.find((f) => f.id === highlightFlowerId && f.floor_id === floorId);
  if (!targetFlower) return null;

  const outerR = Math.max(0.24, (targetFlower.diameter_m || 0.3) * 0.68);
  const innerR = Math.max(0.18, outerR - 0.045);
  const ringY = (targetFlower.z ?? 0) + TARGET_PLANT_RING_Y_OFFSET;

  const haloGeom = new THREE.CircleGeometry(outerR + 0.06, 32);
  geometries.push(haloGeom);
  const haloMat = new THREE.MeshBasicMaterial({
    color: initialTheme === "dark" ? 0xffffff : 0x1c2520,
    transparent: true,
    opacity: initialTheme === "dark" ? 0.16 : 0.12,
    depthWrite: false,
  });
  materials.push(haloMat);

  const haloMesh = new THREE.Mesh(haloGeom, haloMat);
  haloMesh.name = "spot_heatmap_target_halo";
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.set(targetFlower.x, ringY, targetFlower.y);
  haloMesh.renderOrder = 4;
  root.add(haloMesh);

  const ringGeom = new THREE.RingGeometry(innerR, outerR, 36);
  geometries.push(ringGeom);
  const ringMat = new THREE.MeshBasicMaterial({
    color: initialTheme === "dark" ? 0x4caf76 : 0x2e7d4f,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  materials.push(ringMat);

  const ringMesh = new THREE.Mesh(ringGeom, ringMat);
  ringMesh.name = "spot_heatmap_target_ring";
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.set(targetFlower.x, ringY + 0.002, targetFlower.y);
  ringMesh.renderOrder = 5;
  root.add(ringMesh);

  return { ringMat, haloMat };
}

/**
 * Build the 3D Spot Finder suitability heatmap group for a floor.
 */
export function buildSpotHeatmapMeshes(
  floor: Floor,
  spotMap: FloorSpotMap,
  placeables: readonly PlaceableItem[],
  flowers: readonly Flower[],
  initialTheme: ThemeMode,
  highlightFlowerId?: string | null,
): SpotHeatmapSceneHandles {
  const root = new THREE.Group();
  root.name = "spot_heatmap_root";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const floorSamples = spotMap.samples.filter(
    (s) => s.surface === "floor" && s.suitability.score !== null,
  );
  const bounds = computeHeatmapBounds(floor, floorSamples);

  let floorCanvas: HTMLCanvasElement | null = null;
  let floorTexture: THREE.CanvasTexture | null = null;
  let hasFloorHeatmap = false;

  if (bounds && typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    const painted = paintFloorHeatmapCanvas(
      canvas,
      floor,
      floorSamples,
      bounds,
      spotMap.grid_spacing_m,
      initialTheme,
    );
    if (painted) {
      floorCanvas = canvas;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      textures.push(texture);
      floorTexture = texture;

      const planeGeom = new THREE.PlaneGeometry(bounds.widthM, bounds.depthM);
      geometries.push(planeGeom);

      const planeMat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      materials.push(planeMat);

      const planeMesh = new THREE.Mesh(planeGeom, planeMat);
      planeMesh.name = "spot_heatmap_floor";
      planeMesh.rotation.x = -Math.PI / 2;
      planeMesh.position.set(
        bounds.minX + bounds.widthM / 2,
        FLOOR_HEATMAP_Y,
        bounds.minY + bounds.depthM / 2,
      );
      planeMesh.renderOrder = 2;
      root.add(planeMesh);
      hasFloorHeatmap = true;
    }
  }

  const furnitureOverlays = buildFurnitureOverlays(
    root,
    floor.id,
    placeables,
    aggregateFurnitureScores(spotMap.samples),
    initialTheme,
    geometries,
    materials,
  );

  const targetRing = buildTargetPlantRing(
    root,
    floor.id,
    flowers,
    highlightFlowerId,
    initialTheme,
    geometries,
    materials,
  );

  let currentTheme: ThemeMode = initialTheme;

  return {
    root,
    floorId: floor.id,
    furnitureOverlayCount: furnitureOverlays.length,
    hasFloorHeatmap,
    hasTargetRing: targetRing !== null,
    applyTheme: (theme: ThemeMode) => {
      if (theme === currentTheme) return;
      currentTheme = theme;

      if (floorCanvas && floorTexture && bounds) {
        paintFloorHeatmapCanvas(
          floorCanvas,
          floor,
          floorSamples,
          bounds,
          spotMap.grid_spacing_m,
          theme,
        );
        floorTexture.needsUpdate = true;
      }

      for (const overlay of furnitureOverlays) {
        const color = scoreToHeatmapColor(overlay.score, theme);
        const hex = rgbToHex(color.r, color.g, color.b);
        overlay.fillMat.color.setHex(hex);
        overlay.fillMat.opacity = clamp(color.a + 0.04, 0.35, 0.68);
        overlay.borderMat.color.setHex(hex);
      }

      if (targetRing) {
        targetRing.ringMat.color.setHex(theme === "dark" ? 0x4caf76 : 0x2e7d4f);
        targetRing.haloMat.color.setHex(theme === "dark" ? 0xffffff : 0x1c2520);
        targetRing.haloMat.opacity = theme === "dark" ? 0.16 : 0.12;
      }
    },
    dispose: () => {
      for (const texture of textures) {
        texture.dispose();
      }
      for (const geom of geometries) {
        geom.dispose();
      }
      for (const mat of materials) {
        mat.dispose();
      }
      textures.length = 0;
      geometries.length = 0;
      materials.length = 0;
      furnitureOverlays.length = 0;
    },
  };
}
