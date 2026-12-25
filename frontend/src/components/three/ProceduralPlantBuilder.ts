/**
 * Mobile-first procedural 3D potted plant builder.
 *
 * Uses 4 deterministic low-poly silhouettes (< 250 triangles each) with shared
 * geometries and MeshLambertMaterial instances to minimize GPU draw calls and
 * memory on older tablets and smartphones.
 *
 * Supports vertical flower elevation (`flower.z`):
 * - Pot + status ring sit at `y = flower.z`.
 * - A soft fake radial contact shadow sits on the floor at `y = 0.004`.
 * - When `flower.z > 0.01`, a subtle vertical guide line connects `y = 0` to `y = flower.z`.
 * - A padded invisible hit cylinder (`radius >= 0.35 m`, `material.visible = false`)
 *   provides effortless touch tapping with zero GPU draw cost.
 */

import * as THREE from "three";
import type {
  ComputedFlowerStatus,
  Flower,
  FlowerStatusState,
  PlaceableItem,
  ThemeMode,
} from "../../api/types";
import { isFlowerRestingOnFurniture } from "../../geometry/furnitureSnap";

export type PlantArchetype = "leafy" | "tall" | "succulent" | "trailing";

export interface PlantRenderHandle {
  flowerId: string;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  worldX: number;
  worldZ: number;
  badgeWorldY: number;
  isDue: boolean;
}

export interface PlantsSceneHandles {
  root: THREE.Group;
  handles: Map<string, PlantRenderHandle>;
  hitMeshes: THREE.Mesh[];
  setShadowsEnabled: (enabled: boolean) => void;
  applyTheme: (theme: ThemeMode) => void;
  setWateringRunMode: (enabled: boolean) => void;
  setWateringRunWateredIds: (ids: ReadonlySet<string>) => void;
  updatePulse: (timeSec: number, reducedMotion: boolean) => boolean;
  dispose: () => void;
}

const ARCHETYPES: readonly PlantArchetype[] = [
  "leafy",
  "tall",
  "succulent",
  "trailing",
];

export const STATUS_RING_COLORS: Record<FlowerStatusState, number> = {
  ok: 0x2e9d5b,
  due_soon: 0xe09f24,
  overdue: 0xdc4c46,
  unknown: 0x8b95a5,
};

export const POT_COLORS = [0xc76f4a, 0xd8d2c7, 0x8ea18f, 0x5c646e] as const;
const FOLIAGE_HEALTHY_COLORS = [0x3d8b53, 0x2f7646, 0x529b58] as const;
const FOLIAGE_OVERDUE_COLOR = 0x8d8e3f;
export const MIN_HIT_RADIUS_M = 0.35;
export const MIN_PLANT_HEIGHT_M = 0.05;
export const MAX_PLANT_HEIGHT_M = 4.0;

export function clampPlantHeight(value: number): number {
  return (
    Math.round(
      Math.max(MIN_PLANT_HEIGHT_M, Math.min(MAX_PLANT_HEIGHT_M, value)) * 1000,
    ) / 1000
  );
}

/**
 * Compute realistic pot height (meters) from footprint diameter, never
 * stretching the pot on tall plants, and capping at 55% of total height on
 * very short plants so foliage always retains at least 45% of the height.
 */
export function computePlantPotHeightM(
  diameterM: number,
  targetHeightM: number,
): number {
  const diameter = Math.max(0.16, Math.min(2.0, diameterM));
  const basePotHeight = Math.max(0.14, Math.min(0.48, diameter * 0.62));
  return Math.min(basePotHeight, Math.max(0.03, targetHeightM * 0.55));
}

/**
 * Derive a realistic natural plant height (meters) from diameter & archetype
 * matching the procedural mesh silhouette before any explicit height override.
 */
