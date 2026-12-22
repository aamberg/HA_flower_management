/**
 * 2.5D HD-2D Pixel-Art plant builder for View 3 (Pixel).
 *
 * Renders each flower as an upright cylindrical Y-axis billboard sprite (32x40 px)
 * backed by `PixelSpriteRegistry`, preserving 100% parity with View 2:
 * - Same deterministic archetype & pot color per flower (`selectArchetype`, `hashString`)
 * - Same elevation `z` + floor contact shadow + vertical guide line
 * - Same status ring + padded `>= 0.35 m` invisible touch hit cylinder
 * - `alphaTest: 0.5` so sprites write crisp depth silhouettes for `PixelPass` outlines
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
import {
  PLANT_SPRITE_H,
  PLANT_SPRITE_W,
  PixelSpriteRegistry,
  getPlantSpriteKey,
} from "./PixelAssetFactory";
import {
  MIN_HIT_RADIUS_M,
  POT_COLORS,
  STATUS_RING_COLORS,
  hashString,
  selectArchetype,
  type PlantRenderHandle,
  type PlantsSceneHandles,
} from "./ProceduralPlantBuilder";

export interface PixelPlantsSceneHandles extends PlantsSceneHandles {
  /** Orient all 2.5D plant sprites around Y to face the active camera position. */
  updateBillboards: (cameraPosition: THREE.Vector3) => void;
}

interface BillboardEntry {
  mesh: THREE.Mesh;
  worldX: number;
  worldZ: number;
}

