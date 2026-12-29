import { useCallback, type Dispatch, type SetStateAction } from "react";
import type {
  ClimateSensorKind,
  Floor,
  Flower,
  PlantArchetype,
  PotStyle,
  SaveFloorplanInput,
  UpsertFlowerInput,
  WallOpening,
  WallSegment,
  Zone,
} from "../../api/types";
import {
  type FloorplanGraph,
  addRectangularRoom,
  deleteWall,
  renameRoom,
  roundMeters,
  setWallLength,
} from "../../geometry/planarGraph";
import {
  type Point2D,
  distance2D,
  hasPolygonSelfIntersection,
  polygonArea,
  polygonsOverlap,
} from "../../geometry/pointInPolygon";
import { findValidOpeningOffset } from "../../geometry/wallOpenings";
import type { Translator } from "../../i18n";
import type { EditorTool } from "./EditorToolbar";
import type { EditorSelection } from "./InspectorPanel";

export type ZoneValidationResult = "ok" | "too_small" | "self_intersect" | "overlap";

export interface UseFloorplanMutationsParams {
  t: Translator;
  floor: Floor;
  onSaveFloorplan: (input: SaveFloorplanInput) => Promise<void>;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  setSelection: Dispatch<SetStateAction<EditorSelection>>;
  setActiveTool: Dispatch<SetStateAction<EditorTool>>;
  setZoneError: Dispatch<SetStateAction<string | null>>;
}