export function getDefaultPlantHeightM(
  flower: Pick<Flower, "id" | "name" | "species" | "diameter_m">,
): number {
  const diameter = Math.max(0.16, Math.min(2.0, flower.diameter_m));
  const potHeight = Math.max(0.14, Math.min(0.48, diameter * 0.62));
  const archetype = selectArchetype(flower as Flower);
  let naturalHeight: number;
  if (archetype === "tall") {
    const trunkHeight = Math.max(0.32, diameter * 1.15);
    naturalHeight = potHeight + trunkHeight * 1.15 + diameter * 0.2;
  } else if (archetype === "succulent") {
    naturalHeight = potHeight + diameter * 0.45;
  } else if (archetype === "trailing") {
    naturalHeight = potHeight + diameter * 0.42;
  } else {
    naturalHeight = potHeight + diameter * 0.56;
  }
  return Math.round(clampPlantHeight(naturalHeight) * 100) / 100;
}

/** Return the flower's explicit height_m if set, otherwise its derived default. */
export function getEffectivePlantHeightM(
  flower: Pick<Flower, "id" | "name" | "species" | "diameter_m" | "height_m">,
): number {
  if (typeof flower.height_m === "number" && Number.isFinite(flower.height_m)) {
    return clampPlantHeight(flower.height_m);
  }
  return getDefaultPlantHeightM(flower);
}

/** Deterministic non-cryptographic hash for selecting plant archetype & pot color. */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function selectArchetype(flower: Flower): PlantArchetype {
  const hint = `${flower.name} ${flower.species ?? ""}`.toLowerCase();
  if (
    hint.includes("fig") ||
    hint.includes("ficus") ||
    hint.includes("snake") ||
    hint.includes("palm") ||
    hint.includes("dracaena")
  ) {
    return "tall";
  }
  if (
    hint.includes("succulent") ||
    hint.includes("cactus") ||
    hint.includes("aloe") ||
    hint.includes("echeveria")
  ) {
    return "succulent";
  }
  if (
    hint.includes("fern") ||
    hint.includes("pothos") ||
    hint.includes("ivy") ||
    hint.includes("string")
  ) {
    return "trailing";
  }
  if (
    hint.includes("monstera") ||
    hint.includes("basil") ||
    hint.includes("philodendron") ||
    hint.includes("calathea")
  ) {
    return "leafy";
  }
  return ARCHETYPES[hashString(flower.id) % ARCHETYPES.length]!;
}

