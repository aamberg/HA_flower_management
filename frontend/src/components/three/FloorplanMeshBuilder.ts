/**
 * Mobile-first Three.js floorplan mesh builder.
 *
 * Builds bottom-anchored 2.5 m walls (0.15 m thick), cylindrical corner pillars,
 * subtle room floor meshes, and a ground reference plane using lightweight
 * MeshLambertMaterial with shared material instances and full GPU disposal.
 */

import * as THREE from "three";
import { normalizeHexColor } from "../../api/status";
import type { Floor, OpeningStateReading, Room, ThemeMode } from "../../api/types";
import { getRoomPolygon, polygonCentroid } from "../../geometry/pointInPolygon";
import { DEFAULT_WALL_HEIGHT_RATIO } from "../../geometry/wallCutaway";
import {
  isOpeningHingedWindow,
  resolveOpeningDimensions,
  resolveOpeningIsOpen,
} from "../../geometry/wallOpenings";
import { assignFloorplanLightmapUv1 } from "./lightmapUvAtlas";

export interface FloorBounds3D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  radius: number;
}

export interface RoomRenderInfo {
  id: string;
  name: string;
  centroidX: number;
  centroidZ: number;
  mesh: THREE.Mesh;
  plainMat: THREE.MeshLambertMaterial;
  baseColorLight: THREE.Color;
  baseColorDark: THREE.Color;
}

export interface WallSliceMesh {
  mesh: THREE.Object3D;
  yBottom: number;
  yTop: number;
}

export interface WallRenderHandle {
  id: string;
  currentRatio: number;
  singleMesh?: THREE.Mesh;
  slices?: WallSliceMesh[];
  masonryMeshes: THREE.Mesh[];
}

export interface WallLightmapReceiver {
  geometry: THREE.BufferGeometry;
  fullHeightMatrixWorld: THREE.Matrix4;
}

export interface FloorplanLightmapReceivers {
  floorMeshes: THREE.Mesh[];
  wallReceivers: WallLightmapReceiver[];
  occluderMeshes: THREE.Mesh[];
}

export interface FloorplanSceneHandles {
  root: THREE.Group;
  wallHeight: number;
  wallMeshes: Map<string, THREE.Mesh>;
  wallHandles: Map<string, WallRenderHandle>;
  pillarMeshes: Map<string, THREE.Mesh>;
  roomInfos: Map<string, RoomRenderInfo>;
  bounds: FloorBounds3D;
  lightmapReceivers: FloorplanLightmapReceivers;
  setWallHeightRatio: (wallId: string, ratio: number) => void;
  setActiveRoomHighlight: (roomId: string | null) => void;
  setShadowCastingEnabled: (enabled: boolean) => void;
  setLightmap: (texture: THREE.Texture | null, intensity?: number) => void;
  applyTheme: (theme: ThemeMode) => void;
  dispose: () => void;
}

interface FloorplanThemePalette {
  wallColor: number;
  pillarColor: number;
  groundColor: number;
  defaultRoomFloor: number;
  activeRoomTint: number;
  frameColor: number;
  doorLeafColor: number;
  thresholdColor: number;
  glassColor: number;
}

const LIGHT_PALETTE: FloorplanThemePalette = {
  wallColor: 0xf1ede5,
  pillarColor: 0xeae4da,
  groundColor: 0xe6e2da,
  defaultRoomFloor: 0xf6f2ea,
  activeRoomTint: 0xdff0e3,
  frameColor: 0x857563,
  doorLeafColor: 0xd9cbb8,
  thresholdColor: 0xc2bab0,
  glassColor: 0x9fd0f0,
};

const DARK_PALETTE: FloorplanThemePalette = {
  wallColor: 0x3b434f,
  pillarColor: 0x343c47,
  groundColor: 0x1a1e24,
  defaultRoomFloor: 0x262c35,
  activeRoomTint: 0x294034,
  frameColor: 0x626b7a,
  doorLeafColor: 0x4f5866,
  thresholdColor: 0x454e5b,
  glassColor: 0x5c8ab5,
};

/**
 * Compute light and gently dampened dark-mode Three.js colors for a custom hex value.
 * Preserves hue recognizability in Dark Mode while avoiding harsh glare.
 */
function computeAdaptiveColors(
  hex: string,
  darkBaseHex: number,
  darkHueRetention: number = 0.52,
): { light: THREE.Color; dark: THREE.Color } {
  const light = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  light.getHSL(hsl);

  const softened = new THREE.Color().setHSL(
    hsl.h,
    Math.min(0.75, hsl.s * 0.92),
    Math.min(0.56, hsl.l * 0.52 + 0.1),
  );
  const dark = new THREE.Color(darkBaseHex).lerp(softened, darkHueRetention);
  return { light, dark };
}

