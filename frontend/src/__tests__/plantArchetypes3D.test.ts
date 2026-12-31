import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { type ComputedFlowerStatus, type Flower, PLANT_ARCHETYPES, POT_STYLES } from "../api/types";
import {
  HIGH_DETAIL_MAX_FLOWERS,
  POT_COLORS,
  QUARANTINE_RING_COLOR,
  STATUS_RING_COLORS,
  buildPlantsMeshes,
  detectPlantDetailTier,
  getDefaultPlantHeightM,
  selectArchetype,
  selectPotStyle,
} from "../components/three/ProceduralPlantBuilder";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "f_1",
    data_version: 1,
    floor_id: "floor_1",
    room_id: "room_1",
    zone_id: null,
    name: "Test Plant",
    x: 1.5,
    y: 2.0,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function countGroupTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.material || (mesh.material as THREE.Material).visible === false) return;
    const geom = mesh.geometry;
    if (geom.index) {
      tris += geom.index.count / 3;
    } else if (geom.attributes.position) {
      tris += geom.attributes.position.count / 3;
    }
  });
  return Math.round(tris);
}

describe("Startup PlantDetailTier detection", () => {
  it("selects low tier on touch, low-CPU, software WebGL, or dense floors", () => {
    expect(detectPlantDetailTier({ isTouchDevice: true, hardwareConcurrency: 8 })).toBe("low");
    expect(detectPlantDetailTier({ isTouchDevice: false, hardwareConcurrency: 4 })).toBe("low");
    expect(
      detectPlantDetailTier({
        isTouchDevice: false,
        hardwareConcurrency: 8,
        rendererName: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))",
      }),
    ).toBe("low");
    expect(
      detectPlantDetailTier({
        isTouchDevice: false,
        hardwareConcurrency: 8,
        rendererName: "llvmpipe (LLVM 15.0.0, 256 bits)",
      }),
    ).toBe("low");
    expect(
      detectPlantDetailTier({
        isTouchDevice: false,
        hardwareConcurrency: 8,
        rendererName: "NVIDIA GeForce RTX 3070",
        flowerCount: HIGH_DETAIL_MAX_FLOWERS + 1,
      }),
    ).toBe("low");
  });

  it("selects high tier on hardware-accelerated desktop within flower density limit", () => {
    expect(
      detectPlantDetailTier({
        isTouchDevice: false,
        hardwareConcurrency: 8,
        rendererName: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11)",
        flowerCount: 25,
      }),
    ).toBe("high");
  });
});

describe("Archetype & pot style resolution and default heights", () => {
  it("prefers explicit plant_archetype and infers all 7 archetypes from keywords", () => {
    expect(selectArchetype(makeFlower({ name: "Monstera", plant_archetype: "orchid" }))).toBe(
      "orchid",
    );

    const cases: Array<[string, string | undefined, string]> = [
      ["Living Room Monstera", "Monstera deliciosa", "broadleaf"],
      ["Golden Pothos", "Epipremnum aureum", "trailing"],
      ["Fiddle Leaf Fig", "Ficus lyrata", "tree"],
      ["Areca Palm Tree", "Dypsis lutescens", "palm_fern"],
      ["Aloe Vera", "Aloe barbadensis", "succulent"],
      ["White Orchid", "Phalaenopsis", "orchid"],
      ["Kitchen Basil", "Ocimum basilicum", "bushy_herb"],
    ];
    for (const [name, species, expected] of cases) {
      expect(selectArchetype(makeFlower({ name, species }))).toBe(expected);
    }
  });

  it("defaults pot_style to classic and preserves explicit pot styles", () => {
    expect(selectPotStyle(makeFlower())).toBe("classic");
    for (const style of POT_STYLES) {
      expect(selectPotStyle(makeFlower({ pot_style: style }))).toBe(style);
    }
  });

  it("produces realistic natural height ordering across archetypes", () => {
    const d = 0.45;
    const hTree = getDefaultPlantHeightM(makeFlower({ diameter_m: d, plant_archetype: "tree" }));
    const hPalm = getDefaultPlantHeightM(
      makeFlower({ diameter_m: d, plant_archetype: "palm_fern" }),
    );
    const hBroadleaf = getDefaultPlantHeightM(
      makeFlower({ diameter_m: d, plant_archetype: "broadleaf" }),
    );
    const hSucculent = getDefaultPlantHeightM(
      makeFlower({ diameter_m: d, plant_archetype: "succulent" }),
    );

    expect(hTree).toBeGreaterThan(hPalm);
    expect(hPalm).toBeGreaterThan(hBroadleaf);
    expect(hBroadleaf).toBeGreaterThan(hSucculent);
  });
});