/** Create a lightweight 64x64 soft radial contact-shadow texture (shared by all plants). */
function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, "rgba(0, 0, 0, 0.34)");
  grad.addColorStop(0.55, "rgba(0, 0, 0, 0.16)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

class PlantResourceCache {
  readonly shadowTexture: THREE.CanvasTexture | null;
  readonly shadowGeom: THREE.PlaneGeometry;
  readonly shadowMatLight: THREE.MeshBasicMaterial;
  readonly shadowMatDark: THREE.MeshBasicMaterial;
  readonly guideGeom: THREE.CylinderGeometry;
  readonly guideMatLight: THREE.MeshBasicMaterial;
  readonly guideMatDark: THREE.MeshBasicMaterial;
  readonly ringGeom: THREE.RingGeometry;
  readonly ringMaterials: Record<FlowerStatusState, THREE.MeshBasicMaterial>;
  readonly pulseRingGeom: THREE.RingGeometry;
  readonly pulseRingMaterials: {
    overdue: THREE.MeshBasicMaterial;
    due_soon: THREE.MeshBasicMaterial;
  };
  readonly dimmedRingMat: THREE.MeshBasicMaterial;
  readonly hitGeom: THREE.CylinderGeometry;
  readonly hitMat: THREE.MeshBasicMaterial;

  readonly potGeom: THREE.CylinderGeometry;
  readonly potRimGeom: THREE.CylinderGeometry;
  readonly soilGeom: THREE.CircleGeometry;
  readonly leafBladeGeom: THREE.DodecahedronGeometry;
  readonly stemGeom: THREE.CylinderGeometry;
  readonly succulentPetalGeom: THREE.ConeGeometry;

  readonly potMaterials: THREE.MeshLambertMaterial[];
  readonly soilMat: THREE.MeshLambertMaterial;
  readonly stemMat: THREE.MeshLambertMaterial;
  readonly foliageHealthyMats: THREE.MeshLambertMaterial[];
  readonly foliageOverdueMat: THREE.MeshLambertMaterial;
  readonly dimmedPotMat: THREE.MeshLambertMaterial;
  readonly dimmedSoilMat: THREE.MeshLambertMaterial;
  readonly dimmedStemMat: THREE.MeshLambertMaterial;
  readonly dimmedFoliageMat: THREE.MeshLambertMaterial;

  constructor() {
    this.shadowTexture = createContactShadowTexture();
    this.shadowGeom = new THREE.PlaneGeometry(1, 1);
    this.shadowGeom.rotateX(-Math.PI / 2);

    this.shadowMatLight = new THREE.MeshBasicMaterial({
      map: this.shadowTexture ?? undefined,
      color: 0x000000,
      transparent: true,
      opacity: this.shadowTexture ? 0.9 : 0.18,
      depthWrite: false,
    });
    this.shadowMatDark = new THREE.MeshBasicMaterial({
      map: this.shadowTexture ?? undefined,
      color: 0x000000,
      transparent: true,
      opacity: this.shadowTexture ? 1.0 : 0.3,
      depthWrite: false,
    });

    this.guideGeom = new THREE.CylinderGeometry(0.009, 0.009, 1, 6);
    this.guideGeom.translate(0, 0.5, 0);
    this.guideMatLight = new THREE.MeshBasicMaterial({
      color: 0x6f7a85,
      transparent: true,
      opacity: 0.45,
    });
    this.guideMatDark = new THREE.MeshBasicMaterial({
      color: 0x9aa6b5,
      transparent: true,
      opacity: 0.5,
    });

    this.ringGeom = new THREE.RingGeometry(0.45, 0.56, 20);
    this.ringGeom.rotateX(-Math.PI / 2);
    this.ringMaterials = {
      ok: new THREE.MeshBasicMaterial({
        color: STATUS_RING_COLORS.ok,
        side: THREE.FrontSide,
      }),
      due_soon: new THREE.MeshBasicMaterial({
        color: STATUS_RING_COLORS.due_soon,
        side: THREE.FrontSide,
      }),
      overdue: new THREE.MeshBasicMaterial({
        color: STATUS_RING_COLORS.overdue,
        side: THREE.FrontSide,
      }),
      unknown: new THREE.MeshBasicMaterial({
        color: STATUS_RING_COLORS.unknown,
        side: THREE.FrontSide,
      }),
    };

    this.pulseRingGeom = new THREE.RingGeometry(0.56, 0.7, 24);
    this.pulseRingGeom.rotateX(-Math.PI / 2);
    this.pulseRingMaterials = {
      overdue: new THREE.MeshBasicMaterial({
        color: STATUS_RING_COLORS.overdue,
        side: THREE.FrontSide,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      due_soon: new THREE.MeshBasicMaterial({
        color: STATUS_RING_COLORS.due_soon,
        side: THREE.FrontSide,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    };
    this.dimmedRingMat = new THREE.MeshBasicMaterial({
      color: 0x8b95a5,
      side: THREE.FrontSide,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });

    // Invisible hit cylinder: material.visible = false skips GPU draw while Raycaster still hits it!
    this.hitGeom = new THREE.CylinderGeometry(1, 1, 1, 8);
    this.hitGeom.translate(0, 0.5, 0);
    this.hitMat = new THREE.MeshBasicMaterial({ visible: false });

    // Unit pot: tapered cylinder height 1, top radius 0.5, bottom radius 0.36
    this.potGeom = new THREE.CylinderGeometry(0.48, 0.35, 1, 10);
    this.potGeom.translate(0, 0.5, 0);
    this.potRimGeom = new THREE.CylinderGeometry(0.52, 0.49, 0.14, 10);
    this.potRimGeom.translate(0, 0.96, 0);

    this.soilGeom = new THREE.CircleGeometry(0.45, 10);
    this.soilGeom.rotateX(-Math.PI / 2);

    // Stylized low-poly foliage primitives (detail = 0 keeps triangle counts tiny)
    this.leafBladeGeom = new THREE.DodecahedronGeometry(0.5, 0);
    this.stemGeom = new THREE.CylinderGeometry(0.05, 0.07, 1, 6);
    this.stemGeom.translate(0, 0.5, 0);
    this.succulentPetalGeom = new THREE.ConeGeometry(0.24, 0.65, 5);
    this.succulentPetalGeom.translate(0, 0.325, 0);

    this.potMaterials = POT_COLORS.map(
      (hex) => new THREE.MeshLambertMaterial({ color: hex }),
    );
    this.soilMat = new THREE.MeshLambertMaterial({ color: 0x4b3828 });
    this.stemMat = new THREE.MeshLambertMaterial({ color: 0x5d4c37 });
    this.foliageHealthyMats = FOLIAGE_HEALTHY_COLORS.map(
      (hex) => new THREE.MeshLambertMaterial({ color: hex }),
    );
    this.foliageOverdueMat = new THREE.MeshLambertMaterial({
      color: FOLIAGE_OVERDUE_COLOR,
    });
    this.dimmedPotMat = new THREE.MeshLambertMaterial({
      color: 0x9aa2a8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.dimmedSoilMat = new THREE.MeshLambertMaterial({
      color: 0x6f7378,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.dimmedStemMat = new THREE.MeshLambertMaterial({
      color: 0x7e858a,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    this.dimmedFoliageMat = new THREE.MeshLambertMaterial({
      color: 0x8b9690,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
  }

  dispose(): void {
    this.shadowTexture?.dispose();
    this.shadowGeom.dispose();
    this.shadowMatLight.dispose();
    this.shadowMatDark.dispose();
    this.guideGeom.dispose();
    this.guideMatLight.dispose();
    this.guideMatDark.dispose();
    this.ringGeom.dispose();
    for (const mat of Object.values(this.ringMaterials)) {
      mat.dispose();
    }
    this.pulseRingGeom.dispose();
    this.pulseRingMaterials.overdue.dispose();
    this.pulseRingMaterials.due_soon.dispose();
    this.dimmedRingMat.dispose();
    this.hitGeom.dispose();
    this.hitMat.dispose();
    this.potGeom.dispose();
    this.potRimGeom.dispose();
    this.soilGeom.dispose();
    this.leafBladeGeom.dispose();
    this.stemGeom.dispose();
    this.succulentPetalGeom.dispose();
    for (const mat of this.potMaterials) {
      mat.dispose();
    }
    this.soilMat.dispose();
    this.stemMat.dispose();
    for (const mat of this.foliageHealthyMats) {
      mat.dispose();
    }
    this.foliageOverdueMat.dispose();
    this.dimmedPotMat.dispose();
    this.dimmedSoilMat.dispose();
    this.dimmedStemMat.dispose();
    this.dimmedFoliageMat.dispose();
  }
}

/**
 * Build foliage in local coordinates relative to the pot rim (y = 0) and
 * return the natural foliage height above the rim.
 */
function addFoliage(
  container: THREE.Group,
  archetype: PlantArchetype,
  diameter: number,
  potHeight: number,
  foliageMat: THREE.MeshLambertMaterial,
  cache: PlantResourceCache,
  isOverdue: boolean,
): number {
  const droop = isOverdue ? 0.14 : 0;

  if (archetype === "tall") {
    const trunkHeight = Math.max(0.32, diameter * 1.15);
    const stem = new THREE.Mesh(cache.stemGeom, cache.stemMat);
    stem.position.y = -0.02;
    stem.scale.set(diameter * 0.55, trunkHeight + 0.02, diameter * 0.55);
    container.add(stem);

    const tiers = [
      { y: trunkHeight * 0.58, r: diameter * 0.42, sy: diameter * 0.32 },
      { y: trunkHeight * 0.85, r: diameter * 0.36, sy: diameter * 0.3 },
      { y: trunkHeight * 1.05, r: diameter * 0.25, sy: diameter * 0.24 },
    ];
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i]!;
      const cluster = new THREE.Mesh(cache.leafBladeGeom, foliageMat);
      cluster.position.set(
        (i % 2 === 0 ? 1 : -1) * diameter * 0.05,
        t.y,
        (i === 1 ? 1 : -0.5) * diameter * 0.04,
      );
      cluster.scale.set(t.r * 2, t.sy * 2, t.r * 1.9);
      cluster.rotation.z = droop;
      container.add(cluster);
    }
    return trunkHeight * 1.15 + diameter * 0.2;
  }

  if (archetype === "succulent") {
    const petalCount = 7;
    const baseY = -0.015;
    for (let i = 0; i < petalCount; i++) {
      const angle = (i / petalCount) * Math.PI * 2;
      const petal = new THREE.Mesh(cache.succulentPetalGeom, foliageMat);
      petal.position.set(
        Math.cos(angle) * diameter * 0.12,
        baseY,
        Math.sin(angle) * diameter * 0.12,
      );
      petal.rotation.y = -angle;
      petal.rotation.z = -(0.52 + droop);
      petal.scale.setScalar(diameter * 0.65);
      container.add(petal);
    }
    const center = new THREE.Mesh(cache.succulentPetalGeom, foliageMat);
    center.position.y = baseY;
    center.scale.setScalar(diameter * 0.55);
    container.add(center);
    return diameter * 0.45;
  }

  if (archetype === "trailing") {
    const crown = new THREE.Mesh(cache.leafBladeGeom, foliageMat);
    crown.position.y = diameter * 0.14;
    crown.scale.set(diameter * 0.92, diameter * 0.46, diameter * 0.92);
    container.add(crown);

    const sprigCount = 5;
    for (let i = 0; i < sprigCount; i++) {
      const angle = (i / sprigCount) * Math.PI * 2 + 0.3;
      const sprig = new THREE.Mesh(cache.leafBladeGeom, foliageMat);
      sprig.position.set(
        Math.cos(angle) * diameter * 0.36,
        -potHeight * 0.22,
        Math.sin(angle) * diameter * 0.36,
      );
      sprig.scale.set(diameter * 0.34, diameter * 0.52, diameter * 0.28);
      sprig.rotation.y = -angle;
      sprig.rotation.z = 0.28 + droop;
      container.add(sprig);
    }
    return diameter * 0.42;
  }

  // Default: "leafy" (Monstera / basil / bushy houseplant)
  const leafCount = 6;
  const baseY = diameter * 0.12;
  for (let i = 0; i < leafCount; i++) {
    const angle = (i / leafCount) * Math.PI * 2;
    const leaf = new THREE.Mesh(cache.leafBladeGeom, foliageMat);
    const radius = diameter * 0.22;
    leaf.position.set(
      Math.cos(angle) * radius,
      baseY + (i % 2) * diameter * 0.12,
      Math.sin(angle) * radius,
    );
    leaf.scale.set(diameter * 0.56, diameter * 0.24, diameter * 0.42);
    leaf.rotation.y = -angle;
    leaf.rotation.z = -(0.35 + droop);
    container.add(leaf);
  }
  const crown = new THREE.Mesh(cache.leafBladeGeom, foliageMat);
  crown.position.y = baseY + diameter * 0.22;
  crown.scale.set(diameter * 0.48, diameter * 0.34, diameter * 0.48);
  container.add(crown);
  return diameter * 0.56;
}

/**
 * Build procedural low-poly Three.js meshes for all flowers on the active floor.
 */
export function buildPlantsMeshes(
  flowers: Flower[],
  statuses: Record<string, ComputedFlowerStatus>,
  initialTheme: ThemeMode,
  placeables: readonly PlaceableItem[] = [],
): PlantsSceneHandles {
  const root = new THREE.Group();
  root.name = "flowers_root";

  const cache = new PlantResourceCache();
  const handles = new Map<string, PlantRenderHandle>();
  const hitMeshes: THREE.Mesh[] = [];
  const shadowMeshes: THREE.Mesh[] = [];
  const guideMeshes: THREE.Mesh[] = [];
  const pulseRingEntries: Array<{
    flowerId: string;
    mesh: THREE.Mesh;
    baseScale: number;
    state: "overdue" | "due_soon";
  }> = [];
  const plantVisualEntries: Array<{
    flowerId: string;
    isDue: boolean;
    meshes: Array<{
      mesh: THREE.Mesh;
      originalMat: THREE.Material;
      dimmedMat: THREE.Material;
    }>;
    shadowMesh: THREE.Mesh;
    guideMesh: THREE.Mesh | null;
  }> = [];
  let wateringRunActive = false;
  let wateringRunWateredIds: ReadonlySet<string> = new Set();

  function applyWateringRunVisuals(): void {
    for (const plant of plantVisualEntries) {
      const shouldDim =
        wateringRunActive &&
        (!plant.isDue || wateringRunWateredIds.has(plant.flowerId));
      for (const entry of plant.meshes) {
        entry.mesh.material = shouldDim ? entry.dimmedMat : entry.originalMat;
      }
      plant.shadowMesh.visible = !shouldDim;
      if (plant.guideMesh) {
        plant.guideMesh.visible = !shouldDim;
      }
    }
    for (const entry of pulseRingEntries) {
      const showPulse =
        wateringRunActive && !wateringRunWateredIds.has(entry.flowerId);
      entry.mesh.visible = showPulse;
      if (!showPulse) {
        entry.mesh.scale.set(entry.baseScale, 1, entry.baseScale);
      }
    }
  }

  for (const flower of flowers) {
    const status = statuses[flower.id];
    const statusState: FlowerStatusState = status?.state ?? "unknown";
    const isOverdue = statusState === "overdue";
    const isDue =
      !status?.is_snoozed &&
      !status?.snoozed_until &&
      (statusState === "overdue" || statusState === "due_soon");
    const diameter = Math.max(0.16, Math.min(2.0, flower.diameter_m));
    const elevationZ = Math.max(0, flower.z ?? 0);
    const hash = hashString(flower.id);
    const archetype = selectArchetype(flower);

    const plantRoot = new THREE.Group();
    plantRoot.name = `flower_${flower.id}`;
    plantRoot.position.set(flower.x, 0, flower.y);

    // 1. Contact shadow (on furniture surface when supported, else on floor y = 0.004)
    const restingOn = isFlowerRestingOnFurniture(
      flower.x,
      flower.y,
      elevationZ,
      placeables,
    );
    const shadowScale = restingOn
      ? diameter * 1.16
      : diameter * (1.28 + Math.min(0.45, elevationZ * 0.18));
    const shadowMesh = new THREE.Mesh(
      cache.shadowGeom,
      initialTheme === "dark" ? cache.shadowMatDark : cache.shadowMatLight,
    );
    shadowMesh.position.y = restingOn ? elevationZ + 0.004 : 0.004;
    shadowMesh.scale.set(shadowScale, 1, shadowScale);
    plantRoot.add(shadowMesh);
    shadowMeshes.push(shadowMesh);

    // 2. Subtle vertical elevation guide line only for free-floating/hanging flowers
    let guideMesh: THREE.Mesh | null = null;
    if (elevationZ > 0.01 && !restingOn) {
      const guide = new THREE.Mesh(
        cache.guideGeom,
        initialTheme === "dark" ? cache.guideMatDark : cache.guideMatLight,
      );
      guide.position.y = 0.005;
      guide.scale.set(1, elevationZ, 1);
      plantRoot.add(guide);
      guideMeshes.push(guide);
      guideMesh = guide;
    }

    // 3. Elevated pot + status ring + foliage group at y = elevationZ
    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = elevationZ;
    bodyGroup.rotation.y = ((hash % 360) * Math.PI) / 180;
    plantRoot.add(bodyGroup);

    // Status ring directly under the pot
    const ringMesh = new THREE.Mesh(
      cache.ringGeom,
      cache.ringMaterials[statusState],
    );
    ringMesh.position.y = 0.008;
    const ringScale = diameter * 1.15;
    ringMesh.scale.set(ringScale, 1, ringScale);
    bodyGroup.add(ringMesh);

    if (isDue) {
      const pulseState = statusState === "overdue" ? "overdue" : "due_soon";
      const pulseMesh = new THREE.Mesh(
        cache.pulseRingGeom,
        cache.pulseRingMaterials[pulseState],
      );
      pulseMesh.position.y = 0.009;
      pulseMesh.scale.set(ringScale, 1, ringScale);
      pulseMesh.visible = false;
      bodyGroup.add(pulseMesh);
      pulseRingEntries.push({
        flowerId: flower.id,
        mesh: pulseMesh,
        baseScale: ringScale,
        state: pulseState,
      });
    }

    // Pot + rim + soil anchored at y = 0 (sized from diameter, capped at 55% of
    // targetHeight on very short plants — never stretched vertically on tall plants).
    const hasExplicitHeight =
      typeof flower.height_m === "number" && Number.isFinite(flower.height_m);
    const targetHeight = hasExplicitHeight
      ? clampPlantHeight(flower.height_m!)
      : getDefaultPlantHeightM(flower);

    const potDiameter = diameter * 0.62;
    const potHeight = computePlantPotHeightM(diameter, targetHeight);
    const potMat = cache.potMaterials[hash % cache.potMaterials.length]!;

    const potMesh = new THREE.Mesh(cache.potGeom, potMat);
    potMesh.name = "pot";
    potMesh.scale.set(potDiameter, potHeight, potDiameter);
    bodyGroup.add(potMesh);

    const rimMesh = new THREE.Mesh(cache.potRimGeom, potMat);
    rimMesh.scale.set(potDiameter, potHeight, potDiameter);
    bodyGroup.add(rimMesh);

    const soilMesh = new THREE.Mesh(cache.soilGeom, cache.soilMat);
    soilMesh.position.y = potHeight * 0.96;
    soilMesh.scale.set(potDiameter, 1, potDiameter);
    bodyGroup.add(soilMesh);

    // Foliage group mounted at pot rim (y = potHeight) absorbs any extra/reduced height
    const foliageGroup = new THREE.Group();
    foliageGroup.name = "foliage";
    foliageGroup.position.y = potHeight;
    bodyGroup.add(foliageGroup);

    const foliageMat = isOverdue
      ? cache.foliageOverdueMat
      : cache.foliageHealthyMats[hash % cache.foliageHealthyMats.length]!;
    const naturalFoliageHeight = addFoliage(
      foliageGroup,
      archetype,
      diameter,
      potHeight,
      foliageMat,
      cache,
      isOverdue,
    );

    const desiredFoliageHeight = hasExplicitHeight
      ? Math.max(0.02, targetHeight - potHeight)
      : naturalFoliageHeight;
    const foliageScaleY =
      naturalFoliageHeight > 0.001
        ? desiredFoliageHeight / naturalFoliageHeight
        : 1;
    foliageGroup.scale.set(1, foliageScaleY, 1);
    const canopyTopLocalY = potHeight + desiredFoliageHeight;

    // Track plant materials so Watering Run mode can dim non-due or session-watered plants
    const meshes: Array<{
      mesh: THREE.Mesh;
      originalMat: THREE.Material;
      dimmedMat: THREE.Material;
    }> = [
      {
        mesh: ringMesh,
        originalMat: cache.ringMaterials[statusState],
        dimmedMat: cache.dimmedRingMat,
      },
      { mesh: potMesh, originalMat: potMat, dimmedMat: cache.dimmedPotMat },
      { mesh: rimMesh, originalMat: potMat, dimmedMat: cache.dimmedPotMat },
      {
        mesh: soilMesh,
        originalMat: cache.soilMat,
        dimmedMat: cache.dimmedSoilMat,
      },
    ];
    foliageGroup.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const m = obj as THREE.Mesh;
      const isStem = m.material === cache.stemMat;
      meshes.push({
        mesh: m,
        originalMat: m.material as THREE.Material,
        dimmedMat: isStem ? cache.dimmedStemMat : cache.dimmedFoliageMat,
      });
    });
    plantVisualEntries.push({
      flowerId: flower.id,
      isDue,
      meshes,
      shadowMesh,
      guideMesh,
    });

    // 4. Touch-friendly invisible hit cylinder (min radius 0.35 m)
    const hitRadius = Math.max(diameter * 0.55, MIN_HIT_RADIUS_M);
    const hitHeight = Math.max(0.45, canopyTopLocalY + 0.08);
    const hitMesh = new THREE.Mesh(cache.hitGeom, cache.hitMat);
    hitMesh.position.y = elevationZ;
    hitMesh.scale.set(hitRadius, hitHeight, hitRadius);
    hitMesh.userData.flowerId = flower.id;
    plantRoot.add(hitMesh);
    hitMeshes.push(hitMesh);

    root.add(plantRoot);

    handles.set(flower.id, {
      flowerId: flower.id,
      root: plantRoot,
      hitMesh,
      worldX: flower.x,
      worldZ: flower.y,
      badgeWorldY: elevationZ + canopyTopLocalY + 0.14,
      isDue,
    });
  }

  const excludedFromShadows = new Set<THREE.Object3D>([
    ...shadowMeshes,
    ...guideMeshes,
    ...hitMeshes,
    ...pulseRingEntries.map((entry) => entry.mesh),
  ]);

  return {
    root,
    handles,
    hitMeshes,
    setShadowsEnabled(enabled: boolean) {
      root.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        if (excludedFromShadows.has(obj)) return;
        obj.castShadow = enabled;
        obj.receiveShadow = enabled;
      });
    },
    applyTheme(theme: ThemeMode) {
      const shadowMat =
        theme === "dark" ? cache.shadowMatDark : cache.shadowMatLight;
      const guideMat =
        theme === "dark" ? cache.guideMatDark : cache.guideMatLight;
      for (const m of shadowMeshes) m.material = shadowMat;
      for (const m of guideMeshes) m.material = guideMat;
    },
    setWateringRunMode(enabled: boolean) {
      wateringRunActive = enabled;
      applyWateringRunVisuals();
    },
    setWateringRunWateredIds(ids: ReadonlySet<string>) {
      wateringRunWateredIds = ids;
      applyWateringRunVisuals();
    },
    updatePulse(timeSec: number, reducedMotion: boolean): boolean {
      const activePulses = pulseRingEntries.filter(
        (entry) => !wateringRunWateredIds.has(entry.flowerId),
      );
      if (!wateringRunActive || activePulses.length === 0) {
        return false;
      }
      if (reducedMotion) {
        cache.pulseRingMaterials.overdue.opacity = 0.55;
        cache.pulseRingMaterials.due_soon.opacity = 0.5;
        for (const entry of activePulses) {
          const s = entry.baseScale * 1.04;
          entry.mesh.scale.set(s, 1, s);
        }
        return false;
      }
      const phase = 0.5 + 0.5 * Math.sin(timeSec * 3.2);
      const scaleFactor = 1.0 + 0.14 * phase;
      cache.pulseRingMaterials.overdue.opacity = 0.68 - 0.44 * phase;
      cache.pulseRingMaterials.due_soon.opacity = 0.6 - 0.38 * phase;
      for (const entry of activePulses) {
        const s = entry.baseScale * scaleFactor;
        entry.mesh.scale.set(s, 1, s);
      }
      return true;
    },
    dispose() {
      cache.dispose();
      root.clear();
    },
  };
}
