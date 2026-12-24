import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  assignFloorplanLightmapUv1,
  packLightmapRects,
} from "../components/three/lightmapUvAtlas";

describe("lightmapUvAtlas — non-overlapping UV1 packing", () => {
  it("packs arbitrary rects strictly inside [0, 1]^2 with zero overlap", () => {
    const rects = [
      { id: "r1", width: 5.0, height: 4.0 },
      { id: "r2", width: 3.0, height: 2.5 },
      { id: "w1", width: 5.0, height: 2.5 },
      { id: "w2", width: 4.0, height: 2.5 },
      { id: "w3", width: 0.15, height: 2.5 },
    ];
    const packed = packLightmapRects(rects, 2, 512);
    expect(packed.size).toBe(rects.length);

    const list = [...packed.values()];
    for (const r of list) {
      expect(r.u0).toBeGreaterThanOrEqual(0);
      expect(r.v0).toBeGreaterThanOrEqual(0);
      expect(r.u1).toBeLessThanOrEqual(1);
      expect(r.v1).toBeLessThanOrEqual(1);
      expect(r.u1).toBeGreaterThan(r.u0);
      expect(r.v1).toBeGreaterThan(r.v0);
    }

    // Verify pairwise non-overlap
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        const separated =
          a.u1 <= b.u0 + 1e-6 ||
          b.u1 <= a.u0 + 1e-6 ||
          a.v1 <= b.v0 + 1e-6 ||
          b.v1 <= a.v0 + 1e-6;
        expect(separated).toBe(true);
      }
    }
  });

  it("assigns normalized uv1 to room ShapeGeometry and per-face uv1 to wall BoxGeometry", () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(4, 0);
    shape.lineTo(4, -3);
    shape.lineTo(0, -3);
    shape.closePath();
    const floorGeom = new THREE.ShapeGeometry(shape);
    const wallGeom = new THREE.BoxGeometry(4, 2.5, 0.15);

    assignFloorplanLightmapUv1(
      [{ id: "room_1", geometry: floorGeom }],
      [{ id: "wall_1", geometry: wallGeom }],
      512,
    );

    const floorUv1 = floorGeom.getAttribute("uv1");
    const wallUv1 = wallGeom.getAttribute("uv1");
    expect(floorUv1).toBeDefined();
    expect(wallUv1).toBeDefined();
    expect(wallUv1.count).toBe(24);

    for (let i = 0; i < floorUv1.count; i++) {
      expect(floorUv1.getX(i)).toBeGreaterThanOrEqual(0);
      expect(floorUv1.getX(i)).toBeLessThanOrEqual(1);
      expect(floorUv1.getY(i)).toBeGreaterThanOrEqual(0);
      expect(floorUv1.getY(i)).toBeLessThanOrEqual(1);
    }

    // Front (+Z, face 4) and back (-Z, face 5) wall faces must not share the same UV1 center
    const frontU = (wallUv1.getX(16) + wallUv1.getX(19)) / 2;
    const frontV = (wallUv1.getY(16) + wallUv1.getY(19)) / 2;
    const backU = (wallUv1.getX(20) + wallUv1.getX(23)) / 2;
    const backV = (wallUv1.getY(20) + wallUv1.getY(23)) / 2;
    expect(Math.hypot(frontU - backU, frontV - backV)).toBeGreaterThan(0.01);

    floorGeom.dispose();
    wallGeom.dispose();
  });
});
