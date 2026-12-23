import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { DEFAULT_FLOWER_DIAMETER_M } from "../../api/status";
import type {
  BinarySensorOption,
  ClimateSensorKind,
  ClimateSensorOption,
  ComputedFlowerStatus,
  Floor,
  Flower,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  SaveFloorplanInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WallOpening,
  WallOpeningKind,
  WallSegment,
  Zone,
  ZoneClimateReadings,
} from "../../api/types";
import {
  type FloorplanGraph,
  addRectangularRoom,
  addWall,
  computePointAtLengthAndAngle,
  deleteWall,
  moveVertex,
  renameRoom,
  roundMeters,
  setWallLength,
} from "../../geometry/planarGraph";
import {
  type Point2D,
  distance2D,
  getRoomPolygon,
  hasPolygonSelfIntersection,
  polygonArea,
  polygonCentroid,
  polygonsOverlap,
  projectPointToSegment,
} from "../../geometry/pointInPolygon";
import {
  DEFAULT_OPENING_DIMENSIONS,
  clampOpeningOffset,
  createDefaultOpening,
  findValidOpeningOffset,
} from "../../geometry/wallOpenings";
import {
  computePlacedFlowerZ,
  computePlacedPlaceableZ,
  computeSnappedFlowerZ,
  computeSnappedPlaceableZ,
  snapAngleRad,
  snapFurnitureToWall,
} from "../../geometry/furnitureSnap";
import { getFurnitureItem } from "../../furniture/catalog";
import type { Translator } from "../../i18n";
import { CompassWidget } from "./CompassWidget";
import {
  EditorToolbar,
  type EditorTool,
  type ZoneDrawMode,
} from "./EditorToolbar";
import { FurnitureCatalogBar } from "./FurnitureCatalogBar";
import { FurnitureSymbol2D } from "./FurnitureSymbol2D";
import { InspectorPanel, type EditorSelection } from "./InspectorPanel";
import { WallOpeningSymbol2D } from "./WallOpeningSymbol2D";

const BASE_PX_PER_METER = 80;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;
const VERTEX_SNAP_PX = 12;

export interface FloorplanEditor2DProps {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  placeables?: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  openingStates?: Record<string, OpeningStateReading>;
  temperatureSensors: ClimateSensorOption[];
  humiditySensors: ClimateSensorOption[];
  openingSensors?: BinarySensorOption[];
  onSaveFloorplan: (input: SaveFloorplanInput) => Promise<void>;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onDeleteFlower: (flowerId: string) => Promise<void>;
  onUpsertPlaceable?: (
    input: UpsertPlaceableInput,
  ) => Promise<PlaceableItem | null>;
  onDeletePlaceable?: (placeableId: string) => Promise<void>;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onWaterFlower: (flowerId: string) => Promise<void>;
  onOpenFlowerMenu: (
    flowerId: string,
    anchor: { x: number; y: number },
  ) => void;
  onOpenFlowerDetails: (flowerId: string) => void;
  isDevMode: boolean;
  onResetDemo?: () => void;
}

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

function snapCoord(value: number, gridSnap: boolean, fine: boolean): number {
  if (!gridSnap) return roundMeters(value);
  const step = fine ? 0.01 : 0.1;
  return roundMeters(Math.round(value / step) * step);
}

function statusStrokeVar(state: ComputedFlowerStatus["state"] | undefined): string {
  if (state === "overdue") return "var(--fm-status-overdue)";
  if (state === "due_soon") return "var(--fm-status-due)";
  if (state === "ok") return "var(--fm-status-ok)";
  return "var(--fm-status-unknown)";
}

