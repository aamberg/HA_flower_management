/**
 * Mobile-first imperative Three.js scene controller for View 2 (3D) and View 3 (Pixel).
 *
 * Key performance invariants (ADR-008):
 * - DPR capped at 1.5, real-time shadow maps disabled.
 * - On-demand requestAnimationFrame loop: runs at 60 fps while orbiting or animating
 *   wall cutaway, and sleeps completely when idle (zero battery/thermal drain on tablets).
 * - Plants always take raycast priority over room floors/walls.
 * - Shared geometry/material disposal on floorplan rebuild and unmount.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  FlowerStatusState,
  ThemeMode,
} from "../../api/types";
import { findRoomForPoint } from "../../geometry/pointInPolygon";
import {
  DEFAULT_WALL_HEIGHT_RATIO,
  computePillarTargetRatios,
  computeWallTargetRatios,
  dampHeightRatio,
  type WallCutawayMode,
} from "../../geometry/wallCutaway";
import {
  buildFloorplanMeshes,
  type FloorplanSceneHandles,
} from "./FloorplanMeshBuilder";
import { PixelPass, type PixelScale } from "./PixelPass";
import {
  buildPixelPlantsMeshes,
  type PixelPlantsSceneHandles,
} from "./PixelPlantBuilder";
import {
  buildPlantsMeshes,
  type PlantsSceneHandles,
} from "./ProceduralPlantBuilder";

export interface ProjectedRoomLabel {
  id: string;
  name: string;
  x: number;
  y: number;
  active: boolean;
}

export interface ProjectedPlantBadge {
  flowerId: string;
  name: string;
  state: FlowerStatusState;
  x: number;
  y: number;
}

export interface HoverTooltipState {
  kind: "flower" | "room";
  id: string;
  label: string;
  statusState?: FlowerStatusState;
  x: number;
  y: number;
}

export interface SceneOverlaySnapshot {
  rooms: ProjectedRoomLabel[];
  badges: ProjectedPlantBadge[];
}

export interface SceneControllerCallbacks {
  onSelectFlower: (flowerId: string, anchor: { x: number; y: number }) => void;
  onOverlayUpdate: (snapshot: SceneOverlaySnapshot) => void;
  onHoverChange: (hover: HoverTooltipState | null) => void;
  onContextLostChange?: (lost: boolean) => void;
}

const MAX_PIXEL_RATIO = 1.5;
const TAP_MAX_DIST_MOUSE_PX = 8;
const TAP_MAX_DIST_TOUCH_PX = 14;
const TAP_MAX_DURATION_MS = 380;
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export class SceneController {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneControllerCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly ambientLight: THREE.AmbientLight;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly groundHit = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  private floor: Floor | null = null;
  private flowers: Flower[] = [];
  private flowerById = new Map<string, Flower>();
  private flowerStatuses: Record<string, ComputedFlowerStatus> = {};
  private theme: ThemeMode;
  private wallMode: WallCutawayMode = "auto";
  private renderMode: "3d" | "pixel" = "3d";
  private pixelScale: PixelScale = 2;

  private floorplanHandles: FloorplanSceneHandles | null = null;
  private plantsHandles: PlantsSceneHandles | null = null;
  private pixelPlantsHandles: PixelPlantsSceneHandles | null = null;
  private pixelPass: PixelPass | null = null;

  private hoveredRoomId: string | null = null;
  private pinnedRoomId: string | null = null;
  private hoveredFlowerId: string | null = null;

  private pointerDownInfo: {
    x: number;
    y: number;
    time: number;
    pointerType: string;
  } | null = null;

  private rafId: number | null = null;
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

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "default",
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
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
    this.plantsHandles?.applyTheme(theme);
    this.pixelPlantsHandles?.applyTheme(theme);
    this.pixelPass?.setTheme(theme);
    this.requestRender();
  }

  setWallMode(mode: WallCutawayMode): void {
    if (this.wallMode === mode) return;
    this.wallMode = mode;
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

    if (this.floorplanHandles) {
      this.scene.remove(this.floorplanHandles.root);
      this.floorplanHandles.dispose();
      this.floorplanHandles = null;
    }

    this.floorplanHandles = buildFloorplanMeshes(
      floor,
      this.theme,
      this.renderMode,
    );
    this.scene.add(this.floorplanHandles.root);

    if (isNewFloor) {
      this.hoveredRoomId = null;
      this.pinnedRoomId = null;
      this.resetCamera();
    } else {
      if (this.pinnedRoomId && !floor.rooms[this.pinnedRoomId]) {
        this.pinnedRoomId = null;
      }
      if (this.hoveredRoomId && !floor.rooms[this.hoveredRoomId]) {
        this.hoveredRoomId = null;
      }
      this.requestRender();
    }
  }

  setFlowers(
    flowers: Flower[],
    statuses: Record<string, ComputedFlowerStatus>,
  ): void {
    this.flowers = flowers;
    this.flowerStatuses = statuses;
    this.flowerById = new Map(flowers.map((f) => [f.id, f]));

    if (this.plantsHandles) {
      this.scene.remove(this.plantsHandles.root);
      this.plantsHandles.dispose();
      this.plantsHandles = null;
    }

    this.plantsHandles = buildPlantsMeshes(flowers, statuses, this.theme);
    this.plantsHandles.root.visible = this.renderMode === "3d";
    this.scene.add(this.plantsHandles.root);

    if (this.pixelPlantsHandles || this.renderMode === "pixel") {
      if (this.pixelPlantsHandles) {
        this.scene.remove(this.pixelPlantsHandles.root);
        this.pixelPlantsHandles.dispose();
        this.pixelPlantsHandles = null;
      }
      this.pixelPlantsHandles = buildPixelPlantsMeshes(
        flowers,
        statuses,
        this.theme,
      );
      this.pixelPlantsHandles.root.visible = this.renderMode === "pixel";
      this.scene.add(this.pixelPlantsHandles.root);
    }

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
      Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO),
    );
    this.renderer.setSize(w, h, false);
    this.pixelPass?.resize(w, h);
    this.requestRender();
  }

  /** Schedule an on-demand frame render if one is not already queued. */
  requestRender(): void {
    if (this.disposed || this.contextLost || this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly handleControlsChange = (): void => {
    this.requestRender();
  };

  private getEffectiveActiveRoomId(): string | null {
    return this.hoveredRoomId ?? this.pinnedRoomId;
  }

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

  private raycastRoom(clientX: number, clientY: number): string | null {
    if (!this.floor) return null;
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const intersected = this.raycaster.ray.intersectPlane(
      GROUND_PLANE,
      this.groundHit,
    );
    if (!intersected) return null;
    return findRoomForPoint(this.groundHit.x, this.groundHit.z, this.floor);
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
    const rect = this.container.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    if (flowerId) {
      const flower = this.flowerById.get(flowerId);
      const nextRoomId =
        flower?.room_id ?? this.raycastRoom(e.clientX, e.clientY);
      this.hoveredFlowerId = flowerId;
      this.renderer.domElement.style.cursor = "pointer";

      if (nextRoomId !== this.hoveredRoomId) {
        this.hoveredRoomId = nextRoomId;
        this.requestRender();
      }
      if (flower) {
        this.callbacks.onHoverChange({
          kind: "flower",
          id: flower.id,
          label: flower.name,
          statusState: this.flowerStatuses[flower.id]?.state ?? "unknown",
          x: relX,
          y: relY,
        });
      }
      return;
    }

    this.renderer.domElement.style.cursor = "grab";
    if (this.hoveredFlowerId !== null) {
      this.hoveredFlowerId = null;
    }

    const roomId = this.raycastRoom(e.clientX, e.clientY);
    if (roomId !== this.hoveredRoomId) {
      this.hoveredRoomId = roomId;
      this.requestRender();
    }

    if (roomId && this.floor?.rooms[roomId]) {
      this.callbacks.onHoverChange({
        kind: "room",
        id: roomId,
        label: this.floor.rooms[roomId]!.name,
        x: relX,
        y: relY,
      });
    } else {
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

    // 1. Plants always take raycast priority over walls & rooms
    const flowerId = this.raycastFlower(e.clientX, e.clientY);
    if (flowerId) {
      this.callbacks.onSelectFlower(flowerId, { x: e.clientX, y: e.clientY });
      return;
    }

    // 2. Touch/pen tap on a room pins/unpins its front-wall cutaway
    if (down.pointerType !== "mouse") {
      const roomId = this.raycastRoom(e.clientX, e.clientY);
      const nextPinned =
        roomId && roomId !== this.pinnedRoomId ? roomId : null;
      if (nextPinned !== this.pinnedRoomId) {
        this.pinnedRoomId = nextPinned;
        this.requestRender();
      }
    }
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerDownInfo = null;
    if (this.hoveredFlowerId !== null) {
      this.hoveredFlowerId = null;
    }
    this.callbacks.onHoverChange(null);
    if (this.hoveredRoomId !== null) {
      this.hoveredRoomId = null;
      this.requestRender();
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
    this.requestRender();
  };

  private projectOverlays(): void {
    const rooms: ProjectedRoomLabel[] = [];
    const badges: ProjectedPlantBadge[] = [];
    const activeRoomId = this.getEffectiveActiveRoomId();

    if (this.floorplanHandles) {
      const camDist = this.camera.position.distanceTo(this.controls.target);
      // Hide room labels if camera is zoomed out very far so they don't pile up
      const showRoomLabels = camDist < 28;
      if (showRoomLabels) {
        for (const info of this.floorplanHandles.roomInfos.values()) {
          this.projVec.set(info.centroidX, 0.06, info.centroidZ);
          this.projVec.project(this.camera);
          if (this.projVec.z < -1 || this.projVec.z > 1) continue;
          const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
          const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
          if (sx < 24 || sx > this.width - 24 || sy < 24 || sy > this.height - 24) {
            continue;
          }
          rooms.push({
            id: info.id,
            name: info.name,
            x: Math.round(sx),
            y: Math.round(sy),
            active: info.id === activeRoomId,
          });
        }
      }
    }

    const activePlants = this.getActivePlantsHandles();
    if (activePlants) {
      for (const handle of activePlants.handles.values()) {
        const state = this.flowerStatuses[handle.flowerId]?.state ?? "unknown";
        if (state !== "overdue" && state !== "due_soon") continue;

        this.projVec.set(handle.worldX, handle.badgeWorldY, handle.worldZ);
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) continue;
        const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
        if (sx < 12 || sx > this.width - 12 || sy < 12 || sy > this.height - 12) {
          continue;
        }
        const flower = this.flowerById.get(handle.flowerId);
        badges.push({
          flowerId: handle.flowerId,
          name: flower?.name ?? handle.flowerId,
          state,
          x: Math.round(sx),
          y: Math.round(sy),
        });
      }
    }

    this.callbacks.onOverlayUpdate({ rooms, badges });
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.disposed || this.contextLost) return;

    const dt = Math.min(Math.max((nowMs - this.lastFrameMs) / 1000, 0), 0.1);
    this.lastFrameMs = nowMs;

    const controlsMoved = this.controls.update();

    let anyWallAnimating = false;
    if (this.floor && this.floorplanHandles) {
      const activeRoomId = this.getEffectiveActiveRoomId();
      this.floorplanHandles.setActiveRoomHighlight(activeRoomId);

      const wallTargets = computeWallTargetRatios(
        this.floor,
        activeRoomId,
        { x: this.camera.position.x, y: this.camera.position.z },
        this.wallMode,
      );
      const pillarTargets = computePillarTargetRatios(this.floor, wallTargets);

      for (const [wallId, mesh] of this.floorplanHandles.wallMeshes.entries()) {
        const target = wallTargets[wallId] ?? DEFAULT_WALL_HEIGHT_RATIO;
        const next = dampHeightRatio(mesh.scale.y, target, dt);
        mesh.scale.y = next;
        if (Math.abs(target - next) > 1e-4) {
          anyWallAnimating = true;
        }
      }

      for (const [
        vertexId,
        mesh,
      ] of this.floorplanHandles.pillarMeshes.entries()) {
        const target = pillarTargets[vertexId] ?? DEFAULT_WALL_HEIGHT_RATIO;
        const next = dampHeightRatio(mesh.scale.y, target, dt);
        mesh.scale.y = next;
        if (Math.abs(target - next) > 1e-4) {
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
    this.projectOverlays();

    // Sleep cleanly when idle; only continue RAF while orbiting/damping or animating walls.
    if (controlsMoved || anyWallAnimating) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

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
