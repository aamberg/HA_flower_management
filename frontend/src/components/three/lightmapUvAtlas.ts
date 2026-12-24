/**
 * Deterministic, non-overlapping UV1 lightmap atlas generator for procedural
 * floorplan geometry (room floor ShapeGeometries and wall masonry BoxGeometries).
 *
 * Pure Three.js BufferGeometry math — no WebGL context required, so it can be
 * unit-tested directly in Vitest.
 */

import * as THREE from "three";

export interface AtlasRectInput {
  id: string;
  width: number;
  height: number;
}

export interface PackedAtlasRect {
  id: string;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Deterministic shelf-packing of 2D rectangles into normalized `[0, 1] x [0, 1]`
 * UV space with `paddingUv` gutter around each chart so bilinear filtering does
 * not bleed across seams.
 */
export function packLightmapRects(
  inputs: ReadonlyArray<AtlasRectInput>,
  paddingPx: number = 2,
  atlasRes: number = 512,
): Map<string, PackedAtlasRect> {
  const result = new Map<string, PackedAtlasRect>();
  if (inputs.length === 0) return result;

  // Sort by descending height for tight shelf packing
  const sorted = [...inputs].sort((a, b) => {
    const dh = b.height - a.height;
    if (Math.abs(dh) > 1e-6) return dh;
    return b.width - a.width;
  });

  let totalArea = 0;
  let maxW = 0;
  for (const r of sorted) {
    const w = Math.max(0.05, r.width);
    const h = Math.max(0.05, r.height);
    totalArea += w * h;
    if (w > maxW) maxW = w;
  }

  // Target square width slightly larger than sqrt(totalArea) for shelf efficiency
  const targetWidth = Math.max(maxW * 1.05, Math.sqrt(totalArea) * 1.18);
  const gapWorld = Math.max(0.02, (paddingPx / Math.max(64, atlasRes)) * targetWidth * 1.6);

  const placed: Array<{
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }> = [];

  let cursorX = gapWorld;
  let cursorY = gapWorld;
  let shelfH = 0;
  let usedW = gapWorld;

  for (const r of sorted) {
    const w = Math.max(0.05, r.width);
    const h = Math.max(0.05, r.height);

    if (cursorX + w + gapWorld > targetWidth && cursorX > gapWorld) {
      cursorX = gapWorld;
      cursorY += shelfH + gapWorld;
      shelfH = 0;
    }

    placed.push({ id: r.id, x: cursorX, y: cursorY, w, h });
    cursorX += w + gapWorld;
    if (cursorX > usedW) usedW = cursorX;
    if (h > shelfH) shelfH = h;
  }

  const usedH = cursorY + shelfH + gapWorld;
  const side = Math.max(usedW, usedH, 1e-4);

  for (const p of placed) {
    result.set(p.id, {
      id: p.id,
      u0: p.x / side,
      v0: p.y / side,
      u1: (p.x + p.w) / side,
      v1: (p.y + p.h) / side,
    });
  }

  return result;
}

export interface LightmapFloorTarget {
  id: string;
  geometry: THREE.BufferGeometry;
}

export interface LightmapWallTarget {
  id: string;
  geometry: THREE.BufferGeometry;
}

/**
 * Assign non-overlapping `uv1` attributes across all room floor ShapeGeometries
 * and wall masonry BoxGeometries.
 *
 * Each BoxGeometry face (+X, -X, +Y, -Y, +Z, -Z) receives its own chart so
 * sunlit and shadowed sides of a wall never share lightmap texels.
 */
export function assignFloorplanLightmapUv1(
  floors: ReadonlyArray<LightmapFloorTarget>,
  walls: ReadonlyArray<LightmapWallTarget>,
  atlasRes: number = 512,
): void {
  const rectInputs: AtlasRectInput[] = [];

  interface FloorBounds2D {
    target: LightmapFloorTarget;
    minX: number;
    minY: number;
    spanX: number;
    spanY: number;
  }

  const floorBounds: FloorBounds2D[] = [];
  for (const f of floors) {
    const pos = f.geometry.getAttribute("position");
    if (!pos || pos.count === 0) continue;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanX = Math.max(0.05, maxX - minX);
    const spanY = Math.max(0.05, maxY - minY);
    floorBounds.push({ target: f, minX, minY, spanX, spanY });
    rectInputs.push({ id: `f_${f.id}`, width: spanX, height: spanY });
  }

  // Three.js BoxGeometry has 6 faces x 4 vertices = 24 vertices:
  // 0:+X (depth x height), 1:-X (depth x height), 2:+Y (width x depth),
  // 3:-Y (width x depth), 4:+Z (width x height), 5:-Z (width x height)
  interface WallFaceEntry {
    target: LightmapWallTarget;
    dims: [number, number, number]; // [w, h, d]
  }
  const wallEntries: WallFaceEntry[] = [];
  for (const w of walls) {
    const pos = w.geometry.getAttribute("position");
    const uv = w.geometry.getAttribute("uv");
    if (!pos || !uv || pos.count !== 24) continue;
    w.geometry.computeBoundingBox();
    const bb = w.geometry.boundingBox;
    const sizeX = bb ? Math.max(0.05, bb.max.x - bb.min.x) : 1;
    const sizeY = bb ? Math.max(0.05, bb.max.y - bb.min.y) : 2.5;
    const sizeZ = bb ? Math.max(0.05, bb.max.z - bb.min.z) : 0.15;
    wallEntries.push({ target: w, dims: [sizeX, sizeY, sizeZ] });

    const faceSizes: Array<[number, number]> = [
      [sizeZ, sizeY], // 0: +X
      [sizeZ, sizeY], // 1: -X
      [sizeX, sizeZ], // 2: +Y
      [0.05, 0.05], // 3: -Y (underside against floor, minimal area)
      [sizeX, sizeY], // 4: +Z
      [sizeX, sizeY], // 5: -Z
    ];
    for (let face = 0; face < 6; face++) {
      const [fw, fh] = faceSizes[face]!;
      rectInputs.push({ id: `w_${w.id}_${face}`, width: fw, height: fh });
    }
  }

  const packed = packLightmapRects(rectInputs, 2, atlasRes);

  // Write uv1 for room floors
  for (const fb of floorBounds) {
    const rect = packed.get(`f_${fb.target.id}`);
    if (!rect) continue;
    const pos = fb.target.geometry.getAttribute("position");
    const uv1Array = new Float32Array(pos.count * 2);
    const du = rect.u1 - rect.u0;
    const dv = rect.v1 - rect.v0;
    for (let i = 0; i < pos.count; i++) {
      const uNorm = (pos.getX(i) - fb.minX) / fb.spanX;
      const vNorm = (pos.getY(i) - fb.minY) / fb.spanY;
      uv1Array[i * 2] = rect.u0 + uNorm * du;
      uv1Array[i * 2 + 1] = rect.v0 + vNorm * dv;
    }
    fb.target.geometry.setAttribute("uv1", new THREE.BufferAttribute(uv1Array, 2));
  }

  // Write uv1 for wall masonry boxes (per-face non-overlapping charts)
  for (const we of wallEntries) {
    const uv = we.target.geometry.getAttribute("uv");
    const uv1Array = new Float32Array(24 * 2);
    for (let face = 0; face < 6; face++) {
      const rect = packed.get(`w_${we.target.id}_${face}`);
      if (!rect) continue;
      const du = rect.u1 - rect.u0;
      const dv = rect.v1 - rect.v0;
      const base = face * 4;
      for (let v = 0; v < 4; v++) {
        const idx = base + v;
        const uNorm = Math.max(0, Math.min(1, uv.getX(idx)));
        const vNorm = Math.max(0, Math.min(1, uv.getY(idx)));
        uv1Array[idx * 2] = rect.u0 + uNorm * du;
        uv1Array[idx * 2 + 1] = rect.v0 + vNorm * dv;
      }
    }
    we.target.geometry.setAttribute("uv1", new THREE.BufferAttribute(uv1Array, 2));
  }
}
