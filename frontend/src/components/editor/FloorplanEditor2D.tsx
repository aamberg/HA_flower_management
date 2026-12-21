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
  ComputedFlowerStatus,
  Floor,
  Flower,
  SaveFloorplanInput,
  UpsertFlowerInput,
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
  polygonArea,
  polygonCentroid,
} from "../../geometry/pointInPolygon";
import type { Translator } from "../../i18n";
import { EditorToolbar, type EditorTool } from "./EditorToolbar";
import { InspectorPanel, type EditorSelection } from "./InspectorPanel";

const BASE_PX_PER_METER = 80;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;
const VERTEX_SNAP_PX = 12;

export interface FloorplanEditor2DProps {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  onSaveFloorplan: (input: SaveFloorplanInput) => Promise<void>;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onDeleteFlower: (flowerId: string) => Promise<void>;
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
  flowerStatuses,
  onSaveFloorplan,
  onUpsertFlower,
  onDeleteFlower,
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
  const [draggingVertex, setDraggingVertex] = useState<{
    vertexId: string;
    x: number;
    y: number;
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
      });
    },
    [floor.id, onSaveFloorplan],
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
          target.tagName === "SELECT")
      ) {
        return;
      }

      if (e.key === "Escape") {
        setWallAnchor(null);
        setTypedLength("");
        setRoomDrag(null);
        setSelection(null);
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
    wallAnchor,
    typedLength,
    cursorWorld,
    floor,
    commitGraph,
    selection,
    onDeleteFlower,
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

    if (activeTool === "room") {
      setRoomDrag({ start: pt, current: pt });
      return;
    }

    if (activeTool === "flower") {
      const nextNum = flowers.length + 1;
      void onUpsertFlower({
        floor_id: floor.id,
        name: `${t("editor.defaultFlowerName")} ${nextNum}`,
        x: pt.x,
        y: pt.y,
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

    const pt = resolveSnappedPoint(e.clientX, e.clientY, e.shiftKey);
    setCursorWorld(pt);

    if (roomDrag) {
      setRoomDrag({ ...roomDrag, current: pt });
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

    if (draggingFlower) {
      const { flower, x, y, startClientX, startClientY } = draggingFlower;
      const movedPx = Math.hypot(
        e.clientX - startClientX,
        e.clientY - startClientY,
      );
      setDraggingFlower(null);
      if (movedPx >= 5 && (x !== flower.x || y !== flower.y)) {
        void onUpsertFlower({
          flower_id: flower.id,
          floor_id: flower.floor_id,
          name: flower.name,
          species: flower.species,
          x: roundMeters(x),
          y: roundMeters(y),
          z: flower.z,
          diameter_m: flower.diameter_m,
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
    patch: { name?: string; diameter_m?: number; z?: number },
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
        }}
        gridSnap={gridSnap}
        onToggleGridSnap={() => setGridSnap((prev) => !prev)}
        zoom={zoom}
        onZoomIn={() => setZoom((z) => clampZoom(z * 1.2))}
        onZoomOut={() => setZoom((z) => clampZoom(z / 1.2))}
        onFitView={fitView}
        typedLengthBuffer={typedLength}
      />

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
            onPointerLeave={() => {
              setPanDrag(null);
              setCursorWorld(null);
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
                      className={`fm-room-poly ${isSelected ? "fm-room-selected" : ""}`}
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
                    <line
                      x1={sa.x}
                      y1={sa.y}
                      x2={sb.x}
                      y2={sb.y}
                      strokeWidth={thicknessPx}
                      strokeLinecap="round"
                      className={`fm-wall-line ${isSelected ? "fm-wall-selected" : ""}`}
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
        </div>

        <InspectorPanel
          t={t}
          floor={floor}
          flowers={flowers}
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
          onRenameRoom={(roomId, name) => {
            commitGraph(renameRoom(floor, roomId, name));
          }}
          onAddExactRoom={handleAddExactRoom}
          onUpdateFlower={handleUpdateFlower}
          onWaterFlower={(flowerId) => void onWaterFlower(flowerId)}
          onDeleteFlower={(flowerId) => {
            void onDeleteFlower(flowerId);
            setSelection(null);
          }}
          onOpenFlowerDetails={onOpenFlowerDetails}
          isDevMode={isDevMode}
          onResetDemo={onResetDemo}
        />
      </div>
    </div>
  );
}
