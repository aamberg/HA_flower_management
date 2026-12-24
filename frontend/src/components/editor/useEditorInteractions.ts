import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import { DEFAULT_FLOWER_DIAMETER_M } from "../../api/status";
import type {
  Floor,
  Flower,
  PlaceableItem,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WallOpening,
  WallOpeningKind,
  WallSegment,
  Zone,
} from "../../api/types";
import {
  computePlacedFlowerZ,
  computePlacedPlaceableZ,
  computeSnappedFlowerZ,
  computeSnappedPlaceableZ,
  snapAngleRad,
  snapFurnitureToWall,
} from "../../geometry/furnitureSnap";
import {
  type FloorplanGraph,
  addRectangularRoom,
  addWall,
  computePointAtLengthAndAngle,
  deleteWall,
  moveVertex,
  roundMeters,
} from "../../geometry/planarGraph";
import {
  type Point2D,
  distance2D,
  projectPointToSegment,
} from "../../geometry/pointInPolygon";
import {
  DEFAULT_OPENING_DIMENSIONS,
  clampOpeningOffset,
  createDefaultOpening,
  findValidOpeningOffset,
} from "../../geometry/wallOpenings";
import { getFurnitureItem } from "../../furniture/catalog";
import type { Translator } from "../../i18n";
import type { EditorTool, ZoneDrawMode } from "./EditorToolbar";
import type { EditorSelection } from "./InspectorPanel";
import type {
  FlowerDragState,
  FurnitureDragState,
  FurnitureRotateState,
  OpeningDragState,
  OpeningPreviewState,
  PanDragState,
  RectDragState,
  VertexDragState,
  ZoneBodyDragState,
  ZoneVertexDragState,
} from "./editorInteractionTypes";
import {
  BASE_PX_PER_METER,
  type NearestWallOpeningHit,
  computePinchTransform,
  snapCoord,
} from "./editorMath";

