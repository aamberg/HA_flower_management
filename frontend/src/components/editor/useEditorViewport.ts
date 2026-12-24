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
  computeAxisRulerLabels,
  computeEditorLod,
  computeFitViewport,
  findNearestWallForOpening,
  resolveSnappedPointOnFloor,
  type ViewportSize,
} from "./editorMath";

export interface UseEditorViewportParams {
  floor: Floor;
  gridSnap: boolean;
}

const WHEEL_COMMIT_DELAY_MS = 120;

export function useEditorViewport({
  floor,
  gridSnap,
}: UseEditorViewportParams) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cameraGroupRef = useRef<SVGGElement | null>(null);
  const minorPatternRef = useRef<SVGPatternElement | null>(null);
  const majorPatternRef = useRef<SVGPatternElement | null>(null);
  const svgRectRef = useRef<DOMRect | null>(null);

  const [viewport, setViewport] = useState<ViewportSize>({
    width: 900,
    height: 600,
  });
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<Point2D>({ x: 80, y: 60 });

  // Live imperative viewport state so rAF pan/pinch/wheel gestures avoid React renders
  const liveViewportRef = useRef<{ pan: Point2D; zoom: number }>({
    pan: { x: 80, y: 60 },
    zoom: 1.0,
  });
  const gestureBaseRef = useRef<{ pan: Point2D; zoom: number } | null>(null);
  const pendingTransformRef = useRef<{
    tx: number;
    ty: number;
    scaleRatio: number;
  } | null>(null);
  const transformRafRef = useRef<number | null>(null);
  const wheelCommitTimerRef = useRef<number | null>(null);

  // Keep liveViewportRef synced when committed React state changes
  useEffect(() => {
    liveViewportRef.current = { pan, zoom };
    gestureBaseRef.current = null;
    const t = `translate(${pan.x}, ${pan.y})`;
    cameraGroupRef.current?.setAttribute("transform", t);
    minorPatternRef.current?.setAttribute("patternTransform", t);
    majorPatternRef.current?.setAttribute("patternTransform", t);
  }, [pan, zoom]);

  // Clean up pending rAF / timers on unmount
  useEffect(() => {
    return () => {
      if (transformRafRef.current !== null) {
        cancelAnimationFrame(transformRafRef.current);
      }
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
    };
  }, []);

  const scale = BASE_PX_PER_METER * zoom;
  const lod = useMemo(() => computeEditorLod(zoom), [zoom]);

  const flushPendingTransform = useCallback(() => {
    transformRafRef.current = null;
    const pending = pendingTransformRef.current;
    if (!pending) return;
    pendingTransformRef.current = null;
    const { tx, ty, scaleRatio } = pending;
    const transform =
      Math.abs(scaleRatio - 1) < 1e-4
        ? `translate(${tx}, ${ty})`
        : `translate(${tx}, ${ty}) scale(${scaleRatio})`;
    cameraGroupRef.current?.setAttribute("transform", transform);
    minorPatternRef.current?.setAttribute("patternTransform", transform);
    majorPatternRef.current?.setAttribute("patternTransform", transform);
  }, []);

  const scheduleTransform = useCallback(
    (tx: number, ty: number, scaleRatio: number) => {
      pendingTransformRef.current = { tx, ty, scaleRatio };
      if (transformRafRef.current === null) {
        transformRafRef.current = requestAnimationFrame(flushPendingTransform);
      }
    },
    [flushPendingTransform],
  );

  const applyImperativePan = useCallback(
    (nextPan: Point2D) => {
      liveViewportRef.current = {
        pan: nextPan,
        zoom: liveViewportRef.current.zoom,
      };
      scheduleTransform(nextPan.x, nextPan.y, 1);
    },
    [scheduleTransform],
  );

  const applyImperativeGesture = useCallback(
    (tx: number, ty: number, scaleRatio: number, nextZoom: number) => {
      liveViewportRef.current = {
        pan: { x: tx, y: ty },
        zoom: nextZoom,
      };
      scheduleTransform(tx, ty, scaleRatio);
    },
    [scheduleTransform],
  );

  const commitViewport = useCallback(
    (nextPan?: Point2D, nextZoom?: number) => {
      if (transformRafRef.current !== null) {
        cancelAnimationFrame(transformRafRef.current);
        transformRafRef.current = null;
        pendingTransformRef.current = null;
      }
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = null;
      }
      const finalPan = nextPan ?? liveViewportRef.current.pan;
      const finalZoom = nextZoom ?? liveViewportRef.current.zoom;
      liveViewportRef.current = { pan: finalPan, zoom: finalZoom };
      gestureBaseRef.current = null;
      setPan(finalPan);
      setZoom(finalZoom);
    },
    [],
  );

  const refreshSvgRect = useCallback((): DOMRect | null => {
    const rect = svgRef.current?.getBoundingClientRect() ?? null;
    if (rect) {
      svgRectRef.current = rect;
    }
    return rect;
  }, []);

  const getSvgRect = useCallback((): DOMRect | null => {
    return svgRectRef.current ?? refreshSvgRect();
  }, [refreshSvgRect]);

  const worldToCanvas = useCallback(
    (wx: number, wy: number): Point2D => ({
      x: wx * scale,
      y: wy * scale,
    }),
    [scale],
  );

  const worldToScreen = useCallback(
    (wx: number, wy: number): Point2D => {
      const live = liveViewportRef.current;
      const liveScale = BASE_PX_PER_METER * live.zoom;
      return {
        x: wx * liveScale + live.pan.x,
        y: wy * liveScale + live.pan.y,
      };
    },
    [],
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number): Point2D => {
      const live = liveViewportRef.current;
      const liveScale = BASE_PX_PER_METER * live.zoom;
      return {
        x: (sx - live.pan.x) / liveScale,
        y: (sy - live.pan.y) / liveScale,
      };
    },
    [],
  );

  const fitView = useCallback(() => {
    const fitted = computeFitViewport(floor.vertices, viewport);
    commitViewport(fitted.pan, fitted.zoom);
  }, [floor.vertices, viewport, commitViewport]);

  const zoomIn = useCallback(() => {
    const nextZoom = clampZoom(liveViewportRef.current.zoom * 1.2);
    commitViewport(liveViewportRef.current.pan, nextZoom);
  }, [commitViewport]);

  const zoomOut = useCallback(() => {
    const nextZoom = clampZoom(liveViewportRef.current.zoom / 1.2);
    commitViewport(liveViewportRef.current.pan, nextZoom);
  }, [commitViewport]);

  // Track SVG container size and cached bounding rect
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
        svgRectRef.current = el.getBoundingClientRect();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleWheel = useCallback(
    (e: ReactWheelEvent<SVGSVGElement>) => {
      e.preventDefault();
      const rect = refreshSvgRect();
      if (!rect) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (!gestureBaseRef.current) {
        gestureBaseRef.current = {
          pan: { ...liveViewportRef.current.pan },
          zoom: liveViewportRef.current.zoom,
        };
      }
      const base = gestureBaseRef.current;
      const cur = liveViewportRef.current;
      const curScale = BASE_PX_PER_METER * cur.zoom;
      const worldBeforeX = (sx - cur.pan.x) / curScale;
      const worldBeforeY = (sy - cur.pan.y) / curScale;

      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = clampZoom(cur.zoom * factor);
      const nextScale = BASE_PX_PER_METER * nextZoom;
      const nextPanX = sx - worldBeforeX * nextScale;
      const nextPanY = sy - worldBeforeY * nextScale;
      const scaleRatio = nextZoom / base.zoom;

      applyImperativeGesture(nextPanX, nextPanY, scaleRatio, nextZoom);

      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        commitViewport();
      }, WHEEL_COMMIT_DELAY_MS);
    },
    [refreshSvgRect, applyImperativeGesture, commitViewport],
  );

  const resolveSnappedPoint = useCallback(
    (
      clientX: number,
      clientY: number,
      shiftKey: boolean,
      ignoreVertexId?: string,
    ): Point2D => {
      const rect = getSvgRect();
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
    [floor.vertices, gridSnap, screenToWorld, worldToScreen, getSvgRect],
  );

  const findNearestWall = useCallback(
    (sx: number, sy: number, fine: boolean) =>
      findNearestWallForOpening({
        sx,
        sy,
        fine,
        gridSnap,
        floor,
        scale: BASE_PX_PER_METER * liveViewportRef.current.zoom,
        screenToWorld,
      }),
    [floor, gridSnap, screenToWorld],
  );

  const axisRulers = useMemo(
    () => computeAxisRulerLabels(viewport, scale, pan),
    [viewport, scale, pan],
  );

  return {
    svgRef,
    cameraGroupRef,
    minorPatternRef,
    majorPatternRef,
    liveViewportRef,
    viewport,
    zoom,
    pan,
    setPan,
    scale,
    lod,
    worldToCanvas,
    worldToScreen,
    screenToWorld,
    refreshSvgRect,
    getSvgRect,
    applyImperativePan,
    applyImperativeGesture,
    commitViewport,
    fitView,
    zoomIn,
    zoomOut,
    handleWheel,
    resolveSnappedPoint,
    findNearestWall,
    axisRulers,
  };
}
