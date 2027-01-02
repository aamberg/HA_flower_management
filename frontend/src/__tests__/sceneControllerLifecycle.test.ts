import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Floor, PlaceableItem } from "../api/types";
import { LIGHTMAP_TOTAL_SAMPLES } from "../components/three/ProgressiveSunlightBaker";

const rendererInstances: Array<MockWebGLRendererInstance> = [];

interface MockWebGLRendererInstance {
  domElement: FakeCanvas;
  shadowMap: { enabled: boolean; type: THREE.ShadowMapType; needsUpdate: boolean };
  autoClear: boolean;
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
  setPixelRatio: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  render: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  getRenderTarget: ReturnType<typeof vi.fn>;
  setRenderTarget: ReturnType<typeof vi.fn>;
  getClearColor: ReturnType<typeof vi.fn>;
  getClearAlpha: ReturnType<typeof vi.fn>;
  setClearColor: ReturnType<typeof vi.fn>;
  clear: ReturnType<typeof vi.fn>;
}

class FakeCanvas {
  style: Record<string, string> = {};
  parentElement: FakeContainer | null = null;
  listeners = new Map<string, Set<(e: unknown) => void>>();

  addEventListener(type: string, fn: (e: unknown) => void) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.get(type)?.delete(fn);
  }

  dispatch(type: string, event: unknown = {}) {
    for (const fn of [...(this.listeners.get(type) ?? [])]) {
      fn(event);
    }
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
  }
}

class FakeContainer {
  clientWidth = 800;
  clientHeight = 600;
  children: FakeCanvas[] = [];

  appendChild(el: FakeCanvas) {
    el.parentElement = this;
    this.children.push(el);
    return el;
  }

  removeChild(el: FakeCanvas) {
    el.parentElement = null;
    this.children = this.children.filter((c) => c !== el);
    return el;
  }

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 };
  }
}

vi.mock("three", async () => {
  const actual = await vi.importActual<typeof import("three")>("three");
  class MockWebGLRenderer {
    domElement = new FakeCanvas();
    shadowMap = { enabled: false, type: actual.PCFSoftShadowMap, needsUpdate: false };
    autoClear = true;
    toneMapping = actual.ACESFilmicToneMapping;
    toneMappingExposure = 1;
    private currentTarget: THREE.WebGLRenderTarget | null = null;
    private clearColor = new actual.Color(0x000000);
    private clearAlpha = 1;

    setPixelRatio = vi.fn();
    setSize = vi.fn();
    render = vi.fn();
    dispose = vi.fn();
    getRenderTarget = vi.fn(() => this.currentTarget);
    setRenderTarget = vi.fn((rt: THREE.WebGLRenderTarget | null) => {
      this.currentTarget = rt;
    });
    getClearColor = vi.fn((target: THREE.Color) => target.copy(this.clearColor));
    getClearAlpha = vi.fn(() => this.clearAlpha);
    setClearColor = vi.fn((color: THREE.ColorRepresentation, alpha = 1) => {
      this.clearColor.set(color);
      this.clearAlpha = alpha;
    });
    clear = vi.fn();

    constructor() {
      rendererInstances.push(this as unknown as MockWebGLRendererInstance);
    }
  }

  return {
    ...actual,
    WebGLRenderer: MockWebGLRenderer,
  };
});

vi.mock("three/examples/jsm/controls/OrbitControls.js", () => {
  class MockOrbitControls {
    target = new THREE.Vector3();
    enableDamping = true;
    dampingFactor = 0.08;
    maxPolarAngle = Math.PI * 0.46;
    minPolarAngle = 0.12;
    minDistance = 1.8;
    maxDistance = 42;
    screenSpacePanning = false;
    private listeners = new Map<string, Set<() => void>>();

    addEventListener = vi.fn((type: string, fn: () => void) => {
      let set = this.listeners.get(type);
      if (!set) {
        set = new Set();
        this.listeners.set(type, set);
      }
      set.add(fn);
    });
    removeEventListener = vi.fn((type: string, fn: () => void) => {
      this.listeners.get(type)?.delete(fn);
    });
    update = vi.fn(() => false);
    dispose = vi.fn();
  }
  return { OrbitControls: MockOrbitControls };
});

