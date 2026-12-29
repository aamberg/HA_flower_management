/**
 * Procedural 3D foliage builders for all 7 plant morphology archetypes,
 * supporting both `"low"` (mobile-first) and `"high"` (desktop) fidelity tiers.
 */

import * as THREE from "three";
import type { PlantArchetype } from "../../../api/types";
import type { PlantResourceCache } from "./plantResources";
import { getNaturalFoliageHeightM } from "./plantSizing";

export interface PlantFoliageContext {
  diameter: number;
  potHeight: number;
  elevationZ: number;
  foliageMat: THREE.MeshLambertMaterial;
  foliageAccentMat: THREE.MeshLambertMaterial;
  bloomMat: THREE.MeshLambertMaterial;
  isOverdue: boolean;
}

const MIN_TRAILING_FLOOR_CLEARANCE_M = 0.015;

function pickToneMat(
  ctx: PlantFoliageContext,
  isHigh: boolean,
  index: number,
): THREE.MeshLambertMaterial {
  if (!isHigh || ctx.isOverdue) {
    return ctx.foliageMat;
  }
  return index % 2 === 1 ? ctx.foliageAccentMat : ctx.foliageMat;
}

/** 1. Broadleaf / Monstera: arching petioles + broad angled leaf blades. */
function addBroadleafFoliage(
  container: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.16 : 0;
  const { diameter } = ctx;
  const outerCount = isHigh ? 8 : 5;
  const stemHeight = diameter * 0.34;

  for (let i = 0; i < outerCount; i++) {
    const angle = (i / outerCount) * Math.PI * 2 + (i % 2) * 0.14;
    const tilt = 0.32 + (i % 2) * 0.14 + droop;
    const petioleLen = stemHeight * (0.85 + (i % 3) * 0.16);

    const stem = new THREE.Mesh(cache.stemGeom, cache.stemMat);
    stem.position.y = -0.01;
    stem.rotation.y = -angle;
    stem.rotation.z = -tilt;
    stem.scale.set(diameter * 0.16, petioleLen, diameter * 0.16);
    container.add(stem);

    const tipDist = Math.sin(tilt) * petioleLen;
    const tipY = Math.cos(tilt) * petioleLen;
    const leaf = new THREE.Mesh(cache.archedLeafGeom, pickToneMat(ctx, isHigh, i));
    leaf.position.set(Math.cos(angle) * tipDist, tipY, Math.sin(angle) * tipDist);
    leaf.rotation.y = -angle;
    leaf.rotation.z = -(0.22 + droop);
    const bladeScale = diameter * (isHigh ? 0.48 : 0.44);
    leaf.scale.set(bladeScale, bladeScale * 0.9, bladeScale * 1.12);
    container.add(leaf);
  }

  // Upper central leaf/crown
  const innerCount = isHigh ? 3 : 1;
  for (let i = 0; i < innerCount; i++) {
    const angle = (i / innerCount) * Math.PI * 2 + 0.5;
    const leaf = new THREE.Mesh(cache.archedLeafGeom, pickToneMat(ctx, isHigh, i + 1));
    leaf.position.set(0, diameter * (0.38 + i * 0.04), 0);
    leaf.rotation.y = -angle;
    leaf.rotation.z = 0.25 - droop;
    const s = diameter * 0.36;
    leaf.scale.set(s, s, s * 1.05);
    container.add(leaf);
  }

  return getNaturalFoliageHeightM("broadleaf", diameter);
}

/**
 * 2. Trailing / Hanging Vine: bushy crown in `foliageGroup` + cascading vine
 * strands in `trailingGroup` (un-stretched by explicit `height_m`, strictly
 * clamped above floor y = 0.015 m).
 */