export function FloorplanEditor2D({
  t,
  floor,
  flowers,
  placeables = [],
  flowerStatuses,
  roomClimate,
  zoneClimate,
  openingStates = {},
  temperatureSensors,
  humiditySensors,
  openingSensors = [],
  onSaveFloorplan,
  onUpsertFlower,
  onDeleteFlower,
  onUpsertPlaceable,
  onDeletePlaceable,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onWaterFlower,
  onOpenFlowerMenu,
  onOpenFlowerDetails,
  isDevMode,
  onResetDemo,
}: FloorplanEditor2DProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewport, setViewport] = useState({ width: 900, height: 600 });
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 80, y: 60 });

  const [activeTool, setActiveTool] = useState<EditorTool>("select");
  const [selectedCatalogId, setSelectedCatalogId] = useState("dining_table");
  const [openingKind, setOpeningKind] = useState<WallOpeningKind>("window");
  const [zoneDrawMode, setZoneDrawMode] = useState<ZoneDrawMode>("rect");
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [gridSnap, setGridSnap] = useState(true);
  const [selection, setSelection] = useState<EditorSelection>(null);

  // Interactive drawing / dragging states
  const [wallAnchor, setWallAnchor] = useState<Point2D | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [typedLength, setTypedLength] = useState("");
  const [roomDrag, setRoomDrag] = useState<{
    start: Point2D;
    current: Point2D;
  } | null>(null);
  const [zoneRectDrag, setZoneRectDrag] = useState<{
    start: Point2D;
    current: Point2D;
  } | null>(null);
  const [zonePolyDraft, setZonePolyDraft] = useState<Point2D[]>([]);
  const [draggingZoneVertex, setDraggingZoneVertex] = useState<{
    zoneId: string;
    index: number;
    points: Point2D[];
  } | null>(null);
  const [draggingZoneBody, setDraggingZoneBody] = useState<{
    zoneId: string;
    origPoints: Point2D[];
    startWorld: Point2D;
    points: Point2D[];
  } | null>(null);
  const [panDrag, setPanDrag] = useState<{
    startScreenX: number;
    startScreenY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const [draggingFlower, setDraggingFlower] = useState<{
    flower: Flower;
    x: number;
    y: number;
    startClientX: number;
    startClientY: number;
  } | null>(null);
  const [draggingFurniture, setDraggingFurniture] = useState<{
    item: PlaceableItem;
    x: number;
    y: number;
    rotationRad: number;
    snappedWallId?: string;
    offsetX: number;
    offsetY: number;
    startClientX: number;
    startClientY: number;
  } | null>(null);
  const [rotatingFurniture, setRotatingFurniture] = useState<{
    item: PlaceableItem;
    rotationRad: number;
  } | null>(null);
  const [draggingVertex, setDraggingVertex] = useState<{
    vertexId: string;
    x: number;
    y: number;
  } | null>(null);
  const [draggingOpening, setDraggingOpening] = useState<{
    wallId: string;
    openingId: string;
    origOffset: number;
    currentOffset: number;
  } | null>(null);
  const [hoverOpeningPreview, setHoverOpeningPreview] = useState<{
    wallId: string;
    opening: WallOpening;
    valid: boolean;
  } | null>(null);

  const scale = BASE_PX_PER_METER * zoom;

  const worldToScreen = useCallback(
    (wx: number, wy: number) => ({
      x: wx * scale + pan.x,
      y: wy * scale + pan.y,
    }),
    [scale, pan],
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number): Point2D => ({
      x: (sx - pan.x) / scale,
      y: (sy - pan.y) / scale,
    }),
    [scale, pan],
  );

  const fitView = useCallback(() => {
    const verts = Object.values(floor.vertices);
    if (verts.length === 0) {
      setZoom(1.0);
      setPan({ x: Math.round(viewport.width * 0.2), y: Math.round(viewport.height * 0.2) });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const v of verts) {
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
    }
    const worldW = Math.max(2, maxX - minX);
    const worldH = Math.max(2, maxY - minY);
    const pad = 72;
    const availW = Math.max(200, viewport.width - pad * 2);
    const availH = Math.max(200, viewport.height - pad * 2);
    const nextZoom = clampZoom(
      Math.min(availW / (worldW * BASE_PX_PER_METER), availH / (worldH * BASE_PX_PER_METER), 1.35),
    );
    const nextScale = BASE_PX_PER_METER * nextZoom;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setZoom(nextZoom);
    setPan({
      x: viewport.width / 2 - cx * nextScale,
      y: viewport.height / 2 - cy * nextScale,
    });
  }, [floor.vertices, viewport.width, viewport.height]);

  // Track SVG container size
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Re-fit view and clear transient tool state when switching floors
  const lastFittedFloorRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastFittedFloorRef.current !== floor.id) {
      lastFittedFloorRef.current = floor.id;
      setSelection(null);
      setWallAnchor(null);
      setTypedLength("");
      setRoomDrag(null);
      setZoneRectDrag(null);
      setZonePolyDraft([]);
      setZoneError(null);
      setDraggingOpening(null);
      setHoverOpeningPreview(null);
      fitView();
    }
  }, [floor.id, fitView]);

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
    [
      floor.id,
      floor.vertices,
      floor.rooms,
      floor.zones,
      floor.north_angle_deg,
      onSaveFloorplan,
    ],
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
    [
      floor.id,
      floor.vertices,
      floor.walls,
      floor.rooms,
      floor.zones,
      onSaveFloorplan,
    ],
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
      const field =
        kind === "temperature" ? "temperature_entity_id" : "humidity_entity_id";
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

  const handleDeleteOpening = useCallback(
    (wallId: string, openingId: string) => {
      const wall = floor.walls[wallId];
      if (!wall) return;
      const nextOpenings = (wall.openings ?? []).filter(
        (op) => op.id !== openingId,
      );
      const nextWall: WallSegment = { ...wall };
      if (nextOpenings.length > 0) {
        nextWall.openings = nextOpenings;
      } else {
        delete nextWall.openings;
      }
      commitWalls({ ...floor.walls, [wallId]: nextWall });
      setSelection((prev) =>
        prev?.kind === "opening" &&
        prev.wallId === wallId &&
        prev.id === openingId
          ? null
          : prev,
      );
    },
    [floor.walls, commitWalls],
  );

  // Find the nearest wall to a screen coordinate for placing/dragging openings
  const findNearestWallForOpening = useCallback(
    (sx: number, sy: number, fine: boolean) => {
      const rawWorld = screenToWorld(sx, sy);
      let best: {
        wall: WallSegment;
        start: Point2D;
        end: Point2D;
        wallLen: number;
        offsetM: number;
        pxDist: number;
      } | null = null;

      for (const wall of Object.values(floor.walls)) {
        const a = floor.vertices[wall.start_vertex_id];
        const b = floor.vertices[wall.end_vertex_id];
        if (!a || !b) continue;
        const wallLen = distance2D(a, b);
        if (wallLen < 0.2) continue;
        const proj = projectPointToSegment(rawWorld, a, b);
        const pxDist = proj.distance * scale;
        const thicknessPx = Math.max(
          4,
          (wall.thickness_m ?? floor.wall_thickness_m) * scale,
        );
        const maxDist = Math.max(thicknessPx / 2 + 14, 22);
        if (pxDist <= maxDist && (!best || pxDist < best.pxDist)) {
          const rawOffset = proj.t * wallLen;
          best = {
            wall,
            start: a,
            end: b,
            wallLen,
            offsetM: snapCoord(rawOffset, gridSnap, fine),
            pxDist,
          };
        }
      }
      return best;
    },
    [floor.walls, floor.vertices, floor.wall_thickness_m, scale, screenToWorld, gridSnap],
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

  const validateZonePoints = useCallback(
    (
      points: Point2D[],
      excludeZoneId?: string,
    ): "ok" | "too_small" | "self_intersect" | "overlap" => {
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
    (code: "too_small" | "self_intersect" | "overlap"): string => {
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
    [floor.zones, validateZonePoints, zoneValidationMessage, commitZones],
  );

  const handleDeleteZone = useCallback(
    (zoneId: string) => {
      const next = { ...(floor.zones ?? {}) };
      delete next[zoneId];
      commitZones(next);
      setZoneError(null);
      setSelection((prev) =>
        prev?.kind === "zone" && prev.id === zoneId ? null : prev,
      );
    },
    [floor.zones, commitZones],
  );

  // Snap a screen-space pointer position to an existing vertex (12px radius) or meter grid
  const resolveSnappedPoint = useCallback(
    (clientX: number, clientY: number, shiftKey: boolean, ignoreVertexId?: string): Point2D => {
      const rect = svgRef.current?.getBoundingClientRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      const raw = screenToWorld(sx, sy);

      // 1. Check screen-space vertex snap (12 px)
      let closestVert: Point2D | null = null;
      let closestPx = VERTEX_SNAP_PX;
      for (const v of Object.values(floor.vertices)) {
        if (v.id === ignoreVertexId) continue;
        const sv = worldToScreen(v.x, v.y);
        const pxDist = Math.hypot(sv.x - sx, sv.y - sy);
        if (pxDist <= closestPx) {
          closestPx = pxDist;
          closestVert = { x: v.x, y: v.y };
        }
      }
      if (closestVert) return closestVert;

      // 2. Grid snap (0.1 m default, 0.01 m with Shift)
      return {
        x: snapCoord(raw.x, gridSnap, shiftKey),
        y: snapCoord(raw.y, gridSnap, shiftKey),
      };
    },
    [floor.vertices, gridSnap, screenToWorld, worldToScreen],
  );

  // Keyboard shortcuts: live meter length typing while drawing wall + Esc/Delete
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === "z" && !e.shiftKey && onUndo && canUndo) {
          e.preventDefault();
          onUndo();
          return;
        }
        if (((key === "z" && e.shiftKey) || key === "y") && onRedo && canRedo) {
          e.preventDefault();
          onRedo();
          return;
        }
      }

      if (e.key === "Escape") {
        setWallAnchor(null);
        setTypedLength("");
        setRoomDrag(null);
        setZoneRectDrag(null);
        setZonePolyDraft([]);
        setZoneError(null);
        setDraggingOpening(null);
        setHoverOpeningPreview(null);
        setSelection(null);
        return;
      }

      if (
        activeTool === "zone" &&
        zoneDrawMode === "polygon" &&
        e.key === "Enter" &&
        zonePolyDraft.length >= 3
      ) {
        e.preventDefault();
        if (commitNewZone(zonePolyDraft)) {
          setZonePolyDraft([]);
        }
        return;
      }

      if (activeTool === "wall" && wallAnchor) {
        if (/^[0-9.]$/.test(e.key)) {
          if (e.key === "." && typedLength.includes(".")) return;
          e.preventDefault();
          setTypedLength((prev) => prev + e.key);
          return;
        }
        if (e.key === "Backspace" && typedLength.length > 0) {
          e.preventDefault();
          setTypedLength((prev) => prev.slice(0, -1));
          return;
        }
        if (e.key === "Enter" && typedLength.length > 0) {
          e.preventDefault();
          const lenM = Number.parseFloat(typedLength);
          if (Number.isFinite(lenM) && lenM >= 0.05) {
            const targetPt = computePointAtLengthAndAngle(
              wallAnchor,
              cursorWorld ?? { x: wallAnchor.x + 1, y: wallAnchor.y },
              lenM,
            );
            const next = addWall(floor, wallAnchor, targetPt);
            commitGraph(next);
            setWallAnchor(targetPt);
          }
          setTypedLength("");
          return;
        }
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selection) {
        if (selection.kind === "wall") {
          commitGraph(deleteWall(floor, selection.id));
          setSelection(null);
        } else if (selection.kind === "opening") {
          handleDeleteOpening(selection.wallId, selection.id);
        } else if (selection.kind === "zone") {
          handleDeleteZone(selection.id);
        } else if (selection.kind === "furniture") {
          if (onDeletePlaceable) {
            void onDeletePlaceable(selection.id);
          }
          setSelection(null);
        } else if (selection.kind === "flower") {
          void onDeleteFlower(selection.id);
          setSelection(null);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeTool,
    zoneDrawMode,
    zonePolyDraft,
    commitNewZone,
    handleDeleteZone,
    handleDeleteOpening,
    wallAnchor,
    typedLength,
    cursorWorld,
    floor,
    commitGraph,
    selection,
    onDeleteFlower,
    onDeletePlaceable,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
  ]);

  const handleWheel = (e: ReactWheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const worldBefore = screenToWorld(sx, sy);

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const nextZoom = clampZoom(zoom * factor);
    const nextScale = BASE_PX_PER_METER * nextZoom;
    setZoom(nextZoom);
    setPan({
      x: sx - worldBefore.x * nextScale,
      y: sy - worldBefore.y * nextScale,
    });
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Middle-click pans in any tool
    if (e.button === 1) {
      e.preventDefault();
      setPanDrag({
        startScreenX: sx,
        startScreenY: sy,
        origPanX: pan.x,
        origPanY: pan.y,
      });
      return;
    }

    if (e.button !== 0) return;

    const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);

    if (activeTool === "wall") {
      if (!wallAnchor) {
        setWallAnchor(pt);
        setCursorWorld(pt);
      } else if (distance2D(wallAnchor, pt) >= 0.02) {
        const next = addWall(floor, wallAnchor, pt);
        commitGraph(next);
        setWallAnchor(pt);
        setTypedLength("");
      }
      return;
    }

    if (activeTool === "opening") {
      const hit = findNearestWallForOpening(sx, sy, e.shiftKey);
      if (!hit) return;
      const widthM = DEFAULT_OPENING_DIMENSIONS[openingKind].width_m;
      const validOffset = findValidOpeningOffset(
        hit.offsetM,
        widthM,
        hit.wallLen,
        hit.wall.openings ?? [],
      );
      if (validOffset === null) return;
      const id = `op_${Math.random().toString(36).slice(2, 10)}`;
      const created = createDefaultOpening(id, openingKind, validOffset);
      commitWalls({
        ...floor.walls,
        [hit.wall.id]: {
          ...hit.wall,
          openings: [...(hit.wall.openings ?? []), created],
        },
      });
      setSelection({ kind: "opening", wallId: hit.wall.id, id: created.id });
      setHoverOpeningPreview(null);
      return;
    }

    if (activeTool === "room") {
      setRoomDrag({ start: pt, current: pt });
      return;
    }

    if (activeTool === "zone") {
      setZoneError(null);
      if (zoneDrawMode === "rect") {
        setZoneRectDrag({ start: pt, current: pt });
      } else {
        // Close polygon if clicking near first vertex (with >= 3 points)
        if (zonePolyDraft.length >= 3) {
          const firstScreen = worldToScreen(
            zonePolyDraft[0]!.x,
            zonePolyDraft[0]!.y,
          );
          if (Math.hypot(firstScreen.x - sx, firstScreen.y - sy) <= 14) {
            if (commitNewZone(zonePolyDraft)) {
              setZonePolyDraft([]);
            }
            return;
          }
        }
        const last = zonePolyDraft[zonePolyDraft.length - 1];
        if (!last || distance2D(last, pt) >= 0.05) {
          setZonePolyDraft((prev) => [...prev, pt]);
        }
      }
      return;
    }

    if (activeTool === "furniture") {
      const catalog = getFurnitureItem(selectedCatalogId);
      if (catalog && onUpsertPlaceable) {
        const wallSnap =
          catalog.defaultCanWallMount && !e.shiftKey
            ? snapFurnitureToWall({
                x: pt.x,
                y: pt.y,
                depth_m: catalog.defaultDepthM,
                floor,
              })
            : { snapped: false, x: pt.x, y: pt.y };
        const initialZ = computePlacedPlaceableZ({
          x: wallSnap.x,
          y: wallSnap.y,
          placeables,
          defaultElevationM: catalog.defaultElevationM,
          snapToFurnitureSurface: Boolean(catalog.snapToFurnitureSurface) && !e.shiftKey,
          wallSnapped: wallSnap.snapped,
        });
        void onUpsertPlaceable({
          kind: "furniture",
          floor_id: floor.id,
          catalog_id: catalog.id,
          x: wallSnap.x,
          y: wallSnap.y,
          z: initialZ,
          rotation_rad: wallSnap.snapped ? (wallSnap.rotation_rad ?? 0) : 0,
          width_m: catalog.defaultWidthM,
          depth_m: catalog.defaultDepthM,
          height_m: catalog.defaultHeightM,
          color: catalog.defaultColor,
          can_place_flowers: catalog.defaultCanPlaceFlowers,
          can_wall_mount: catalog.defaultCanWallMount,
        }).then((created) => {
          if (created) {
            setSelection({ kind: "furniture", id: created.id });
            setActiveTool("select");
          }
        });
      }
      return;
    }

    if (activeTool === "flower") {
      const nextNum = flowers.length + 1;
      const snappedZ = computePlacedFlowerZ(pt.x, pt.y, placeables);
      void onUpsertFlower({
        floor_id: floor.id,
        name: `${t("editor.defaultFlowerName")} ${nextNum}`,
        x: pt.x,
        y: pt.y,
        z: snappedZ,
        diameter_m: DEFAULT_FLOWER_DIAMETER_M,
      }).then((created) => {
        if (created) {
          setSelection({ kind: "flower", id: created.id });
          setActiveTool("select");
        }
      });
      return;
    }

    // Select tool on background: clear selection & start pan
    setSelection(null);
    setPanDrag({
      startScreenX: sx,
      startScreenY: sy,
      origPanX: pan.x,
      origPanY: pan.y,
    });
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (panDrag) {
      setPan({
        x: panDrag.origPanX + (sx - panDrag.startScreenX),
        y: panDrag.origPanY + (sy - panDrag.startScreenY),
      });
      return;
    }

    if (draggingFlower) {
      const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
      setDraggingFlower({ ...draggingFlower, x: pt.x, y: pt.y });
      return;
    }

    if (draggingFurniture) {
      const raw = screenToWorld(sx, sy);
      const rawX = raw.x + draggingFurniture.offsetX;
      const rawY = raw.y + draggingFurniture.offsetY;
      if (draggingFurniture.item.can_wall_mount && !e.shiftKey) {
        const wallSnap = snapFurnitureToWall({
          x: rawX,
          y: rawY,
          depth_m: draggingFurniture.item.depth_m,
          floor,
        });
        if (wallSnap.snapped) {
          setDraggingFurniture({
            ...draggingFurniture,
            x: wallSnap.x,
            y: wallSnap.y,
            rotationRad:
              wallSnap.rotation_rad ?? draggingFurniture.item.rotation_rad,
            snappedWallId: wallSnap.wallId,
          });
          return;
        }
      }
      const nextX = snapCoord(rawX, gridSnap, e.shiftKey);
      const nextY = snapCoord(rawY, gridSnap, e.shiftKey);
      setDraggingFurniture({
        ...draggingFurniture,
        x: nextX,
        y: nextY,
        rotationRad: draggingFurniture.item.rotation_rad,
        snappedWallId: undefined,
      });
      return;
    }

    if (rotatingFurniture) {
      const raw = screenToWorld(sx, sy);
      const angle = Math.atan2(
        raw.y - rotatingFurniture.item.y,
        raw.x - rotatingFurniture.item.x,
      );
      // Handle sits at local -Y (angle = -PI/2), so add PI/2
      const rot = snapAngleRad(angle + Math.PI / 2, e.shiftKey ? 1 : 15);
      setRotatingFurniture({ ...rotatingFurniture, rotationRad: rot });
      return;
    }

    if (draggingOpening) {
      const { wallId, openingId, origOffset, currentOffset } = draggingOpening;
      setDraggingOpening(null);
      if (currentOffset !== origOffset) {
        const wall = floor.walls[wallId];
        const opening = wall?.openings?.find((op) => op.id === openingId);
        if (opening) {
          handleUpdateOpening(wallId, { ...opening, offset_m: currentOffset });
        }
      }
    }

    if (draggingVertex) {
      const pt = resolveSnappedPoint(
        e.clientX,
        e.clientY,
        e.shiftKey,
        draggingVertex.vertexId,
      );
      setDraggingVertex({ ...draggingVertex, x: pt.x, y: pt.y });
      return;
    }

    if (draggingZoneVertex) {
      const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
      const nextPoints = draggingZoneVertex.points.map((p, i) =>
        i === draggingZoneVertex.index ? pt : p,
      );
      setDraggingZoneVertex({ ...draggingZoneVertex, points: nextPoints });
      return;
    }

    if (draggingZoneBody) {
      const raw = screenToWorld(sx, sy);
      const rawDx = raw.x - draggingZoneBody.startWorld.x;
      const rawDy = raw.y - draggingZoneBody.startWorld.y;
      const dx = gridSnap ? snapCoord(rawDx, true, e.shiftKey) : roundMeters(rawDx);
      const dy = gridSnap ? snapCoord(rawDy, true, e.shiftKey) : roundMeters(rawDy);
      const nextPoints = draggingZoneBody.origPoints.map((p) => ({
        x: roundMeters(p.x + dx),
        y: roundMeters(p.y + dy),
      }));
      setDraggingZoneBody({ ...draggingZoneBody, points: nextPoints });
      return;
    }

    if (draggingOpening) {
      const wall = floor.walls[draggingOpening.wallId];
      const a = wall ? floor.vertices[wall.start_vertex_id] : undefined;
      const b = wall ? floor.vertices[wall.end_vertex_id] : undefined;
      const opening = wall?.openings?.find(
        (op) => op.id === draggingOpening.openingId,
      );
      if (wall && a && b && opening) {
        const wallLen = distance2D(a, b);
        const rawWorld = screenToWorld(sx, sy);
        const proj = projectPointToSegment(rawWorld, a, b);
        const desired = snapCoord(proj.t * wallLen, gridSnap, e.shiftKey);
        const validOffset = findValidOpeningOffset(
          desired,
          opening.width_m,
          wallLen,
          wall.openings ?? [],
          opening.id,
        );
        if (validOffset !== null && validOffset !== draggingOpening.currentOffset) {
          setDraggingOpening({ ...draggingOpening, currentOffset: validOffset });
        }
      }
      return;
    }

    const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
    setCursorWorld(pt);

    if (activeTool === "opening") {
      const hit = findNearestWallForOpening(sx, sy, e.shiftKey);
      if (!hit) {
        setHoverOpeningPreview(null);
      } else {
        const widthM = DEFAULT_OPENING_DIMENSIONS[openingKind].width_m;
        const validOffset = findValidOpeningOffset(
          hit.offsetM,
          widthM,
          hit.wallLen,
          hit.wall.openings ?? [],
        );
        const previewOffset =
          validOffset ?? clampOpeningOffset(hit.offsetM, widthM, hit.wallLen);
        if (previewOffset !== null) {
          setHoverOpeningPreview({
            wallId: hit.wall.id,
            opening: createDefaultOpening("preview", openingKind, previewOffset),
            valid: validOffset !== null,
          });
        } else {
          setHoverOpeningPreview({
            wallId: hit.wall.id,
            opening: createDefaultOpening(
              "preview",
              openingKind,
              roundMeters(hit.wallLen / 2),
              { width_m: Math.min(widthM, Math.max(0.2, hit.wallLen - 0.1)) },
            ),
            valid: false,
          });
        }
      }
      return;
    }

    if (roomDrag) {
      setRoomDrag({ ...roomDrag, current: pt });
    }
    if (zoneRectDrag) {
      setZoneRectDrag({ ...zoneRectDrag, current: pt });
    }
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (panDrag) {
      setPanDrag(null);
    }

    if (roomDrag) {
      const w = Math.abs(roomDrag.current.x - roomDrag.start.x);
      const d = Math.abs(roomDrag.current.y - roomDrag.start.y);
      if (w >= 0.2 && d >= 0.2) {
        const x0 = Math.min(roomDrag.start.x, roomDrag.current.x);
        const y0 = Math.min(roomDrag.start.y, roomDrag.current.y);
        commitGraph(addRectangularRoom(floor, x0, y0, w, d));
      }
      setRoomDrag(null);
    }

    if (zoneRectDrag) {
      const w = Math.abs(zoneRectDrag.current.x - zoneRectDrag.start.x);
      const d = Math.abs(zoneRectDrag.current.y - zoneRectDrag.start.y);
      if (w >= 0.2 && d >= 0.2) {
        const x0 = Math.min(zoneRectDrag.start.x, zoneRectDrag.current.x);
        const y0 = Math.min(zoneRectDrag.start.y, zoneRectDrag.current.y);
        commitNewZone([
          { x: x0, y: y0 },
          { x: x0 + w, y: y0 },
          { x: x0 + w, y: y0 + d },
          { x: x0, y: y0 + d },
        ]);
      }
      setZoneRectDrag(null);
    }

    if (draggingZoneVertex) {
      const { zoneId, points } = draggingZoneVertex;
      setDraggingZoneVertex(null);
      const orig = floor.zones?.[zoneId];
      if (orig) {
        handleUpdateZone({ ...orig, points });
      }
    }

    if (draggingZoneBody) {
      const { zoneId, origPoints, points } = draggingZoneBody;
      setDraggingZoneBody(null);
      const orig = floor.zones?.[zoneId];
      const moved = points.some(
        (p, i) => p.x !== origPoints[i]?.x || p.y !== origPoints[i]?.y,
      );
      if (orig && moved) {
        handleUpdateZone({ ...orig, points });
      }
    }

    if (draggingFlower) {
      const { flower, x, y, startClientX, startClientY } = draggingFlower;
      const movedPx = Math.hypot(
        e.clientX - startClientX,
        e.clientY - startClientY,
      );
      setDraggingFlower(null);
      if (movedPx >= 5 && (x !== flower.x || y !== flower.y)) {
        const nextX = roundMeters(x);
        const nextY = roundMeters(y);
        const nextZ = computeSnappedFlowerZ({
          prevX: flower.x,
          prevY: flower.y,
          prevZ: flower.z,
          nextX,
          nextY,
          placeables,
        });
        void onUpsertFlower({
          flower_id: flower.id,
          floor_id: flower.floor_id,
          name: flower.name,
          species: flower.species,
          x: nextX,
          y: nextY,
          z: nextZ,
          diameter_m: flower.diameter_m,
          height_m: flower.height_m ?? null,
          watering_interval_days: flower.watering_interval_days,
          due_soon_hours: flower.due_soon_hours,
          moisture_entity_id: flower.moisture_entity_id,
          moisture_low_threshold: flower.moisture_low_threshold,
          care_info: flower.care_info,
        });
      } else if (movedPx < 5) {
        onOpenFlowerMenu(flower.id, { x: e.clientX, y: e.clientY });
      }
    }

    if (draggingFurniture) {
      const { item, x, y, rotationRad, snappedWallId, startClientX, startClientY } =
        draggingFurniture;
      const movedPx = Math.hypot(
        e.clientX - startClientX,
        e.clientY - startClientY,
      );
      setDraggingFurniture(null);
      if (
        movedPx >= 3 &&
        (x !== item.x || y !== item.y || rotationRad !== item.rotation_rad) &&
        onUpsertPlaceable
      ) {
        const catalog = getFurnitureItem(item.catalog_id);
        const nextZ = computeSnappedPlaceableZ({
          item,
          nextX: x,
          nextY: y,
          placeables,
          snapToFurnitureSurface:
            Boolean(catalog?.snapToFurnitureSurface) && !e.shiftKey,
          wallSnapped: Boolean(snappedWallId),
        });
        void onUpsertPlaceable({
          placeable_id: item.id,
          kind: item.kind,
          floor_id: item.floor_id,
          catalog_id: item.catalog_id ?? null,
          x: roundMeters(x),
          y: roundMeters(y),
          z: nextZ,
          rotation_rad: rotationRad,
          width_m: item.width_m,
          depth_m: item.depth_m,
          height_m: item.height_m,
          color: item.color ?? null,
          can_place_flowers: item.can_place_flowers,
          can_wall_mount: item.can_wall_mount,
          label: item.label ?? null,
          metadata: item.metadata,
        });
      }
    }

    if (rotatingFurniture) {
      const { item, rotationRad } = rotatingFurniture;
      setRotatingFurniture(null);
      if (rotationRad !== item.rotation_rad && onUpsertPlaceable) {
        void onUpsertPlaceable({
          placeable_id: item.id,
          kind: item.kind,
          floor_id: item.floor_id,
          catalog_id: item.catalog_id ?? null,
          x: item.x,
          y: item.y,
          z: item.z ?? 0,
          rotation_rad: rotationRad,
          width_m: item.width_m,
          depth_m: item.depth_m,
          height_m: item.height_m,
          color: item.color ?? null,
          can_place_flowers: item.can_place_flowers,
          can_wall_mount: item.can_wall_mount,
          label: item.label ?? null,
          metadata: item.metadata,
        });
      }
    }

    if (draggingOpening) {
      const { wallId, openingId, origOffset, currentOffset } = draggingOpening;
      setDraggingOpening(null);
      if (currentOffset !== origOffset) {
        const wall = floor.walls[wallId];
        const opening = wall?.openings?.find((op) => op.id === openingId);
        if (opening) {
          handleUpdateOpening(wallId, { ...opening, offset_m: currentOffset });
        }
      }
    }

    if (draggingVertex) {
      const { vertexId, x, y } = draggingVertex;
      setDraggingVertex(null);
      const orig = floor.vertices[vertexId];
      if (orig && (orig.x !== x || orig.y !== y)) {
        commitGraph(moveVertex(floor, vertexId, x, y));
      }
    }
  };

  // Compute adaptive meter grid lines visible in viewport
  const gridLines = useMemo(() => {
    const topLeft = screenToWorld(0, 0);
    const bottomRight = screenToWorld(viewport.width, viewport.height);
    const minorStep = zoom >= 0.7 ? 0.2 : 0.5;
    const minX = Math.floor(topLeft.x) - 1;
    const maxX = Math.ceil(bottomRight.x) + 1;
    const minY = Math.floor(topLeft.y) - 1;
    const maxY = Math.ceil(bottomRight.y) + 1;

    const verticals: Array<{ x: number; screenX: number; major: boolean }> = [];
    const horizontals: Array<{ y: number; screenY: number; major: boolean }> = [];

    for (let x = minX; x <= maxX; x = Math.round((x + minorStep) * 100) / 100) {
      const major = Math.abs(x - Math.round(x)) < 1e-4;
      verticals.push({ x, screenX: x * scale + pan.x, major });
    }
    for (let y = minY; y <= maxY; y = Math.round((y + minorStep) * 100) / 100) {
      const major = Math.abs(y - Math.round(y)) < 1e-4;
      horizontals.push({ y, screenY: y * scale + pan.y, major });
    }
    return { verticals, horizontals };
  }, [screenToWorld, viewport.width, viewport.height, zoom, scale, pan.x, pan.y]);

  const handleAddExactRoom = (widthM: number, depthM: number, name: string) => {
    const verts = Object.values(floor.vertices);
    let x0 = 0;
    let y0 = 0;
    if (verts.length > 0) {
      x0 = Math.max(...verts.map((v) => v.x));
      y0 = Math.min(...verts.map((v) => v.y));
    }
    commitGraph(addRectangularRoom(floor, x0, y0, widthM, depthM, name || undefined));
  };

  const handleUpdateFlower = (
    flower: Flower,
    patch: { name?: string; diameter_m?: number; height_m?: number; z?: number },
  ) => {
    void onUpsertFlower({
      flower_id: flower.id,
      floor_id: flower.floor_id,
      name: patch.name ?? flower.name,
      species: flower.species,
      x: flower.x,
      y: flower.y,
      z: patch.z ?? flower.z,
      diameter_m: patch.diameter_m ?? flower.diameter_m,
      height_m: patch.height_m ?? flower.height_m ?? null,
      watering_interval_days: flower.watering_interval_days,
      due_soon_hours: flower.due_soon_hours,
      moisture_entity_id: flower.moisture_entity_id,
      moisture_low_threshold: flower.moisture_low_threshold,
      care_info: flower.care_info,
    });
  };

  // Effective vertices with live drag preview
  const effectiveVertices = useMemo(() => {
    if (!draggingVertex) return floor.vertices;
    return {
      ...floor.vertices,
      [draggingVertex.vertexId]: {
        id: draggingVertex.vertexId,
        x: draggingVertex.x,
        y: draggingVertex.y,
      },
    };
  }, [floor.vertices, draggingVertex]);

  return (
    <div className="fm-editor-shell">
      <EditorToolbar
        t={t}
        activeTool={activeTool}
        onSelectTool={(tool) => {
          setActiveTool(tool);
          setWallAnchor(null);
          setTypedLength("");
          setRoomDrag(null);
          setZoneRectDrag(null);
          setZonePolyDraft([]);
          setZoneError(null);
          setDraggingOpening(null);
          setHoverOpeningPreview(null);
        }}
        openingKind={openingKind}
        onSelectOpeningKind={(kind) => {
          setOpeningKind(kind);
          setHoverOpeningPreview(null);
        }}
        zoneDrawMode={zoneDrawMode}
        onSelectZoneDrawMode={(mode) => {
          setZoneDrawMode(mode);
          setZoneRectDrag(null);
          setZonePolyDraft([]);
          setZoneError(null);
        }}
        gridSnap={gridSnap}
        onToggleGridSnap={() => setGridSnap((prev) => !prev)}
        zoom={zoom}
        onZoomIn={() => setZoom((z) => clampZoom(z * 1.2))}
        onZoomOut={() => setZoom((z) => clampZoom(z / 1.2))}
        onFitView={fitView}
        typedLengthBuffer={typedLength}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
      />

      {activeTool === "furniture" && (
        <FurnitureCatalogBar
          t={t}
          selectedCatalogId={selectedCatalogId}
          onSelectCatalogId={setSelectedCatalogId}
        />
      )}

      <div className="fm-editor-workspace">
        <div className="fm-canvas-wrap">
          <svg
            ref={svgRef}
            className={`fm-canvas fm-cursor-${activeTool}`}
            aria-label={t("editor.canvasAria")}
            onWheel={handleWheel}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onDoubleClick={() => {
              if (
                activeTool === "zone" &&
                zoneDrawMode === "polygon" &&
                zonePolyDraft.length >= 3
              ) {
                if (commitNewZone(zonePolyDraft)) {
                  setZonePolyDraft([]);
                }
              }
            }}
            onPointerLeave={() => {
              setPanDrag(null);
              setCursorWorld(null);
              setHoverOpeningPreview(null);
            }}
          >
            {/* Adaptive meter grid */}
            <g className="fm-grid-layer" pointerEvents="none">
              {gridLines.verticals.map((line) => (
                <g key={`v-${line.x}`}>
                  <line
                    x1={line.screenX}
                    y1={0}
                    x2={line.screenX}
                    y2={viewport.height}
                    className={line.major ? "fm-grid-major" : "fm-grid-minor"}
                  />
                  {line.major && (
                    <text
                      x={line.screenX + 4}
                      y={14}
                      className="fm-grid-label"
                    >
                      {line.x}m
                    </text>
                  )}
                </g>
              ))}
              {gridLines.horizontals.map((line) => (
                <g key={`h-${line.y}`}>
                  <line
                    x1={0}
                    y1={line.screenY}
                    x2={viewport.width}
                    y2={line.screenY}
                    className={line.major ? "fm-grid-major" : "fm-grid-minor"}
                  />
                  {line.major && (
                    <text
                      x={6}
                      y={line.screenY - 4}
                      className="fm-grid-label"
                    >
                      {line.y}m
                    </text>
                  )}
                </g>
              ))}
            </g>

            {/* Rooms layer */}
            <g className="fm-rooms-layer">
              {Object.values(floor.rooms).map((room) => {
                const poly = getRoomPolygon(room, effectiveVertices);
                if (poly.length < 3) return null;
                const pointsAttr = poly
                  .map((p) => {
                    const s = worldToScreen(p.x, p.y);
                    return `${s.x},${s.y}`;
                  })
                  .join(" ");
                const center = polygonCentroid(poly);
                const centerScreen = worldToScreen(center.x, center.y);
                const area = polygonArea(poly);
                const isSelected =
                  selection?.kind === "room" && selection.id === room.id;

                return (
                  <g
                    key={room.id}
                    onPointerDown={(e) => {
                      if (activeTool !== "select") return;
                      e.stopPropagation();
                      setSelection({ kind: "room", id: room.id });
                    }}
                  >
                    <polygon
                      points={pointsAttr}
                      className={`fm-room-poly ${room.floor_color ? "fm-room-custom" : ""} ${isSelected ? "fm-room-selected" : ""}`}
                      style={
                        room.floor_color
                          ? { fill: room.floor_color }
                          : undefined
                      }
                    />
                    <text
                      x={centerScreen.x}
                      y={centerScreen.y - 4}
                      textAnchor="middle"
                      className="fm-room-label"
                      pointerEvents="none"
                    >
                      {room.name}
                    </text>
                    <text
                      x={centerScreen.x}
                      y={centerScreen.y + 12}
                      textAnchor="middle"
                      className="fm-room-area-label"
                      pointerEvents="none"
                    >
                      {area.toFixed(1)} m²
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Zones layer */}
            <g className="fm-zones-layer">
              {Object.values(floor.zones ?? {}).map((zone) => {
                const points =
                  draggingZoneVertex?.zoneId === zone.id
                    ? draggingZoneVertex.points
                    : draggingZoneBody?.zoneId === zone.id
                      ? draggingZoneBody.points
                      : zone.points;
                if (points.length < 3) return null;
                const isSelected =
                  selection?.kind === "zone" && selection.id === zone.id;
                const isDraggingThis =
                  draggingZoneVertex?.zoneId === zone.id ||
                  draggingZoneBody?.zoneId === zone.id;
                const isInvalid =
                  isDraggingThis && validateZonePoints(points, zone.id) !== "ok";
                const pointsAttr = points
                  .map((p) => {
                    const s = worldToScreen(p.x, p.y);
                    return `${s.x},${s.y}`;
                  })
                  .join(" ");
                const center = polygonCentroid(points);
                const centerScreen = worldToScreen(center.x, center.y);
                const area = polygonArea(points);

                return (
                  <g
                    key={zone.id}
                    onPointerDown={(e) => {
                      if (activeTool !== "select") return;
                      e.stopPropagation();
                      setSelection({ kind: "zone", id: zone.id });
                      setZoneError(null);
                      const rect = svgRef.current?.getBoundingClientRect();
                      const sx = rect ? e.clientX - rect.left : e.clientX;
                      const sy = rect ? e.clientY - rect.top : e.clientY;
                      const startWorld = screenToWorld(sx, sy);
                      setDraggingZoneBody({
                        zoneId: zone.id,
                        origPoints: zone.points,
                        startWorld,
                        points: zone.points,
                      });
                    }}
                  >
                    <polygon
                      points={pointsAttr}
                      className={`fm-zone-poly ${zone.floor_color ? "fm-zone-custom" : ""} ${isSelected ? "fm-zone-selected" : ""} ${isInvalid ? "fm-zone-invalid" : ""}`}
                      style={
                        zone.floor_color && !isInvalid
                          ? { fill: zone.floor_color, stroke: zone.floor_color }
                          : undefined
                      }
                    />
                    <text
                      x={centerScreen.x}
                      y={centerScreen.y - 3}
                      textAnchor="middle"
                      className="fm-zone-label"
                      pointerEvents="none"
                    >
                      {zone.name}
                    </text>
                    <text
                      x={centerScreen.x}
                      y={centerScreen.y + 11}
                      textAnchor="middle"
                      className="fm-zone-area-label"
                      pointerEvents="none"
                    >
                      {area.toFixed(1)} m²
                    </text>

                    {isSelected && activeTool === "select" && (
                      <g>
                        {/* Edge midpoint handles (click to insert vertex) */}
                        {points.map((pt, idx) => {
                          const next = points[(idx + 1) % points.length]!;
                          const mid = {
                            x: roundMeters((pt.x + next.x) / 2),
                            y: roundMeters((pt.y + next.y) / 2),
                          };
                          const sm = worldToScreen(mid.x, mid.y);
                          return (
                            <circle
                              key={`mid-${idx}`}
                              cx={sm.x}
                              cy={sm.y}
                              r={4.5}
                              className="fm-zone-midpoint-handle"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                const nextPoints = [
                                  ...points.slice(0, idx + 1),
                                  mid,
                                  ...points.slice(idx + 1),
                                ];
                                handleUpdateZone({
                                  ...zone,
                                  points: nextPoints,
                                });
                              }}
                            />
                          );
                        })}
                        {/* Corner vertex handles (drag to reshape) */}
                        {points.map((pt, idx) => {
                          const sv = worldToScreen(pt.x, pt.y);
                          return (
                            <circle
                              key={`zv-${idx}`}
                              cx={sv.x}
                              cy={sv.y}
                              r={5.5}
                              className="fm-zone-vertex-handle"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setZoneError(null);
                                setDraggingZoneVertex({
                                  zoneId: zone.id,
                                  index: idx,
                                  points: zone.points,
                                });
                              }}
                            />
                          );
                        })}
                      </g>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Walls layer */}
            <g className="fm-walls-layer">
              {Object.values(floor.walls).map((wall) => {
                const a = effectiveVertices[wall.start_vertex_id];
                const b = effectiveVertices[wall.end_vertex_id];
                if (!a || !b) return null;
                const sa = worldToScreen(a.x, a.y);
                const sb = worldToScreen(b.x, b.y);
                const thicknessPx = Math.max(
                  4,
                  (wall.thickness_m ?? floor.wall_thickness_m) * scale,
                );
                const lenM = distance2D(a, b);
                const midX = (sa.x + sb.x) / 2;
                const midY = (sa.y + sb.y) / 2;
                const isSelected =
                  selection?.kind === "wall" && selection.id === wall.id;

                return (
                  <g
                    key={wall.id}
                    onPointerDown={(e) => {
                      if (activeTool !== "select") return;
                      e.stopPropagation();
                      setSelection({ kind: "wall", id: wall.id });
                    }}
                  >
                    {wall.color && (
                      <line
                        x1={sa.x}
                        y1={sa.y}
                        x2={sb.x}
                        y2={sb.y}
                        strokeWidth={thicknessPx + 3.5}
                        strokeLinecap="round"
                        className={
                          isSelected
                            ? "fm-wall-casing-selected"
                            : "fm-wall-casing"
                        }
                      />
                    )}
                    <line
                      x1={sa.x}
                      y1={sa.y}
                      x2={sb.x}
                      y2={sb.y}
                      strokeWidth={thicknessPx}
                      strokeLinecap="round"
                      className={`fm-wall-line ${wall.color ? "fm-wall-line-custom" : ""} ${isSelected ? "fm-wall-selected" : ""}`}
                      style={wall.color ? { stroke: wall.color } : undefined}
                    />
                    {lenM >= 0.4 && (
                      <g pointerEvents="none">
                        <rect
                          x={midX - 24}
                          y={midY - 9}
                          width={48}
                          height={18}
                          rx={4}
                          className="fm-dim-pill"
                        />
                        <text
                          x={midX}
                          y={midY + 4}
                          textAnchor="middle"
                          className="fm-dim-label"
                        >
                          {lenM.toFixed(2)}m
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Wall openings layer (architectural symbols carving into walls) */}
            <g className="fm-openings-layer">
              {Object.values(floor.walls).map((wall) => {
                if (!wall.openings || wall.openings.length === 0) return null;
                const a = effectiveVertices[wall.start_vertex_id];
                const b = effectiveVertices[wall.end_vertex_id];
                if (!a || !b) return null;
                const sa = worldToScreen(a.x, a.y);
                const sb = worldToScreen(b.x, b.y);
                const wallLenM = distance2D(a, b);
                const thicknessPx = Math.max(
                  4,
                  (wall.thickness_m ?? floor.wall_thickness_m) * scale,
                );
                return wall.openings.map((op) => {
                  const isDragging =
                    draggingOpening?.wallId === wall.id &&
                    draggingOpening.openingId === op.id;
                  const effectiveOp = isDragging
                    ? { ...op, offset_m: draggingOpening.currentOffset }
                    : op;
                  const isSelected =
                    selection?.kind === "opening" &&
                    selection.wallId === wall.id &&
                    selection.id === op.id;
                  return (
                    <WallOpeningSymbol2D
                      key={`${wall.id}-${op.id}`}
                      ax={sa.x}
                      ay={sa.y}
                      bx={sb.x}
                      by={sb.y}
                      wallLenM={wallLenM}
                      scale={scale}
                      thicknessPx={thicknessPx}
                      opening={effectiveOp}
                      selected={isSelected}
                      onPointerDown={(e) => {
                        if (activeTool !== "select") return;
                        e.stopPropagation();
                        setSelection({
                          kind: "opening",
                          wallId: wall.id,
                          id: op.id,
                        });
                        setDraggingOpening({
                          wallId: wall.id,
                          openingId: op.id,
                          origOffset: op.offset_m,
                          currentOffset: op.offset_m,
                        });
                      }}
                    />
                  );
                });
              })}

              {activeTool === "opening" && hoverOpeningPreview && (() => {
                const wall = floor.walls[hoverOpeningPreview.wallId];
                const a = wall ? effectiveVertices[wall.start_vertex_id] : undefined;
                const b = wall ? effectiveVertices[wall.end_vertex_id] : undefined;
                if (!wall || !a || !b) return null;
                const sa = worldToScreen(a.x, a.y);
                const sb = worldToScreen(b.x, b.y);
                const wallLenM = distance2D(a, b);
                const thicknessPx = Math.max(
                  4,
                  (wall.thickness_m ?? floor.wall_thickness_m) * scale,
                );
                return (
                  <WallOpeningSymbol2D
                    ax={sa.x}
                    ay={sa.y}
                    bx={sb.x}
                    by={sb.y}
                    wallLenM={wallLenM}
                    scale={scale}
                    thicknessPx={thicknessPx}
                    opening={hoverOpeningPreview.opening}
                    preview
                    invalid={!hoverOpeningPreview.valid}
                  />
                );
              })()}
            </g>

            {/* Vertices layer (draggable in Select mode) */}
            <g className="fm-vertices-layer">
              {Object.values(effectiveVertices).map((v) => {
                const sv = worldToScreen(v.x, v.y);
                return (
                  <circle
                    key={v.id}
                    cx={sv.x}
                    cy={sv.y}
                    r={activeTool === "select" ? 5 : 3.5}
                    className="fm-vertex-handle"
                    onPointerDown={(e) => {
                      if (activeTool !== "select") return;
                      e.stopPropagation();
                      setDraggingVertex({ vertexId: v.id, x: v.x, y: v.y });
                    }}
                  />
                );
              })}
            </g>

            {/* Furniture layer (above rooms/zones, below flowers) */}
            <g className="fm-furniture-layer">
              {placeables
                .filter((item) => item.kind === "furniture")
                .map((item) => {
                  const catalog = getFurnitureItem(item.catalog_id);
                  if (!catalog) return null;
                  const fx =
                    draggingFurniture?.item.id === item.id
                      ? draggingFurniture.x
                      : item.x;
                  const fy =
                    draggingFurniture?.item.id === item.id
                      ? draggingFurniture.y
                      : item.y;
                  const rotRad =
                    rotatingFurniture?.item.id === item.id
                      ? rotatingFurniture.rotationRad
                      : draggingFurniture?.item.id === item.id
                        ? draggingFurniture.rotationRad
                        : item.rotation_rad;
                  const rotDeg = (rotRad * 180) / Math.PI;
                  const center = worldToScreen(fx, fy);
                  const isSelected =
                    selection?.kind === "furniture" && selection.id === item.id;
                  const handleOffsetY = -item.depth_m / 2 - 0.28;
                  const elevZ = item.z ?? 0;

                  return (
                    <g
                      key={item.id}
                      className={`fm-furniture-node ${isSelected ? "is-selected" : ""}`}
                      transform={`translate(${center.x}, ${center.y}) rotate(${rotDeg}) scale(${scale})`}
                      onPointerDown={(e) => {
                        if (activeTool !== "select") return;
                        e.stopPropagation();
                        const rect = svgRef.current?.getBoundingClientRect();
                        if (!rect) return;
                        const raw = screenToWorld(
                          e.clientX - rect.left,
                          e.clientY - rect.top,
                        );
                        setSelection({ kind: "furniture", id: item.id });
                        setDraggingFurniture({
                          item,
                          x: item.x,
                          y: item.y,
                          rotationRad: item.rotation_rad,
                          offsetX: item.x - raw.x,
                          offsetY: item.y - raw.y,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                        });
                      }}
                    >
                      <FurnitureSymbol2D
                        item={catalog}
                        width_m={item.width_m}
                        depth_m={item.depth_m}
                        color={item.color}
                      />
                      {elevZ > 0 && (
                        <g
                          pointerEvents="none"
                          transform={`rotate(${-rotDeg}) scale(${1 / scale})`}
                        >
                          <rect
                            x={-19}
                            y={-8}
                            width={38}
                            height={15}
                            rx={7}
                            className="fm-flower-elev-pill"
                          />
                          <text
                            x={0}
                            y={3}
                            textAnchor="middle"
                            className="fm-flower-elev-text"
                          >
                            ↑{elevZ.toFixed(1)}m
                          </text>
                        </g>
                      )}
                      {isSelected && (
                        <>
                          <rect
                            x={-item.width_m / 2 - 0.04}
                            y={-item.depth_m / 2 - 0.04}
                            width={item.width_m + 0.08}
                            height={item.depth_m + 0.08}
                            rx={0.04}
                            fill="none"
                            stroke="var(--fm-primary)"
                            strokeWidth={2 / scale}
                            strokeDasharray={`${5 / scale} ${3 / scale}`}
                            pointerEvents="none"
                          />
                          <line
                            x1={0}
                            y1={-item.depth_m / 2 - 0.04}
                            x2={0}
                            y2={handleOffsetY}
                            stroke="var(--fm-primary)"
                            strokeWidth={1.5 / scale}
                            pointerEvents="none"
                          />
                          <circle
                            cx={0}
                            cy={handleOffsetY}
                            r={7 / scale}
                            className="fm-furniture-rotate-handle"
                            strokeWidth={2 / scale}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setRotatingFurniture({
                                item,
                                rotationRad: item.rotation_rad,
                              });
                            }}
                          />
                        </>
                      )}
                    </g>
                  );
                })}
            </g>

            {/* Flowers layer */}
            <g className="fm-flowers-layer">
              {flowers.map((flower) => {
                const fx =
                  draggingFlower?.flower.id === flower.id
                    ? draggingFlower.x
                    : flower.x;
                const fy =
                  draggingFlower?.flower.id === flower.id
                    ? draggingFlower.y
                    : flower.y;
                const center = worldToScreen(fx, fy);
                const radiusPx = Math.max(10, (flower.diameter_m / 2) * scale);
                const status = flowerStatuses[flower.id];
                const isSelected =
                  selection?.kind === "flower" && selection.id === flower.id;

                return (
                  <g
                    key={flower.id}
                    className="fm-flower-node"
                    onPointerDown={(e) => {
                      if (activeTool !== "select") return;
                      e.stopPropagation();
                      setSelection({ kind: "flower", id: flower.id });
                      setDraggingFlower({
                        flower,
                        x: flower.x,
                        y: flower.y,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                      });
                    }}
                  >
                    <circle
                      cx={center.x}
                      cy={center.y}
                      r={radiusPx}
                      className={`fm-flower-circle ${isSelected ? "fm-flower-selected" : ""}`}
                      style={{ stroke: statusStrokeVar(status?.state) }}
                    />
                    <circle
                      cx={center.x}
                      cy={center.y}
                      r={Math.max(4, radiusPx * 0.42)}
                      className="fm-flower-core"
                      style={{ fill: statusStrokeVar(status?.state) }}
                      pointerEvents="none"
                    />
                    <text
                      x={center.x}
                      y={center.y + radiusPx + 13}
                      textAnchor="middle"
                      className="fm-flower-label"
                      pointerEvents="none"
                    >
                      {flower.name}
                    </text>
                    {flower.z > 0 && (
                      <g pointerEvents="none">
                        <rect
                          x={center.x + radiusPx * 0.35}
                          y={center.y - radiusPx - 8}
                          width={38}
                          height={15}
                          rx={7}
                          className="fm-flower-elev-pill"
                        />
                        <text
                          x={center.x + radiusPx * 0.35 + 19}
                          y={center.y - radiusPx + 3}
                          textAnchor="middle"
                          className="fm-flower-elev-text"
                        >
                          ↑{flower.z.toFixed(1)}m
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Tool previews */}
            {activeTool === "wall" && wallAnchor && cursorWorld && (
              <g pointerEvents="none">
                {(() => {
                  const sa = worldToScreen(wallAnchor.x, wallAnchor.y);
                  const typedVal = Number.parseFloat(typedLength);
                  const previewEnd =
                    typedLength && Number.isFinite(typedVal) && typedVal > 0
                      ? computePointAtLengthAndAngle(
                          wallAnchor,
                          cursorWorld,
                          typedVal,
                        )
                      : cursorWorld;
                  const sb = worldToScreen(previewEnd.x, previewEnd.y);
                  const lenM = distance2D(wallAnchor, previewEnd);
                  return (
                    <>
                      <line
                        x1={sa.x}
                        y1={sa.y}
                        x2={sb.x}
                        y2={sb.y}
                        className="fm-preview-wall"
                      />
                      <circle cx={sa.x} cy={sa.y} r={5} className="fm-preview-dot" />
                      <circle cx={sb.x} cy={sb.y} r={5} className="fm-preview-dot" />
                      <text
                        x={(sa.x + sb.x) / 2}
                        y={(sa.y + sb.y) / 2 - 10}
                        textAnchor="middle"
                        className="fm-preview-label"
                      >
                        {lenM.toFixed(2)} m
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {activeTool === "room" && roomDrag && (
              <g pointerEvents="none">
                {(() => {
                  const x0 = Math.min(roomDrag.start.x, roomDrag.current.x);
                  const y0 = Math.min(roomDrag.start.y, roomDrag.current.y);
                  const w = Math.abs(roomDrag.current.x - roomDrag.start.x);
                  const d = Math.abs(roomDrag.current.y - roomDrag.start.y);
                  const topLeft = worldToScreen(x0, y0);
                  return (
                    <>
                      <rect
                        x={topLeft.x}
                        y={topLeft.y}
                        width={w * scale}
                        height={d * scale}
                        className="fm-preview-room"
                      />
                      <text
                        x={topLeft.x + (w * scale) / 2}
                        y={topLeft.y + (d * scale) / 2}
                        textAnchor="middle"
                        className="fm-preview-label"
                      >
                        {w.toFixed(2)} × {d.toFixed(2)} m
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {activeTool === "zone" && zoneDrawMode === "rect" && zoneRectDrag && (
              <g pointerEvents="none">
                {(() => {
                  const x0 = Math.min(zoneRectDrag.start.x, zoneRectDrag.current.x);
                  const y0 = Math.min(zoneRectDrag.start.y, zoneRectDrag.current.y);
                  const w = Math.abs(zoneRectDrag.current.x - zoneRectDrag.start.x);
                  const d = Math.abs(zoneRectDrag.current.y - zoneRectDrag.start.y);
                  const rectPts: Point2D[] = [
                    { x: x0, y: y0 },
                    { x: x0 + w, y: y0 },
                    { x: x0 + w, y: y0 + d },
                    { x: x0, y: y0 + d },
                  ];
                  const invalid =
                    w >= 0.2 && d >= 0.2 && validateZonePoints(rectPts) !== "ok";
                  const topLeft = worldToScreen(x0, y0);
                  return (
                    <>
                      <rect
                        x={topLeft.x}
                        y={topLeft.y}
                        width={w * scale}
                        height={d * scale}
                        className={`fm-preview-zone ${invalid ? "fm-preview-invalid" : ""}`}
                      />
                      <text
                        x={topLeft.x + (w * scale) / 2}
                        y={topLeft.y + (d * scale) / 2}
                        textAnchor="middle"
                        className="fm-preview-label"
                      >
                        {w.toFixed(2)} × {d.toFixed(2)} m
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {activeTool === "zone" &&
              zoneDrawMode === "polygon" &&
              zonePolyDraft.length > 0 && (
                <g pointerEvents="none">
                  {(() => {
                    const previewPts = cursorWorld
                      ? [...zonePolyDraft, cursorWorld]
                      : zonePolyDraft;
                    const invalid =
                      previewPts.length >= 3 &&
                      validateZonePoints(previewPts) !== "ok";
                    const ptsAttr = previewPts
                      .map((p) => {
                        const s = worldToScreen(p.x, p.y);
                        return `${s.x},${s.y}`;
                      })
                      .join(" ");
                    return (
                      <>
                        {previewPts.length >= 3 ? (
                          <polygon
                            points={ptsAttr}
                            className={`fm-preview-zone ${invalid ? "fm-preview-invalid" : ""}`}
                          />
                        ) : (
                          <polyline
                            points={ptsAttr}
                            fill="none"
                            className={`fm-preview-zone-line ${invalid ? "fm-preview-invalid" : ""}`}
                          />
                        )}
                        {zonePolyDraft.map((p, i) => {
                          const s = worldToScreen(p.x, p.y);
                          return (
                            <circle
                              key={`zpd-${i}`}
                              cx={s.x}
                              cy={s.y}
                              r={i === 0 ? 6 : 4.5}
                              className="fm-preview-dot"
                            />
                          );
                        })}
                      </>
                    );
                  })()}
                </g>
              )}

            {activeTool === "furniture" && cursorWorld && (() => {
              const catalog = getFurnitureItem(selectedCatalogId);
              if (!catalog) return null;
              const wallSnap = catalog.defaultCanWallMount
                ? snapFurnitureToWall({
                    x: cursorWorld.x,
                    y: cursorWorld.y,
                    depth_m: catalog.defaultDepthM,
                    floor,
                  })
                : { snapped: false, x: cursorWorld.x, y: cursorWorld.y };
              const sc = worldToScreen(wallSnap.x, wallSnap.y);
              const rotDeg = wallSnap.snapped
                ? ((wallSnap.rotation_rad ?? 0) * 180) / Math.PI
                : 0;
              return (
                <g
                  pointerEvents="none"
                  opacity={0.55}
                  transform={`translate(${sc.x}, ${sc.y}) rotate(${rotDeg}) scale(${scale})`}
                >
                  <FurnitureSymbol2D
                    item={catalog}
                    width_m={catalog.defaultWidthM}
                    depth_m={catalog.defaultDepthM}
                    color={catalog.defaultColor}
                  />
                </g>
              );
            })()}

            {activeTool === "flower" && cursorWorld && (
              <g pointerEvents="none">
                {(() => {
                  const sc = worldToScreen(cursorWorld.x, cursorWorld.y);
                  return (
                    <circle
                      cx={sc.x}
                      cy={sc.y}
                      r={Math.max(10, (DEFAULT_FLOWER_DIAMETER_M / 2) * scale)}
                      className="fm-preview-flower"
                    />
                  );
                })()}
              </g>
            )}
          </svg>
          <CompassWidget
            t={t}
            angleDeg={floor.north_angle_deg ?? 0}
            onChange={handleSetNorthAngle}
          />
          {zoneError && (
            <div className="fm-zone-error-toast" role="alert">
              {zoneError}
            </div>
          )}
        </div>

        <InspectorPanel
          t={t}
          floor={floor}
          flowers={flowers}
          placeables={placeables}
          flowerStatuses={flowerStatuses}
          selection={selection}
          activeTool={activeTool}
          onResizeWall={(wallId, lengthM, keepRect) => {
            commitGraph(
              setWallLength(floor, wallId, lengthM, {
                keepRectangleAligned: keepRect,
              }),
            );
          }}
          onDeleteWall={(wallId) => {
            commitGraph(deleteWall(floor, wallId));
            setSelection(null);
          }}
          onSetWallColor={handleSetWallColor}
          onSelectOpening={(wallId, openingId) => {
            setSelection({ kind: "opening", wallId, id: openingId });
          }}
          onUpdateOpening={handleUpdateOpening}
          onDeleteOpening={handleDeleteOpening}
          onRenameRoom={(roomId, name) => {
            commitGraph(renameRoom(floor, roomId, name));
          }}
          onSetRoomColor={handleSetRoomColor}
          onSetRoomClimate={handleSetRoomClimate}
          roomClimate={roomClimate}
          zoneClimate={zoneClimate}
          openingStates={openingStates}
          temperatureSensors={temperatureSensors}
          humiditySensors={humiditySensors}
          openingSensors={openingSensors}
          onUpdateZone={handleUpdateZone}
          onDeleteZone={handleDeleteZone}
          zoneError={zoneError}
          onAddExactRoom={handleAddExactRoom}
          onUpdateFlower={handleUpdateFlower}
          onWaterFlower={(flowerId) => void onWaterFlower(flowerId)}
          onDeleteFlower={(flowerId) => {
            void onDeleteFlower(flowerId);
            setSelection(null);
          }}
          onOpenFlowerDetails={onOpenFlowerDetails}
          onUpsertPlaceable={(input) => {
            if (onUpsertPlaceable) {
              void onUpsertPlaceable(input);
            }
          }}
          onDeletePlaceable={(placeableId) => {
            if (onDeletePlaceable) {
              void onDeletePlaceable(placeableId);
            }
            setSelection(null);
          }}
          isDevMode={isDevMode}
          onResetDemo={onResetDemo}
        />
      </div>
    </div>
  );
}