export function buildPixelPlantsMeshes(
  flowers: Flower[],
  statuses: Record<string, ComputedFlowerStatus>,
  initialTheme: ThemeMode,
  placeables: readonly PlaceableItem[] = [],
): PixelPlantsSceneHandles {
  const root = new THREE.Group();
  root.name = "pixel_flowers_root";

  const spriteRegistry = new PixelSpriteRegistry();
  const spriteMaterials = new Map<string, THREE.MeshLambertMaterial>();

  const spriteGeom = new THREE.PlaneGeometry(1, 1);
  spriteGeom.translate(0, 0.5, 0);

  const shadowGeom = new THREE.CircleGeometry(0.5, 10);
  shadowGeom.rotateX(-Math.PI / 2);
  const shadowMatLight = new THREE.MeshBasicMaterial({
    color: 0x1e1814,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const shadowMatDark = new THREE.MeshBasicMaterial({
    color: 0x090b0f,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const guideGeom = new THREE.CylinderGeometry(0.01, 0.01, 1, 6);
  guideGeom.translate(0, 0.5, 0);
  const guideMatLight = new THREE.MeshBasicMaterial({
    color: 0x6f7a85,
    transparent: true,
    opacity: 0.48,
  });
  const guideMatDark = new THREE.MeshBasicMaterial({
    color: 0x9aa6b5,
    transparent: true,
    opacity: 0.52,
  });

  const ringGeom = new THREE.RingGeometry(0.45, 0.56, 12);
  ringGeom.rotateX(-Math.PI / 2);
  const ringMaterials: Record<FlowerStatusState, THREE.MeshBasicMaterial> = {
    ok: new THREE.MeshBasicMaterial({ color: STATUS_RING_COLORS.ok }),
    due_soon: new THREE.MeshBasicMaterial({ color: STATUS_RING_COLORS.due_soon }),
    overdue: new THREE.MeshBasicMaterial({ color: STATUS_RING_COLORS.overdue }),
    unknown: new THREE.MeshBasicMaterial({ color: STATUS_RING_COLORS.unknown }),
  };

  const hitGeom = new THREE.CylinderGeometry(1, 1, 1, 8);
  hitGeom.translate(0, 0.5, 0);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const handles = new Map<string, PlantRenderHandle>();
  const hitMeshes: THREE.Mesh[] = [];
  const shadowMeshes: THREE.Mesh[] = [];
  const guideMeshes: THREE.Mesh[] = [];
  const billboards: BillboardEntry[] = [];

  const spriteAspect = PLANT_SPRITE_H / PLANT_SPRITE_W;

  for (const flower of flowers) {
    const statusState: FlowerStatusState =
      statuses[flower.id]?.state ?? "unknown";
    const isOverdue = statusState === "overdue";
    const diameter = Math.max(0.16, Math.min(2.0, flower.diameter_m));
    const elevationZ = Math.max(0, flower.z ?? 0);
    const hash = hashString(flower.id);
    const archetype = selectArchetype(flower);
    const potIndex = hash % POT_COLORS.length;

    const plantRoot = new THREE.Group();
    plantRoot.name = `pixel_flower_${flower.id}`;
    plantRoot.position.set(flower.x, 0, flower.y);

    // 1. Pixel-style contact shadow (grounded on furniture when supported)
    const restingOn = isFlowerRestingOnFurniture(
      flower.x,
      flower.y,
      elevationZ,
      placeables,
    );
    const shadowScale = restingOn
      ? diameter * 1.08
      : diameter * (1.1 + Math.min(0.4, elevationZ * 0.16));
    const shadowMesh = new THREE.Mesh(
      shadowGeom,
      initialTheme === "dark" ? shadowMatDark : shadowMatLight,
    );
    shadowMesh.position.y = restingOn ? elevationZ + 0.004 : 0.004;
    shadowMesh.scale.set(shadowScale, 1, shadowScale);
    plantRoot.add(shadowMesh);
    shadowMeshes.push(shadowMesh);

    // 2. Vertical elevation guide line only for free-floating/hanging flowers
    if (elevationZ > 0.01 && !restingOn) {
      const guide = new THREE.Mesh(
        guideGeom,
        initialTheme === "dark" ? guideMatDark : guideMatLight,
      );
      guide.position.y = 0.005;
      guide.scale.set(1, elevationZ, 1);
      plantRoot.add(guide);
      guideMeshes.push(guide);
    }

    // 3. Status ring at y = elevationZ + 0.008
    const ringMesh = new THREE.Mesh(ringGeom, ringMaterials[statusState]);
    ringMesh.position.y = elevationZ + 0.008;
    const ringScale = diameter * 1.15;
    ringMesh.scale.set(ringScale, 1, ringScale);
    plantRoot.add(ringMesh);

    // 4. Upright cylindrical 2.5D pixel-art billboard sprite
    const desc = { archetype, potIndex, isOverdue };
    const spriteKey = getPlantSpriteKey(desc);
    let spriteMat = spriteMaterials.get(spriteKey);
    if (!spriteMat) {
      const tex = spriteRegistry.getPlantSprite(desc);
      spriteMat = new THREE.MeshLambertMaterial({
        map: tex ?? undefined,
        color: 0xffffff,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
      });
      spriteMaterials.set(spriteKey, spriteMat);
    }

    const spriteWidth = diameter * 1.38;
    const heightBoost = archetype === "tall" ? 1.28 : 1.0;
    const spriteHeight = spriteWidth * spriteAspect * heightBoost;

    const spriteMesh = new THREE.Mesh(spriteGeom, spriteMat);
    spriteMesh.position.y = elevationZ + 0.01;
    spriteMesh.scale.set(spriteWidth, spriteHeight, 1);
    plantRoot.add(spriteMesh);

    billboards.push({
      mesh: spriteMesh,
      worldX: flower.x,
      worldZ: flower.y,
    });

    // 5. Padded touch-friendly invisible hit cylinder (min radius 0.35 m)
    const hitRadius = Math.max(diameter * 0.55, MIN_HIT_RADIUS_M);
    const hitHeight = Math.max(0.48, spriteHeight + 0.06);
    const hitMesh = new THREE.Mesh(hitGeom, hitMat);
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
      badgeWorldY: elevationZ + spriteHeight + 0.14,
    });
  }

  return {
    root,
    handles,
    hitMeshes,
    updateBillboards(cameraPosition: THREE.Vector3) {
      for (const b of billboards) {
        b.mesh.rotation.y = Math.atan2(
          cameraPosition.x - b.worldX,
          cameraPosition.z - b.worldZ,
        );
      }
    },
    applyTheme(theme: ThemeMode) {
      const sMat = theme === "dark" ? shadowMatDark : shadowMatLight;
      const gMat = theme === "dark" ? guideMatDark : guideMatLight;
      for (const m of shadowMeshes) m.material = sMat;
      for (const m of guideMeshes) m.material = gMat;
    },
    dispose() {
      spriteGeom.dispose();
      shadowGeom.dispose();
      shadowMatLight.dispose();
      shadowMatDark.dispose();
      guideGeom.dispose();
      guideMatLight.dispose();
      guideMatDark.dispose();
      ringGeom.dispose();
      for (const mat of Object.values(ringMaterials)) mat.dispose();
      hitGeom.dispose();
      hitMat.dispose();
      for (const mat of spriteMaterials.values()) mat.dispose();
      spriteMaterials.clear();
      spriteRegistry.dispose();
      root.clear();
    },
  };
}