function addTrailingFoliage(
  foliageGroup: THREE.Group,
  trailingGroup: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.14 : 0;
  const { diameter, potHeight, elevationZ } = ctx;

  // Lush crown atop pot
  const crown = new THREE.Mesh(cache.canopyClusterGeom, ctx.foliageMat);
  crown.position.y = diameter * 0.13;
  crown.scale.set(diameter * 0.86, diameter * 0.42, diameter * 0.86);
  foliageGroup.add(crown);

  if (isHigh) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const tuft = new THREE.Mesh(cache.vineLeafGeom, pickToneMat(ctx, true, i));
      tuft.position.set(
        Math.cos(a) * diameter * 0.22,
        diameter * 0.18,
        Math.sin(a) * diameter * 0.22,
      );
      tuft.scale.set(diameter * 0.34, diameter * 0.22, diameter * 0.34);
      foliageGroup.add(tuft);
    }
  }

  // Max downward drape below pot rim (world Y of rim is elevationZ + potHeight)
  const leafHalfHeight = diameter * (isHigh ? 0.14 : 0.18);
  const minLocalY = MIN_TRAILING_FLOOR_CLEARANCE_M + leafHalfHeight - (elevationZ + potHeight);
  const maxDropM = Math.max(0, -minLocalY);
  const desiredDropM =
    elevationZ > 0.05 ? potHeight + Math.min(0.45, elevationZ * 0.55) : potHeight * 0.72;
  const effectiveDropM = Math.min(maxDropM, desiredDropM);

  const strandCount = isHigh ? 7 : 4;
  const leavesPerStrand = isHigh ? 5 : 2;
  const rimRadius = diameter * 0.34;

  for (let s = 0; s < strandCount; s++) {
    const angle = (s / strandCount) * Math.PI * 2 + 0.25;
    const strandFactor = 0.65 + ((s * 19 + 7) % 35) / 100;
    const strandDrop = Math.min(effectiveDropM, effectiveDropM * strandFactor);

    for (let k = 0; k < leavesPerStrand; k++) {
      const t = (k + 1) / leavesPerStrand;
      const radialOut = rimRadius + diameter * (0.04 + t * 0.06);
      const y = Math.max(minLocalY, -t * strandDrop);
      const sway = (k % 2 === 0 ? 1 : -1) * diameter * 0.035;
      const leaf = new THREE.Mesh(cache.vineLeafGeom, pickToneMat(ctx, isHigh, s + k));
      leaf.name = "trailing_vine_leaf";
      leaf.position.set(
        Math.cos(angle) * radialOut - Math.sin(angle) * sway,
        y,
        Math.sin(angle) * radialOut + Math.cos(angle) * sway,
      );
      const leafScale = diameter * (isHigh ? 0.22 - t * 0.04 : 0.28 - t * 0.04);
      leaf.scale.set(leafScale, leafScale * 1.15, leafScale * 0.78);
      leaf.rotation.y = -angle;
      leaf.rotation.z = 0.25 + droop;
      trailingGroup.add(leaf);
    }
  }

  return getNaturalFoliageHeightM("trailing", diameter);
}

/** 3. Tall Tree / Ficus: sturdy trunk (+ fork branches in high) + tiered canopy. */
function addTreeFoliage(
  container: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.12 : 0;
  const { diameter } = ctx;
  const trunkHeight = Math.max(0.36, diameter * 1.2);

  const trunk = new THREE.Mesh(cache.stemGeom, cache.stemMat);
  trunk.position.y = -0.02;
  trunk.scale.set(diameter * 0.56, trunkHeight + 0.02, diameter * 0.56);
  container.add(trunk);

  if (isHigh) {
    for (let b = 0; b < 3; b++) {
      const angle = (b / 3) * Math.PI * 2 + 0.4;
      const branch = new THREE.Mesh(cache.stemGeom, cache.stemMat);
      branch.position.y = trunkHeight * 0.58;
      branch.rotation.y = -angle;
      branch.rotation.z = -0.45;
      branch.scale.set(diameter * 0.26, trunkHeight * 0.34, diameter * 0.26);
      container.add(branch);
    }
  }

  const tiers = isHigh
    ? [
        { x: 0.08, y: 0.62, z: 0.04, r: 0.38, sy: 0.28 },
        { x: -0.09, y: 0.74, z: -0.06, r: 0.36, sy: 0.28 },
        { x: 0.04, y: 0.88, z: -0.08, r: 0.34, sy: 0.26 },
        { x: -0.05, y: 0.96, z: 0.07, r: 0.31, sy: 0.25 },
        { x: 0.0, y: 1.08, z: 0.0, r: 0.26, sy: 0.24 },
      ]
    : [
        { x: 0.05, y: 0.6, z: -0.03, r: 0.42, sy: 0.3 },
        { x: -0.05, y: 0.86, z: 0.04, r: 0.36, sy: 0.28 },
        { x: 0.02, y: 1.06, z: -0.02, r: 0.26, sy: 0.23 },
      ];

  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i]!;
    const cluster = new THREE.Mesh(cache.canopyClusterGeom, pickToneMat(ctx, isHigh, i));
    cluster.position.set(t.x * diameter, trunkHeight * t.y, t.z * diameter);
    cluster.scale.set(diameter * t.r * 2, diameter * t.sy * 2, diameter * t.r * 1.9);
    cluster.rotation.z = droop;
    container.add(cluster);
  }

  return getNaturalFoliageHeightM("tree", diameter);
}

