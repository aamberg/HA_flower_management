/**
 * Mobile-first imperative Three.js scene controller for View 2 (3D) and View 3 (Pixel).
 *
 * Key performance invariants (ADR-008):
 * - Touch/mobile devices (`pointer: coarse`): antialias disabled, DPR capped at 1.0.
 *   Desktop: antialias enabled, DPR capped at 1.5. Real-time shadow maps disabled.
 * - On-demand requestAnimationFrame loop: runs while orbiting or animating wall cutaway,
 *   and sleeps completely when idle (zero battery/thermal drain on tablets).
 * - Global camera-facing wall cutaway backed by a precomputed `FloorCutawayCache`
 *   with zero per-frame heap allocations.
 * - Imperative DOM transform updates for projected room labels and plant badges
 *   (zero per-frame React re-renders; skipped completely when camera is stationary).
 * - Shared geometry/material disposal on floorplan rebuild and unmount.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  FlowerStatusState,
  PlaceableItem,
  ThemeMode,
} from "../../api/types";
import {
  getRoomsContainingZones,
  polygonCentroid,
} from "../../geometry/pointInPolygon";
import {
  CUTAWAY_SNAP_EPSILON,
  DEFAULT_WALL_HEIGHT_RATIO,
  buildFloorCutawayCache,
  computeWallTargetsFromCache,
  dampHeightRatio,
  type FloorCutawayCache,
  type WallCutawayMode,
} from "../../geometry/wallCutaway";
import {
  buildFloorplanMeshes,
  type FloorplanSceneHandles,
} from "./FloorplanMeshBuilder";
import {
  buildFurnitureMeshes,
  type FurnitureSceneHandles,
} from "./FurnitureSceneBuilder";
import { PixelPass, type PixelScale } from "./PixelPass";
import {
  buildPixelPlantsMeshes,
  type PixelPlantsSceneHandles,
} from "./PixelPlantBuilder";
import {
  buildPlantsMeshes,
  type PlantsSceneHandles,
} from "./ProceduralPlantBuilder";

export interface HoverTooltipState {
  kind: "flower";
  id: string;
  label: string;
  statusState?: FlowerStatusState;
  x: number;
  y: number;
}

export interface SceneControllerCallbacks {
  onSelectFlower: (flowerId: string, anchor: { x: number; y: number }) => void;
  onHoverChange: (hover: HoverTooltipState | null) => void;
  onContextLostChange?: (lost: boolean) => void;
}

const MAX_PIXEL_RATIO_DESKTOP = 1.5;
const MAX_PIXEL_RATIO_MOBILE = 1.0;
const TAP_MAX_DIST_MOUSE_PX = 8;
const TAP_MAX_DIST_TOUCH_PX = 14;
const TAP_MAX_DURATION_MS = 380;

function detectCoarsePointer(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

function detectReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export class SceneController {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneControllerCallbacks;
  private readonly isTouchDevice: boolean;
  private readonly maxPixelRatio: number;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly ambientLight: THREE.AmbientLight;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly projVec = new THREE.Vector3();

  private floor: Floor | null = null;
  private cutawayCache: FloorCutawayCache | null = null;
  private readonly wallTargetMap = new Map<string, number>();
  private readonly pillarTargetMap = new Map<string, number>();
  private cutawayDirty = true;
  private lastCamCutawayX = Number.NaN;
  private lastCamCutawayZ = Number.NaN;

  private flowers: Flower[] = [];
  private placeables: PlaceableItem[] = [];
  private flowerById = new Map<string, Flower>();
  private flowerStatuses: Record<string, ComputedFlowerStatus> = {};
  private theme: ThemeMode;
  private wallMode: WallCutawayMode = "auto";
  private renderMode: "3d" | "pixel" = "3d";
  private pixelScale: PixelScale = 2;

  private floorplanHandles: FloorplanSceneHandles | null = null;
  private furnitureHandles: FurnitureSceneHandles | null = null;
  private plantsHandles: PlantsSceneHandles | null = null;
  private pixelPlantsHandles: PixelPlantsSceneHandles | null = null;
  private pixelPass: PixelPass | null = null;

  private readonly roomLabelEls = new Map<string, HTMLElement>();
  private readonly zoneLabelEls = new Map<string, HTMLElement>();
  private zoneLabelInfos: Array<{
    id: string;
    centroidX: number;
    centroidZ: number;
  }> = [];
  private hiddenRoomLabelIds = new Set<string>();
  private readonly badgeEls = new Map<string, HTMLElement>();
  private overlaysDirty = true;
  private lastOverlayCamPos = new THREE.Vector3(
    Number.NaN,
    Number.NaN,
    Number.NaN,
  );
  private lastOverlayTarget = new THREE.Vector3(
    Number.NaN,
    Number.NaN,
    Number.NaN,
  );

  private hoveredFlowerId: string | null = null;

  private pointerDownInfo: {
    x: number;
    y: number;
    time: number;
    pointerType: string;
  } | null = null;

  private rafId: number | null = null;
  private inTick = false;
  private renderRequestedInTick = false;
  private lastFrameMs = 0;
  private disposed = false;
  private contextLost = false;
  private width = 1;
  private height = 1;

  constructor(
    container: HTMLElement,
    initialTheme: ThemeMode,
    callbacks: SceneControllerCallbacks,
  ) {
    this.container = container;
    this.theme = initialTheme;
    this.callbacks = callbacks;
    this.isTouchDevice = detectCoarsePointer();
    this.maxPixelRatio = this.isTouchDevice
      ? MAX_PIXEL_RATIO_MOBILE
      : MAX_PIXEL_RATIO_DESKTOP;

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isTouchDevice,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.maxPixelRatio),
    );
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    container.appendChild(canvas);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      42,
      this.width / this.height,
      0.1,
      120,
    );
    this.camera.position.set(8, 9, 10);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.12;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 42;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener("change", this.handleControlsChange);

    // Mobile-first architectural lighting (no shadow maps)
    this.hemiLight = new THREE.HemisphereLight(0xfffdf8, 0xc8c0b4, 0.95);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff7e8, 0.85);
    this.dirLight.position.set(10, 18, 12);
    this.scene.add(this.dirLight);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(this.ambientLight);

    this.applyThemeLighting(initialTheme);

    // Pointer & WebGL context listeners
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerup", this.handlePointerUp);
    canvas.addEventListener("pointerleave", this.handlePointerLeave);
    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    canvas.addEventListener("webglcontextrestored", this.handleContextRestored);
  }

  registerRoomLabelElement(roomId: string, el: HTMLElement | null): void {
    if (el) {
      this.roomLabelEls.set(roomId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.roomLabelEls.delete(roomId);
    }
  }

  registerZoneLabelElement(zoneId: string, el: HTMLElement | null): void {
    if (el) {
      this.zoneLabelEls.set(zoneId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.zoneLabelEls.delete(zoneId);
    }
  }

  registerBadgeElement(flowerId: string, el: HTMLElement | null): void {
    if (el) {
      this.badgeEls.set(flowerId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.badgeEls.delete(flowerId);
    }
  }

  private applyThemeLighting(theme: ThemeMode): void {
    if (this.renderMode === "pixel") {
      if (theme === "dark") {
        // Cozy dimmed evening indoor lighting — keeps brick terracotta & oak floors warm
        this.scene.background = new THREE.Color(0x12161d);
        this.hemiLight.color.setHex(0xa8bce0);
        this.hemiLight.groundColor.setHex(0x3a2d25);
        this.hemiLight.intensity = 0.78;
        this.dirLight.color.setHex(0xffdca8);
        this.dirLight.intensity = 0.84;
        this.ambientLight.intensity = 0.28;
      } else {
        // Warm sunlit pixel daylight
        this.scene.background = new THREE.Color(0xd7e0d0);
        this.hemiLight.color.setHex(0xfffdf5);
        this.hemiLight.groundColor.setHex(0xbfb29e);
        this.hemiLight.intensity = 0.96;
        this.dirLight.color.setHex(0xfff5de);
        this.dirLight.intensity = 0.92;
        this.ambientLight.intensity = 0.22;
      }
      return;
    }

    if (theme === "dark") {
      this.scene.background = new THREE.Color(0x14181e);
      this.hemiLight.color.setHex(0xd8e2f0);
      this.hemiLight.groundColor.setHex(0x232830);
      this.hemiLight.intensity = 0.85;
      this.dirLight.color.setHex(0xf2e8d8);
      this.dirLight.intensity = 0.78;
      this.ambientLight.intensity = 0.32;
    } else {
      this.scene.background = new THREE.Color(0xeae6de);
      this.hemiLight.color.setHex(0xfffdf8);
      this.hemiLight.groundColor.setHex(0xcbc3b7);
      this.hemiLight.intensity = 0.98;
      this.dirLight.color.setHex(0xfff6e5);
      this.dirLight.intensity = 0.88;
      this.ambientLight.intensity = 0.24;
    }
  }

  private ensurePixelResources(): void {
    if (!this.pixelPass) {
      this.pixelPass = new PixelPass(this.width, this.height, this.pixelScale);
      this.pixelPass.setTheme(this.theme);
    }
    if (!this.pixelPlantsHandles) {
      this.pixelPlantsHandles = buildPixelPlantsMeshes(
        this.flowers,
        this.flowerStatuses,
        this.theme,
        this.placeables,
      );
      this.pixelPlantsHandles.root.visible = this.renderMode === "pixel";
      this.scene.add(this.pixelPlantsHandles.root);
    }
  }

  private getActivePlantsHandles(): PlantsSceneHandles | null {
    if (this.renderMode === "pixel" && this.pixelPlantsHandles) {
      return this.pixelPlantsHandles;
    }
    return this.plantsHandles;
  }

  setTheme(theme: ThemeMode): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.applyThemeLighting(theme);
    this.floorplanHandles?.applyTheme(theme);
    this.furnitureHandles?.applyTheme(theme);
    this.plantsHandles?.applyTheme(theme);
    this.pixelPlantsHandles?.applyTheme(theme);
    this.pixelPass?.setTheme(theme);
    this.requestRender();
  }

  setWallMode(mode: WallCutawayMode): void {
    if (this.wallMode === mode) return;
    this.wallMode = mode;
    this.cutawayDirty = true;
    this.requestRender();
  }

  /** Toggle between View 2 (3D) and View 3 (Pixel) with zero camera or scene rebuild. */
  setRenderMode(mode: "3d" | "pixel"): void {
    if (this.renderMode === mode) return;
    this.renderMode = mode;
    if (mode === "pixel") {
      this.ensurePixelResources();
    }
    this.floorplanHandles?.setRenderMode(mode);
    if (this.plantsHandles) {
      this.plantsHandles.root.visible = mode === "3d";
    }
    if (this.pixelPlantsHandles) {
      this.pixelPlantsHandles.root.visible = mode === "pixel";
    }
    this.applyThemeLighting(this.theme);
    this.overlaysDirty = true;
    this.requestRender();
  }

  setPixelScale(scale: PixelScale): void {
    if (this.pixelScale === scale) return;
    this.pixelScale = scale;
    this.pixelPass?.setPixelSize(scale);
    this.requestRender();
  }

  setFloorplan(floor: Floor): void {
    const isNewFloor = !this.floor || this.floor.id !== floor.id;
    this.floor = floor;
    this.cutawayCache = buildFloorCutawayCache(floor);
    this.hiddenRoomLabelIds = getRoomsContainingZones(floor);
    this.zoneLabelInfos = Object.values(floor.zones ?? {})
      .filter((z) => z.points && z.points.length >= 3)
      .map((z) => {
        const c = polygonCentroid(z.points);
        return { id: z.id, centroidX: c.x, centroidZ: c.y };
      });
    this.cutawayDirty = true;
    this.overlaysDirty = true;

    if (this.floorplanHandles) {
      this.scene.remove(this.floorplanHandles.root);
      this.floorplanHandles.dispose();
      this.floorplanHandles = null;
    }
    if (this.furnitureHandles) {
      this.scene.remove(this.furnitureHandles.root);
      this.furnitureHandles.dispose();
      this.furnitureHandles = null;
    }

    this.floorplanHandles = buildFloorplanMeshes(
      floor,
      this.theme,
      this.renderMode,
    );
    this.scene.add(this.floorplanHandles.root);

    if (isNewFloor) {
      this.resetCamera();
    } else {
      this.requestRender();
    }
  }

  setPlaceables(placeables: PlaceableItem[]): void {
    this.placeables = placeables;
    if (this.furnitureHandles) {
      this.scene.remove(this.furnitureHandles.root);
      this.furnitureHandles.dispose();
      this.furnitureHandles = null;
    }
    this.furnitureHandles = buildFurnitureMeshes(placeables, this.theme);
    this.scene.add(this.furnitureHandles.root);

    // Re-sync plant shadows & vertical guide lines against updated furniture surfaces
    this.rebuildPlants();
    this.requestRender();
  }

  private rebuildPlants(): void {
    if (this.plantsHandles) {
      this.scene.remove(this.plantsHandles.root);
      this.plantsHandles.dispose();
      this.plantsHandles = null;
    }

    this.plantsHandles = buildPlantsMeshes(
      this.flowers,
      this.flowerStatuses,
      this.theme,
      this.placeables,
    );
    this.plantsHandles.root.visible = this.renderMode === "3d";
    this.scene.add(this.plantsHandles.root);

    if (this.pixelPlantsHandles || this.renderMode === "pixel") {
      if (this.pixelPlantsHandles) {
        this.scene.remove(this.pixelPlantsHandles.root);
        this.pixelPlantsHandles.dispose();
        this.pixelPlantsHandles = null;
      }
      this.pixelPlantsHandles = buildPixelPlantsMeshes(
        this.flowers,
        this.flowerStatuses,
        this.theme,
        this.placeables,
      );
      this.pixelPlantsHandles.root.visible = this.renderMode === "pixel";
      this.scene.add(this.pixelPlantsHandles.root);
    }
  }

  setFlowers(
    flowers: Flower[],
    statuses: Record<string, ComputedFlowerStatus>,
  ): void {
    this.flowers = flowers;
    this.flowerStatuses = statuses;
    this.flowerById = new Map(flowers.map((f) => [f.id, f]));
    this.overlaysDirty = true;

    this.rebuildPlants();

    if (this.hoveredFlowerId && !this.flowerById.has(this.hoveredFlowerId)) {
      this.hoveredFlowerId = null;
      this.callbacks.onHoverChange(null);
    }

    this.requestRender();
  }

  resetCamera(): void {
    const bounds = this.floorplanHandles?.bounds ?? {
      centerX: 0,
      centerZ: 0,
      radius: 5,
    };
    const aspect = Math.max(0.4, this.width / Math.max(1, this.height));
    const portraitScale = aspect < 1 ? Math.min(1.28 / aspect, 2.4) : 1;
    const dist = Math.max(6.5, bounds.radius * 2.25 * portraitScale);
    this.controls.target.set(bounds.centerX, 0.4, bounds.centerZ);
    this.camera.position.set(
      bounds.centerX + dist * 0.58,
      dist * 0.78,
      bounds.centerZ + dist * 0.78,
    );
    this.controls.update();
    this.cutawayDirty = true;
    this.overlaysDirty = true;
    this.requestRender();
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;

    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.maxPixelRatio),
    );
    this.renderer.setSize(w, h, false);
    this.pixelPass?.resize(w, h);
    this.overlaysDirty = true;
    this.requestRender();
  }

  /** Schedule an on-demand frame render if one is not already queued. */
  requestRender(): void {
    if (this.disposed || this.contextLost) return;
    if (this.inTick) {
      this.renderRequestedInTick = true;
      return;
    }
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly handleControlsChange = (): void => {
    this.requestRender();
  };

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.pointerNdc.x = ((clientX - rect.left) / w) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / h) * 2 + 1;
  }

  private raycastFlower(clientX: number, clientY: number): string | null {
    const activePlants = this.getActivePlantsHandles();
    if (!activePlants || activePlants.hitMeshes.length === 0) {
      return null;
    }
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(activePlants.hitMeshes, false);
    if (hits.length === 0) return null;
    const flowerId = hits[0]?.object.userData.flowerId;
    return typeof flowerId === "string" ? flowerId : null;
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownInfo = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerType: e.pointerType,
    };
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    // Only run continuous hover raycasting for mouse/pen (not while dragging or on touch)
    if (e.pointerType === "touch" || e.buttons !== 0) return;

    const flowerId = this.raycastFlower(e.clientX, e.clientY);
    if (flowerId) {
      const flower = this.flowerById.get(flowerId);
      const rect = this.container.getBoundingClientRect();
      this.hoveredFlowerId = flowerId;
      this.renderer.domElement.style.cursor = "pointer";
      if (flower) {
        this.callbacks.onHoverChange({
          kind: "flower",
          id: flower.id,
          label: flower.name,
          statusState: this.flowerStatuses[flower.id]?.state ?? "unknown",
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      }
      return;
    }

    if (this.hoveredFlowerId !== null) {
      this.hoveredFlowerId = null;
      this.renderer.domElement.style.cursor = "grab";
      this.callbacks.onHoverChange(null);
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const down = this.pointerDownInfo;
    this.pointerDownInfo = null;
    if (!down) return;

    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const dt = performance.now() - down.time;
    const maxDist =
      down.pointerType === "mouse"
        ? TAP_MAX_DIST_MOUSE_PX
        : TAP_MAX_DIST_TOUCH_PX;
    if (dist > maxDist || dt > TAP_MAX_DURATION_MS) {
      return;
    }

    const flowerId = this.raycastFlower(e.clientX, e.clientY);
    if (flowerId) {
      this.callbacks.onSelectFlower(flowerId, { x: e.clientX, y: e.clientY });
    }
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerDownInfo = null;
    if (this.hoveredFlowerId !== null) {
      this.hoveredFlowerId = null;
      this.callbacks.onHoverChange(null);
    }
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.callbacks.onContextLostChange?.(true);
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextLostChange?.(false);
    this.overlaysDirty = true;
    this.requestRender();
  };

  /**
   * Imperatively project room labels and plant badges onto their DOM nodes.
   * Skipped completely when the camera is stationary and no overlays changed,
   * eliminating per-frame React reconciliation during wall cutaway animations.
   */
  private syncOverlayPositions(): void {
    const camMoved =
      this.lastOverlayCamPos.distanceToSquared(this.camera.position) > 1e-6 ||
      this.lastOverlayTarget.distanceToSquared(this.controls.target) > 1e-6;

    if (!this.overlaysDirty && !camMoved) {
      return;
    }

    this.overlaysDirty = false;
    this.lastOverlayCamPos.copy(this.camera.position);
    this.lastOverlayTarget.copy(this.controls.target);

    if (this.floorplanHandles) {
      const camDist = this.camera.position.distanceTo(this.controls.target);
      const showRoomLabels = camDist < 28;
      for (const info of this.floorplanHandles.roomInfos.values()) {
        const el = this.roomLabelEls.get(info.id);
        if (!el) continue;
        if (!showRoomLabels || this.hiddenRoomLabelIds.has(info.id)) {
          el.style.visibility = "hidden";
          continue;
        }
        this.projVec.set(info.centroidX, 0.06, info.centroidZ);
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) {
          el.style.visibility = "hidden";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
        if (
          sx < 24 ||
          sx > this.width - 24 ||
          sy < 24 ||
          sy > this.height - 24
        ) {
          el.style.visibility = "hidden";
          continue;
        }
        el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
        el.style.visibility = "visible";
      }

      for (const info of this.zoneLabelInfos) {
        const el = this.zoneLabelEls.get(info.id);
        if (!el) continue;
        if (!showRoomLabels) {
          el.style.visibility = "hidden";
          continue;
        }
        this.projVec.set(info.centroidX, 0.08, info.centroidZ);
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) {
          el.style.visibility = "hidden";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
        if (
          sx < 24 ||
          sx > this.width - 24 ||
          sy < 24 ||
          sy > this.height - 24
        ) {
          el.style.visibility = "hidden";
          continue;
        }
        el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
        el.style.visibility = "visible";
      }
    }

    const activePlants = this.getActivePlantsHandles();
    if (activePlants) {
      for (const handle of activePlants.handles.values()) {
        const el = this.badgeEls.get(handle.flowerId);
        if (!el) continue;

        this.projVec.set(handle.worldX, handle.badgeWorldY, handle.worldZ);
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) {
          el.style.visibility = "hidden";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
        if (
          sx < 12 ||
          sx > this.width - 12 ||
          sy < 12 ||
          sy > this.height - 12
        ) {
          el.style.visibility = "hidden";
          continue;
        }
        el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
        el.style.visibility = "visible";
      }
    }
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.disposed || this.contextLost) return;

    this.inTick = true;
    this.renderRequestedInTick = false;

    let controlsMoved = false;
    let anyWallAnimating = false;
    try {
      const dt = Math.min(Math.max((nowMs - this.lastFrameMs) / 1000, 0), 0.1);
      this.lastFrameMs = nowMs;

      controlsMoved = this.controls.update();

      if (this.cutawayCache && this.floorplanHandles) {
        const camX = this.camera.position.x;
        const camZ = this.camera.position.z;
        if (
          this.cutawayDirty ||
          Math.abs(camX - this.lastCamCutawayX) > 1e-3 ||
          Math.abs(camZ - this.lastCamCutawayZ) > 1e-3
        ) {
          this.cutawayDirty = false;
          this.lastCamCutawayX = camX;
          this.lastCamCutawayZ = camZ;
          computeWallTargetsFromCache(
            this.cutawayCache,
            { x: camX, y: camZ },
            this.wallMode,
            this.wallTargetMap,
            this.pillarTargetMap,
          );
        }

        const instant = detectReducedMotion();

        for (const [wallId, handle] of this.floorplanHandles.wallHandles.entries()) {
          const target =
            this.wallTargetMap.get(wallId) ?? DEFAULT_WALL_HEIGHT_RATIO;
          const next = instant
            ? target
            : dampHeightRatio(handle.currentRatio, target, dt);
          this.floorplanHandles.setWallHeightRatio(wallId, next);
          if (Math.abs(target - next) >= CUTAWAY_SNAP_EPSILON) {
            anyWallAnimating = true;
          }
        }

        for (const [
          vertexId,
          mesh,
        ] of this.floorplanHandles.pillarMeshes.entries()) {
          const target =
            this.pillarTargetMap.get(vertexId) ?? DEFAULT_WALL_HEIGHT_RATIO;
          const next = instant ? target : dampHeightRatio(mesh.scale.y, target, dt);
          mesh.scale.y = next;
          if (Math.abs(target - next) >= CUTAWAY_SNAP_EPSILON) {
            anyWallAnimating = true;
          }
        }
      }

      if (this.renderMode === "pixel") {
        this.ensurePixelResources();
        this.pixelPlantsHandles?.updateBillboards(this.camera.position);
        this.pixelPass!.render(this.renderer, this.scene, this.camera);
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      this.syncOverlayPositions();
    } finally {
      this.inTick = false;
    }

    // Sleep cleanly when idle; schedule strictly ONE next RAF while orbiting/damping or animating walls.
    if (
      (controlsMoved || anyWallAnimating || this.renderRequestedInTick) &&
      this.rafId === null &&
      !this.disposed &&
      !this.contextLost
    ) {
      this.renderRequestedInTick = false;
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.roomLabelEls.clear();
    this.zoneLabelEls.clear();
    this.badgeEls.clear();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    canvas.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );

    this.controls.removeEventListener("change", this.handleControlsChange);
    this.controls.dispose();

    if (this.floorplanHandles) {
      this.scene.remove(this.floorplanHandles.root);
      this.floorplanHandles.dispose();
      this.floorplanHandles = null;
    }
    if (this.furnitureHandles) {
      this.scene.remove(this.furnitureHandles.root);
      this.furnitureHandles.dispose();
      this.furnitureHandles = null;
    }
    if (this.plantsHandles) {
      this.scene.remove(this.plantsHandles.root);
      this.plantsHandles.dispose();
      this.plantsHandles = null;
    }
    if (this.pixelPlantsHandles) {
      this.scene.remove(this.pixelPlantsHandles.root);
      this.pixelPlantsHandles.dispose();
      this.pixelPlantsHandles = null;
    }
    if (this.pixelPass) {
      this.pixelPass.dispose();
      this.pixelPass = null;
    }

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
