import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { Floor } from "../../api/types";
import type { Point2D } from "../../geometry/pointInPolygon";
import {
  BASE_PX_PER_METER,
  clampZoom,
  computeFitViewport,
  computeGridLines,
  findNearestWallForOpening,
  resolveSnappedPointOnFloor,
  type ViewportSize,
} from "./editorMath";

export interface UseEditorViewportParams {
  floor: Floor;
  gridSnap: boolean;
}

export function useEditorViewport({
  floor,
  gridSnap,
}: UseEditorViewportParams) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [viewport, setViewport] = useState<ViewportSize>({
    width: 900,
    height: 600,
  });
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<Point2D>({ x: 80, y: 60 });

  const scale = BASE_PX_PER_METER * zoom;

  const worldToScreen = useCallback(
    (wx: number, wy: number): Point2D => ({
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
    const fitted = computeFitViewport(floor.vertices, viewport);
    setZoom(fitted.zoom);
    setPan(fitted.pan);
  }, [floor.vertices, viewport]);

  const zoomIn = useCallback(() => {
    setZoom((z) => clampZoom(z * 1.2));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => clampZoom(z / 1.2));
  }, []);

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

  const handleWheel = useCallback(
    (e: ReactWheelEvent<SVGSVGElement>) => {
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
    },
    [screenToWorld, zoom],
  );

  const resolveSnappedPoint = useCallback(
    (
      clientX: number,
      clientY: number,
      shiftKey: boolean,
      ignoreVertexId?: string,
    ): Point2D => {
      const rect = svgRef.current?.getBoundingClientRect();
      const sx = rect ? clientX - rect.left : clientX;
      const sy = rect ? clientY - rect.top : clientY;
      return resolveSnappedPointOnFloor({
        sx,
        sy,
        shiftKey,
        gridSnap,
        vertices: floor.vertices,
        screenToWorld,
        worldToScreen,
        ignoreVertexId,
      });
    },
    [floor.vertices, gridSnap, screenToWorld, worldToScreen],
  );

  const findNearestWall = useCallback(
    (sx: number, sy: number, fine: boolean) =>
      findNearestWallForOpening({
        sx,
        sy,
        fine,
        gridSnap,
        floor,
        scale,
        screenToWorld,
      }),
    [floor, gridSnap, scale, screenToWorld],
  );

  const gridLines = useMemo(
    () => computeGridLines(viewport, zoom, scale, pan, screenToWorld),
    [viewport, zoom, scale, pan, screenToWorld],
  );

  return {
    svgRef,
    viewport,
    zoom,
    pan,
    setPan,
    scale,
    worldToScreen,
    screenToWorld,
    fitView,
    zoomIn,
    zoomOut,
    handleWheel,
    resolveSnappedPoint,
    findNearestWall,
    gridLines,
  };
}