/** 4. Palm / Fern: radiating arching fronds from a central rosette. */
function addPalmFernFoliage(
  container: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.18 : 0;
  const { diameter } = ctx;
  const frondLen = Math.max(0.28, diameter * 0.95);

  const outerFronds = isHigh ? 8 : 5;
  for (let i = 0; i < outerFronds; i++) {
    const angle = (i / outerFronds) * Math.PI * 2;
    const frond = new THREE.Mesh(cache.archedFrondGeom, pickToneMat(ctx, isHigh, i));
    frond.position.y = 0.01;
    frond.rotation.y = -angle;
    frond.rotation.z = 0.38 - droop;
    frond.scale.set(frondLen, frondLen * 0.92, frondLen * 0.95);
    container.add(frond);
  }

  const innerFronds = isHigh ? 5 : 2;
  for (let i = 0; i < innerFronds; i++) {
    const angle = (i / innerFronds) * Math.PI * 2 + 0.35;
    const frond = new THREE.Mesh(cache.archedFrondGeom, pickToneMat(ctx, isHigh, i + 1));
    frond.position.y = 0.03;
    frond.rotation.y = -angle;
    frond.rotation.z = 0.72 - droop;
    const s = frondLen * 0.78;
    frond.scale.set(s, s, s * 0.85);
    container.add(frond);
  }

  return getNaturalFoliageHeightM("palm_fern", diameter);
}

/** 5. Cactus / Succulent: compact geometric rosette (two-tier in high). */
function addSucculentFoliage(
  container: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.12 : 0;
  const { diameter } = ctx;
  const baseY = -0.015;
  const outerCount = isHigh ? 8 : 6;

  for (let i = 0; i < outerCount; i++) {
    const angle = (i / outerCount) * Math.PI * 2;
    const petal = new THREE.Mesh(cache.succulentPetalGeom, pickToneMat(ctx, isHigh, i));
    petal.position.set(Math.cos(angle) * diameter * 0.14, baseY, Math.sin(angle) * diameter * 0.14);
    petal.rotation.y = -angle;
    petal.rotation.z = -(0.56 + droop);
    petal.scale.setScalar(diameter * 0.62);
    container.add(petal);
  }

  if (isHigh) {
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2 + 0.31;
      const inner = new THREE.Mesh(cache.succulentPetalGeom, pickToneMat(ctx, true, i + 1));
      inner.position.set(
        Math.cos(angle) * diameter * 0.07,
        baseY + diameter * 0.04,
        Math.sin(angle) * diameter * 0.07,
      );
      inner.rotation.y = -angle;
      inner.rotation.z = -(0.28 + droop * 0.6);
      inner.scale.setScalar(diameter * 0.5);
      container.add(inner);
    }
  }

  const center = new THREE.Mesh(cache.succulentPetalGeom, ctx.foliageMat);
  center.position.y = baseY + diameter * 0.02;
  center.scale.setScalar(diameter * 0.46);
  container.add(center);

  return getNaturalFoliageHeightM("succulent", diameter);
}