export function useFloorplanMutations({
  t,
  floor,
  onSaveFloorplan,
  onUpsertFlower,
  setSelection,
  setActiveTool,
  setZoneError,
}: UseFloorplanMutationsParams) {
  const commitGraph = useCallback(
    (next: FloorplanGraph) => {
      void onSaveFloorplan({
        floor_id: floor.id,
        vertices: next.vertices,
        walls: next.walls,
        rooms: next.rooms,
        zones: floor.zones ?? {},
        north_angle_deg: floor.north_angle_deg ?? 0,
      });
    },
    [floor.id, floor.zones, floor.north_angle_deg, onSaveFloorplan],
  );

  const commitWalls = useCallback(
    (nextWalls: Record<string, WallSegment>) => {
      void onSaveFloorplan({
        floor_id: floor.id,
        vertices: floor.vertices,
        walls: nextWalls,
        rooms: floor.rooms,
        zones: floor.zones ?? {},
        north_angle_deg: floor.north_angle_deg ?? 0,
      });
    },
    [floor.id, floor.vertices, floor.rooms, floor.zones, floor.north_angle_deg, onSaveFloorplan],
  );

  const commitZones = useCallback(
    (nextZones: Record<string, Zone>) => {
      void onSaveFloorplan({
        floor_id: floor.id,
        vertices: floor.vertices,
        walls: floor.walls,
        rooms: floor.rooms,
        zones: nextZones,
      });
    },
    [floor.id, floor.vertices, floor.walls, floor.rooms, onSaveFloorplan],
  );

  const handleSetNorthAngle = useCallback(
    (nextAngleDeg: number) => {
      void onSaveFloorplan({
        floor_id: floor.id,
        vertices: floor.vertices,
        walls: floor.walls,
        rooms: floor.rooms,
        zones: floor.zones ?? {},
        north_angle_deg: nextAngleDeg,
      });
    },
    [floor.id, floor.vertices, floor.walls, floor.rooms, floor.zones, onSaveFloorplan],
  );

  const handleUpdateOpening = useCallback(
    (wallId: string, updated: WallOpening) => {
      const wall = floor.walls[wallId];
      if (!wall) return;
      const a = floor.vertices[wall.start_vertex_id];
      const b = floor.vertices[wall.end_vertex_id];
      if (!a || !b) return;
      const wallLen = distance2D(a, b);
      const siblings = wall.openings ?? [];
      const validOffset = findValidOpeningOffset(
        updated.offset_m,
        updated.width_m,
        wallLen,
        siblings,
        updated.id,
      );
      if (validOffset === null) return;
      const nextOpenings = siblings.map((op) =>
        op.id === updated.id ? { ...updated, offset_m: validOffset } : op,
      );
      commitWalls({
        ...floor.walls,
        [wallId]: { ...wall, openings: nextOpenings },
      });
    },
    [floor.walls, floor.vertices, commitWalls],
  );

  const handleDeleteOpening = useCallback(
    (wallId: string, openingId: string) => {
      const wall = floor.walls[wallId];
      if (!wall) return;
      const nextOpenings = (wall.openings ?? []).filter((op) => op.id !== openingId);
      const nextWall: WallSegment = { ...wall };
      if (nextOpenings.length > 0) {
        nextWall.openings = nextOpenings;
      } else {
        delete nextWall.openings;
      }
      commitWalls({ ...floor.walls, [wallId]: nextWall });
      setSelection((prev) =>
        prev?.kind === "opening" && prev.wallId === wallId && prev.id === openingId ? null : prev,
      );
    },
    [floor.walls, commitWalls, setSelection],
  );

  const handleSetWallColor = useCallback(
    (wallId: string, color: string | undefined) => {
      const wall = floor.walls[wallId];
      if (!wall) return;
      const nextWall: WallSegment = { ...wall };
      if (color) {
        nextWall.color = color;
      } else {
        delete nextWall.color;
      }
      commitWalls({ ...floor.walls, [wallId]: nextWall });
    },
    [floor.walls, commitWalls],
  );

  const handleResizeWall = useCallback(
    (wallId: string, lengthM: number, keepRect: boolean) => {
      commitGraph(
        setWallLength(floor, wallId, lengthM, {
          keepRectangleAligned: keepRect,
        }),
      );
    },
    [floor, commitGraph],
  );

  const handleDeleteWall = useCallback(
    (wallId: string) => {
      commitGraph(deleteWall(floor, wallId));
      setSelection(null);
    },
    [floor, commitGraph, setSelection],
  );

  const handleRenameRoom = useCallback(
    (roomId: string, name: string) => {
      commitGraph(renameRoom(floor, roomId, name));
    },
    [floor, commitGraph],
  );

  const handleSetRoomColor = useCallback(
    (roomId: string, color: string | undefined) => {
      const room = floor.rooms[roomId];
      if (!room) return;
      const nextRoom = { ...room };
      if (color) {
        nextRoom.floor_color = color;
      } else {
        delete nextRoom.floor_color;
      }
      void onSaveFloorplan({
        floor_id: floor.id,
        vertices: floor.vertices,
        walls: floor.walls,
        rooms: { ...floor.rooms, [roomId]: nextRoom },
        zones: floor.zones ?? {},
      });
    },
    [floor.id, floor.vertices, floor.walls, floor.rooms, floor.zones, onSaveFloorplan],
  );

  const handleSetRoomClimate = useCallback(
    (roomId: string, kind: ClimateSensorKind, entityId: string | null) => {
      const room = floor.rooms[roomId];
      if (!room) return;
      const nextRoom = { ...room };
      const field = kind === "temperature" ? "temperature_entity_id" : "humidity_entity_id";
      if (entityId) {
        nextRoom[field] = entityId;
      } else {
        delete nextRoom[field];
      }
      void onSaveFloorplan({
        floor_id: floor.id,
        vertices: floor.vertices,
        walls: floor.walls,
        rooms: { ...floor.rooms, [roomId]: nextRoom },
        zones: floor.zones ?? {},
      });
    },
    [floor.id, floor.vertices, floor.walls, floor.rooms, floor.zones, onSaveFloorplan],
  );

  const validateZonePoints = useCallback(
    (points: Point2D[], excludeZoneId?: string): ZoneValidationResult => {
      if (points.length < 3 || polygonArea(points) < 0.04) {
        return "too_small";
      }
      if (hasPolygonSelfIntersection(points)) {
        return "self_intersect";
      }
      for (const [zid, existing] of Object.entries(floor.zones ?? {})) {
        if (zid === excludeZoneId) continue;
        if (polygonsOverlap(points, existing.points)) {
          return "overlap";
        }
      }
      return "ok";
    },
    [floor.zones],
  );

  const zoneValidationMessage = useCallback(
    (code: Exclude<ZoneValidationResult, "ok">): string => {
      if (code === "overlap") return t("editor.zoneOverlapError");
      if (code === "self_intersect") return t("editor.zoneSelfIntersectError");
      return t("editor.zoneTooSmallError");
    },
    [t],
  );

  const commitNewZone = useCallback(
    (points: Point2D[]): boolean => {
      const rounded = points.map((p) => ({
        x: roundMeters(p.x),
        y: roundMeters(p.y),
      }));
      const status = validateZonePoints(rounded);
      if (status !== "ok") {
        setZoneError(zoneValidationMessage(status));
        return false;
      }
      const existingZones = floor.zones ?? {};
      const id = `zone_${Math.random().toString(36).slice(2, 10)}`;
      const nextNum = Object.keys(existingZones).length + 1;
      const newZone: Zone = {
        id,
        name: `${t("editor.defaultZoneName")} ${nextNum}`,
        points: rounded,
      };
      commitZones({ ...existingZones, [id]: newZone });
      setZoneError(null);
      setSelection({ kind: "zone", id });
      setActiveTool("select");
      return true;
    },
    [
      floor.zones,
      validateZonePoints,
      zoneValidationMessage,
      commitZones,
      setZoneError,
      setSelection,
      setActiveTool,
      t,
    ],
  );

  const handleUpdateZone = useCallback(
    (updated: Zone): boolean => {
      const rounded = updated.points.map((p) => ({
        x: roundMeters(p.x),
        y: roundMeters(p.y),
      }));
      const status = validateZonePoints(rounded, updated.id);
      if (status !== "ok") {
        setZoneError(zoneValidationMessage(status));
        return false;
      }
      commitZones({
        ...(floor.zones ?? {}),
        [updated.id]: { ...updated, points: rounded },
      });
      setZoneError(null);
      return true;
    },
    [floor.zones, validateZonePoints, zoneValidationMessage, commitZones, setZoneError],
  );

  const handleDeleteZone = useCallback(
    (zoneId: string) => {
      const next = { ...(floor.zones ?? {}) };
      delete next[zoneId];
      commitZones(next);
      setZoneError(null);
      setSelection((prev) => (prev?.kind === "zone" && prev.id === zoneId ? null : prev));
    },
    [floor.zones, commitZones, setZoneError, setSelection],
  );

  const handleAddExactRoom = useCallback(
    (widthM: number, depthM: number, name: string) => {
      const verts = Object.values(floor.vertices);
      let x0 = 0;
      let y0 = 0;
      if (verts.length > 0) {
        x0 = Math.max(...verts.map((v) => v.x));
        y0 = Math.min(...verts.map((v) => v.y));
      }
      commitGraph(addRectangularRoom(floor, x0, y0, widthM, depthM, name || undefined));
    },
    [floor, commitGraph],
  );

  const handleUpdateFlower = useCallback(
    (
      flower: Flower,
      patch: {
        name?: string;
        diameter_m?: number;
        height_m?: number;
        z?: number;
        plant_archetype?: PlantArchetype | null;
        pot_style?: PotStyle | null;
        pot_color?: string | null;
      },
    ) => {
      void onUpsertFlower({
        flower_id: flower.id,
        floor_id: flower.floor_id,
        name: patch.name ?? flower.name,
        species: flower.species ?? null,
        x: flower.x,
        y: flower.y,
        z: patch.z ?? flower.z,
        diameter_m: patch.diameter_m ?? flower.diameter_m,
        height_m: patch.height_m ?? flower.height_m ?? null,
        watering_interval_days: flower.watering_interval_days,
        adaptive_watering_enabled: Boolean(flower.adaptive_watering_enabled),
        auto_water_detection_enabled: Boolean(flower.auto_water_detection_enabled),
        due_soon_hours: flower.due_soon_hours,
        moisture_entity_id: flower.moisture_entity_id,
        moisture_low_threshold: flower.moisture_low_threshold,
        care_info: flower.care_info,
        nfc_tag_id: flower.nfc_tag_id ?? null,
        plant_archetype:
          patch.plant_archetype !== undefined
            ? patch.plant_archetype
            : (flower.plant_archetype ?? null),
        pot_style: patch.pot_style !== undefined ? patch.pot_style : (flower.pot_style ?? null),
        pot_color: patch.pot_color !== undefined ? patch.pot_color : (flower.pot_color ?? null),
      });
    },
    [onUpsertFlower],
  );

  return {
    commitGraph,
    commitWalls,
    commitZones,
    handleSetNorthAngle,
    handleUpdateOpening,
    handleDeleteOpening,
    handleSetWallColor,
    handleResizeWall,
    handleDeleteWall,
    handleRenameRoom,
    handleSetRoomColor,
    handleSetRoomClimate,
    validateZonePoints,
    commitNewZone,
    handleUpdateZone,
    handleDeleteZone,
    handleAddExactRoom,
    handleUpdateFlower,
  };
}
