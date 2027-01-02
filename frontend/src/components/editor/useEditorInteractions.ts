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
  FloorBlueprint,
  Flower,
  PlaceableItem,
  UpdateBlueprintInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WallOpening,
  WallOpeningKind,
  WallSegment,
  Zone,
} from "../../api/types";
import { getFurnitureItem } from "../../furniture/catalog";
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
import { type Point2D, distance2D, projectPointToSegment } from "../../geometry/pointInPolygon";
import {
  DEFAULT_OPENING_DIMENSIONS,
  clampOpeningOffset,
  createDefaultOpening,
  findValidOpeningOffset,
} from "../../geometry/wallOpenings";
import type { Translator } from "../../i18n";
import { isEditableKeyboardEvent } from "../../utils/keyboard";
import type { EditorTool, ZoneDrawMode } from "./EditorToolbar";
import type { EditorSelection } from "./InspectorPanel";
import {
  type EditorInteractionMachine,
  createEditorInteractionMachine,
  formatBlueprintNodeTransform,
  formatFlowerNodeTransform,
  formatFurnitureNodeTransform,
  restoreBlueprintNodeTransform,
  restoreFlowerNodeTransform,
  restoreFurnitureNodeTransform,
} from "./editorInteractionMachine";
import {
  type BlueprintCalibrationState,
  type FlowerDragState,
  type FurnitureDragState,
  type FurnitureRotateState,
  IDLE_INTERACTION_STATE,
  type InteractionState,
  type OpeningDragState,
  type OpeningPreviewState,
  type RectDragState,
  type ZoneBodyDragState,
  type ZoneVertexDragState,
  getInteractionPointerId,
  isPointerDragInteraction,
} from "./editorInteractionTypes";
import {
  BASE_PX_PER_METER,
  CALIBRATION_MIN_WORLD_DIST_M,
  type NearestWallOpeningHit,
  computePinchTransform,
  snapCoord,
} from "./editorMath";
import {
  type EditorNudgeController,
  type PendingNudge,
  createEditorNudgeController,
} from "./editorNudge";

const EMPTY_POINTS: Point2D[] = [];

function getActiveCalibration(state: InteractionState): BlueprintCalibrationState | undefined {
  if (state.kind === "calibrateBlueprint") {
    return state.step === "confirm"
      ? { ...state, draggingEndpoint: null, dragPointerId: null }
      : state;
  }
  if ((state.kind === "pan" || state.kind === "pinch") && state.resumeCalibration) {
    return state.resumeCalibration;
  }
  return undefined;
}