import { resolveSceneLightingMode, SceneController } from "../components/three/SceneController";
import type { FloorSpotMap } from "../geometry/spotSampler";

function makeFloorWithWindow(): Floor {
  return {
    id: "floor_1",
    name: "Ground",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: 0,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 5, y: 0 },
      v3: { id: "v3", x: 5, y: 4 },
      v4: { id: "v4", x: 0, y: 4 },
    },
    walls: {
      w1: {
        id: "w1",
        start_vertex_id: "v1",
        end_vertex_id: "v2",
        thickness_m: 0.15,
        openings: [
          {
            id: "win_south",
            kind: "window",
            offset_m: 1.5,
            width_m: 2.0,
            height_m: 1.4,
            sill_height_m: 0.85,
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
        name: "Living Room",
        vertex_ids: ["v1", "v2", "v3", "v4"],
        wall_ids: ["w1", "w2", "w3", "w4"],
      },
    },
    zones: {},
  };
}

describe("SceneController lifecycle, sunlight baker, and pointer handling", () => {
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId: number;
  let nowMs: number;

  beforeEach(() => {
    rendererInstances.length = 0;
    rafQueue = new Map();
    nextRafId = 1;
    nowMs = 1000;

    vi.stubGlobal("window", {
      devicePixelRatio: 1,
      matchMedia: vi.fn(() => ({ matches: false })),
    });
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      rafQueue.delete(id);
    });
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function flushOneFrame(dtMs = 16): boolean {
    const first = rafQueue.entries().next();
    if (first.done) return false;
    const [id, cb] = first.value;
    rafQueue.delete(id);
    nowMs += dtMs;
    cb(nowMs);
    return true;
  }

  it("resolves all 4 explicit lighting modes deterministically", () => {
    expect(
      resolveSceneLightingMode({
        sunMode: false,
        wateringRunMode: false,
        realisticSunLighting: true,
        isTouchDevice: false,
      }),
    ).toBe("Overview");

    expect(
      resolveSceneLightingMode({
        sunMode: false,
        wateringRunMode: true,
        realisticSunLighting: true,
        isTouchDevice: false,
      }),
    ).toBe("WateringRun");

    expect(
      resolveSceneLightingMode({
        sunMode: true,
        wateringRunMode: false,
        realisticSunLighting: false,
        isTouchDevice: false,
      }),
    ).toBe("SunDirect");

    expect(
      resolveSceneLightingMode({
        sunMode: true,
        wateringRunMode: false,
        realisticSunLighting: true,
        isTouchDevice: true,
      }),
    ).toBe("SunDirect");

    expect(
      resolveSceneLightingMode({
        sunMode: true,
        wateringRunMode: false,
        realisticSunLighting: true,
        isTouchDevice: false,
      }),
    ).toBe("SunRealistic");
  });

  it("completes all 48 progressive sunlight baker samples across overlay syncs and camera orbit", () => {
    const container = new FakeContainer();
    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower: vi.fn(),
      onHoverChange: vi.fn(),
    });

    controller.setFloorplan(makeFloorWithWindow());
    // Summer midday in Berlin -> guaranteed daylight
    controller.setSunState(new Date("2026-06-21T11:00:00Z"), {
      latitude: 52.52,
      longitude: 13.405,
      time_zone: "UTC",
      configured: true,
    });
    controller.setSunMode(true);
    expect(controller.getLightingMode()).toBe("SunRealistic");

    // Access private baker for regression assertion
    const getBaker = () =>
      (
        controller as unknown as {
          sunlightBaker: { getSampleCount(): number; isComplete(): boolean } | null;
        }
      ).sunlightBaker;

    expect(getBaker()).not.toBeNull();

    // Frame 1 has overlaysDirty = true — previously syncOverlayPositions() disposed sunlightBaker here!
    expect(flushOneFrame()).toBe(true);
    expect(getBaker()).not.toBeNull();
    expect(getBaker()!.getSampleCount()).toBe(2);

    // Simulate camera orbit mid-bake (forces syncOverlayPositions() to run again)
    const cam = (controller as unknown as { camera: THREE.PerspectiveCamera }).camera;
    cam.position.x += 1.5;

    let frames = 1;
    while (flushOneFrame() && frames < 100) {
      frames++;
    }

    expect(getBaker()).not.toBeNull();
    expect(getBaker()!.getSampleCount()).toBe(LIGHTMAP_TOTAL_SAMPLES);
    expect(getBaker()!.isComplete()).toBe(true);

    controller.dispose();
  });

  it("blocks GPU mutations on webglcontextlost and rebuilds baker + shadows on webglcontextrestored", () => {
    const container = new FakeContainer();
    const onContextLostChange = vi.fn();
    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower: vi.fn(),
      onHoverChange: vi.fn(),
      onContextLostChange,
    });

    const renderer = rendererInstances[0]!;
    const canvas = renderer.domElement;

    controller.setFloorplan(makeFloorWithWindow());
    controller.setSunState(new Date("2026-06-21T11:00:00Z"), {
      latitude: 52.52,
      longitude: 13.405,
      time_zone: "UTC",
      configured: true,
    });
    controller.setSunMode(true);

    const bakerBeforeLoss = (controller as unknown as { sunlightBaker: unknown }).sunlightBaker;
    expect(bakerBeforeLoss).not.toBeNull();

    // Trigger webglcontextlost
    const preventDefault = vi.fn();
    canvas.dispatch("webglcontextlost", { preventDefault });

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(controller.getLifecycleState()).toBe("context_lost");
    expect(onContextLostChange).toHaveBeenCalledWith(true);
    expect(rafQueue.size).toBe(0);

    // Public mutators must be blocked while context_lost
    renderer.setSize.mockClear();
    renderer.shadowMap.needsUpdate = false;
    controller.resize(1024, 768);
    controller.setSunMode(false);
    controller.setPlaceables([]);
    controller.setFlowers([], {});
    controller.setOpeningStates({});

    expect(renderer.setSize).not.toHaveBeenCalled();
    expect(controller.getLightingMode()).toBe("SunRealistic"); // setSunMode(false) was ignored
    expect(rafQueue.size).toBe(0);

    // Trigger webglcontextrestored
    canvas.dispatch("webglcontextrestored");

    expect(controller.getLifecycleState()).toBe("active");
    expect(onContextLostChange).toHaveBeenCalledWith(false);
    expect(renderer.shadowMap.needsUpdate).toBe(true);
    expect(rafQueue.size).toBe(1);

    // Baker must have been recreated with fresh render targets
    const bakerAfterRestore = (controller as unknown as { sunlightBaker: unknown }).sunlightBaker;
    expect(bakerAfterRestore).not.toBeNull();
    expect(bakerAfterRestore).not.toBe(bakerBeforeLoss);

    controller.dispose();
  });

  it("clears pointerDownInfo on pointercancel so a subsequent pointerup does not trigger selection", () => {
    const container = new FakeContainer();
    const onSelectFlower = vi.fn();
    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower,
      onHoverChange: vi.fn(),
    });

    const canvas = rendererInstances[0]!.domElement;
    expect(canvas.listeners.get("pointercancel")?.size).toBe(1);

    // Spy on raycastFlower to return a flower id if pointerUp reaches raycasting
    const raycastSpy = vi
      .spyOn(
        controller as unknown as { raycastFlower: (x: number, y: number) => string | null },
        "raycastFlower",
      )
      .mockReturnValue("flower_1");

    canvas.dispatch("pointerdown", { clientX: 100, clientY: 100, pointerType: "touch" });
    canvas.dispatch("pointercancel", { pointerType: "touch" });
    canvas.dispatch("pointerup", { clientX: 100, clientY: 100, pointerType: "touch" });

    expect(raycastSpy).not.toHaveBeenCalled();
    expect(onSelectFlower).not.toHaveBeenCalled();

    // Verify dispose removes pointercancel listener
    controller.dispose();
    expect(canvas.listeners.get("pointercancel")?.size ?? 0).toBe(0);
    expect(controller.getLifecycleState()).toBe("disposed");
  });

  it("refreshes portal bounce lights when setPlaceables() is called in SunRealistic mode", () => {
    const container = new FakeContainer();
    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower: vi.fn(),
      onHoverChange: vi.fn(),
    });

    const renderer = rendererInstances[0]!;
    controller.setFloorplan(makeFloorWithWindow());
    controller.setSunState(new Date("2026-06-21T11:00:00Z"), {
      latitude: 52.52,
      longitude: 13.405,
      time_zone: "UTC",
      configured: true,
    });
    controller.setSunMode(true);

    // Zero out bounce lights to confirm setPlaceables() actively refreshes them
    const bounceLights = (controller as unknown as { portalBounceLights: THREE.SpotLight[] })
      .portalBounceLights;
    expect(bounceLights.length).toBeGreaterThan(0);
    for (const spot of bounceLights) {
      spot.intensity = 0;
      spot.visible = false;
    }
    renderer.shadowMap.needsUpdate = false;

    const table: PlaceableItem = {
      id: "furn_1",
      kind: "furniture",
      catalog_id: "dining_table",
      floor_id: "floor_1",
      room_id: "r1",
      label: "Table",
      x: 2.5,
      y: 2.0,
      z: 0,
      width_m: 1.2,
      depth_m: 0.8,
      height_m: 0.75,
      rotation_rad: 0,
      can_place_flowers: true,
      can_wall_mount: false,
      metadata: {},
    };
    controller.setPlaceables([table]);

    expect(bounceLights[0]!.visible).toBe(true);
    expect(bounceLights[0]!.intensity).toBeGreaterThan(0);
    expect(renderer.shadowMap.needsUpdate).toBe(true);

    controller.dispose();
  });

  it("manages Spot Finder heatmap lifecycle, floor switch cleanup, and WebGL context recovery", () => {
    const container = new FakeContainer();
    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower: vi.fn(),
      onHoverChange: vi.fn(),
    });
    const canvas = rendererInstances[0]!.domElement;
    const floor1 = makeFloorWithWindow();
    controller.setFloorplan(floor1);

    const spotMap: FloorSpotMap = {
      floor_id: "floor_1",
      cache_key: "k_floor_1",
      grid_spacing_m: 0.5,
      samples: [
        {
          id: "s1",
          x: 2,
          y: 2,
          z: 0,
          surface: "floor",
          room_id: "r1",
          zone_id: null,
          placeable_id: null,
          sunlight: {
            spring_min: 60,
            summer_min: 60,
            autumn_min: 60,
            winter_min: 30,
            spring_indirect_min: 240,
            summer_indirect_min: 240,
            autumn_indirect_min: 180,
            winter_indirect_min: 120,
            light_level: "bright_indirect",
            computed_at: "2026-01-01T00:00:00Z",
          },
          suitability: {
            score: 90,
            band: "great",
            factors: null,
            warnings: [],
            has_issue: false,
          },
        },
      ],
      best_spots: [],
    };

    expect(controller.hasSpotFinderHeatmap()).toBe(false);
    controller.setSpotFinderHeatmap(spotMap);
    expect(controller.hasSpotFinderHeatmap()).toBe(true);

    // Regression: resize / render tick (syncOverlayPositions) must NOT clear the active heatmap
    controller.resize(640, 480);
    const tickFn = (controller as unknown as { tick: (ms: number) => void }).tick;
    tickFn(performance.now());
    expect(controller.hasSpotFinderHeatmap()).toBe(true);

    // WebGL context loss pauses GPU updates; restoration rebuilds the active heatmap
    canvas.dispatch("webglcontextlost", { preventDefault: vi.fn() });
    expect(controller.getLifecycleState()).toBe("context_lost");

    controller.setSpotFinderHeatmap(spotMap, "fl_1");
    canvas.dispatch("webglcontextrestored", {});
    expect(controller.getLifecycleState()).toBe("active");
    expect(controller.hasSpotFinderHeatmap()).toBe(true);

    // Switching to another floor clears stale floor heatmap
    controller.setFloorplan({ ...floor1, id: "floor_2", name: "Upstairs" });
    expect(controller.hasSpotFinderHeatmap()).toBe(false);

    // Mismatched floor_id does not mount a heatmap
    controller.setSpotFinderHeatmap(spotMap);
    expect(controller.hasSpotFinderHeatmap()).toBe(false);

    // Clear and dispose cleanly
    controller.clearSpotFinderHeatmap();
    expect(controller.hasSpotFinderHeatmap()).toBe(false);
    controller.dispose();
    expect(controller.getLifecycleState()).toBe("disposed");
  });

  it("hides room labels and projects Spot Finder callout pins when Spot Finder mode is active", () => {
    const container = new FakeContainer();
    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower: vi.fn(),
      onHoverChange: vi.fn(),
    });
    const floor1 = makeFloorWithWindow();
    controller.setFloorplan(floor1);

    // MockOrbitControls.update() doesn't orient the camera, so aim it at the room center
    const cam = (controller as unknown as { camera: THREE.PerspectiveCamera }).camera;
    cam.lookAt(2.5, 0.4, 2.0);
    cam.updateMatrixWorld();

    const roomEl = { style: { visibility: "hidden", transform: "" } } as unknown as HTMLElement;
    const pinEl = { style: { visibility: "hidden", transform: "" } } as unknown as HTMLElement;
    controller.registerRoomLabelElement("r1", roomEl);
    controller.registerSpotPinElement("pin_1", pinEl);
    controller.setSpotPinAnchors([{ id: "pin_1", x: 2.5, y: 0.75, z: 2.0 }]);

    const tickFn = (controller as unknown as { tick: (ms: number) => void }).tick;

    // Overview mode: room label visible
    tickFn(performance.now());
    expect(roomEl.style.visibility).toBe("visible");

    // Spot Finder mode: room label hidden, callout pin projected & visible
    controller.setSpotFinderMode(true);
    tickFn(performance.now() + 16);
    expect(roomEl.style.visibility).toBe("hidden");
    expect(pinEl.style.visibility).toBe("visible");
    expect(pinEl.style.transform).toContain("translate3d(");

    // Leaving Spot Finder mode restores room labels
    controller.setSpotFinderMode(false);
    controller.setSpotPinAnchors([]);
    tickFn(performance.now() + 32);
    expect(roomEl.style.visibility).toBe("visible");

    controller.dispose();
  });

  it("handles proximity plant picking callbacks (1 match vs 2+ matches vs empty tap), camera-move dismiss, and picker highlight pin", () => {
    const container = new FakeContainer();
    const onSelectFlower = vi.fn();
    const onSelectFlowers = vi.fn();
    const onCameraMove = vi.fn();
    const onEmptyTap = vi.fn();

    const controller = new SceneController(container as unknown as HTMLElement, "light", {
      onSelectFlower,
      onSelectFlowers,
      onCameraMove,
      onEmptyTap,
      onHoverChange: vi.fn(),
    });
    const canvas = rendererInstances[0]!.domElement;
    const floor1 = makeFloorWithWindow();
    controller.setFloorplan(floor1);

    const makeTestFlower = (id: string, name: string, x: number, y: number) => ({
      id,
      data_version: 1,
      floor_id: "floor_1",
      name,
      species: "",
      plant_archetype: "broadleaf" as const,
      x,
      y,
      z: 0,
      diameter_m: 0.3,
      height_m: 0.5,
      room_id: "r1",
      zone_id: null,
      watering_interval_days: 7,
      due_soon_hours: 24,
      moisture_entity_id: null,
      moisture_low_threshold: 30,
      watering_history: [],
      photos: [],
      care_info: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });

    const f1 = makeTestFlower("fl_1", "Monstera", 2.0, 2.0);
    const f2 = makeTestFlower("fl_2", "Pothos", 2.05, 2.02);
    const f3 = makeTestFlower("fl_3", "Fern", 4.5, 3.5);
    controller.setFlowers([f1, f2, f3], {});

    const cam = (controller as unknown as { camera: THREE.PerspectiveCamera }).camera;
    cam.position.set(2.5, 6, 8);
    cam.lookAt(2.5, 0.3, 2.0);
    cam.updateMatrixWorld();

    const projectToScreen = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(cam);
      return {
        x: (v.x * 0.5 + 0.5) * 800,
        y: (-v.y * 0.5 + 0.5) * 600,
      };
    };

    const tapAt = (x: number, y: number) => {
      canvas.dispatch("pointerdown", { clientX: x, clientY: y, pointerType: "mouse" });
      canvas.dispatch("pointerup", { clientX: x, clientY: y, pointerType: "mouse" });
    };

    // 1. Single isolated plant tap -> calls onSelectFlower directly
    const isolatedPt = projectToScreen(4.5, 0.3, 3.5);
    tapAt(isolatedPt.x, isolatedPt.y);
    expect(onSelectFlower).toHaveBeenCalledTimes(1);
    expect(onSelectFlower).toHaveBeenCalledWith("fl_3", expect.any(Object));
    expect(onSelectFlowers).not.toHaveBeenCalled();

    // 2. Clustered plants tap -> calls onSelectFlowers with both ids
    const clusterPt = projectToScreen(2.0, 0.3, 2.0);
    tapAt(clusterPt.x, clusterPt.y);
    expect(onSelectFlowers).toHaveBeenCalledTimes(1);
    const [pickedIds, anchor] = onSelectFlowers.mock.calls[0]!;
    expect(pickedIds).toContain("fl_1");
    expect(pickedIds).toContain("fl_2");
    expect(anchor.x).toBeCloseTo(clusterPt.x, 1);
    expect(anchor.y).toBeCloseTo(clusterPt.y, 1);

    // 3. Camera damping/jitter below 2 cm threshold does NOT dismiss the open picker
    const controlsChange = (controller as unknown as { handleControlsChange: () => void })
      .handleControlsChange;
    cam.position.x += 0.005;
    controlsChange();
    expect(onCameraMove).not.toHaveBeenCalled();

    // Real camera move beyond threshold dismisses the picker
    cam.position.x += 0.25;
    controlsChange();
    expect(onCameraMove).toHaveBeenCalledTimes(1);

    // 4. Empty tap -> calls onEmptyTap
    tapAt(10, 10);
    expect(onEmptyTap).toHaveBeenCalledTimes(1);

    // 5. Picker highlight pin projects above selected plant on tick
    const pinEl = { style: { visibility: "hidden", transform: "" } } as unknown as HTMLElement;
    controller.registerPickerHighlightPinElement(pinEl);
    controller.setPickerHighlightFlower("fl_1");
    const tickFn = (controller as unknown as { tick: (ms: number) => void }).tick;
    tickFn(performance.now() + 48);
    expect(pinEl.style.visibility).toBe("visible");
    expect(pinEl.style.transform).toContain("translate3d(");

    controller.setPickerHighlightFlower(null);
    tickFn(performance.now() + 64);
    expect(pinEl.style.visibility).toBe("hidden");

    controller.dispose();
  });
});
