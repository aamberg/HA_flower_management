/**
 * Procedural 3D potted plant scene builder.
 *
 * Renders 7 distinct plant morphology archetypes and 4 pot styles with
 * automatic `"low"` / `"high"` fidelity tiering, custom `pot_color` support,
 * status rings, Watering Run dimming, contact shadows, and touch-friendly hit
 * cylinders.
 */

import * as THREE from "three";
import type {
  ComputedFlowerStatus,
  Flower,
  FlowerStatusState,
  PlaceableItem,
  PlantArchetype,
  PotStyle,
  ThemeMode,
} from "../../api/types";
import { isFlowerRestingOnFurniture } from "../../geometry/furnitureSnap";
import { addPlantFoliage } from "./plants/plantArchetypes";
import {
  HIGH_DETAIL_MAX_FLOWERS,
  type PlantDetailTier,
  type PlantDetailTierOptions,
  detectPlantDetailTier,
  getWebGLRendererName,
  isSoftwareWebGLRenderer,
} from "./plants/plantDetailTier";
import { type PlantVisualMeshEntry, addPotMeshes } from "./plants/plantPots";
import { PlantResourceCache } from "./plants/plantResources";
import {
  MAX_PLANT_HEIGHT_M,
  MIN_HIT_RADIUS_M,
  MIN_PLANT_HEIGHT_M,
  POT_COLORS,
  QUARANTINE_RING_COLOR,
  STATUS_RING_COLORS,
  clampPlantHeight,
  computePlantPotHeightM,
  getDefaultPlantHeightM,
  getEffectivePlantHeightM,
  getNaturalFoliageHeightM,
  hashString,
  selectArchetype,
  selectPotStyle,
} from "./plants/plantSizing";

export type { PlantArchetype, PlantDetailTier, PlantDetailTierOptions, PotStyle };
export {
  clampPlantHeight,
  computePlantPotHeightM,
  detectPlantDetailTier,
  getDefaultPlantHeightM,
  getEffectivePlantHeightM,
  getNaturalFoliageHeightM,
  getWebGLRendererName,
  hashString,
  HIGH_DETAIL_MAX_FLOWERS,
  isSoftwareWebGLRenderer,
  MAX_PLANT_HEIGHT_M,
  MIN_HIT_RADIUS_M,
  MIN_PLANT_HEIGHT_M,
  POT_COLORS,
  QUARANTINE_RING_COLOR,
  selectArchetype,
  selectPotStyle,
  STATUS_RING_COLORS,
};

export interface PlantRenderHandle {
  flowerId: string;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  worldX: number;
  worldZ: number;
  badgeWorldY: number;
  isDue: boolean;
  isQuarantined: boolean;
}

export interface PlantsSceneHandles {
  readonly detailTier: PlantDetailTier;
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

function registerFoliageMaterials(
  group: THREE.Group,
  cache: PlantResourceCache,
  bloomMat: THREE.MeshLambertMaterial,
  out: PlantVisualMeshEntry[],
): void {
  group.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material as THREE.Material;
    let dimmedMat: THREE.Material = cache.dimmedFoliageMat;
    if (mat === cache.stemMat) {
      dimmedMat = cache.dimmedStemMat;
    } else if (mat === bloomMat || mat === cache.bloomCenterMat) {
      dimmedMat = cache.dimmedBloomMat;
    }
    out.push({ mesh, originalMat: mat, dimmedMat });
  });
}

/**
 * Build procedural Three.js meshes for all flowers on the active floor.
 */