/** 6. Orchid / Flowering: basal strap leaves + arching flower spike with blooms. */
function addOrchidFoliage(
  container: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.14 : 0;
  const { diameter } = ctx;
  const spikeHeight = Math.max(0.24, diameter * 0.85);

  // Basal strap leaves
  const leafCount = isHigh ? 5 : 3;
  for (let i = 0; i < leafCount; i++) {
    const angle = (i / leafCount) * Math.PI * 2 + 0.2;
    const leaf = new THREE.Mesh(cache.archedFrondGeom, pickToneMat(ctx, isHigh, i));
    leaf.position.y = 0.01;
    leaf.rotation.y = -angle;
    leaf.rotation.z = 0.18 - droop;
    const s = diameter * 0.56;
    leaf.scale.set(s, s * 0.65, s * 1.15);
    container.add(leaf);
  }

  // 1 (low) or 2 (high) slender arching spikes with bloom clusters
  const spikeCount = isHigh ? 2 : 1;
  for (let sp = 0; sp < spikeCount; sp++) {
    const spikeAngle = sp * Math.PI * 0.85 + 0.35;
    const tilt = 0.18 + sp * 0.08 + droop;
    const h = spikeHeight * (sp === 0 ? 0.92 : 0.78);

    const stem = new THREE.Mesh(cache.stemGeom, cache.stemMat);
    stem.position.y = 0;
    stem.rotation.y = -spikeAngle;
    stem.rotation.z = -tilt;
    stem.scale.set(diameter * 0.14, h, diameter * 0.14);
    container.add(stem);

    const bloomsOnSpike = isHigh ? 3 : 2;
    for (let b = 0; b < bloomsOnSpike; b++) {
      const frac = 0.68 + (b / Math.max(1, bloomsOnSpike - 1)) * 0.28;
      const dist = Math.sin(tilt) * h * frac;
      const by = Math.cos(tilt) * h * frac;
      const bx = Math.cos(spikeAngle) * dist;
      const bz = Math.sin(spikeAngle) * dist;

      const bloomGroup = new THREE.Group();
      bloomGroup.name = "orchid_bloom";
      bloomGroup.position.set(bx, by, bz);
      bloomGroup.rotation.y = -spikeAngle;

      const petalCount = isHigh ? 5 : 3;
      const petalSize = diameter * (isHigh ? 0.11 : 0.13);
      for (let p = 0; p < petalCount; p++) {
        const pa = (p / petalCount) * Math.PI * 2;
        const petal = new THREE.Mesh(cache.bloomPetalGeom, ctx.bloomMat);
        petal.position.set(0.01, Math.sin(pa) * petalSize * 0.6, Math.cos(pa) * petalSize * 0.6);
        petal.scale.set(petalSize * 0.45, petalSize, petalSize * 0.95);
        bloomGroup.add(petal);
      }

      if (isHigh) {
        const center = new THREE.Mesh(cache.bloomPetalGeom, cache.bloomCenterMat);
        center.position.set(0.018, 0, 0);
        center.scale.setScalar(petalSize * 0.55);
        bloomGroup.add(center);
      }

      container.add(bloomGroup);
    }
  }

  return getNaturalFoliageHeightM("orchid", diameter);
}

/** 7. Bushy Herb: dense multi-stem rounded leafy mound. */
function addBushyHerbFoliage(
  container: THREE.Group,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  const isHigh = cache.detail === "high";
  const droop = ctx.isOverdue ? 0.12 : 0;
  const { diameter } = ctx;
  const ringCount = isHigh ? 9 : 6;

  for (let i = 0; i < ringCount; i++) {
    const angle = (i / ringCount) * Math.PI * 2;
    const radius = diameter * 0.24;
    const puff = new THREE.Mesh(cache.canopyClusterGeom, pickToneMat(ctx, isHigh, i));
    puff.position.set(
      Math.cos(angle) * radius,
      diameter * (0.14 + (i % 2) * 0.08),
      Math.sin(angle) * radius,
    );
    const s = diameter * (isHigh ? 0.34 : 0.38);
    puff.scale.set(s, s * 0.95, s);
    puff.rotation.z = droop;
    container.add(puff);
  }

  const upperCount = isHigh ? 4 : 1;
  for (let i = 0; i < upperCount; i++) {
    const angle = (i / upperCount) * Math.PI * 2 + 0.4;
    const r = upperCount === 1 ? 0 : diameter * 0.11;
    const top = new THREE.Mesh(cache.canopyClusterGeom, pickToneMat(ctx, isHigh, i + 1));
    top.position.set(Math.cos(angle) * r, diameter * 0.3, Math.sin(angle) * r);
    const s = diameter * (isHigh ? 0.3 : 0.42);
    top.scale.set(s, s * 0.9, s);
    container.add(top);
  }

  return getNaturalFoliageHeightM("bushy_herb", diameter);
}

/**
 * Populate `foliageGroup` (and `trailingGroup` for cascading vines) for the
 * resolved archetype and return its natural foliage height above the pot rim.
 */
export function addPlantFoliage(
  foliageGroup: THREE.Group,
  trailingGroup: THREE.Group,
  archetype: PlantArchetype,
  ctx: PlantFoliageContext,
  cache: PlantResourceCache,
): number {
  switch (archetype) {
    case "broadleaf":
      return addBroadleafFoliage(foliageGroup, ctx, cache);
    case "trailing":
      return addTrailingFoliage(foliageGroup, trailingGroup, ctx, cache);
    case "tree":
      return addTreeFoliage(foliageGroup, ctx, cache);
    case "palm_fern":
      return addPalmFernFoliage(foliageGroup, ctx, cache);
    case "succulent":
      return addSucculentFoliage(foliageGroup, ctx, cache);
    case "orchid":
      return addOrchidFoliage(foliageGroup, ctx, cache);
    case "bushy_herb":
      return addBushyHerbFoliage(foliageGroup, ctx, cache);
  }
}