function parseRoomColors(room: Room): {
  light: THREE.Color;
  dark: THREE.Color;
} {
  const normalized = normalizeHexColor(room.floor_color);
  if (normalized) {
    return computeAdaptiveColors(normalized, DARK_PALETTE.defaultRoomFloor, 0.58);
  }
  return {
    light: new THREE.Color(LIGHT_PALETTE.defaultRoomFloor),
    dark: new THREE.Color(DARK_PALETTE.defaultRoomFloor),
  };
}

export function computeFloorBounds(floor: Floor): FloorBounds3D {
  const verts = Object.values(floor.vertices);
  if (verts.length === 0) {
    return {
      minX: -3,
      maxX: 3,
      minZ: -3,
      maxZ: 3,
      centerX: 0,
      centerZ: 0,
      radius: 4.5,
    };
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const v of verts) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minZ) minZ = v.y;
    if (v.y > maxZ) maxZ = v.y;
  }

  const centerX = (minX + maxX) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const spanX = Math.max(2, maxX - minX);
  const spanZ = Math.max(2, maxZ - minZ);
  const radius = Math.hypot(spanX / 2, spanZ / 2);

  return { minX, maxX, minZ, maxZ, centerX, centerZ, radius };
}

function applyRatioToWallHandle(handle: WallRenderHandle, ratio: number, wallHeight: number): void {
  handle.currentRatio = ratio;
  if (handle.singleMesh) {
    handle.singleMesh.scale.y = ratio;
    return;
  }
  const slices = handle.slices;
  if (!slices) return;
  const cutY = ratio * wallHeight;
  for (let i = 0; i < slices.length; i++) {
    const s = slices[i]!;
    if (s.yBottom >= cutY - 1e-4) {
      s.mesh.visible = false;
    } else if (s.yTop <= cutY) {
      s.mesh.visible = true;
      s.mesh.scale.y = 1;
    } else {
      s.mesh.visible = true;
      s.mesh.scale.y = Math.max(0.001, (cutY - s.yBottom) / (s.yTop - s.yBottom));
    }
  }
}

/**
 * Build Three.js meshes for all walls, corner pillars, room floors, and ground plane.
 *
 * Every wall and pillar geometry is translated by +wallHeight/2 along Y so scaling
 * `mesh.scale.y` anchors cleanly at y = 0.
 */