export function buildPlantsMeshes(
  flowers: Flower[],
  statuses: Record<string, ComputedFlowerStatus>,
  initialTheme: ThemeMode,
  placeables: readonly PlaceableItem[] = [],
  detailTier: PlantDetailTier = "low",
): PlantsSceneHandles {
  const root = new THREE.Group();
  root.name = "flowers_root";

  const cache = new PlantResourceCache(detailTier);
  const handles = new Map<string, PlantRenderHandle>();
  const hitMeshes: THREE.Mesh[] = [];
  const shadowMeshes: THREE.Mesh[] = [];
  const guideMeshes: THREE.Mesh[] = [];
  const quarantineRingMeshes: THREE.Mesh[] = [];
  const pulseRingEntries: Array<{
    flowerId: string;
    mesh: THREE.Mesh;
    baseScale: number;
    state: "overdue" | "due_soon";
  }> = [];
  const plantVisualEntries: Array<{
    flowerId: string;
    isDue: boolean;
    meshes: PlantVisualMeshEntry[];
    shadowMesh: THREE.Mesh;
    guideMesh: THREE.Mesh | null;
  }> = [];
  let wateringRunActive = false;
  let wateringRunWateredIds: ReadonlySet<string> = new Set();

  function applyWateringRunVisuals(): void {
    for (const plant of plantVisualEntries) {
      const shouldDim =
        wateringRunActive && (!plant.isDue || wateringRunWateredIds.has(plant.flowerId));
      for (const entry of plant.meshes) {
        entry.mesh.material = shouldDim ? entry.dimmedMat : entry.originalMat;
      }
      plant.shadowMesh.visible = !shouldDim;
      if (plant.guideMesh) {
        plant.guideMesh.visible = !shouldDim;
      }
    }
    for (const entry of pulseRingEntries) {
      const showPulse = wateringRunActive && !wateringRunWateredIds.has(entry.flowerId);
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
    const isQuarantined = Boolean(status?.is_quarantined);
    const isDue =
      !status?.is_snoozed &&
      !status?.snoozed_until &&
      (statusState === "overdue" || statusState === "due_soon");
    const diameter = Math.max(0.16, Math.min(2.0, flower.diameter_m));
    const elevationZ = Math.max(0, flower.z ?? 0);
    const hash = hashString(flower.id);
    const archetype = selectArchetype(flower);
    const potStyle = selectPotStyle(flower);

    const plantRoot = new THREE.Group();
    plantRoot.name = `flower_${flower.id}`;
    plantRoot.position.set(flower.x, 0, flower.y);

    // 1. Contact shadow (on furniture surface when supported, else on floor y = 0.004)
    const restingOn = isFlowerRestingOnFurniture(flower.x, flower.y, elevationZ, placeables);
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
    const ringMesh = new THREE.Mesh(cache.ringGeom, cache.ringMaterials[statusState]);
    ringMesh.position.y = 0.008;
    const ringScale = diameter * 1.15;
    ringMesh.scale.set(ringScale, 1, ringScale);
    bodyGroup.add(ringMesh);

    let quarantineRingMesh: THREE.Mesh | null = null;
    if (isQuarantined) {
      quarantineRingMesh = new THREE.Mesh(cache.quarantineRingGeom, cache.quarantineRingMat);
      quarantineRingMesh.name = "quarantine_ring";
      quarantineRingMesh.position.y = 0.01;
      quarantineRingMesh.scale.set(ringScale, 1, ringScale);
      bodyGroup.add(quarantineRingMesh);
      quarantineRingMeshes.push(quarantineRingMesh);
    }

    if (isDue) {
      const pulseState = statusState === "overdue" ? "overdue" : "due_soon";
      const pulseMesh = new THREE.Mesh(cache.pulseRingGeom, cache.pulseRingMaterials[pulseState]);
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

    // Pot + rim/legs + soil anchored at y = 0
    const hasExplicitHeight =
      typeof flower.height_m === "number" && Number.isFinite(flower.height_m);
    const targetHeight = hasExplicitHeight
      ? clampPlantHeight(flower.height_m!)
      : getDefaultPlantHeightM(flower);

    const potDiameter = diameter * 0.62;
    const potHeight = computePlantPotHeightM(diameter, targetHeight);
    const potMat = cache.getPotMaterial(flower.pot_color, hash);

    const meshes: PlantVisualMeshEntry[] = [
      {
        mesh: ringMesh,
        originalMat: cache.ringMaterials[statusState],
        dimmedMat: cache.dimmedRingMat,
      },
    ];
    if (quarantineRingMesh) {
      meshes.push({
        mesh: quarantineRingMesh,
        originalMat: cache.quarantineRingMat,
        dimmedMat: cache.dimmedRingMat,
      });
    }
    addPotMeshes(bodyGroup, potStyle, potDiameter, potHeight, potMat, cache, meshes);

    // Foliage group mounted at pot rim (y = potHeight) absorbs explicit height scaling
    const foliageGroup = new THREE.Group();
    foliageGroup.name = "foliage";
    foliageGroup.position.y = potHeight;
    bodyGroup.add(foliageGroup);

    // Separate un-scaled group for cascading trailing vines so explicit height_m
    // never stretches hanging strands into the floor
    const trailingGroup = new THREE.Group();
    trailingGroup.name = "trailing_vines";
    trailingGroup.position.y = potHeight;
    bodyGroup.add(trailingGroup);

    const colorIdx = hash % cache.foliageHealthyMats.length;
    const foliageMat = isOverdue ? cache.foliageOverdueMat : cache.foliageHealthyMats[colorIdx]!;
    const foliageAccentMat = isOverdue
      ? cache.foliageOverdueMat
      : cache.foliageAccentMats[colorIdx]!;
    const bloomMat = cache.bloomMaterials[hash % cache.bloomMaterials.length]!;

    const naturalFoliageHeight = addPlantFoliage(
      foliageGroup,
      trailingGroup,
      archetype,
      {
        diameter,
        potHeight,
        elevationZ,
        foliageMat,
        foliageAccentMat,
        bloomMat,
        isOverdue,
      },
      cache,
    );

    const desiredFoliageHeight = hasExplicitHeight
      ? Math.max(0.02, targetHeight - potHeight)
      : naturalFoliageHeight;
    const foliageScaleY =
      naturalFoliageHeight > 0.001 ? desiredFoliageHeight / naturalFoliageHeight : 1;
    foliageGroup.scale.set(1, foliageScaleY, 1);
    const canopyTopLocalY = potHeight + desiredFoliageHeight;

    registerFoliageMaterials(foliageGroup, cache, bloomMat, meshes);
    registerFoliageMaterials(trailingGroup, cache, bloomMat, meshes);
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
      isQuarantined,
    });
  }

  const excludedFromShadows = new Set<THREE.Object3D>([
    ...shadowMeshes,
    ...guideMeshes,
    ...hitMeshes,
    ...quarantineRingMeshes,
    ...pulseRingEntries.map((entry) => entry.mesh),
  ]);

  return {
    detailTier,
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
      const shadowMat = theme === "dark" ? cache.shadowMatDark : cache.shadowMatLight;
      const guideMat = theme === "dark" ? cache.guideMatDark : cache.guideMatLight;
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
