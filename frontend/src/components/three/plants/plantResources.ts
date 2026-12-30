/**
 * Tier-aware shared GPU geometry & material cache for procedural 3D plants.
 *
 * Only allocates geometries for the active `PlantDetailTier` (`"low"` or `"high"`),
 * and caches custom hex `pot_color` materials so all GPU resources are cleanly
 * disposed when the plants scene is rebuilt or unmounted.
 */

import * as THREE from "three";
import { normalizeHexColor } from "../../../api/status";
import type { FlowerStatusState } from "../../../api/types";
import type { PlantDetailTier } from "./plantDetailTier";
import { POT_COLORS, QUARANTINE_RING_COLOR, STATUS_RING_COLORS } from "./plantSizing";

const FOLIAGE_HEALTHY_COLORS = [0x3d8b53, 0x2f7646, 0x529b58] as const;
const FOLIAGE_ACCENT_COLORS = [0x4fa064, 0x3f8c56, 0x64ad68] as const;
const FOLIAGE_OVERDUE_COLOR = 0x8d8e3f;
const ORCHID_BLOOM_COLORS = [0xf7f1f6, 0xe8a5c4, 0xc79ede] as const;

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

/**
 * Create a fluted/ribbed ceramic planter geometry normalized to height [0, 1]
 * and outer radius ~0.48. Radial flute waves give a tactile ribbed look in a
 * single draw call.
 */
function createRibbedPotGeometry(detail: PlantDetailTier): THREE.BufferGeometry {
  const radialSegs = detail === "high" ? 36 : 16;
  const heightSegs = detail === "high" ? 8 : 4;
  const flutes = detail === "high" ? 12 : 8;
  const fluteAmp = detail === "high" ? 0.045 : 0.035;

  const geom = new THREE.CylinderGeometry(0.47, 0.37, 1, radialSegs, heightSegs, false);
  geom.translate(0, 0.5, 0);

  const pos = geom.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      if (r < 0.001) continue;
      const angle = Math.atan2(z, x);
      // Gentle barrel belly curve + vertical flutes (fading cleanly near base/rim)
      const belly = 1 + 0.09 * Math.sin(Math.min(1, Math.max(0, y)) * Math.PI);
      const fluteFade = Math.sin(Math.min(1, Math.max(0, y)) * Math.PI);
      const flute = 1 + fluteAmp * fluteFade * Math.cos(angle * flutes);
      const factor = belly * flute;
      pos.setXYZ(i, x * factor, y, z * factor);
    }
    pos.needsUpdate = true;
  }
  geom.computeVertexNormals();
  return geom;
}

/**
 * Create an arched botanical leaf blade anchored at the petiole base (0, 0, 0)
 * extending along +X to length ~1.0 with width ~0.64.
 */
