import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { Floor } from "../api/types";
import {
  LIGHTMAP_TOTAL_SAMPLES,
  ProgressiveSunlightBaker,
} from "../components/three/ProgressiveSunlightBaker";

function createMockRenderer() {
  let currentTarget: THREE.WebGLRenderTarget | null = null;
  let clearAlpha = 1;
  const clearColor = new THREE.Color(0x000000);
  const clearedTargets: Array<THREE.WebGLRenderTarget | null> = [];

  const renderer = {
    autoClear: true,
    toneMapping: THREE.ACESFilmicToneMapping,
    shadowMap: {
      enabled: false,
      type: THREE.PCFSoftShadowMap,
      needsUpdate: false,
    },
    getRenderTarget: vi.fn(() => currentTarget),
    setRenderTarget: vi.fn((rt: THREE.WebGLRenderTarget | null) => {
      currentTarget = rt;
    }),
    getClearColor: vi.fn((target: THREE.Color) => target.copy(clearColor)),
    getClearAlpha: vi.fn(() => clearAlpha),
    setClearColor: vi.fn((color: THREE.ColorRepresentation, alpha = 1) => {
      clearColor.set(color);
      clearAlpha = alpha;
    }),
    clear: vi.fn(() => {
      clearedTargets.push(currentTarget);
    }),
    render: vi.fn(),
  };

  return {
    renderer: renderer as unknown as THREE.WebGLRenderer,
    spies: renderer,
    clearedTargets,
  };
}

function makeSimpleFloor(): Floor {
  return {
    id: "floor_1",
    name: "Ground",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: 0,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 4, y: 0 },
      v3: { id: "v3", x: 4, y: 3 },
      v4: { id: "v4", x: 0, y: 3 },
    },
    walls: {
      w1: {
        id: "w1",
        start_vertex_id: "v1",
        end_vertex_id: "v2",
        thickness_m: 0.15,
        openings: [
          {
            id: "win_1",
            kind: "window",
            offset_m: 1.0,
            width_m: 1.5,
            height_m: 1.2,
            sill_height_m: 0.9,
          },
        ],
      },
      w2: { id: "w2", start_vertex_id: "v2", end_vertex_id: "v3", thickness_m: 0.15 },
      w3: { id: "w3", start_vertex_id: "v3", end_vertex_id: "v4", thickness_m: 0.15 },
      w4: { id: "w4", start_vertex_id: "v4", end_vertex_id: "v1", thickness_m: 0.15 },
    },
    rooms: {
      r1: {
        id: "r1",
        name: "Living",
        vertex_ids: ["v1", "v2", "v3", "v4"],
        wall_ids: ["w1", "w2", "w3", "w4"],
      },
    },
    zones: {},
  };
}

describe("ProgressiveSunlightBaker guards and lifecycle", () => {
  it("starts uninitialized and refuses to step or converge before setGeometry()", () => {
    const { renderer, spies } = createMockRenderer();
    const baker = new ProgressiveSunlightBaker(renderer, 64);

    expect(baker.getStatus()).toBe("uninitialized");
    expect(baker.isComplete()).toBe(false);
    expect(baker.getSampleCount()).toBe(0);

    // Stepping before setGeometry() must be a no-op and never converge on an empty scene
    expect(baker.step()).toBe(false);
    expect(baker.step(LIGHTMAP_TOTAL_SAMPLES)).toBe(false);
    expect(baker.getSampleCount()).toBe(0);
    expect(baker.isComplete()).toBe(false);
    expect(baker.getStatus()).toBe("uninitialized");
    expect(spies.render).not.toHaveBeenCalled();

    baker.dispose();
  });

  it("converges to 48/48 samples after setGeometry() and transitions to complete", () => {
    const { renderer, spies } = createMockRenderer();
    const baker = new ProgressiveSunlightBaker(renderer, 64);

    baker.setGeometry({
      floor: makeSimpleFloor(),
      bounds: {
        minX: 0,
        maxX: 4,
        minZ: 0,
        maxZ: 3,
        centerX: 2,
        centerZ: 1.5,
        radius: 2.5,
      },
      receivers: {
        floorMeshes: [],
        wallReceivers: [],
        occluderMeshes: [],
      },
      placeables: [],
      openingStates: {},
    });

    expect(baker.getStatus()).toBe("baking");
    expect(baker.isComplete()).toBe(false);

    let frames = 0;
    while (!baker.isComplete() && frames < 100) {
      expect(baker.step()).toBe(true);
      frames++;
    }

    expect(baker.getSampleCount()).toBe(LIGHTMAP_TOTAL_SAMPLES);
    expect(baker.isComplete()).toBe(true);
    expect(baker.getStatus()).toBe("complete");
    expect(frames).toBe(LIGHTMAP_TOTAL_SAMPLES / 2);

    // Further steps after completion are no-ops
    const renderCallsAtCompletion = spies.render.mock.calls.length;
    expect(baker.step()).toBe(false);
    expect(spies.render.mock.calls.length).toBe(renderCallsAtCompletion);

    baker.dispose();
  });

  it("reset() clears both ping-pong render targets and resets sample count", () => {
    const { renderer, clearedTargets } = createMockRenderer();
    const baker = new ProgressiveSunlightBaker(renderer, 64);

    baker.setGeometry({
      floor: makeSimpleFloor(),
      bounds: {
        minX: 0,
        maxX: 4,
        minZ: 0,
        maxZ: 3,
        centerX: 2,
        centerZ: 1.5,
        radius: 2.5,
      },
      receivers: {
        floorMeshes: [],
        wallReceivers: [],
        occluderMeshes: [],
      },
      placeables: [],
      openingStates: {},
    });

    baker.step(3);
    expect(baker.getSampleCount()).toBe(3);

    clearedTargets.length = 0;
    baker.reset();

    expect(baker.getSampleCount()).toBe(0);
    expect(baker.getStatus()).toBe("baking");
    // Both rtA and rtB must be cleared before getTexture() is sampled
    expect(clearedTargets.length).toBe(2);
    expect(clearedTargets[0]).not.toBeNull();
    expect(clearedTargets[1]).not.toBeNull();
    expect(clearedTargets[0]).not.toBe(clearedTargets[1]);

    baker.dispose();
  });

  it("ignores setLightingState(), reset(), setGeometry(), and step() after dispose()", () => {
    const { renderer, spies } = createMockRenderer();
    const baker = new ProgressiveSunlightBaker(renderer, 64);

    baker.dispose();
    expect(baker.getStatus()).toBe("disposed");
    expect(baker.isComplete()).toBe(false);

    spies.clear.mockClear();
    spies.render.mockClear();

    baker.setLightingState(
      { azimuthDeg: 180, elevationDeg: 45, isDaylight: true },
      { x: 0, y: 1, z: 0 },
      "light",
    );
    baker.reset();
    baker.setGeometry({
      floor: makeSimpleFloor(),
      bounds: {
        minX: 0,
        maxX: 4,
        minZ: 0,
        maxZ: 3,
        centerX: 2,
        centerZ: 1.5,
        radius: 2.5,
      },
      receivers: {
        floorMeshes: [],
        wallReceivers: [],
        occluderMeshes: [],
      },
      placeables: [],
      openingStates: {},
    });
    expect(baker.step()).toBe(false);
    expect(spies.clear).not.toHaveBeenCalled();
    expect(spies.render).not.toHaveBeenCalled();
    expect(baker.getStatus()).toBe("disposed");
  });
});