export function buildFloorplanMeshes(
  floor: Floor,
  initialTheme: ThemeMode,
  openingStates?: Record<string, OpeningStateReading>,
): FloorplanSceneHandles {
  const root = new THREE.Group();
  root.name = `floorplan_${floor.id}`;

  // Invisible full-height wall & room-ceiling shadow casters (active only in Sun Mode).
  const shadowCasterGroup = new THREE.Group();
  shadowCasterGroup.name = `shadow_casters_${floor.id}`;
  shadowCasterGroup.visible = false;
  root.add(shadowCasterGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const wallShadowRefs: Array<{
    id: string;
    geometry: THREE.BufferGeometry;
    shadowMesh: THREE.Mesh;
  }> = [];
  const occluderMeshes: THREE.Mesh[] = [];
  let wallReceiverSeq = 0;

  const shadowCasterMaterial = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
  });
  materials.push(shadowCasterMaterial);

  const palette = initialTheme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const wallMaterial = new THREE.MeshLambertMaterial({
    color: palette.wallColor,
  });
  const pillarMaterial = new THREE.MeshLambertMaterial({
    color: palette.pillarColor,
  });
  const groundMaterial = new THREE.MeshLambertMaterial({
    color: palette.groundColor,
  });
  const frameMaterial = new THREE.MeshLambertMaterial({
    color: palette.frameColor,
  });
  const doorLeafMaterial = new THREE.MeshLambertMaterial({
    color: palette.doorLeafColor,
  });
  const thresholdMaterial = new THREE.MeshLambertMaterial({
    color: palette.thresholdColor,
  });
  const glassMaterial = new THREE.MeshLambertMaterial({
    color: palette.glassColor,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  materials.push(
    wallMaterial,
    pillarMaterial,
    groundMaterial,
    frameMaterial,
    doorLeafMaterial,
    thresholdMaterial,
    glassMaterial,
  );

  const wallHeight = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;
  const defaultThickness = floor.wall_thickness_m > 0 ? floor.wall_thickness_m : 0.15;

  const wallMeshes = new Map<string, THREE.Mesh>();
  const wallHandles = new Map<string, WallRenderHandle>();
  const pillarMeshes = new Map<string, THREE.Mesh>();
  const roomInfos = new Map<string, RoomRenderInfo>();

  // Pooled custom wall materials keyed by normalized #rrggbb hex.
  const customWallMaterials = new Map<
    string,
    { mat: THREE.MeshLambertMaterial; light: THREE.Color; dark: THREE.Color }
  >();
  const wallPlainMaterials = new Map<string, THREE.Material>();
  const pillarPlainMaterials = new Map<string, THREE.Material>();
  const vertexWallColors = new Map<string, Set<string | null>>();

  const getOrCreateCustomWallMaterial = (hex: string) => {
    let entry = customWallMaterials.get(hex);
    if (!entry) {
      const { light, dark } = computeAdaptiveColors(hex, DARK_PALETTE.wallColor, 0.68);
      const mat = new THREE.MeshLambertMaterial({
        color: initialTheme === "dark" ? dark : light,
      });
      materials.push(mat);
      entry = { mat, light, dark };
      customWallMaterials.set(hex, entry);
    }
    return entry.mat;
  };

  // Track maximum incident wall thickness per vertex for seamless corner pillars.
  const vertexMaxThickness = new Map<string, number>();

  // 1. Walls (single BoxGeometry fast path, or segmented wall group with openings)
  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-4) continue;

    const thickness = wall.thickness_m ?? defaultThickness;
    const normalizedWallColor = normalizeHexColor(wall.color);
    const plainWallMat = normalizedWallColor
      ? getOrCreateCustomWallMaterial(normalizedWallColor)
      : wallMaterial;
    wallPlainMaterials.set(wall.id, plainWallMat);

    for (const vid of [wall.start_vertex_id, wall.end_vertex_id]) {
      const prev = vertexMaxThickness.get(vid) ?? 0;
      if (thickness > prev) vertexMaxThickness.set(vid, thickness);
      let colorSet = vertexWallColors.get(vid);
      if (!colorSet) {
        colorSet = new Set<string | null>();
        vertexWallColors.set(vid, colorSet);
      }
      colorSet.add(normalizedWallColor);
    }

    const validOpenings = (wall.openings ?? [])
      .map((op) => {
        const dims = resolveOpeningDimensions(op, wallHeight);
        const startM = Math.max(0, op.offset_m - dims.width_m / 2);
        const endM = Math.min(length, op.offset_m + dims.width_m / 2);
        return { op, dims, startM, endM };
      })
      .filter((entry) => entry.endM - entry.startM > 0.05)
      .sort((x, y) => x.startM - y.startM);

    if (validOpenings.length === 0) {
      const geom = new THREE.BoxGeometry(length, wallHeight, thickness);
      geom.translate(0, wallHeight / 2, 0);
      geometries.push(geom);

      const mesh = new THREE.Mesh(geom, plainWallMat);
      mesh.name = `wall_${wall.id}`;
      mesh.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
      mesh.rotation.y = -Math.atan2(dy, dx);
      mesh.scale.y = DEFAULT_WALL_HEIGHT_RATIO;
      mesh.userData.wallId = wall.id;

      root.add(mesh);
      wallMeshes.set(wall.id, mesh);
      wallHandles.set(wall.id, {
        id: wall.id,
        currentRatio: DEFAULT_WALL_HEIGHT_RATIO,
        singleMesh: mesh,
        masonryMeshes: [mesh],
      });

      // Invisible full-height shadow caster for walls without openings.
      const shadowMesh = new THREE.Mesh(geom, shadowCasterMaterial);
      shadowMesh.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
      shadowMesh.rotation.y = -Math.atan2(dy, dx);
      shadowMesh.castShadow = true;
      shadowCasterGroup.add(shadowMesh);
      wallShadowRefs.push({
        id: `${wall.id}_${wallReceiverSeq++}`,
        geometry: geom,
        shadowMesh,
      });
      continue;
    }

    // Segmented wall with true hollow cutouts + architectural frames/glass
    const group = new THREE.Group();
    group.name = `wall_group_${wall.id}`;
    group.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
    group.rotation.y = -Math.atan2(dy, dx);
    root.add(group);

    // Full-height shadow caster group aligned to this wall segment.
    const wallShadowGroup = new THREE.Group();
    wallShadowGroup.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
    wallShadowGroup.rotation.y = -Math.atan2(dy, dx);
    shadowCasterGroup.add(wallShadowGroup);

    const slices: WallSliceMesh[] = [];
    const masonryMeshes: THREE.Mesh[] = [];

    const addBoxSlice = (
      startM: number,
      endM: number,
      yBottom: number,
      yTop: number,
      depth: number,
      material: THREE.Material,
      isMasonry: boolean,
    ) => {
      const segW = endM - startM;
      const segH = yTop - yBottom;
      if (segW < 0.005 || segH < 0.005) return;
      const geom = new THREE.BoxGeometry(segW, segH, depth);
      geom.translate(0, segH / 2, 0);
      geometries.push(geom);

      const mesh = new THREE.Mesh(geom, material);
      mesh.position.set((startM + endM) / 2 - length / 2, yBottom, 0);
      mesh.userData.wallId = wall.id;
      group.add(mesh);
      slices.push({ mesh, yBottom, yTop });
      if (isMasonry) {
        masonryMeshes.push(mesh);
        const shadowMesh = new THREE.Mesh(geom, shadowCasterMaterial);
        shadowMesh.position.set((startM + endM) / 2 - length / 2, yBottom, 0);
        shadowMesh.castShadow = true;
        wallShadowGroup.add(shadowMesh);
        wallShadowRefs.push({
          id: `${wall.id}_${wallReceiverSeq++}`,
          geometry: geom,
          shadowMesh,
        });
      }
    };

    const frameT = 0.055;
    const frameDepth = thickness + 0.028;
    const sillLedgeDepth = thickness + 0.065;
    let cursor = 0;

    for (const { op, dims, startM, endM } of validOpenings) {
      const clampedStart = Math.max(cursor, startM);
      if (endM <= clampedStart + 0.05) continue;

      // Left solid pier (full wall height)
      if (clampedStart > cursor + 0.005) {
        addBoxSlice(cursor, clampedStart, 0, wallHeight, thickness, plainWallMat, true);
      }

      const sillY = dims.sill_height_m;
      const headY = Math.min(wallHeight, sillY + dims.height_m);

      // Solid sill wall below opening (e.g. windows)
      if (sillY > 0.01) {
        addBoxSlice(clampedStart, endM, 0, sillY, thickness, plainWallMat, true);
      }
      // Solid header/lintel above opening
      if (headY < wallHeight - 0.01) {
        addBoxSlice(clampedStart, endM, headY, wallHeight, thickness, plainWallMat, true);
      }

      // Opening architectural inserts
      const innerStart = clampedStart + frameT;
      const innerEnd = endM - frameT;
      const isOpen = resolveOpeningIsOpen(op, openingStates);
      const swingSign = op.swing_side === "right" ? 1 : -1;

      const addPivotedLeaf = (
        hingeM: number,
        dirX: 1 | -1,
        leafW: number,
        yBottom: number,
        yTop: number,
        openAngleRad: number,
        kind: "solid" | "glass",
      ) => {
        const leafH = yTop - yBottom;
        if (leafW < 0.02 || leafH < 0.02) return;
        const pivot = new THREE.Group();
        pivot.position.set(hingeM - length / 2, yBottom, 0);
        pivot.rotation.y = isOpen ? -dirX * swingSign * openAngleRad : 0;
        pivot.userData.openingId = op.id;
        pivot.userData.openingOpen = isOpen;
        group.add(pivot);

        if (kind === "solid") {
          const leafGeom = new THREE.BoxGeometry(leafW, leafH, 0.045);
          leafGeom.translate((dirX * leafW) / 2, leafH / 2, 0);
          geometries.push(leafGeom);
          const leafMesh = new THREE.Mesh(leafGeom, doorLeafMaterial);
          leafMesh.userData.wallId = wall.id;
          leafMesh.userData.openingId = op.id;
          pivot.add(leafMesh);
        } else {
          // Framed glass sash (perimeter stiles/rails + inner glass pane)
          const railT = Math.min(0.045, leafW * 0.2, leafH * 0.2);
          const sashDepth = 0.036;
          const addBar = (
            cx: number,
            cy: number,
            bw: number,
            bh: number,
            bd: number,
            mat: THREE.Material,
          ) => {
            if (bw < 0.005 || bh < 0.005) return;
            const g = new THREE.BoxGeometry(bw, bh, bd);
            geometries.push(g);
            const m = new THREE.Mesh(g, mat);
            m.position.set(cx, cy, 0);
            m.userData.wallId = wall.id;
            m.userData.openingId = op.id;
            pivot.add(m);
          };
          const midX = (dirX * leafW) / 2;
          // Top & bottom rails
          addBar(midX, railT / 2, leafW, railT, sashDepth, frameMaterial);
          addBar(midX, leafH - railT / 2, leafW, railT, sashDepth, frameMaterial);
          // Hinge & latch stiles
          const stileH = leafH - railT * 2;
          addBar((dirX * railT) / 2, leafH / 2, railT, stileH, sashDepth, frameMaterial);
          addBar(dirX * (leafW - railT / 2), leafH / 2, railT, stileH, sashDepth, frameMaterial);
          // Glass pane
          addBar(midX, leafH / 2, leafW - railT * 2, stileH, 0.016, glassMaterial);
        }

        slices.push({ mesh: pivot, yBottom, yTop });
      };

      if (op.kind === "window") {
        const sillBarTop = Math.min(headY, sillY + 0.05);
        const headBarBottom = Math.max(sillBarTop, headY - 0.05);
        // Sill ledge & head
        addBoxSlice(
          clampedStart - 0.025,
          endM + 0.025,
          sillY,
          sillBarTop,
          sillLedgeDepth,
          frameMaterial,
          false,
        );
        addBoxSlice(clampedStart, endM, headBarBottom, headY, frameDepth, frameMaterial, false);
        // Jambs
        addBoxSlice(
          clampedStart,
          innerStart,
          sillBarTop,
          headBarBottom,
          frameDepth,
          frameMaterial,
          false,
        );
        addBoxSlice(innerEnd, endM, sillBarTop, headBarBottom, frameDepth, frameMaterial, false);

        if (innerEnd > innerStart + 0.02 && headBarBottom > sillBarTop + 0.02) {
          if (isOpeningHingedWindow(op)) {
            const hingeEnd = op.hinge === "end";
            addPivotedLeaf(
              hingeEnd ? innerEnd : innerStart,
              hingeEnd ? -1 : 1,
              innerEnd - innerStart,
              sillBarTop,
              headBarBottom,
              (75 * Math.PI) / 180,
              "glass",
            );
          } else if (isOpen) {
            // Double-hung American style: lower sash slides up over upper half.
            const midY = (sillBarTop + headBarBottom) / 2;
            const sashH = headBarBottom - midY;
            const sashW = innerEnd - innerStart;
            const addPaneAtZ = (zOffset: number, y0: number, y1: number) => {
              const h = y1 - y0;
              if (h < 0.02) return;
              const sashGroup = new THREE.Group();
              sashGroup.position.set((innerStart + innerEnd) / 2 - length / 2, y0, zOffset);
              sashGroup.userData.openingId = op.id;
              sashGroup.userData.openingOpen = true;
              group.add(sashGroup);

              const glassGeom = new THREE.BoxGeometry(sashW, h, 0.014);
              glassGeom.translate(0, h / 2, 0);
              geometries.push(glassGeom);
              const glassMesh = new THREE.Mesh(glassGeom, glassMaterial);
              glassMesh.userData.wallId = wall.id;
              glassMesh.userData.openingId = op.id;
              sashGroup.add(glassMesh);

              const barGeom = new THREE.BoxGeometry(sashW, 0.032, 0.026);
              barGeom.translate(0, 0.016, 0);
              geometries.push(barGeom);
              const barMesh = new THREE.Mesh(barGeom, frameMaterial);
              barMesh.userData.wallId = wall.id;
              barMesh.userData.openingId = op.id;
              sashGroup.add(barMesh);

              slices.push({ mesh: sashGroup, yBottom: y0, yTop: y1 });
            };
            // Fixed upper sash (back) and raised lower sash (front)
            addPaneAtZ(-0.014, midY, headBarBottom);
            addPaneAtZ(0.014, midY, midY + sashH);
          } else {
            // Closed non-hinged window glass pane
            addBoxSlice(
              innerStart,
              innerEnd,
              sillBarTop,
              headBarBottom,
              0.018,
              glassMaterial,
              false,
            );
          }
        }
      } else {
        const threshTop = op.kind === "door" ? 0.024 : 0.032;
        const headBarBottom = Math.max(threshTop, headY - 0.055);
        // Floor threshold
        addBoxSlice(clampedStart, endM, 0, threshTop, thickness + 0.02, thresholdMaterial, false);
        // Doorway frame (jambs + head)
        addBoxSlice(
          clampedStart,
          innerStart,
          threshTop,
          headBarBottom,
          frameDepth,
          frameMaterial,
          false,
        );
        addBoxSlice(innerEnd, endM, threshTop, headBarBottom, frameDepth, frameMaterial, false);
        addBoxSlice(clampedStart, endM, headBarBottom, headY, frameDepth, frameMaterial, false);

        if (op.kind === "door") {
          const hingeEnd = op.hinge === "end";
          addPivotedLeaf(
            hingeEnd ? innerEnd : innerStart,
            hingeEnd ? -1 : 1,
            innerEnd - innerStart,
            threshTop,
            headBarBottom,
            (80 * Math.PI) / 180,
            "solid",
          );

          // Solid doors cast shadows only when closed; open doors let sunlight pass through.
          if (!isOpen) {
            const doorW = endM - clampedStart;
            const doorH = headY - sillY;
            if (doorW > 0.02 && doorH > 0.02) {
              const doorGeom = new THREE.BoxGeometry(doorW, doorH, Math.min(thickness, 0.05));
              doorGeom.translate(0, doorH / 2, 0);
              geometries.push(doorGeom);
              const doorShadow = new THREE.Mesh(doorGeom, shadowCasterMaterial);
              doorShadow.position.set((clampedStart + endM) / 2 - length / 2, sillY, 0);
              doorShadow.castShadow = true;
              doorShadow.userData.openingId = op.id;
              wallShadowGroup.add(doorShadow);
            }
          }
        }

        if (op.kind === "terrace_single") {
          const hingeEnd = op.hinge === "end";
          addPivotedLeaf(
            hingeEnd ? innerEnd : innerStart,
            hingeEnd ? -1 : 1,
            innerEnd - innerStart,
            threshTop,
            headBarBottom,
            (80 * Math.PI) / 180,
            "glass",
          );
        }

        if (op.kind === "terrace_double") {
          const span = innerEnd - innerStart;
          const halfSpan = span / 2;
          if (halfSpan > 0.05) {
            addPivotedLeaf(
              innerStart,
              1,
              halfSpan,
              threshTop,
              headBarBottom,
              (80 * Math.PI) / 180,
              "glass",
            );
            addPivotedLeaf(
              innerEnd,
              -1,
              halfSpan,
              threshTop,
              headBarBottom,
              (80 * Math.PI) / 180,
              "glass",
            );
          }
        }
      }

      cursor = endM;
    }

    // Final right solid pier
    if (cursor < length - 0.005) {
      addBoxSlice(cursor, length, 0, wallHeight, thickness, plainWallMat, true);
    }

    const handle: WallRenderHandle = {
      id: wall.id,
      currentRatio: DEFAULT_WALL_HEIGHT_RATIO,
      slices,
      masonryMeshes,
    };
    applyRatioToWallHandle(handle, DEFAULT_WALL_HEIGHT_RATIO, wallHeight);
    wallHandles.set(wall.id, handle);
    if (masonryMeshes[0]) {
      wallMeshes.set(wall.id, masonryMeshes[0]);
    }
  }

  // 2. Corner pillars (low-poly 10-segment cylinders hide seams at any angle)
  const unitPillarGeom = new THREE.CylinderGeometry(0.5, 0.5, wallHeight, 10);
  // Scale horizontal UV around pillar circumference (~0.48 m) for matching brick width
  const pillarUv = unitPillarGeom.attributes.uv;
  if (pillarUv) {
    for (let i = 0; i < pillarUv.count; i++) {
      pillarUv.setX(i, pillarUv.getX(i) * 0.5);
    }
    pillarUv.needsUpdate = true;
  }
  unitPillarGeom.translate(0, wallHeight / 2, 0);
  geometries.push(unitPillarGeom);

  for (const [vertexId, thickness] of vertexMaxThickness.entries()) {
    const v = floor.vertices[vertexId];
    if (!v) continue;

    // Match corner pillar color only when all incident walls share the same custom color.
    const colorSet = vertexWallColors.get(vertexId);
    const sharedColor = colorSet && colorSet.size === 1 ? colorSet.values().next().value : null;
    const plainPillarMat = sharedColor
      ? getOrCreateCustomWallMaterial(sharedColor)
      : pillarMaterial;
    pillarPlainMaterials.set(vertexId, plainPillarMat);

    const mesh = new THREE.Mesh(unitPillarGeom, plainPillarMat);
    mesh.name = `pillar_${vertexId}`;
    mesh.position.set(v.x, 0, v.y);
    const radiusScale = thickness + 0.002;
    mesh.scale.set(radiusScale, DEFAULT_WALL_HEIGHT_RATIO, radiusScale);
    mesh.userData.vertexId = vertexId;

    root.add(mesh);
    pillarMeshes.set(vertexId, mesh);
  }

  // 3. Room floors
  for (const room of Object.values(floor.rooms)) {
    const poly = getRoomPolygon(room, floor.vertices);
    if (poly.length < 3) continue;

    // Shape in (x, -y) rotated by -PI/2 around X lands cleanly at (x, 0, y) facing +Y.
    const shape = new THREE.Shape();
    shape.moveTo(poly[0]!.x, -poly[0]!.y);
    for (let i = 1; i < poly.length; i++) {
      shape.lineTo(poly[i]!.x, -poly[i]!.y);
    }
    shape.closePath();

    const geom = new THREE.ShapeGeometry(shape);
    geometries.push(geom);

    const { light: baseColorLight, dark: baseColorDark } = parseRoomColors(room);
    const plainMat = new THREE.MeshLambertMaterial({
      color: initialTheme === "dark" ? baseColorDark : baseColorLight,
    });
    materials.push(plainMat);

    const mesh = new THREE.Mesh(geom, plainMat);
    mesh.name = `room_${room.id}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.002;
    mesh.userData.roomId = room.id;

    root.add(mesh);

    // Invisible room ceiling shadow caster at y = wallHeight so sunlight enters
    // enclosed rooms exclusively through windows & terrace doors.
    const ceilingMesh = new THREE.Mesh(geom, shadowCasterMaterial);
    ceilingMesh.name = `ceiling_shadow_${room.id}`;
    ceilingMesh.rotation.x = -Math.PI / 2;
    ceilingMesh.position.y = wallHeight;
    ceilingMesh.castShadow = true;
    shadowCasterGroup.add(ceilingMesh);
    occluderMeshes.push(ceilingMesh);

    const centroid = polygonCentroid(poly);
    roomInfos.set(room.id, {
      id: room.id,
      name: room.name,
      centroidX: centroid.x,
      centroidZ: centroid.y,
      mesh,
      plainMat,
      baseColorLight,
      baseColorDark,
    });
  }

  // 3b. Custom-colored Zone floor overlays (View 2 only; skipped when no floor_color is set)
  const zoneFloorInfos: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshLambertMaterial;
    light: THREE.Color;
    dark: THREE.Color;
  }> = [];
  for (const zone of Object.values(floor.zones ?? {})) {
    const normalizedZoneColor = normalizeHexColor(zone.floor_color);
    if (!normalizedZoneColor || zone.points.length < 3) continue;

    const shape = new THREE.Shape();
    shape.moveTo(zone.points[0]!.x, -zone.points[0]!.y);
    for (let i = 1; i < zone.points.length; i++) {
      shape.lineTo(zone.points[i]!.x, -zone.points[i]!.y);
    }
    shape.closePath();

    const geom = new THREE.ShapeGeometry(shape);
    geometries.push(geom);

    const { light, dark } = computeAdaptiveColors(
      normalizedZoneColor,
      DARK_PALETTE.defaultRoomFloor,
      0.62,
    );
    const mat = new THREE.MeshLambertMaterial({
      color: initialTheme === "dark" ? dark : light,
      transparent: true,
      opacity: initialTheme === "dark" ? 0.58 : 0.65,
      depthWrite: false,
    });
    materials.push(mat);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = `zone_${zone.id}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.005;
    mesh.userData.zoneId = zone.id;
    root.add(mesh);
    zoneFloorInfos.push({ mesh, mat, light, dark });
  }

  // 4. Ground reference mat under the entire floorplan
  const bounds = computeFloorBounds(floor);
  const pad = Math.max(3, bounds.radius * 0.65);
  const groundW = Math.max(8, bounds.maxX - bounds.minX + pad * 2);
  const groundD = Math.max(8, bounds.maxZ - bounds.minZ + pad * 2);
  const groundGeom = new THREE.PlaneGeometry(groundW, groundD);
  geometries.push(groundGeom);

  const groundMesh = new THREE.Mesh(groundGeom, groundMaterial);
  groundMesh.name = "floorplan_ground";
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.set(bounds.centerX, 0, bounds.centerZ);
  root.add(groundMesh);

  let currentTheme: ThemeMode = initialTheme;
  let activeRoomId: string | null = null;
  const scratchActiveColor = new THREE.Color();

  const refreshRoomColors = () => {
    scratchActiveColor.setHex(
      currentTheme === "dark" ? DARK_PALETTE.activeRoomTint : LIGHT_PALETTE.activeRoomTint,
    );
    for (const info of roomInfos.values()) {
      // Plain 3D material color
      const base = currentTheme === "dark" ? info.baseColorDark : info.baseColorLight;
      if (info.id === activeRoomId) {
        info.plainMat.color.copy(base).lerp(scratchActiveColor, 0.55);
      } else {
        info.plainMat.color.copy(base);
      }
    }
  };

  const refreshOpeningMaterials = () => {
    const p = currentTheme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
    frameMaterial.color.setHex(p.frameColor);
    doorLeafMaterial.color.setHex(p.doorLeafColor);
    thresholdMaterial.color.setHex(p.thresholdColor);
    glassMaterial.color.setHex(p.glassColor);
  };

  const refreshCustomColors = () => {
    for (const entry of customWallMaterials.values()) {
      entry.mat.color.copy(currentTheme === "dark" ? entry.dark : entry.light);
    }
    for (const info of zoneFloorInfos) {
      info.mat.color.copy(currentTheme === "dark" ? info.dark : info.light);
      info.mat.opacity = currentTheme === "dark" ? 0.58 : 0.65;
    }
  };

  refreshRoomColors();

  // Assign non-overlapping UV1 lightmap coordinates across room floors & masonry walls
  root.updateMatrixWorld(true);
  const floorMeshesForLightmap: THREE.Mesh[] = [];
  const floorUvTargets: Array<{ id: string; geometry: THREE.BufferGeometry }> = [];
  for (const info of roomInfos.values()) {
    floorMeshesForLightmap.push(info.mesh);
    floorUvTargets.push({ id: info.id, geometry: info.mesh.geometry });
  }
  const wallReceivers: WallLightmapReceiver[] = [];
  const wallUvTargets: Array<{ id: string; geometry: THREE.BufferGeometry }> = [];
  for (const ref of wallShadowRefs) {
    ref.shadowMesh.updateWorldMatrix(true, false);
    wallReceivers.push({
      geometry: ref.geometry,
      fullHeightMatrixWorld: ref.shadowMesh.matrixWorld.clone(),
    });
    wallUvTargets.push({ id: ref.id, geometry: ref.geometry });
  }
  assignFloorplanLightmapUv1(floorUvTargets, wallUvTargets, 512);

  const lightmapReceivers: FloorplanLightmapReceivers = {
    floorMeshes: floorMeshesForLightmap,
    wallReceivers,
    occluderMeshes,
  };

  let activeLightmap: THREE.Texture | null = null;
  let activeLightmapIntensity = 1.0;

  const applyLightmapToMaterials = (texture: THREE.Texture | null, intensity: number) => {
    const texChanged = activeLightmap !== texture;
    activeLightmap = texture;
    activeLightmapIntensity = intensity;
    const applyToMat = (mat: THREE.MeshLambertMaterial) => {
      mat.lightMap = texture;
      mat.lightMapIntensity = intensity;
      if (texChanged) {
        mat.needsUpdate = true;
      }
    };
    applyToMat(wallMaterial);
    for (const entry of customWallMaterials.values()) {
      applyToMat(entry.mat);
    }
    for (const info of roomInfos.values()) {
      applyToMat(info.plainMat);
    }
  };

  return {
    root,
    wallHeight,
    wallMeshes,
    wallHandles,
    pillarMeshes,
    roomInfos,
    bounds,
    lightmapReceivers,
    setWallHeightRatio(wallId: string, ratio: number) {
      const handle = wallHandles.get(wallId);
      if (handle) {
        applyRatioToWallHandle(handle, ratio, wallHeight);
      }
    },
    setActiveRoomHighlight(roomId: string | null) {
      if (activeRoomId === roomId) return;
      activeRoomId = roomId;
      refreshRoomColors();
    },
    setShadowCastingEnabled(enabled: boolean) {
      shadowCasterGroup.visible = enabled;
      groundMesh.receiveShadow = enabled;
      for (const info of roomInfos.values()) {
        info.mesh.receiveShadow = enabled;
      }
      for (const info of zoneFloorInfos) {
        info.mesh.receiveShadow = enabled;
      }
    },
    setLightmap(texture: THREE.Texture | null, intensity: number = 1.0) {
      applyLightmapToMaterials(texture, intensity);
    },
    applyTheme(theme: ThemeMode) {
      currentTheme = theme;
      const p = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
      wallMaterial.color.setHex(p.wallColor);
      pillarMaterial.color.setHex(p.pillarColor);
      groundMaterial.color.setHex(p.groundColor);
      refreshOpeningMaterials();
      refreshCustomColors();
      refreshRoomColors();
      if (activeLightmap) {
        applyLightmapToMaterials(activeLightmap, activeLightmapIntensity);
      }
    },
    dispose() {
      for (const geom of geometries) {
        geom.dispose();
      }
      for (const mat of materials) {
        mat.dispose();
      }
      for (const tex of textures) {
        tex.dispose();
      }
      root.clear();
    },
  };
}