export interface UseEditorInteractionsParams {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  placeables: PlaceableItem[];
  svgRef: RefObject<SVGSVGElement | null>;
  liveViewportRef: MutableRefObject<{ pan: Point2D; zoom: number }>;
  refreshSvgRect: () => DOMRect | null;
  getSvgRect: () => DOMRect | null;
  applyImperativePan: (nextPan: Point2D) => void;
  applyImperativeGesture: (
    tx: number,
    ty: number,
    scaleRatio: number,
    nextZoom: number,
  ) => void;
  commitViewport: (nextPan?: Point2D, nextZoom?: number) => void;
  worldToScreen: (wx: number, wy: number) => Point2D;
  screenToWorld: (sx: number, sy: number) => Point2D;
  resolveSnappedPoint: (
    clientX: number,
    clientY: number,
    shiftKey: boolean,
    ignoreVertexId?: string,
  ) => Point2D;
  findNearestWall: (
    sx: number,
    sy: number,
    fine: boolean,
  ) => NearestWallOpeningHit | null;
  activeTool: EditorTool;
  setActiveTool: Dispatch<SetStateAction<EditorTool>>;
  selectedCatalogId: string;
  openingKind: WallOpeningKind;
  zoneDrawMode: ZoneDrawMode;
  gridSnap: boolean;
  selection: EditorSelection;
  setSelection: Dispatch<SetStateAction<EditorSelection>>;
  setZoneError: Dispatch<SetStateAction<string | null>>;
  commitGraph: (next: FloorplanGraph) => void;
  commitWalls: (nextWalls: Record<string, WallSegment>) => void;
  commitNewZone: (points: Point2D[]) => boolean;
  handleUpdateZone: (updated: Zone) => boolean;
  handleDeleteZone: (zoneId: string) => void;
  handleUpdateOpening: (wallId: string, updated: WallOpening) => void;
  handleDeleteOpening: (wallId: string, openingId: string) => void;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onDeleteFlower: (flowerId: string) => Promise<void>;
  onUpsertPlaceable?: (
    input: UpsertPlaceableInput,
  ) => Promise<PlaceableItem | null>;
  onDeletePlaceable?: (placeableId: string) => Promise<void>;
  onOpenFlowerMenu: (
    flowerId: string,
    anchor: { x: number; y: number },
  ) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

interface ImperativeFlowerDrag extends FlowerDragState {
  node: SVGGElement | null;
  started: boolean;
  pointerType: string;
}

interface ImperativeFurnitureDrag extends FurnitureDragState {
  node: SVGGElement | null;
  started: boolean;
  pointerType: string;
}

interface PinchGestureState {
  pointerIds: [number, number];
  startP1: Point2D;
  startP2: Point2D;
  startPan: Point2D;
  startZoom: number;
}

export function useEditorInteractions({
  t,
  floor,
  flowers,
  placeables,
  svgRef,
  liveViewportRef,
  refreshSvgRect,
  getSvgRect,
  applyImperativePan,
  applyImperativeGesture,
  commitViewport,
  worldToScreen,
  screenToWorld,
  resolveSnappedPoint,
  findNearestWall,
  activeTool,
  setActiveTool,
  selectedCatalogId,
  openingKind,
  zoneDrawMode,
  gridSnap,
  selection,
  setSelection,
  setZoneError,
  commitGraph,
  commitWalls,
  commitNewZone,
  handleUpdateZone,
  handleDeleteZone,
  handleUpdateOpening,
  handleDeleteOpening,
  onUpsertFlower,
  onDeleteFlower,
  onUpsertPlaceable,
  onDeletePlaceable,
  onOpenFlowerMenu,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: UseEditorInteractionsParams) {
  const [wallAnchor, setWallAnchor] = useState<Point2D | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [typedLength, setTypedLength] = useState("");
  const [roomDrag, setRoomDrag] = useState<RectDragState | null>(null);
  const [zoneRectDrag, setZoneRectDrag] = useState<RectDragState | null>(null);
  const [zonePolyDraft, setZonePolyDraft] = useState<Point2D[]>([]);
  const [draggingZoneVertex, setDraggingZoneVertex] =
    useState<ZoneVertexDragState | null>(null);
  const [draggingZoneBody, setDraggingZoneBody] =
    useState<ZoneBodyDragState | null>(null);
  const [draggingFurniture, setDraggingFurniture] =
    useState<FurnitureDragState | null>(null);
  const [rotatingFurniture, setRotatingFurniture] =
    useState<FurnitureRotateState | null>(null);
  const [draggingVertex, setDraggingVertex] = useState<VertexDragState | null>(
    null,
  );
  const [draggingOpening, setDraggingOpening] =
    useState<OpeningDragState | null>(null);
  const [hoverOpeningPreview, setHoverOpeningPreview] =
    useState<OpeningPreviewState | null>(null);

  // Imperative refs for zero-React-render pan, pinch-zoom, and item drags
  const activePointersRef = useRef<Map<number, Point2D>>(new Map());
  const pinchStateRef = useRef<PinchGestureState | null>(null);
  const panDragRef = useRef<PanDragState | null>(null);
  const flowerDragRef = useRef<ImperativeFlowerDrag | null>(null);
  const furnitureDragRef = useRef<ImperativeFurnitureDrag | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragActionRef = useRef<(() => void) | null>(null);

  const scheduleDragRaf = useCallback((action: () => void) => {
    pendingDragActionRef.current = action;
    if (dragRafRef.current === null) {
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = null;
        const fn = pendingDragActionRef.current;
        pendingDragActionRef.current = null;
        fn?.();
      });
    }
  }, []);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
      }
    };
  }, []);

  const clearTransientState = useCallback(() => {
    setWallAnchor(null);
    setTypedLength("");
    setRoomDrag(null);
    setZoneRectDrag(null);
    setZonePolyDraft([]);
    setZoneError(null);
    setDraggingOpening(null);
    setHoverOpeningPreview(null);
    panDragRef.current = null;
    flowerDragRef.current = null;
    furnitureDragRef.current = null;
    pinchStateRef.current = null;
  }, [setZoneError]);

  const clearZoneDraft = useCallback(() => {
    setZoneRectDrag(null);
    setZonePolyDraft([]);
    setZoneError(null);
  }, [setZoneError]);

  const clearHoverOpeningPreview = useCallback(() => {
    setHoverOpeningPreview(null);
  }, []);

  // Keyboard shortcuts: live meter length typing while drawing wall + Esc/Delete/Undo/Redo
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
        clearTransientState();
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
    setSelection,
    clearTransientState,
    onDeleteFlower,
    onDeletePlaceable,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
  ]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = refreshSvgRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Track active touch pointers for 2-finger pinch-to-zoom + pan
    if (e.pointerType === "touch") {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
      try {
        svgRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture fails on synthetic events
      }
      if (activePointersRef.current.size === 2) {
        const entries = Array.from(activePointersRef.current.entries());
        const [id1, p1] = entries[0]!;
        const [id2, p2] = entries[1]!;
        // Cancel any single-finger drag before entering pinch mode
        panDragRef.current = null;
        if (flowerDragRef.current?.node) {
          const f = flowerDragRef.current.flower;
          const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
          flowerDragRef.current.node.setAttribute(
            "transform",
            `translate(${f.x * liveScale}, ${f.y * liveScale})`,
          );
        }
        flowerDragRef.current = null;
        if (furnitureDragRef.current?.node) {
          const it = furnitureDragRef.current.item;
          const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
          const rotDeg = (it.rotation_rad * 180) / Math.PI;
          furnitureDragRef.current.node.setAttribute(
            "transform",
            `translate(${it.x * liveScale}, ${it.y * liveScale}) rotate(${rotDeg}) scale(${liveScale})`,
          );
        }
        furnitureDragRef.current = null;
        setDraggingFurniture(null);
        setRotatingFurniture(null);
        setDraggingVertex(null);
        setDraggingZoneVertex(null);
        setDraggingZoneBody(null);
        setDraggingOpening(null);
        pinchStateRef.current = {
          pointerIds: [id1, id2],
          startP1: { ...p1 },
          startP2: { ...p2 },
          startPan: { ...liveViewportRef.current.pan },
          startZoom: liveViewportRef.current.zoom,
        };
        return;
      }
    }

    // Middle-click pans in any tool
    if (e.button === 1) {
      e.preventDefault();
      panDragRef.current = {
        startScreenX: sx,
        startScreenY: sy,
        origPanX: liveViewportRef.current.pan.x,
        origPanY: liveViewportRef.current.pan.y,
      };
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
      const hit = findNearestWall(sx, sy, e.shiftKey);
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
          snapToFurnitureSurface:
            Boolean(catalog.snapToFurnitureSurface) && !e.shiftKey,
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

    // Select tool on background: clear selection & start imperative pan
    setSelection(null);
    panDragRef.current = {
      startScreenX: sx,
      startScreenY: sy,
      origPanX: liveViewportRef.current.pan.x,
      origPanY: liveViewportRef.current.pan.y,
    };
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = getSvgRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Update tracked touch pointer & handle 2-finger pinch-to-zoom + pan
    if (e.pointerType === "touch" && activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
    }
    const pinch = pinchStateRef.current;
    if (pinch) {
      const p1 = activePointersRef.current.get(pinch.pointerIds[0]);
      const p2 = activePointersRef.current.get(pinch.pointerIds[1]);
      if (p1 && p2) {
        const res = computePinchTransform(
          pinch.startP1,
          pinch.startP2,
          p1,
          p2,
          pinch.startPan,
          pinch.startZoom,
        );
        applyImperativeGesture(
          res.gestureTx,
          res.gestureTy,
          res.gestureRatio,
          res.zoom,
        );
      }
      return;
    }

    // Imperative zero-React-render pan
    const panDrag = panDragRef.current;
    if (panDrag) {
      applyImperativePan({
        x: panDrag.origPanX + (sx - panDrag.startScreenX),
        y: panDrag.origPanY + (sy - panDrag.startScreenY),
      });
      return;
    }

    // Imperative zero-React-render flower drag (only move after drag threshold)
    const flowerDrag = flowerDragRef.current;
    if (flowerDrag) {
      const movedPx = Math.hypot(
        e.clientX - flowerDrag.startClientX,
        e.clientY - flowerDrag.startClientY,
      );
      const threshold = flowerDrag.pointerType === "touch" ? 10 : 5;
      if (!flowerDrag.started) {
        if (movedPx < threshold) return;
        flowerDrag.started = true;
      }
      const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
      flowerDrag.x = pt.x;
      flowerDrag.y = pt.y;
      const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
      scheduleDragRaf(() => {
        flowerDrag.node?.setAttribute(
          "transform",
          `translate(${flowerDrag.x * liveScale}, ${flowerDrag.y * liveScale})`,
        );
      });
      return;
    }

    // Furniture drag: imperative for non-wall-mount items, rAF-coalesced state for wall-snap items
    const furnDrag = furnitureDragRef.current;
    if (furnDrag) {
      const movedPx = Math.hypot(
        e.clientX - furnDrag.startClientX,
        e.clientY - furnDrag.startClientY,
      );
      const threshold = furnDrag.pointerType === "touch" ? 8 : 3;
      if (!furnDrag.started) {
        if (movedPx < threshold) return;
        furnDrag.started = true;
      }
      const raw = screenToWorld(sx, sy);
      const rawX = raw.x + furnDrag.offsetX;
      const rawY = raw.y + furnDrag.offsetY;
      if (furnDrag.item.can_wall_mount && !e.shiftKey) {
        const wallSnap = snapFurnitureToWall({
          x: rawX,
          y: rawY,
          depth_m: furnDrag.item.depth_m,
          floor,
        });
        if (wallSnap.snapped) {
          furnDrag.x = wallSnap.x;
          furnDrag.y = wallSnap.y;
          furnDrag.rotationRad =
            wallSnap.rotation_rad ?? furnDrag.item.rotation_rad;
          furnDrag.snappedWallId = wallSnap.wallId;
          scheduleDragRaf(() => {
            setDraggingFurniture({
              item: furnDrag.item,
              x: furnDrag.x,
              y: furnDrag.y,
              rotationRad: furnDrag.rotationRad,
              snappedWallId: furnDrag.snappedWallId,
              offsetX: furnDrag.offsetX,
              offsetY: furnDrag.offsetY,
              startClientX: furnDrag.startClientX,
              startClientY: furnDrag.startClientY,
            });
          });
          return;
        }
      }
      const nextX = snapCoord(rawX, gridSnap, e.shiftKey);
      const nextY = snapCoord(rawY, gridSnap, e.shiftKey);
      furnDrag.x = nextX;
      furnDrag.y = nextY;
      furnDrag.rotationRad = furnDrag.item.rotation_rad;
      furnDrag.snappedWallId = undefined;
      const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
      const rotDeg = (furnDrag.rotationRad * 180) / Math.PI;
      scheduleDragRaf(() => {
        furnDrag.node?.setAttribute(
          "transform",
          `translate(${furnDrag.x * liveScale}, ${furnDrag.y * liveScale}) rotate(${rotDeg}) scale(${liveScale})`,
        );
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
      scheduleDragRaf(() => {
        setRotatingFurniture({ ...rotatingFurniture, rotationRad: rot });
      });
      return;
    }

    if (draggingVertex) {
      const pt = resolveSnappedPoint(
        e.clientX,
        e.clientY,
        e.shiftKey,
        draggingVertex.vertexId,
      );
      scheduleDragRaf(() => {
        setDraggingVertex({ ...draggingVertex, x: pt.x, y: pt.y });
      });
      return;
    }

    if (draggingZoneVertex) {
      const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
      const nextPoints = draggingZoneVertex.points.map((p, i) =>
        i === draggingZoneVertex.index ? pt : p,
      );
      scheduleDragRaf(() => {
        setDraggingZoneVertex({ ...draggingZoneVertex, points: nextPoints });
      });
      return;
    }

    if (draggingZoneBody) {
      const raw = screenToWorld(sx, sy);
      const rawDx = raw.x - draggingZoneBody.startWorld.x;
      const rawDy = raw.y - draggingZoneBody.startWorld.y;
      const dx = gridSnap
        ? snapCoord(rawDx, true, e.shiftKey)
        : roundMeters(rawDx);
      const dy = gridSnap
        ? snapCoord(rawDy, true, e.shiftKey)
        : roundMeters(rawDy);
      const nextPoints = draggingZoneBody.origPoints.map((p) => ({
        x: roundMeters(p.x + dx),
        y: roundMeters(p.y + dy),
      }));
      scheduleDragRaf(() => {
        setDraggingZoneBody({ ...draggingZoneBody, points: nextPoints });
      });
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
        if (
          validOffset !== null &&
          validOffset !== draggingOpening.currentOffset
        ) {
          scheduleDragRaf(() => {
            setDraggingOpening({
              ...draggingOpening,
              currentOffset: validOffset,
            });
          });
        }
      }
      return;
    }

    // Avoid wasted setCursorWorld() React re-renders in select mode
    if (activeTool === "select") {
      return;
    }

    if (activeTool === "opening") {
      const hit = findNearestWall(sx, sy, e.shiftKey);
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

    const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
    scheduleDragRaf(() => {
      setCursorWorld(pt);
      if (roomDrag) {
        setRoomDrag((prev) => (prev ? { ...prev, current: pt } : null));
      }
      if (zoneRectDrag) {
        setZoneRectDrag((prev) => (prev ? { ...prev, current: pt } : null));
      }
    });
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      activePointersRef.current.delete(e.pointerId);
      if (svgRef.current?.hasPointerCapture(e.pointerId)) {
        svgRef.current.releasePointerCapture(e.pointerId);
      }
    }

    if (pinchStateRef.current) {
      if (activePointersRef.current.size < 2) {
        pinchStateRef.current = null;
        commitViewport();
      }
      return;
    }

    if (panDragRef.current) {
      const { origPanX, origPanY } = panDragRef.current;
      panDragRef.current = null;
      const finalPan = liveViewportRef.current.pan;
      if (finalPan.x !== origPanX || finalPan.y !== origPanY) {
        commitViewport(finalPan);
      }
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

    if (flowerDragRef.current) {
      const { flower, node, x, y, started } = flowerDragRef.current;
      flowerDragRef.current = null;
      const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
      const restoreOrig = () => {
        node?.setAttribute(
          "transform",
          `translate(${flower.x * liveScale}, ${flower.y * liveScale})`,
        );
      };
      if (started && (x !== flower.x || y !== flower.y)) {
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
      } else {
        restoreOrig();
        if (!started && e.type !== "pointercancel") {
          onOpenFlowerMenu(flower.id, { x: e.clientX, y: e.clientY });
        }
      }
    }

    if (furnitureDragRef.current) {
      const {
        item,
        node,
        x,
        y,
        rotationRad,
        snappedWallId,
        started,
      } = furnitureDragRef.current;
      furnitureDragRef.current = null;
      setDraggingFurniture(null);
      if (
        started &&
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
      } else if (node) {
        const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
        const rotDeg = (item.rotation_rad * 180) / Math.PI;
        node.setAttribute(
          "transform",
          `translate(${item.x * liveScale}, ${item.y * liveScale}) rotate(${rotDeg}) scale(${liveScale})`,
        );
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

  const handleCanvasDoubleClick = () => {
    if (
      activeTool === "zone" &&
      zoneDrawMode === "polygon" &&
      zonePolyDraft.length >= 3
    ) {
      if (commitNewZone(zonePolyDraft)) {
        setZonePolyDraft([]);
      }
    }
  };

  const handleCanvasPointerLeave = () => {
    if (panDragRef.current) {
      const { origPanX, origPanY } = panDragRef.current;
      panDragRef.current = null;
      const finalPan = liveViewportRef.current.pan;
      if (finalPan.x !== origPanX || finalPan.y !== origPanY) {
        commitViewport(finalPan);
      }
    }
    setCursorWorld(null);
    setHoverOpeningPreview(null);
  };

  const startZoneBodyDrag = useCallback(
    (zone: Zone, clientX: number, clientY: number) => {
      setSelection({ kind: "zone", id: zone.id });
      setZoneError(null);
      const rect = refreshSvgRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      const startWorld = screenToWorld(sx, sy);
      setDraggingZoneBody({
        zoneId: zone.id,
        origPoints: zone.points,
        startWorld,
        points: zone.points,
      });
    },
    [refreshSvgRect, screenToWorld, setSelection, setZoneError],
  );

  const startZoneVertexDrag = useCallback(
    (zone: Zone, index: number) => {
      setZoneError(null);
      setDraggingZoneVertex({
        zoneId: zone.id,
        index,
        points: zone.points,
      });
    },
    [setZoneError],
  );

  const startOpeningDrag = useCallback(
    (wallId: string, opening: WallOpening) => {
      setSelection({ kind: "opening", wallId, id: opening.id });
      setDraggingOpening({
        wallId,
        openingId: opening.id,
        origOffset: opening.offset_m,
        currentOffset: opening.offset_m,
      });
    },
    [setSelection],
  );

  const startVertexDrag = useCallback(
    (vertexId: string, x: number, y: number) => {
      setDraggingVertex({ vertexId, x, y });
    },
    [],
  );

  const startFurnitureDrag = useCallback(
    (
      item: PlaceableItem,
      clientX: number,
      clientY: number,
      node: SVGGElement | null,
      pointerType = "mouse",
    ) => {
      const rect = refreshSvgRect();
      if (!rect) return;
      const raw = screenToWorld(clientX - rect.left, clientY - rect.top);
      setSelection({ kind: "furniture", id: item.id });
      furnitureDragRef.current = {
        item,
        node,
        started: false,
        pointerType,
        x: item.x,
        y: item.y,
        rotationRad: item.rotation_rad,
        offsetX: item.x - raw.x,
        offsetY: item.y - raw.y,
        startClientX: clientX,
        startClientY: clientY,
      };
    },
    [refreshSvgRect, screenToWorld, setSelection],
  );

  const startFurnitureRotate = useCallback((item: PlaceableItem) => {
    setRotatingFurniture({ item, rotationRad: item.rotation_rad });
  }, []);

  const startFlowerDrag = useCallback(
    (
      flower: Flower,
      clientX: number,
      clientY: number,
      node: SVGGElement | null,
      pointerType = "mouse",
    ) => {
      refreshSvgRect();
      setSelection({ kind: "flower", id: flower.id });
      flowerDragRef.current = {
        flower,
        node,
        started: false,
        pointerType,
        x: flower.x,
        y: flower.y,
        startClientX: clientX,
        startClientY: clientY,
      };
    },
    [refreshSvgRect, setSelection],
  );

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

  return {
    // Transient state needed by toolbar / SVG layers
    wallAnchor,
    cursorWorld,
    typedLength,
    roomDrag,
    zoneRectDrag,
    zonePolyDraft,
    draggingZoneVertex,
    draggingZoneBody,
    draggingFlower: null as FlowerDragState | null,
    draggingFurniture,
    rotatingFurniture,
    draggingOpening,
    hoverOpeningPreview,
    effectiveVertices,
    // Reset helpers
    clearTransientState,
    clearZoneDraft,
    clearHoverOpeningPreview,
    // Canvas event handlers
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
    handleCanvasDoubleClick,
    handleCanvasPointerLeave,
    // Layer item drag starters
    startZoneBodyDrag,
    startZoneVertexDrag,
    startOpeningDrag,
    startVertexDrag,
    startFurnitureDrag,
    startFurnitureRotate,
    startFlowerDrag,
  };
}
