/**
 * Procedural 3D pot builders for all 4 supported pot styles:
 * `classic`, `cylinder`, `ribbed`, and `raised_stand`.
 */

import * as THREE from "three";
import type { PotStyle } from "../../../api/types";
import type { PlantResourceCache } from "./plantResources";

export interface PlantVisualMeshEntry {
  mesh: THREE.Mesh;
  originalMat: THREE.Material;
  dimmedMat: THREE.Material;
}

/**
 * Attach pot, rim/legs, and soil meshes to `bodyGroup` anchored at y = 0
 * with top rim at `y = potHeight`, and register them for Watering Run dimming.
 */
export function addPotMeshes(
  bodyGroup: THREE.Group,
  potStyle: PotStyle,
  potDiameter: number,
  potHeight: number,
  potMat: THREE.MeshLambertMaterial,
  cache: PlantResourceCache,
  visualEntries: PlantVisualMeshEntry[],
): void {
  const pushPotMesh = (mesh: THREE.Mesh) => {
    bodyGroup.add(mesh);
    visualEntries.push({ mesh, originalMat: potMat, dimmedMat: cache.dimmedPotMat });
  };

  if (potStyle === "cylinder") {
    const potMesh = new THREE.Mesh(cache.cylinderPotGeom, potMat);
    potMesh.name = "pot";
    potMesh.scale.set(potDiameter, potHeight, potDiameter);
    pushPotMesh(potMesh);

    if (cache.detail === "high") {
      const rimMesh = new THREE.Mesh(cache.cylinderRimGeom, potMat);
      rimMesh.scale.set(potDiameter, potHeight, potDiameter);
      pushPotMesh(rimMesh);
    }
  } else if (potStyle === "ribbed") {
    const potMesh = new THREE.Mesh(cache.ribbedPotGeom, potMat);
    potMesh.name = "pot";
    potMesh.scale.set(potDiameter, potHeight, potDiameter);
    pushPotMesh(potMesh);
  } else if (potStyle === "raised_stand") {
    const potMesh = new THREE.Mesh(cache.raisedStandPotGeom, potMat);
    potMesh.name = "pot";
    potMesh.scale.set(potDiameter, potHeight, potDiameter);
    pushPotMesh(potMesh);

    const legRadius = potDiameter * 0.34;
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(cache.standLegGeom, cache.standWoodMat);
      leg.name = "pot_stand_leg";
      leg.position.set(Math.cos(angle) * legRadius, 0, Math.sin(angle) * legRadius);
      leg.scale.set(potDiameter, potHeight, potDiameter);
      leg.rotation.y = -angle;
      leg.rotation.z = 0.14;
      bodyGroup.add(leg);
      visualEntries.push({
        mesh: leg,
        originalMat: cache.standWoodMat,
        dimmedMat: cache.dimmedStandWoodMat,
      });
    }
  } else {
    // Default: "classic" terracotta tapered pot + rim
    const potMesh = new THREE.Mesh(cache.classicPotGeom, potMat);
    potMesh.name = "pot";
    potMesh.scale.set(potDiameter, potHeight, potDiameter);
    pushPotMesh(potMesh);

    const rimMesh = new THREE.Mesh(cache.classicRimGeom, potMat);
    rimMesh.scale.set(potDiameter, potHeight, potDiameter);
    pushPotMesh(rimMesh);
  }

  const soilMesh = new THREE.Mesh(cache.soilGeom, cache.soilMat);
  soilMesh.name = "soil";
  soilMesh.position.y = potHeight * 0.96;
  soilMesh.scale.set(potDiameter, 1, potDiameter);
  bodyGroup.add(soilMesh);
  visualEntries.push({
    mesh: soilMesh,
    originalMat: cache.soilMat,
    dimmedMat: cache.dimmedSoilMat,
  });
}