describe("Dual-tier 3D plant silhouettes, pot styles, custom colors, and invariants", () => {
  it("renders all 7 archetypes and 4 pot styles in both low and high tiers with richer high geometry", () => {
    const flowers = PLANT_ARCHETYPES.map((archetype, idx) =>
      makeFlower({
        id: `f_${archetype}`,
        name: archetype,
        plant_archetype: archetype,
        pot_style: POT_STYLES[idx % POT_STYLES.length],
        pot_color: idx === 0 ? "#c85a32" : undefined,
        x: idx * 1.0,
        y: 1.0,
      }),
    );

    const lowScene = buildPlantsMeshes(flowers, {}, "light", [], "low");
    const highScene = buildPlantsMeshes(flowers, {}, "light", [], "high");

    expect(lowScene.detailTier).toBe("low");
    expect(highScene.detailTier).toBe("high");

    for (const f of flowers) {
      const lowHandle = lowScene.handles.get(f.id)!;
      const highHandle = highScene.handles.get(f.id)!;
      expect(highHandle.badgeWorldY).toBeCloseTo(lowHandle.badgeWorldY, 4);
      expect(countGroupTriangles(highHandle.root)).toBeGreaterThan(
        countGroupTriangles(lowHandle.root),
      );
    }

    // Custom pot_color applied accurately to broadleaf pot; invalid/unset falls back to POT_COLORS
    const potMesh = highScene.handles.get("f_broadleaf")!.root.getObjectByName("pot") as THREE.Mesh;
    const potMat = potMesh.material as THREE.MeshLambertMaterial;
    expect(potMat.color.getHexString()).toBe("c85a32");

    const fallbackPotMesh = highScene.handles
      .get("f_trailing")!
      .root.getObjectByName("pot") as THREE.Mesh;
    const fallbackPotMat = fallbackPotMesh.material as THREE.MeshLambertMaterial;
    expect(POT_COLORS).toContain(fallbackPotMat.color.getHex());

    // Spy on geometry & custom material disposal
    const potGeomDisposeSpy = vi.spyOn(potMesh.geometry, "dispose");
    const potMatDisposeSpy = vi.spyOn(potMat, "dispose");

    // raised_stand includes 4 wooden legs
    const standRoot = highScene.handles.get("f_palm_fern")!.root;
    let legCount = 0;
    standRoot.traverse((obj) => {
      if (obj.name === "pot_stand_leg") legCount += 1;
    });
    expect(legCount).toBe(4);

    lowScene.dispose();
    highScene.dispose();
    expect(potGeomDisposeSpy).toHaveBeenCalled();
    expect(potMatDisposeSpy).toHaveBeenCalled();
  });

  it("clamps trailing vine leaves above floor y = 0.01 and drapes deeper when elevated", () => {
    const floorVine = makeFlower({
      id: "vine_floor",
      plant_archetype: "trailing",
      z: 0,
      diameter_m: 0.35,
    });
    const shortFloorVine = makeFlower({
      id: "vine_short",
      plant_archetype: "trailing",
      z: 0,
      diameter_m: 0.35,
      height_m: 0.1,
    });
    const shelfVine = makeFlower({
      id: "vine_shelf",
      plant_archetype: "trailing",
      z: 0.85,
      diameter_m: 0.35,
    });

    const scene = buildPlantsMeshes(
      [floorVine, shortFloorVine, shelfVine],
      {},
      "light",
      [],
      "high",
    );
    scene.root.updateMatrixWorld(true);

    const minVineBoxBottomY = (flowerId: string): number => {
      const root = scene.handles.get(flowerId)!.root;
      let minY = Number.POSITIVE_INFINITY;
      const box = new THREE.Box3();
      root.traverse((obj) => {
        if (obj.name === "trailing_vine_leaf") {
          box.setFromObject(obj);
          if (box.min.y < minY) minY = box.min.y;
        }
      });
      return minY;
    };

    const floorMinY = minVineBoxBottomY("vine_floor");
    const shortFloorMinY = minVineBoxBottomY("vine_short");
    const shelfMinY = minVineBoxBottomY("vine_shelf");

    expect(floorMinY).toBeGreaterThanOrEqual(0.01);
    expect(shortFloorMinY).toBeGreaterThanOrEqual(0.01);
    expect(shelfMinY).toBeGreaterThanOrEqual(0.01);
    // Elevated shelf vine drapes below the shelf surface (y < z)
    expect(shelfMinY).toBeLessThan(0.85);

    scene.dispose();
  });

  it("dims orchid blooms during Watering Run and restores original bloom materials afterward", () => {
    const orchid = makeFlower({
      id: "f_orchid",
      plant_archetype: "orchid",
    });
    const statuses: Record<string, ComputedFlowerStatus> = {
      f_orchid: {
        state: "ok",
        reason: "schedule",
        last_watered_at: "2026-01-01T00:00:00Z",
        next_water_at: "2026-01-08T00:00:00Z",
        hours_until_water: 120,
        moisture_value: null,
        is_snoozed: false,
        snoozed_until: null,
      },
    };

    const scene = buildPlantsMeshes([orchid], statuses, "light", [], "high");
    const bloomGroup = scene.handles.get("f_orchid")!.root.getObjectByName("orchid_bloom");
    expect(bloomGroup).toBeTruthy();

    const firstPetal = bloomGroup!.children[0] as THREE.Mesh;
    const originalMat = firstPetal.material as THREE.MeshLambertMaterial;
    expect(originalMat.transparent).toBe(false);

    scene.setWateringRunMode(true);
    const dimmedMat = firstPetal.material as THREE.MeshLambertMaterial;
    expect(dimmedMat).not.toBe(originalMat);
    expect(dimmedMat.transparent).toBe(true);

    scene.setWateringRunMode(false);
    expect(firstPetal.material).toBe(originalMat);

    scene.dispose();
  });

  it("renders a distinct outer quarantine ring only on quarantined plants and dims it in Watering Run", () => {
    const quarantined = makeFlower({ id: "f_q", name: "Quarantined Ficus" });
    const healthy = makeFlower({ id: "f_ok", name: "Healthy Pothos" });
    const statuses: Record<string, ComputedFlowerStatus> = {
      f_q: {
        state: "ok",
        reason: "schedule",
        last_watered_at: "2026-01-01T00:00:00Z",
        next_water_at: "2026-01-08T00:00:00Z",
        hours_until_water: 120,
        moisture_value: null,
        is_snoozed: false,
        snoozed_until: null,
        is_quarantined: true,
      },
      f_ok: {
        state: "ok",
        reason: "schedule",
        last_watered_at: "2026-01-01T00:00:00Z",
        next_water_at: "2026-01-08T00:00:00Z",
        hours_until_water: 120,
        moisture_value: null,
        is_snoozed: false,
        snoozed_until: null,
        is_quarantined: false,
      },
    };

    expect(Object.values(STATUS_RING_COLORS)).not.toContain(QUARANTINE_RING_COLOR);

    const scene = buildPlantsMeshes([quarantined, healthy], statuses, "light", [], "high");
    const qHandle = scene.handles.get("f_q")!;
    const okHandle = scene.handles.get("f_ok")!;
    expect(qHandle.isQuarantined).toBe(true);
    expect(okHandle.isQuarantined).toBe(false);

    const qRing = qHandle.root.getObjectByName("quarantine_ring") as THREE.Mesh | undefined;
    expect(qRing).toBeTruthy();
    expect(okHandle.root.getObjectByName("quarantine_ring")).toBeUndefined();

    const originalMat = qRing!.material as THREE.MeshBasicMaterial;
    expect(originalMat.color.getHex()).toBe(QUARANTINE_RING_COLOR);

    scene.setShadowsEnabled(true);
    expect(qRing!.castShadow).toBe(false);
    expect(qRing!.receiveShadow).toBe(false);

    scene.setWateringRunMode(true);
    expect(qRing!.material).not.toBe(originalMat);

    scene.setWateringRunMode(false);
    expect(qRing!.material).toBe(originalMat);

    scene.dispose();
  });
});
