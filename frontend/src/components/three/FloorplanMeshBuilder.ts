/**
 * Mobile-first Three.js floorplan mesh builder.
 *
 * Builds bottom-anchored 2.5 m walls (0.15 m thick), cylindrical corner pillars,
 * subtle room floor meshes, and a ground reference plane using lightweight
 * MeshLambertMaterial with shared material instances and full GPU disposal.
 */

import * as THREE from "three";
import type { Floor, Room, ThemeMode } from "../../api/types";
import { getRoomPolygon, polygonCentroid } from "../../geometry/pointInPolygon";
import { DEFAULT_WALL_HEIGHT_RATIO } from "../../geometry/wallCutaway";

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
  baseColorLight: THREE.Color;
  baseColorDark: THREE.Color;
}

export interface FloorplanSceneHandles {
  root: THREE.Group;
  wallMeshes: Map<string, THREE.Mesh>;
  pillarMeshes: Map<string, THREE.Mesh>;
  roomInfos: Map<string, RoomRenderInfo>;
  bounds: FloorBounds3D;
  setActiveRoomHighlight: (roomId: string | null) => void;
  applyTheme: (theme: ThemeMode) => void;
  dispose: () => void;
}

interface FloorplanThemePalette {
  wallColor: number;
  pillarColor: number;
  groundColor: number;
  defaultRoomFloor: number;
  activeRoomTint: number;
}

const LIGHT_PALETTE: FloorplanThemePalette = {
  wallColor: 0xf1ede5,
  pillarColor: 0xeae4da,
  groundColor: 0xe6e2da,
  defaultRoomFloor: 0xf6f2ea,
  activeRoomTint: 0xdff0e3,
};

const DARK_PALETTE: FloorplanThemePalette = {
  wallColor: 0x3b434f,
  pillarColor: 0x343c47,
  groundColor: 0x1a1e24,
  defaultRoomFloor: 0x262c35,
  activeRoomTint: 0x294034,
};

function parseRoomColors(room: Room): {
  light: THREE.Color;
  dark: THREE.Color;
} {
  const light = new THREE.Color(LIGHT_PALETTE.defaultRoomFloor);
  if (room.floor_color) {
    try {
      light.set(room.floor_color);
    } catch {
      // Keep default light floor color if invalid CSS color string.
    }
  }
  // Derive a calm dark-mode floor color by blending the room tint into dark slate.
  const dark = new THREE.Color(DARK_PALETTE.defaultRoomFloor).lerp(light, 0.14);
  return { light, dark };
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

/**
 * Build Three.js meshes for all walls, corner pillars, room floors, and ground plane.
 *
 * Every wall and pillar geometry is translated by +wallHeight/2 along Y so scaling
 * `mesh.scale.y` anchors cleanly at y = 0.
 */
export function buildFloorplanMeshes(
  floor: Floor,
  initialTheme: ThemeMode,
): FloorplanSceneHandles {
  const root = new THREE.Group();
  root.name = `floorplan_${floor.id}`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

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
  materials.push(wallMaterial, pillarMaterial, groundMaterial);

  const wallHeight = floor.wall_height_m > 0 ? floor.wall_height_m : 2.5;
  const defaultThickness =
    floor.wall_thickness_m > 0 ? floor.wall_thickness_m : 0.15;

  const wallMeshes = new Map<string, THREE.Mesh>();
  const pillarMeshes = new Map<string, THREE.Mesh>();
  const roomInfos = new Map<string, RoomRenderInfo>();

  // Track maximum incident wall thickness per vertex for seamless corner pillars.
  const vertexMaxThickness = new Map<string, number>();

  // 1. Walls
  for (const wall of Object.values(floor.walls)) {
    const a = floor.vertices[wall.start_vertex_id];
    const b = floor.vertices[wall.end_vertex_id];
    if (!a || !b) continue;

    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < 1e-4) continue;

    const thickness = wall.thickness_m ?? defaultThickness;
    for (const vid of [wall.start_vertex_id, wall.end_vertex_id]) {
      const prev = vertexMaxThickness.get(vid) ?? 0;
      if (thickness > prev) vertexMaxThickness.set(vid, thickness);
    }

    const geom = new THREE.BoxGeometry(length, wallHeight, thickness);
    geom.translate(0, wallHeight / 2, 0);
    geometries.push(geom);

    const mesh = new THREE.Mesh(geom, wallMaterial);
    mesh.name = `wall_${wall.id}`;
    mesh.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
    // Align local +X axis with world (dx, 0, dy)
    mesh.rotation.y = -Math.atan2(dy, dx);
    mesh.scale.y = DEFAULT_WALL_HEIGHT_RATIO;
    mesh.userData.wallId = wall.id;

    root.add(mesh);
    wallMeshes.set(wall.id, mesh);
  }

  // 2. Corner pillars (low-poly 10-segment cylinders hide seams at any angle)
  const unitPillarGeom = new THREE.CylinderGeometry(0.5, 0.5, wallHeight, 10);
  unitPillarGeom.translate(0, wallHeight / 2, 0);
  geometries.push(unitPillarGeom);

  for (const [vertexId, thickness] of vertexMaxThickness.entries()) {
    const v = floor.vertices[vertexId];
    if (!v) continue;

    const mesh = new THREE.Mesh(unitPillarGeom, pillarMaterial);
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
    const mat = new THREE.MeshLambertMaterial({
      color: initialTheme === "dark" ? baseColorDark : baseColorLight,
    });
    materials.push(mat);

    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = `room_${room.id}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.002;
    mesh.userData.roomId = room.id;

    root.add(mesh);

    const centroid = polygonCentroid(poly);
    roomInfos.set(room.id, {
      id: room.id,
      name: room.name,
      centroidX: centroid.x,
      centroidZ: centroid.y,
      mesh,
      baseColorLight,
      baseColorDark,
    });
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

  const refreshRoomColors = () => {
    const activeColor = new THREE.Color(
      currentTheme === "dark"
        ? DARK_PALETTE.activeRoomTint
        : LIGHT_PALETTE.activeRoomTint,
    );
    for (const info of roomInfos.values()) {
      const mat = info.mesh.material as THREE.MeshLambertMaterial;
      const base =
        currentTheme === "dark" ? info.baseColorDark : info.baseColorLight;
      if (info.id === activeRoomId) {
        mat.color.copy(base).lerp(activeColor, 0.55);
      } else {
        mat.color.copy(base);
      }
    }
  };

  return {
    root,
    wallMeshes,
    pillarMeshes,
    roomInfos,
    bounds,
    setActiveRoomHighlight(roomId: string | null) {
      if (activeRoomId === roomId) return;
      activeRoomId = roomId;
      refreshRoomColors();
    },
    applyTheme(theme: ThemeMode) {
      currentTheme = theme;
      const p = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
      wallMaterial.color.setHex(p.wallColor);
      pillarMaterial.color.setHex(p.pillarColor);
      groundMaterial.color.setHex(p.groundColor);
      refreshRoomColors();
    },
    dispose() {
      for (const geom of geometries) {
        geom.dispose();
      }
      for (const mat of materials) {
        mat.dispose();
      }
      root.clear();
    },
  };
}