interface PointerReleaseEventLike {
  pointerId: number;
  pointerType: string;
  shiftKey: boolean;
}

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
  applyImperativeGesture: (tx: number, ty: number, scaleRatio: number, nextZoom: number) => void;
  commitViewport: (nextPan?: Point2D, nextZoom?: number) => void;
  worldToScreen: (wx: number, wy: number) => Point2D;
  screenToWorld: (sx: number, sy: number) => Point2D;
  resolveSnappedPoint: (
    clientX: number,
    clientY: number,
    shiftKey: boolean,
    ignoreVertexId?: string,
  ) => Point2D;
  findNearestWall: (sx: number, sy: number, fine: boolean) => NearestWallOpeningHit | null;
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
  onUpsertPlaceable?: (input: UpsertPlaceableInput) => Promise<PlaceableItem | null>;
  onDeletePlaceable?: (placeableId: string) => Promise<void>;
  onUpdateBlueprint?: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  canUndo: boolean;
  canRedo: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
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
  onUpdateBlueprint,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: UseEditorInteractionsParams) {
  const [renderState, setRenderState] = useState<InteractionState>(IDLE_INTERACTION_STATE);
  const [cursorWorld, setCursorWorld] = useState<Point2D | null>(null);
  const [hoverOpeningPreview, setHoverOpeningPreview] = useState<OpeningPreviewState | null>(null);
  const [isSpacePanning, setIsSpacePanning] = useState(false);

  const mountedRef = useRef(true);
  const spacePressedRef = useRef(false);
  const pendingTouchCalTapRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    sx: number;
    sy: number;
  } | null>(null);
  const machineCallbacksRef = useRef({
    applyImperativePan,
    commitViewport,
    setZoneError,
  });
  machineCallbacksRef.current = {
    applyImperativePan,
    commitViewport,
    setZoneError,
  };

  const machineRef = useRef<EditorInteractionMachine | null>(null);
  if (!machineRef.current) {
    machineRef.current = createEditorInteractionMachine({
      onRenderStateChange: (next) => setRenderState(next),
      getLiveScale: () => BASE_PX_PER_METER * liveViewportRef.current.zoom,
      capturePointer: (pointerId) => {
        try {
          svgRef.current?.setPointerCapture(pointerId);
        } catch {
          // Ignore if capture fails on synthetic events
        }
      },
      releasePointer: (pointerId) => {
        try {
          if (svgRef.current?.hasPointerCapture(pointerId)) {
            svgRef.current.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore if capture release fails on synthetic events
        }
      },
      restorePan: (origPan) => {
        machineCallbacksRef.current.applyImperativePan(origPan);
      },
      restorePinchViewport: (startPan, startZoom) => {
        machineCallbacksRef.current.commitViewport(startPan, startZoom);
      },
      onCancelExtra: () => {
        pendingTouchCalTapRef.current = null;
        machineCallbacksRef.current.setZoneError(null);
        setHoverOpeningPreview(null);
      },
    });
  }
  const machine = machineRef.current;

  const nudgeCallbacksRef = useRef({
    flowers,
    placeables,
    onUpsertFlower,
    onUpsertPlaceable,
  });
  nudgeCallbacksRef.current = {
    flowers,
    placeables,
    onUpsertFlower,
    onUpsertPlaceable,
  };

  const applyNudgePreview = useCallback(
    (entry: PendingNudge) => {
      const svg = svgRef.current;
      if (!svg) return;
      const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
      if (entry.kind === "flower") {
        const node = svg.querySelector<SVGGElement>(`[data-flower-id="${CSS.escape(entry.id)}"]`);
        node?.setAttribute("transform", formatFlowerNodeTransform(entry.x, entry.y, liveScale));
      } else {
        const node = svg.querySelector<SVGGElement>(
          `[data-furniture-id="${CSS.escape(entry.id)}"]`,
        );
        node?.setAttribute(
          "transform",
          formatFurnitureNodeTransform(entry.x, entry.y, entry.baseItem.rotation_rad, liveScale),
        );
      }
    },
    [svgRef, liveViewportRef],
  );

  const revertNudgePreview = useCallback(
    (entry: PendingNudge) => {
      const svg = svgRef.current;
      if (!svg) return;
      const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
      if (entry.kind === "flower") {
        const node = svg.querySelector<SVGGElement>(`[data-flower-id="${CSS.escape(entry.id)}"]`);
        restoreFlowerNodeTransform(node, entry.baseFlower, liveScale);
      } else {
        const node = svg.querySelector<SVGGElement>(
          `[data-furniture-id="${CSS.escape(entry.id)}"]`,
        );
        restoreFurnitureNodeTransform(node, entry.baseItem, liveScale);
      }
    },
    [svgRef, liveViewportRef],
  );

  const nudgeControllerRef = useRef<EditorNudgeController | null>(null);
  if (!nudgeControllerRef.current) {
    nudgeControllerRef.current = createEditorNudgeController({
      getFlowers: () => nudgeCallbacksRef.current.flowers,
      getPlaceables: () => nudgeCallbacksRef.current.placeables,
      onUpsertFlower: (input) => nudgeCallbacksRef.current.onUpsertFlower(input),
      onUpsertPlaceable: (input) =>
        nudgeCallbacksRef.current.onUpsertPlaceable
          ? nudgeCallbacksRef.current.onUpsertPlaceable(input)
          : Promise.resolve(null),
      onPreview: applyNudgePreview,
      onRevert: revertNudgePreview,
      isMounted: () => mountedRef.current,
    });
  }
  const nudgeController = nudgeControllerRef.current;

  const cancelInteraction = useCallback(() => {
    nudgeController.flush();
    machine.cancelInteraction();
  }, [machine, nudgeController]);

  // Flush pending keyboard nudges when selection or active floor changes
  const nudgeSelectionKey =
    selection?.kind === "flower" || selection?.kind === "furniture"
      ? `${selection.kind}:${selection.id}`
      : "";
  const prevNudgeScopeRef = useRef({ selectionKey: nudgeSelectionKey, floorId: floor.id });
  useEffect(() => {
    const prev = prevNudgeScopeRef.current;
    if (prev.selectionKey !== nudgeSelectionKey || prev.floorId !== floor.id) {
      prevNudgeScopeRef.current = { selectionKey: nudgeSelectionKey, floorId: floor.id };
      nudgeController.flush();
    }
  }, [nudgeSelectionKey, floor.id, nudgeController]);

  const clearZoneDraft = useCallback(() => {
    const current = machine.getState();
    if (current.kind === "zoneRect" || current.kind === "zonePoly") {
      machine.cancelInteraction();
    } else {
      setZoneError(null);
    }
  }, [machine, setZoneError]);

  const clearHoverOpeningPreview = useCallback(() => {
    setHoverOpeningPreview(null);
  }, []);

  const handleUndo = useCallback(() => {
    if (nudgeController.revertPending()) {
      machine.cancelInteraction();
      return;
    }
    if (!onUndo || !canUndo) return;
    machine.cancelInteraction();
    if (nudgeController.isInFlight()) {
      void nudgeController.whenIdle().then(() => {
        if (mountedRef.current) {
          onUndo();
        }
      });
      return;
    }
    onUndo();
  }, [machine, nudgeController, onUndo, canUndo]);

  const handleRedo = useCallback(() => {
    if (nudgeController.revertPending()) {
      machine.cancelInteraction();
      return;
    }
    if (!onRedo || !canRedo) return;
    machine.cancelInteraction();
    if (nudgeController.isInFlight()) {
      void nudgeController.whenIdle().then(() => {
        if (mountedRef.current) {
          onRedo();
        }
      });
      return;
    }
    onRedo();
  }, [machine, nudgeController, onRedo, canRedo]);

  const cancelActiveDragPreservingCalibration = useCallback(() => {
    pendingTouchCalTapRef.current = null;
    const current = machine.getState();
    if (
      current.kind === "calibrateBlueprint" &&
      current.step === "confirm" &&
      current.draggingEndpoint !== null
    ) {
      machine.updateInteraction({ ...current, draggingEndpoint: null, dragPointerId: null });
      return;
    }
    if ((current.kind === "pan" || current.kind === "pinch") && current.resumeCalibration) {
      if (current.kind === "pan") {
        machineCallbacksRef.current.applyImperativePan({
          x: current.origPanX,
          y: current.origPanY,
        });
      } else {
        machineCallbacksRef.current.commitViewport(current.startPan, current.startZoom);
      }
      machine.activePointers.clear();
      machine.finishInteraction();
      return;
    }
    if (isPointerDragInteraction(current)) {
      machine.cancelInteraction();
    }
  }, [machine]);

  const placeCalibrationPoint = useCallback(
    (current: BlueprintCalibrationState, sx: number, sy: number) => {
      const raw = screenToWorld(sx, sy);
      const rawPt = { x: roundMeters(raw.x), y: roundMeters(raw.y) };
      if (current.step === "pickingA") {
        machine.updateInteraction({
          kind: "calibrateBlueprint",
          step: "pickingB",
          pointA: rawPt,
        });
        setCursorWorld(rawPt);
      } else if (
        current.step === "pickingB" &&
        distance2D(current.pointA, rawPt) >= CALIBRATION_MIN_WORLD_DIST_M
      ) {
        machine.updateInteraction({
          kind: "calibrateBlueprint",
          step: "confirm",
          pointA: current.pointA,
          pointB: rawPt,
          draggingEndpoint: null,
          dragPointerId: null,
        });
      }
    },
    [machine, screenToWorld],
  );

  const commitPointerInteraction = useCallback(
    (e: PointerReleaseEventLike) => {
      if (e.pointerType === "touch") {
        machine.activePointers.delete(e.pointerId);
      }

      const current = machine.getState();
      if (
        e.pointerType === "touch" &&
        pendingTouchCalTapRef.current?.pointerId === e.pointerId &&
        current.kind === "calibrateBlueprint" &&
        (current.step === "pickingA" || current.step === "pickingB")
      ) {
        const tap = pendingTouchCalTapRef.current;
        pendingTouchCalTapRef.current = null;
        placeCalibrationPoint(current, tap.sx, tap.sy);
        return;
      }
      if (pendingTouchCalTapRef.current?.pointerId === e.pointerId) {
        pendingTouchCalTapRef.current = null;
      }

      if (current.kind === "pinch") {
        if (machine.activePointers.size < 2) {
          machine.finishInteraction(e.pointerId);
          commitViewport();
        }
        return;
      }

      if (!isPointerDragInteraction(current)) {
        return;
      }

      const expectedPointerId = getInteractionPointerId(current);
      if (expectedPointerId !== null && expectedPointerId !== e.pointerId) {
        return;
      }

      if (
        current.kind === "calibrateBlueprint" &&
        current.step === "confirm" &&
        current.draggingEndpoint !== null
      ) {
        machine.updateInteraction({
          ...current,
          draggingEndpoint: null,
          dragPointerId: null,
        });
        return;
      }

      const finished = machine.finishInteraction(e.pointerId);
      switch (finished.kind) {
        case "pan": {
          const finalPan = liveViewportRef.current.pan;
          if (finalPan.x !== finished.origPanX || finalPan.y !== finished.origPanY) {
            commitViewport(finalPan);
          }
          break;
        }
        case "roomRect": {
          const w = Math.abs(finished.current.x - finished.start.x);
          const d = Math.abs(finished.current.y - finished.start.y);
          if (w >= 0.2 && d >= 0.2) {
            const x0 = Math.min(finished.start.x, finished.current.x);
            const y0 = Math.min(finished.start.y, finished.current.y);
            commitGraph(addRectangularRoom(floor, x0, y0, w, d));
          }
          break;
        }
        case "zoneRect": {
          const w = Math.abs(finished.current.x - finished.start.x);
          const d = Math.abs(finished.current.y - finished.start.y);
          if (w >= 0.2 && d >= 0.2) {
            const x0 = Math.min(finished.start.x, finished.current.x);
            const y0 = Math.min(finished.start.y, finished.current.y);
            commitNewZone([
              { x: x0, y: y0 },
              { x: x0 + w, y: y0 },
              { x: x0 + w, y: y0 + d },
              { x: x0, y: y0 + d },
            ]);
          }
          break;
        }
        case "dragZoneVertex": {
          const orig = floor.zones?.[finished.zoneId];
          if (orig) {
            handleUpdateZone({ ...orig, points: finished.points });
          }
          break;
        }
        case "dragZoneBody": {
          const orig = floor.zones?.[finished.zoneId];
          const moved = finished.points.some(
            (p, i) => p.x !== finished.origPoints[i]?.x || p.y !== finished.origPoints[i]?.y,
          );
          if (orig && moved) {
            handleUpdateZone({ ...orig, points: finished.points });
          }
          break;
        }
        case "dragFlower": {
          const { flower, node, x, y, started } = finished;
          const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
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
            })
              .then((saved) => {
                if (!saved && mountedRef.current) {
                  restoreFlowerNodeTransform(
                    node,
                    flower,
                    BASE_PX_PER_METER * liveViewportRef.current.zoom,
                  );
                }
              })
              .catch(() => {
                if (mountedRef.current) {
                  restoreFlowerNodeTransform(
                    node,
                    flower,
                    BASE_PX_PER_METER * liveViewportRef.current.zoom,
                  );
                }
              });
          } else {
            restoreFlowerNodeTransform(node, flower, liveScale);
          }
          break;
        }
        case "dragBlueprint": {
          const { blueprint, node, offsetX, offsetY, started } = finished;
          const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
          if (
            started &&
            (offsetX !== blueprint.offset_x_m || offsetY !== blueprint.offset_y_m) &&
            onUpdateBlueprint
          ) {
            void onUpdateBlueprint({
              floor_id: floor.id,
              offset_x_m: roundMeters(offsetX),
              offset_y_m: roundMeters(offsetY),
            })
              .then((saved) => {
                if (!saved && mountedRef.current) {
                  restoreBlueprintNodeTransform(
                    node,
                    blueprint,
                    BASE_PX_PER_METER * liveViewportRef.current.zoom,
                  );
                }
              })
              .catch(() => {
                if (mountedRef.current) {
                  restoreBlueprintNodeTransform(
                    node,
                    blueprint,
                    BASE_PX_PER_METER * liveViewportRef.current.zoom,
                  );
                }
              });
          } else {
            restoreBlueprintNodeTransform(node, blueprint, liveScale);
          }
          break;
        }
        case "dragFurniture": {
          const { item, node, x, y, rotationRad, snappedWallId, started } = finished;
          const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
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
              snapToFurnitureSurface: Boolean(catalog?.snapToFurnitureSurface) && !e.shiftKey,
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
            })
              .then((saved) => {
                if (!saved && mountedRef.current) {
                  restoreFurnitureNodeTransform(
                    node,
                    item,
                    BASE_PX_PER_METER * liveViewportRef.current.zoom,
                  );
                }
              })
              .catch(() => {
                if (mountedRef.current) {
                  restoreFurnitureNodeTransform(
                    node,
                    item,
                    BASE_PX_PER_METER * liveViewportRef.current.zoom,
                  );
                }
              });
          } else {
            restoreFurnitureNodeTransform(node, item, liveScale);
          }
          break;
        }
        case "rotateFurniture": {
          const { item, rotationRad } = finished;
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
          break;
        }
        case "dragOpening": {
          const { wallId, openingId, origOffset, currentOffset } = finished;
          if (currentOffset !== origOffset) {
            const wall = floor.walls[wallId];
            const opening = wall?.openings?.find((op) => op.id === openingId);
            if (opening) {
              handleUpdateOpening(wallId, { ...opening, offset_m: currentOffset });
            }
          }
          break;
        }
        case "dragVertex": {
          const { vertexId, x, y } = finished;
          const orig = floor.vertices[vertexId];
          if (orig && (orig.x !== x || orig.y !== y)) {
            commitGraph(moveVertex(floor, vertexId, x, y));
          }
          break;
        }
        default:
          break;
      }
    },
    [
      machine,
      commitViewport,
      liveViewportRef,
      commitGraph,
      floor,
      commitNewZone,
      handleUpdateZone,
      placeables,
      onUpsertFlower,
      onUpsertPlaceable,
      onUpdateBlueprint,
      handleUpdateOpening,
      placeCalibrationPoint,
    ],
  );

  const commitPointerInteractionRef = useRef(commitPointerInteraction);
  commitPointerInteractionRef.current = commitPointerInteraction;

  // Global fallback listeners so releasing mouse/pen outside <svg>, pointercancel, or window blur never leaves a drag stuck
  useEffect(() => {
    mountedRef.current = true;
    const handleWindowPointerUp = (e: PointerEvent) => {
      if (isPointerDragInteraction(machine.getState())) {
        commitPointerInteractionRef.current({
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          shiftKey: e.shiftKey,
        });
      }
    };
    const handleWindowPointerCancel = () => {
      cancelActiveDragPreservingCalibration();
    };
    const handleWindowBlur = () => {
      spacePressedRef.current = false;
      setIsSpacePanning(false);
      nudgeController.flush();
      cancelActiveDragPreservingCalibration();
    };

    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerCancel);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      nudgeController.dispose();
      mountedRef.current = false;
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      window.removeEventListener("blur", handleWindowBlur);
      machine.dispose();
    };
  }, [machine, nudgeController, cancelActiveDragPreservingCalibration]);

  // Keyboard shortcuts: live meter length typing while drawing wall + Esc/Delete/Undo/Redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableKeyboardEvent(e)) {
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === "z" && !e.shiftKey && ((onUndo && canUndo) || nudgeController.hasPending())) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (
          ((key === "z" && e.shiftKey) || key === "y") &&
          ((onRedo && canRedo) || nudgeController.hasPending())
        ) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (e.code === "Space" && getActiveCalibration(machine.getState())) {
        const target = e.target;
        const isInteractiveControl =
          target instanceof Element &&
          Boolean(target.closest("button, a, [role='button'], input, select, textarea"));
        if (isInteractiveControl) {
          return;
        }
        e.preventDefault();
        if (!spacePressedRef.current) {
          spacePressedRef.current = true;
          setIsSpacePanning(true);
        }
        return;
      }

      if (e.key === "Escape") {
        cancelInteraction();
        setSelection(null);
        return;
      }

      const current = machine.getState();

      if (
        activeTool === "zone" &&
        zoneDrawMode === "polygon" &&
        e.key === "Enter" &&
        current.kind === "zonePoly" &&
        current.points.length >= 3
      ) {
        e.preventDefault();
        if (commitNewZone(current.points)) {
          machine.cancelInteraction();
        }
        return;
      }

      if (activeTool === "wall" && current.kind === "wallChain") {
        if (/^[0-9.]$/.test(e.key)) {
          if (e.key === "." && current.typedLength.includes(".")) return;
          e.preventDefault();
          machine.updateInteraction({
            ...current,
            typedLength: current.typedLength + e.key,
          });
          return;
        }
        if (e.key === "Backspace" && current.typedLength.length > 0) {
          e.preventDefault();
          machine.updateInteraction({
            ...current,
            typedLength: current.typedLength.slice(0, -1),
          });
          return;
        }
        if (e.key === "Enter" && current.typedLength.length > 0) {
          e.preventDefault();
          const lenM = Number.parseFloat(current.typedLength);
          if (Number.isFinite(lenM) && lenM >= 0.05) {
            const targetPt = computePointAtLengthAndAngle(
              current.anchor,
              cursorWorld ?? { x: current.anchor.x + 1, y: current.anchor.y },
              lenM,
            );
            const next = addWall(floor, current.anchor, targetPt);
            commitGraph(next);
            machine.updateInteraction({
              kind: "wallChain",
              anchor: targetPt,
              typedLength: "",
            });
          } else {
            machine.updateInteraction({
              ...current,
              typedLength: "",
            });
          }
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
          nudgeController.cancel({ kind: "furniture", id: selection.id });
          if (onDeletePlaceable) {
            void onDeletePlaceable(selection.id);
          }
          setSelection(null);
        } else if (selection.kind === "flower") {
          nudgeController.cancel({ kind: "flower", id: selection.id });
          void onDeleteFlower(selection.id);
          setSelection(null);
        }
        return;
      }

      if (
        !isPointerDragInteraction(current) &&
        !getActiveCalibration(current) &&
        nudgeController.nudge(e, selection)
      ) {
        e.preventDefault();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && spacePressedRef.current) {
        spacePressedRef.current = false;
        setIsSpacePanning(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    activeTool,
    zoneDrawMode,
    commitNewZone,
    handleDeleteZone,
    handleDeleteOpening,
    cursorWorld,
    floor,
    commitGraph,
    selection,
    setSelection,
    cancelInteraction,
    machine,
    nudgeController,
    onDeleteFlower,
    onDeletePlaceable,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
    handleUndo,
    handleRedo,
  ]);

  const handleCanvasPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = refreshSvgRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Track active touch pointers for 2-finger pinch-to-zoom + pan
    if (e.pointerType === "touch") {
      machine.activePointers.set(e.pointerId, { x: sx, y: sy });
      if (machine.activePointers.size === 2) {
        pendingTouchCalTapRef.current = null;
        const entries = Array.from(machine.activePointers.entries());
        const [id1, p1] = entries[0]!;
        const [id2, p2] = entries[1]!;
        machine.beginInteraction(
          {
            kind: "pinch",
            pointerIds: [id1, id2],
            startP1: { ...p1 },
            startP2: { ...p2 },
            startPan: { ...liveViewportRef.current.pan },
            startZoom: liveViewportRef.current.zoom,
            resumeCalibration: getActiveCalibration(machine.getState()),
          },
          { preserveTouchPointers: true, skipRestorePan: true },
        );
        return;
      }
    }

    // Middle-click pans in any tool (preserves calibration if active)
    if (e.button === 1) {
      e.preventDefault();
      machine.beginInteraction({
        kind: "pan",
        pointerId: e.pointerId,
        startScreenX: sx,
        startScreenY: sy,
        origPanX: liveViewportRef.current.pan.x,
        origPanY: liveViewportRef.current.pan.y,
        resumeCalibration: getActiveCalibration(machine.getState()),
      });
      return;
    }

    if (e.button !== 0) return;

    const current = machine.getState();

    // Blueprint 2-point scale calibration mode takes precedence over drawing tools
    if (current.kind === "calibrateBlueprint") {
      if (spacePressedRef.current || current.step === "confirm") {
        machine.beginInteraction({
          kind: "pan",
          pointerId: e.pointerId,
          startScreenX: sx,
          startScreenY: sy,
          origPanX: liveViewportRef.current.pan.x,
          origPanY: liveViewportRef.current.pan.y,
          resumeCalibration: getActiveCalibration(current),
        });
        return;
      }
      if (e.pointerType === "touch") {
        pendingTouchCalTapRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          sx,
          sy,
        };
        return;
      }
      placeCalibrationPoint(current, sx, sy);
      return;
    }

    const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);

    if (activeTool === "wall") {
      if (current.kind !== "wallChain") {
        machine.beginInteraction({
          kind: "wallChain",
          anchor: pt,
          typedLength: "",
        });
        setCursorWorld(pt);
      } else if (distance2D(current.anchor, pt) >= 0.02) {
        const next = addWall(floor, current.anchor, pt);
        commitGraph(next);
        machine.updateInteraction({
          kind: "wallChain",
          anchor: pt,
          typedLength: "",
        });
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
      machine.beginInteraction({
        kind: "roomRect",
        pointerId: e.pointerId,
        start: pt,
        current: pt,
      });
      return;
    }

    if (activeTool === "zone") {
      setZoneError(null);
      if (zoneDrawMode === "rect") {
        machine.beginInteraction({
          kind: "zoneRect",
          pointerId: e.pointerId,
          start: pt,
          current: pt,
        });
      } else {
        const existingPoints = current.kind === "zonePoly" ? current.points : [];
        // Close polygon if clicking near first vertex (with >= 3 points)
        if (existingPoints.length >= 3) {
          const firstScreen = worldToScreen(existingPoints[0]!.x, existingPoints[0]!.y);
          if (Math.hypot(firstScreen.x - sx, firstScreen.y - sy) <= 14) {
            if (commitNewZone(existingPoints)) {
              machine.cancelInteraction();
            }
            return;
          }
        }
        const last = existingPoints[existingPoints.length - 1];
        if (!last || distance2D(last, pt) >= 0.05) {
          const nextPoints = [...existingPoints, pt];
          if (current.kind === "zonePoly") {
            machine.updateInteraction({ kind: "zonePoly", points: nextPoints });
          } else {
            machine.beginInteraction({ kind: "zonePoly", points: nextPoints });
          }
        }
      }
      return;
    }

    if (activeTool === "furniture") {
      const catalog = getFurnitureItem(selectedCatalogId);
      if (catalog && onUpsertPlaceable) {
        const guard = machine.beginAsyncPlacement();
        if (!guard) return;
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
        })
          .then((created) => {
            if (!mountedRef.current || !machine.isAsyncPlacementValid(guard)) return;
            if (created) {
              setSelection({ kind: "furniture", id: created.id });
              setActiveTool("select");
            }
          })
          .finally(() => {
            machine.endAsyncPlacement(guard.token);
          });
      }
      return;
    }

    if (activeTool === "flower") {
      const guard = machine.beginAsyncPlacement();
      if (!guard) return;
      const nextNum = flowers.length + 1;
      const snappedZ = computePlacedFlowerZ(pt.x, pt.y, placeables);
      void onUpsertFlower({
        floor_id: floor.id,
        name: `${t("editor.defaultFlowerName")} ${nextNum}`,
        x: pt.x,
        y: pt.y,
        z: snappedZ,
        diameter_m: DEFAULT_FLOWER_DIAMETER_M,
      })
        .then((created) => {
          if (!mountedRef.current || !machine.isAsyncPlacementValid(guard)) return;
          if (created) {
            setSelection({ kind: "flower", id: created.id });
            setActiveTool("select");
          }
        })
        .finally(() => {
          machine.endAsyncPlacement(guard.token);
        });
      return;
    }

    // Select tool on background: clear selection & start imperative pan
    setSelection(null);
    machine.beginInteraction({
      kind: "pan",
      pointerId: e.pointerId,
      startScreenX: sx,
      startScreenY: sy,
      origPanX: liveViewportRef.current.pan.x,
      origPanY: liveViewportRef.current.pan.y,
    });
  };

  const handleCanvasPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = getSvgRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Update tracked touch pointer
    if (e.pointerType === "touch" && machine.activePointers.has(e.pointerId)) {
      machine.activePointers.set(e.pointerId, { x: sx, y: sy });
      const pendingTap = pendingTouchCalTapRef.current;
      if (
        pendingTap &&
        pendingTap.pointerId === e.pointerId &&
        Math.hypot(e.clientX - pendingTap.startX, e.clientY - pendingTap.startY) > 10
      ) {
        pendingTouchCalTapRef.current = null;
      }
    }

    const current = machine.getState();

    // 2-finger pinch-to-zoom + pan
    if (current.kind === "pinch") {
      const p1 = machine.activePointers.get(current.pointerIds[0]);
      const p2 = machine.activePointers.get(current.pointerIds[1]);
      if (p1 && p2) {
        const res = computePinchTransform(
          current.startP1,
          current.startP2,
          p1,
          p2,
          current.startPan,
          current.startZoom,
        );
        applyImperativeGesture(res.gestureTx, res.gestureTy, res.gestureRatio, res.zoom);
      }
      return;
    }

    // Ignore moves from unrelated pointers while a single-pointer drag is active
    const activePointerId = getInteractionPointerId(current);
    if (activePointerId !== null && activePointerId !== e.pointerId) {
      return;
    }

    switch (current.kind) {
      case "pan": {
        applyImperativePan({
          x: current.origPanX + (sx - current.startScreenX),
          y: current.origPanY + (sy - current.startScreenY),
        });
        return;
      }
      case "dragFlower": {
        const movedPx = Math.hypot(
          e.clientX - current.startClientX,
          e.clientY - current.startClientY,
        );
        const threshold = current.pointerType === "touch" ? 10 : 5;
        if (!current.started && movedPx < threshold) return;

        const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
        machine.updateInteraction({
          ...current,
          started: true,
          x: pt.x,
          y: pt.y,
        });
        const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
        machine.scheduleDragRaf(() => {
          const live = machine.getState();
          if (live.kind === "dragFlower") {
            live.node?.setAttribute(
              "transform",
              formatFlowerNodeTransform(live.x, live.y, liveScale),
            );
          }
        });
        return;
      }
      case "dragBlueprint": {
        const movedPx = Math.hypot(
          e.clientX - current.startClientX,
          e.clientY - current.startClientY,
        );
        const threshold = current.pointerType === "touch" ? 8 : 3;
        if (!current.started && movedPx < threshold) return;

        const raw = screenToWorld(sx, sy);
        const nextOffsetX = roundMeters(raw.x + current.grabOffsetX);
        const nextOffsetY = roundMeters(raw.y + current.grabOffsetY);
        machine.updateInteraction({
          ...current,
          started: true,
          offsetX: nextOffsetX,
          offsetY: nextOffsetY,
        });
        const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
        machine.scheduleDragRaf(() => {
          const live = machine.getState();
          if (live.kind === "dragBlueprint") {
            live.node?.setAttribute(
              "transform",
              formatBlueprintNodeTransform(live.offsetX, live.offsetY, liveScale),
            );
          }
        });
        return;
      }
      case "dragFurniture": {
        const movedPx = Math.hypot(
          e.clientX - current.startClientX,
          e.clientY - current.startClientY,
        );
        const threshold = current.pointerType === "touch" ? 8 : 3;
        if (!current.started && movedPx < threshold) return;

        const raw = screenToWorld(sx, sy);
        const rawX = raw.x + current.offsetX;
        const rawY = raw.y + current.offsetY;

        if (current.item.can_wall_mount && !e.shiftKey) {
          const wallSnap = snapFurnitureToWall({
            x: rawX,
            y: rawY,
            depth_m: current.item.depth_m,
            floor,
          });
          if (wallSnap.snapped) {
            machine.updateInteraction(
              {
                ...current,
                started: true,
                x: wallSnap.x,
                y: wallSnap.y,
                rotationRad: wallSnap.rotation_rad ?? current.item.rotation_rad,
                snappedWallId: wallSnap.wallId,
                isSnappedRender: true,
              },
              { deferRender: true },
            );
            return;
          }
        }

        const nextX = snapCoord(rawX, gridSnap, e.shiftKey);
        const nextY = snapCoord(rawY, gridSnap, e.shiftKey);
        // Immediately clears stale wall-snapped React render state when leaving a wall
        machine.updateInteraction({
          ...current,
          started: true,
          x: nextX,
          y: nextY,
          rotationRad: current.item.rotation_rad,
          snappedWallId: undefined,
          isSnappedRender: false,
        });
        const liveScale = BASE_PX_PER_METER * liveViewportRef.current.zoom;
        machine.scheduleDragRaf(() => {
          const live = machine.getState();
          if (live.kind === "dragFurniture" && !live.isSnappedRender) {
            live.node?.setAttribute(
              "transform",
              formatFurnitureNodeTransform(live.x, live.y, live.rotationRad, liveScale),
            );
          }
        });
        return;
      }
      case "rotateFurniture": {
        const raw = screenToWorld(sx, sy);
        const angle = Math.atan2(raw.y - current.item.y, raw.x - current.item.x);
        // Handle sits at local -Y (angle = -PI/2), so add PI/2
        const rot = snapAngleRad(angle + Math.PI / 2, e.shiftKey ? 1 : 15);
        machine.updateInteraction({ ...current, rotationRad: rot }, { deferRender: true });
        return;
      }
      case "dragVertex": {
        const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey, current.vertexId);
        machine.updateInteraction({ ...current, x: pt.x, y: pt.y }, { deferRender: true });
        return;
      }
      case "dragZoneVertex": {
        const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
        const nextPoints = current.points.map((p, i) => (i === current.index ? pt : p));
        machine.updateInteraction({ ...current, points: nextPoints }, { deferRender: true });
        return;
      }
      case "dragZoneBody": {
        const raw = screenToWorld(sx, sy);
        const rawDx = raw.x - current.startWorld.x;
        const rawDy = raw.y - current.startWorld.y;
        const dx = gridSnap ? snapCoord(rawDx, true, e.shiftKey) : roundMeters(rawDx);
        const dy = gridSnap ? snapCoord(rawDy, true, e.shiftKey) : roundMeters(rawDy);
        const nextPoints = current.origPoints.map((p) => ({
          x: roundMeters(p.x + dx),
          y: roundMeters(p.y + dy),
        }));
        machine.updateInteraction({ ...current, points: nextPoints }, { deferRender: true });
        return;
      }
      case "dragOpening": {
        const wall = floor.walls[current.wallId];
        const a = wall ? floor.vertices[wall.start_vertex_id] : undefined;
        const b = wall ? floor.vertices[wall.end_vertex_id] : undefined;
        const opening = wall?.openings?.find((op) => op.id === current.openingId);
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
          if (validOffset !== null && validOffset !== current.currentOffset) {
            machine.updateInteraction(
              { ...current, currentOffset: validOffset },
              { deferRender: true },
            );
          }
        }
        return;
      }
      case "roomRect": {
        const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
        machine.updateInteraction({ ...current, current: pt }, { deferRender: true });
        return;
      }
      case "zoneRect": {
        const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
        machine.updateInteraction({ ...current, current: pt }, { deferRender: true });
        return;
      }
      case "calibrateBlueprint": {
        const raw = screenToWorld(sx, sy);
        const rawPt = { x: roundMeters(raw.x), y: roundMeters(raw.y) };
        if (current.step === "confirm" && current.draggingEndpoint !== null) {
          machine.updateInteraction(
            current.draggingEndpoint === "A"
              ? { ...current, pointA: rawPt }
              : { ...current, pointB: rawPt },
            { deferRender: true },
          );
          return;
        }
        if (current.step === "pickingA" || current.step === "pickingB") {
          machine.scheduleDragRaf(() => {
            setCursorWorld(rawPt);
          });
        }
        return;
      }
      default:
        break;
    }

    // Passive hover feedback when idle / wallChain / zonePoly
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
        const previewOffset = validOffset ?? clampOpeningOffset(hit.offsetM, widthM, hit.wallLen);
        if (previewOffset !== null) {
          setHoverOpeningPreview({
            wallId: hit.wall.id,
            opening: createDefaultOpening("preview", openingKind, previewOffset),
            valid: validOffset !== null,
          });
        } else {
          setHoverOpeningPreview({
            wallId: hit.wall.id,
            opening: createDefaultOpening("preview", openingKind, roundMeters(hit.wallLen / 2), {
              width_m: Math.min(widthM, Math.max(0.2, hit.wallLen - 0.1)),
            }),
            valid: false,
          });
        }
      }
      return;
    }

    const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
    machine.scheduleDragRaf(() => {
      setCursorWorld(pt);
    });
  };

  const handleCanvasPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    commitPointerInteraction({
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      shiftKey: e.shiftKey,
    });
  };

  const handleCanvasPointerCancel = () => {
    cancelActiveDragPreservingCalibration();
  };

  const handleCanvasDoubleClick = () => {
    const current = machine.getState();
    if (
      activeTool === "zone" &&
      zoneDrawMode === "polygon" &&
      current.kind === "zonePoly" &&
      current.points.length >= 3
    ) {
      if (commitNewZone(current.points)) {
        machine.cancelInteraction();
      }
    }
  };

  const handleCanvasPointerLeave = () => {
    setCursorWorld(null);
    setHoverOpeningPreview(null);
  };

  const startZoneBodyDrag = useCallback(
    (zone: Zone, clientX: number, clientY: number, pointerId?: number) => {
      setSelection({ kind: "zone", id: zone.id });
      setZoneError(null);
      const rect = refreshSvgRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      const startWorld = screenToWorld(sx, sy);
      machine.beginInteraction({
        kind: "dragZoneBody",
        pointerId: pointerId ?? null,
        zoneId: zone.id,
        origPoints: zone.points,
        startWorld,
        points: zone.points,
      });
    },
    [machine, refreshSvgRect, screenToWorld, setSelection, setZoneError],
  );

  const startZoneVertexDrag = useCallback(
    (zone: Zone, index: number, pointerId?: number) => {
      setZoneError(null);
      machine.beginInteraction({
        kind: "dragZoneVertex",
        pointerId: pointerId ?? null,
        zoneId: zone.id,
        index,
        points: zone.points,
      });
    },
    [machine, setZoneError],
  );

  const startOpeningDrag = useCallback(
    (wallId: string, opening: WallOpening, pointerId?: number) => {
      setSelection({ kind: "opening", wallId, id: opening.id });
      machine.beginInteraction({
        kind: "dragOpening",
        pointerId: pointerId ?? null,
        wallId,
        openingId: opening.id,
        origOffset: opening.offset_m,
        currentOffset: opening.offset_m,
      });
    },
    [machine, setSelection],
  );

  const startVertexDrag = useCallback(
    (vertexId: string, x: number, y: number, pointerId?: number) => {
      machine.beginInteraction({
        kind: "dragVertex",
        pointerId: pointerId ?? null,
        vertexId,
        x,
        y,
      });
    },
    [machine],
  );

  const startFurnitureDrag = useCallback(
    (
      item: PlaceableItem,
      clientX: number,
      clientY: number,
      node: SVGGElement | null,
      pointerType = "mouse",
      pointerId?: number,
    ) => {
      if (getActiveCalibration(machine.getState())) return;
      const rect = refreshSvgRect();
      if (!rect) return;
      const raw = screenToWorld(clientX - rect.left, clientY - rect.top);
      setSelection({ kind: "furniture", id: item.id });
      machine.beginInteraction({
        kind: "dragFurniture",
        pointerId: pointerId ?? null,
        item,
        node,
        started: false,
        pointerType,
        isSnappedRender: false,
        x: item.x,
        y: item.y,
        rotationRad: item.rotation_rad,
        offsetX: item.x - raw.x,
        offsetY: item.y - raw.y,
        startClientX: clientX,
        startClientY: clientY,
      });
    },
    [machine, refreshSvgRect, screenToWorld, setSelection],
  );

  const startFurnitureRotate = useCallback(
    (item: PlaceableItem, pointerId?: number) => {
      machine.beginInteraction({
        kind: "rotateFurniture",
        pointerId: pointerId ?? null,
        item,
        rotationRad: item.rotation_rad,
      });
    },
    [machine],
  );

  const startFlowerDrag = useCallback(
    (
      flower: Flower,
      clientX: number,
      clientY: number,
      node: SVGGElement | null,
      pointerType = "mouse",
      pointerId?: number,
    ) => {
      refreshSvgRect();
      setSelection({ kind: "flower", id: flower.id });
      machine.beginInteraction({
        kind: "dragFlower",
        pointerId: pointerId ?? null,
        flower,
        node,
        started: false,
        pointerType,
        x: flower.x,
        y: flower.y,
        startClientX: clientX,
        startClientY: clientY,
      });
    },
    [machine, refreshSvgRect, setSelection],
  );

  const startBlueprintDrag = useCallback(
    (
      blueprint: FloorBlueprint,
      clientX: number,
      clientY: number,
      node: SVGGElement | null,
      pointerType = "mouse",
      pointerId?: number,
    ) => {
      if (getActiveCalibration(machine.getState())) return;
      const rect = refreshSvgRect();
      if (!rect) return;
      const raw = screenToWorld(clientX - rect.left, clientY - rect.top);
      machine.beginInteraction({
        kind: "dragBlueprint",
        pointerId: pointerId ?? null,
        blueprint,
        node,
        started: false,
        pointerType,
        offsetX: blueprint.offset_x_m,
        offsetY: blueprint.offset_y_m,
        grabOffsetX: blueprint.offset_x_m - raw.x,
        grabOffsetY: blueprint.offset_y_m - raw.y,
        startClientX: clientX,
        startClientY: clientY,
      });
    },
    [machine, refreshSvgRect, screenToWorld],
  );

  const startBlueprintCalibration = useCallback(() => {
    if (!floor.blueprint || !onUpdateBlueprint) return;
    setSelection(null);
    if (!floor.blueprint.visible) {
      void onUpdateBlueprint({ floor_id: floor.id, visible: true });
    }
    machine.beginInteraction({ kind: "calibrateBlueprint", step: "pickingA" });
  }, [floor.blueprint, floor.id, machine, onUpdateBlueprint, setSelection]);

  const resetBlueprintCalibration = useCallback(() => {
    const current = machine.getState();
    if (getActiveCalibration(current)) {
      machine.beginInteraction({ kind: "calibrateBlueprint", step: "pickingA" });
    }
  }, [machine]);

  const startCalibrationEndpointDrag = useCallback(
    (endpoint: "A" | "B", pointerId?: number) => {
      const current = machine.getState();
      if (current.kind !== "calibrateBlueprint" || current.step !== "confirm") return;
      refreshSvgRect();
      machine.updateInteraction({
        ...current,
        draggingEndpoint: endpoint,
        dragPointerId: pointerId ?? null,
      });
    },
    [machine, refreshSvgRect],
  );

  // Derived projections from the single discriminated union renderState
  const calibration: BlueprintCalibrationState | null =
    renderState.kind === "calibrateBlueprint" ? renderState : null;
  const wallAnchor = renderState.kind === "wallChain" ? renderState.anchor : null;
  const typedLength = renderState.kind === "wallChain" ? renderState.typedLength : "";
  const roomDrag: RectDragState | null = renderState.kind === "roomRect" ? renderState : null;
  const zoneRectDrag: RectDragState | null = renderState.kind === "zoneRect" ? renderState : null;
  const zonePolyDraft = renderState.kind === "zonePoly" ? renderState.points : EMPTY_POINTS;
  const draggingZoneVertex: ZoneVertexDragState | null =
    renderState.kind === "dragZoneVertex" ? renderState : null;
  const draggingZoneBody: ZoneBodyDragState | null =
    renderState.kind === "dragZoneBody" ? renderState : null;
  const draggingFurniture: FurnitureDragState | null =
    renderState.kind === "dragFurniture" && renderState.isSnappedRender ? renderState : null;
  const rotatingFurniture: FurnitureRotateState | null =
    renderState.kind === "rotateFurniture" ? renderState : null;
  const draggingOpening: OpeningDragState | null =
    renderState.kind === "dragOpening" ? renderState : null;
  const draggingVertex = renderState.kind === "dragVertex" ? renderState : null;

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
    calibration,
    isSpacePanning,
    // Reset & history helpers
    cancelInteraction,
    clearZoneDraft,
    clearHoverOpeningPreview,
    handleUndo,
    handleRedo,
    // Canvas event handlers
    handleCanvasPointerDown,
    handleCanvasPointerMove,
    handleCanvasPointerUp,
    handleCanvasPointerCancel,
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
    startBlueprintDrag,
    startBlueprintCalibration,
    resetBlueprintCalibration,
    startCalibrationEndpointDrag,
  };
}