function createArchedLeafGeometry(detail: PlantDetailTier): THREE.BufferGeometry {
  if (detail === "low") {
    const geom = new THREE.DodecahedronGeometry(0.5, 0);
    geom.scale(1.0, 0.32, 0.72);
    geom.translate(0.45, 0.02, 0);
    return geom;
  }

  const lengthSegs = 4;
  const positions: number[] = [];
  const indices: number[] = [];
  // Profile along x in [0..1]: width and vertical arch
  const widths = [0.06, 0.34, 0.42, 0.28, 0.02];
  const archY = [0.0, 0.11, 0.14, 0.07, -0.06];

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const x = t * 1.0;
    const w = widths[i]!;
    const y = archY[i]!;
    const vFold = w * 0.14;
    // Left edge, midrib, right edge
    positions.push(x, y + vFold, -w);
    positions.push(x, y, 0);
    positions.push(x, y + vFold, w);
  }

  for (let i = 0; i < lengthSegs; i++) {
    const row = i * 3;
    const next = (i + 1) * 3;
    // Left half (+Y upward normal)
    indices.push(row, row + 1, next);
    indices.push(row + 1, next + 1, next);
    // Right half (+Y upward normal)
    indices.push(row + 1, row + 2, next + 1);
    indices.push(row + 2, next + 2, next + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Create an arching slender frond blade anchored at (0, 0, 0) extending along +X
 * to length ~1.0, used for Palm/Fern and Orchid strap leaves.
 */
function createArchedFrondGeometry(detail: PlantDetailTier): THREE.BufferGeometry {
  const lengthSegs = detail === "high" ? 6 : 3;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const x = t * 1.0;
    // Graceful upward-then-downward arch
    const y = Math.sin(t * Math.PI * 0.85) * 0.34 - t * t * 0.16;
    const halfW = Math.sin(Math.pow(t, 0.7) * Math.PI) * 0.16 + (1 - t) * 0.025;
    positions.push(x, y + halfW * 0.2, -halfW);
    positions.push(x, y, 0);
    positions.push(x, y + halfW * 0.2, halfW);
  }

  for (let i = 0; i < lengthSegs; i++) {
    const row = i * 3;
    const next = (i + 1) * 3;
    indices.push(row, row + 1, next);
    indices.push(row + 1, next + 1, next);
    indices.push(row + 1, row + 2, next + 1);
    indices.push(row + 2, next + 2, next + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export class PlantResourceCache {
  readonly detail: PlantDetailTier;
  readonly shadowTexture: THREE.CanvasTexture | null;
  readonly shadowGeom: THREE.PlaneGeometry;
  readonly shadowMatLight: THREE.MeshBasicMaterial;
  readonly shadowMatDark: THREE.MeshBasicMaterial;
  readonly guideGeom: THREE.CylinderGeometry;
  readonly guideMatLight: THREE.MeshBasicMaterial;
  readonly guideMatDark: THREE.MeshBasicMaterial;
  readonly ringGeom: THREE.RingGeometry;
  readonly ringMaterials: Record<FlowerStatusState, THREE.MeshBasicMaterial>;
  readonly quarantineRingGeom: THREE.RingGeometry;
  readonly quarantineRingMat: THREE.MeshBasicMaterial;
  readonly pulseRingGeom: THREE.RingGeometry;
  readonly pulseRingMaterials: {
    overdue: THREE.MeshBasicMaterial;
    due_soon: THREE.MeshBasicMaterial;
  };
  readonly dimmedRingMat: THREE.MeshBasicMaterial;
  readonly hitGeom: THREE.CylinderGeometry;
  readonly hitMat: THREE.MeshBasicMaterial;

  // Pot geometries (all normalized to pot height = 1, diameter = 1)
  readonly classicPotGeom: THREE.CylinderGeometry;
  readonly classicRimGeom: THREE.CylinderGeometry;
  readonly cylinderPotGeom: THREE.CylinderGeometry;
  readonly cylinderRimGeom: THREE.CylinderGeometry;
  readonly ribbedPotGeom: THREE.BufferGeometry;
  readonly raisedStandPotGeom: THREE.CylinderGeometry;
  readonly standLegGeom: THREE.CylinderGeometry;
  readonly soilGeom: THREE.CircleGeometry;

  // Foliage & bloom geometries
  readonly canopyClusterGeom: THREE.BufferGeometry;
  readonly archedLeafGeom: THREE.BufferGeometry;
  readonly archedFrondGeom: THREE.BufferGeometry;
  readonly stemGeom: THREE.CylinderGeometry;
  readonly succulentPetalGeom: THREE.ConeGeometry;
  readonly bloomPetalGeom: THREE.SphereGeometry;
  readonly vineLeafGeom: THREE.DodecahedronGeometry;

  // Shared materials
  readonly potMaterials: THREE.MeshLambertMaterial[];
  private readonly customPotMaterials = new Map<string, THREE.MeshLambertMaterial>();
  readonly standWoodMat: THREE.MeshLambertMaterial;
  readonly soilMat: THREE.MeshLambertMaterial;
  readonly stemMat: THREE.MeshLambertMaterial;
  readonly foliageHealthyMats: THREE.MeshLambertMaterial[];
  readonly foliageAccentMats: THREE.MeshLambertMaterial[];
  readonly foliageOverdueMat: THREE.MeshLambertMaterial;
  readonly bloomMaterials: THREE.MeshLambertMaterial[];
  readonly bloomCenterMat: THREE.MeshLambertMaterial;
  readonly dimmedPotMat: THREE.MeshLambertMaterial;
  readonly dimmedStandWoodMat: THREE.MeshLambertMaterial;
  readonly dimmedSoilMat: THREE.MeshLambertMaterial;
  readonly dimmedStemMat: THREE.MeshLambertMaterial;
  readonly dimmedFoliageMat: THREE.MeshLambertMaterial;
  readonly dimmedBloomMat: THREE.MeshLambertMaterial;

  constructor(detail: PlantDetailTier) {
    this.detail = detail;
    const isHigh = detail === "high";
    const potSegs = isHigh ? 20 : 10;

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

    this.ringGeom = new THREE.RingGeometry(0.45, 0.56, isHigh ? 28 : 20);
    this.ringGeom.rotateX(-Math.PI / 2);
    this.ringMaterials = {
      ok: new THREE.MeshBasicMaterial({ color: STATUS_RING_COLORS.ok, side: THREE.FrontSide }),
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

    this.quarantineRingGeom = new THREE.RingGeometry(0.6, 0.72, isHigh ? 32 : 24);
    this.quarantineRingGeom.rotateX(-Math.PI / 2);
    this.quarantineRingMat = new THREE.MeshBasicMaterial({
      color: QUARANTINE_RING_COLOR,
      side: THREE.FrontSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });

    this.pulseRingGeom = new THREE.RingGeometry(0.56, 0.7, isHigh ? 32 : 24);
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

    this.hitGeom = new THREE.CylinderGeometry(1, 1, 1, 8);
    this.hitGeom.translate(0, 0.5, 0);
    this.hitMat = new THREE.MeshBasicMaterial({ visible: false });

    // Pot geometries
    this.classicPotGeom = new THREE.CylinderGeometry(0.48, 0.35, 1, potSegs);
    this.classicPotGeom.translate(0, 0.5, 0);
    this.classicRimGeom = new THREE.CylinderGeometry(0.52, 0.49, 0.14, potSegs);
    this.classicRimGeom.translate(0, 0.96, 0);

    this.cylinderPotGeom = new THREE.CylinderGeometry(0.47, 0.47, 1, potSegs);
    this.cylinderPotGeom.translate(0, 0.5, 0);
    this.cylinderRimGeom = new THREE.CylinderGeometry(0.485, 0.485, 0.06, potSegs);
    this.cylinderRimGeom.translate(0, 0.98, 0);

    this.ribbedPotGeom = createRibbedPotGeometry(detail);

    // Raised stand pot occupies y in [0.26, 1.0] so potMesh.scale.y === potHeight
    this.raisedStandPotGeom = new THREE.CylinderGeometry(0.46, 0.41, 0.74, potSegs);
    this.raisedStandPotGeom.translate(0, 0.63, 0);
    this.standLegGeom = new THREE.CylinderGeometry(0.036, 0.026, 0.4, isHigh ? 10 : 6);
    this.standLegGeom.translate(0, 0.2, 0);

    this.soilGeom = new THREE.CircleGeometry(0.44, potSegs);
    this.soilGeom.rotateX(-Math.PI / 2);

    // Foliage geometries
    this.canopyClusterGeom = isHigh
      ? new THREE.IcosahedronGeometry(0.5, 1)
      : new THREE.DodecahedronGeometry(0.5, 0);
    this.archedLeafGeom = createArchedLeafGeometry(detail);
    this.archedFrondGeom = createArchedFrondGeometry(detail);
    this.stemGeom = new THREE.CylinderGeometry(0.045, 0.065, 1, isHigh ? 10 : 6);
    this.stemGeom.translate(0, 0.5, 0);
    this.succulentPetalGeom = new THREE.ConeGeometry(0.24, 0.68, isHigh ? 8 : 5);
    this.succulentPetalGeom.translate(0, 0.34, 0);
    this.bloomPetalGeom = new THREE.SphereGeometry(0.5, isHigh ? 8 : 5, isHigh ? 6 : 4);
    this.vineLeafGeom = new THREE.DodecahedronGeometry(0.5, 0);

    // Materials
    this.potMaterials = POT_COLORS.map((hex) => new THREE.MeshLambertMaterial({ color: hex }));
    this.standWoodMat = new THREE.MeshLambertMaterial({ color: 0x9c744f });
    this.soilMat = new THREE.MeshLambertMaterial({ color: 0x4b3828 });
    this.stemMat = new THREE.MeshLambertMaterial({ color: 0x5d4c37 });
    this.foliageHealthyMats = FOLIAGE_HEALTHY_COLORS.map(
      (hex) => new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide }),
    );
    this.foliageAccentMats = FOLIAGE_ACCENT_COLORS.map(
      (hex) => new THREE.MeshLambertMaterial({ color: hex, side: THREE.DoubleSide }),
    );
    this.foliageOverdueMat = new THREE.MeshLambertMaterial({
      color: FOLIAGE_OVERDUE_COLOR,
      side: THREE.DoubleSide,
    });
    this.bloomMaterials = ORCHID_BLOOM_COLORS.map(
      (hex) => new THREE.MeshLambertMaterial({ color: hex }),
    );
    this.bloomCenterMat = new THREE.MeshLambertMaterial({ color: 0xe3b83b });

    this.dimmedPotMat = new THREE.MeshLambertMaterial({
      color: 0x9aa2a8,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.dimmedStandWoodMat = new THREE.MeshLambertMaterial({
      color: 0x8c8780,
      transparent: true,
      opacity: 0.26,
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
      side: THREE.DoubleSide,
    });
    this.dimmedBloomMat = new THREE.MeshLambertMaterial({
      color: 0xa6a9ad,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
  }

  getPotMaterial(potColor: string | undefined, hash: number): THREE.MeshLambertMaterial {
    const normalized = normalizeHexColor(potColor);
    if (normalized) {
      let mat = this.customPotMaterials.get(normalized);
      if (!mat) {
        mat = new THREE.MeshLambertMaterial({ color: normalized });
        this.customPotMaterials.set(normalized, mat);
      }
      return mat;
    }
    return this.potMaterials[hash % this.potMaterials.length]!;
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
    this.quarantineRingGeom.dispose();
    this.quarantineRingMat.dispose();
    this.pulseRingGeom.dispose();
    this.pulseRingMaterials.overdue.dispose();
    this.pulseRingMaterials.due_soon.dispose();
    this.dimmedRingMat.dispose();
    this.hitGeom.dispose();
    this.hitMat.dispose();

    this.classicPotGeom.dispose();
    this.classicRimGeom.dispose();
    this.cylinderPotGeom.dispose();
    this.cylinderRimGeom.dispose();
    this.ribbedPotGeom.dispose();
    this.raisedStandPotGeom.dispose();
    this.standLegGeom.dispose();
    this.soilGeom.dispose();

    this.canopyClusterGeom.dispose();
    this.archedLeafGeom.dispose();
    this.archedFrondGeom.dispose();
    this.stemGeom.dispose();
    this.succulentPetalGeom.dispose();
    this.bloomPetalGeom.dispose();
    this.vineLeafGeom.dispose();

    for (const mat of this.potMaterials) mat.dispose();
    for (const mat of this.customPotMaterials.values()) mat.dispose();
    this.customPotMaterials.clear();
    this.standWoodMat.dispose();
    this.soilMat.dispose();
    this.stemMat.dispose();
    for (const mat of this.foliageHealthyMats) mat.dispose();
    for (const mat of this.foliageAccentMats) mat.dispose();
    this.foliageOverdueMat.dispose();
    for (const mat of this.bloomMaterials) mat.dispose();
    this.bloomCenterMat.dispose();
    this.dimmedPotMat.dispose();
    this.dimmedStandWoodMat.dispose();
    this.dimmedSoilMat.dispose();
    this.dimmedStemMat.dispose();
    this.dimmedFoliageMat.dispose();
    this.dimmedBloomMat.dispose();
  }
}
