/**
 * Mobile-first imperative Three.js scene controller for View 2 (3D).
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
  HomeLocation,
  OpeningStateReading,
  PlaceableItem,
  ThemeMode,
} from "../../api/types";
import type { FloorSpotMap } from "../../geometry/spotSampler";
import { computeSolarPosition, solarPositionToLightDirection } from "../../geometry/sunPosition";
import { buildSunlightOcclusionScene, type SunlightPortal } from "../../geometry/sunlightEstimate";
import { getRoomsContainingZones, polygonCentroid } from "../../geometry/pointInPolygon";
import {
  CUTAWAY_SNAP_EPSILON,
  DEFAULT_WALL_HEIGHT_RATIO,
  buildFloorCutawayCache,
  computeWallTargetsFromCache,
  dampHeightRatio,
  type FloorCutawayCache,
  type WallCutawayMode,
} from "../../geometry/wallCutaway";
import { buildFloorplanMeshes, type FloorplanSceneHandles } from "./FloorplanMeshBuilder";
import { buildFurnitureMeshes, type FurnitureSceneHandles } from "./FurnitureSceneBuilder";
import {
  collectNearbyPlantIds,
  PLANT_PROXIMITY_RADIUS_PX,
  PLANT_PROXIMITY_RADIUS_TOUCH_PX,
} from "./plantPicking";
import {
  HIGH_DETAIL_MAX_FLOWERS,
  type PlantDetailTier,
  type PlantsSceneHandles,
  buildPlantsMeshes,
  detectPlantDetailTier,
} from "./ProceduralPlantBuilder";
import { ProgressiveSunlightBaker } from "./ProgressiveSunlightBaker";
import { buildSpotHeatmapMeshes, type SpotHeatmapSceneHandles } from "./SpotHeatmapBuilder";

export type SceneLifecycleState = "active" | "context_lost" | "disposed";
export type SceneLightingMode = "Overview" | "WateringRun" | "SunDirect" | "SunRealistic";

export function resolveSceneLightingMode(params: {
  sunMode: boolean;
  wateringRunMode: boolean;
  realisticSunLighting: boolean;
  isTouchDevice: boolean;
}): SceneLightingMode {
  if (params.sunMode) {
    return !params.isTouchDevice && params.realisticSunLighting ? "SunRealistic" : "SunDirect";
  }
  return params.wateringRunMode ? "WateringRun" : "Overview";
}

export interface SpotPinAnchor {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface HoverTooltipState {
  kind: "flower";
  id: string;
  label: string;
  statusState?: FlowerStatusState;
  isQuarantined?: boolean;
  x: number;
  y: number;
}

export interface SceneControllerCallbacks {
  onSelectFlower: (flowerId: string, anchor: { x: number; y: number }) => void;
  onSelectFlowers?: (flowerIds: string[], anchor: { x: number; y: number }) => void;
  onCameraMove?: () => void;
  onEmptyTap?: () => void;
  onHoverChange: (hover: HoverTooltipState | null) => void;
  onContextLostChange?: (lost: boolean) => void;
}

const MAX_PIXEL_RATIO_DESKTOP = 1.5;
const MAX_PIXEL_RATIO_MOBILE = 1.0;
const TAP_MAX_DIST_MOUSE_PX = 8;
const TAP_MAX_DIST_TOUCH_PX = 14;
const TAP_MAX_DURATION_MS = 380;
/** Ignore sub-2cm residual OrbitControls damping/jitter when dismissing an open plant picker. */
const PICKER_DISMISS_CAM_DELTA_SQ = 0.02 * 0.02;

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
  private openingStates: Record<string, OpeningStateReading> = {};
  private openingStatesKey = "";
  private flowerById = new Map<string, Flower>();
  private flowerStatuses: Record<string, ComputedFlowerStatus> = {};
  private theme: ThemeMode;
  private wallMode: WallCutawayMode = "auto";
  private sunMode = false;
  private wateringRunMode = false;
  private wateringRunWateredIds: ReadonlySet<string> = new Set();
  private sunDate: Date = new Date();
  private sunLocation: HomeLocation = {
    latitude: 52.52,
    longitude: 13.405,
    time_zone: "UTC",
    configured: false,
  };
  private readonly shadowMapSize: number;
  private readonly basePlantDetailTier: PlantDetailTier;
  private readonly sunLowColor = new THREE.Color(0xffa95c);
  private readonly sunHighColor = new THREE.Color(0xfff6e5);
  private readonly bounceSkyColor = new THREE.Color(0xdbe8ff);
  private readonly bounceWarmColor = new THREE.Color(0xffe6bd);
  private realisticSunLighting: boolean;
  private sunScrubbing = false;
  private sunlightBaker: ProgressiveSunlightBaker | null = null;
  private bakerGeometryDirty = true;
  private exteriorPortals: SunlightPortal[] = [];
  private readonly portalBounceLights: THREE.SpotLight[] = [];

  private floorplanHandles: FloorplanSceneHandles | null = null;
  private furnitureHandles: FurnitureSceneHandles | null = null;
  private plantsHandles: PlantsSceneHandles | null = null;
  private spotMap: FloorSpotMap | null = null;
  private spotHighlightFlowerId: string | null = null;
  private spotHeatmapHandles: SpotHeatmapSceneHandles | null = null;

  private readonly roomLabelEls = new Map<string, HTMLElement>();
  private readonly zoneLabelEls = new Map<string, HTMLElement>();
  private zoneLabelInfos: Array<{
    id: string;
    centroidX: number;
    centroidZ: number;
  }> = [];
  private hiddenRoomLabelIds = new Set<string>();
  private readonly badgeEls = new Map<string, HTMLElement>();
  private readonly spotPinEls = new Map<string, HTMLElement>();
  private spotPinAnchors: SpotPinAnchor[] = [];
  private pickerHighlightPinEl: HTMLElement | null = null;
  private pickerHighlightFlowerId: string | null = null;
  private pickerCameraBaseline: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private spotFinderDeclutter = false;
  private overlaysDirty = true;
  private lastOverlayCamPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private lastOverlayTarget = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);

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
  private lifecycle: SceneLifecycleState = "active";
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
    this.realisticSunLighting = !this.isTouchDevice;
    this.maxPixelRatio = this.isTouchDevice ? MAX_PIXEL_RATIO_MOBILE : MAX_PIXEL_RATIO_DESKTOP;
    this.shadowMapSize = this.isTouchDevice ? 1024 : 2048;

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isTouchDevice,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.basePlantDetailTier = detectPlantDetailTier({
      isTouchDevice: this.isTouchDevice,
      renderer: this.renderer,
    });

    const canvas = this.renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    container.appendChild(canvas);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 120);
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
    this.dirLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.025;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(this.ambientLight);

    this.applyThemeLighting(initialTheme);

    // Pointer & WebGL context listeners
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerup", this.handlePointerUp);
    canvas.addEventListener("pointercancel", this.handlePointerCancel);
    canvas.addEventListener("pointerleave", this.handlePointerLeave);
    canvas.addEventListener("webglcontextlost", this.handleContextLost);
    canvas.addEventListener("webglcontextrestored", this.handleContextRestored);
  }

  getLifecycleState(): SceneLifecycleState {
    return this.lifecycle;
  }

  getLightingMode(): SceneLightingMode {
    return resolveSceneLightingMode({
      sunMode: this.sunMode,
      wateringRunMode: this.wateringRunMode,
      realisticSunLighting: this.realisticSunLighting,
      isTouchDevice: this.isTouchDevice,
    });
  }

  hasSpotFinderHeatmap(): boolean {
    return this.spotHeatmapHandles !== null;
  }

  private disposeSpotHeatmap(): void {
    if (!this.spotHeatmapHandles) return;
    this.scene.remove(this.spotHeatmapHandles.root);
    this.spotHeatmapHandles.dispose();
    this.spotHeatmapHandles = null;
  }

  private rebuildSpotHeatmap(): void {
    this.disposeSpotHeatmap();
    if (
      this.lifecycle !== "active" ||
      !this.floor ||
      !this.spotMap ||
      this.spotMap.floor_id !== this.floor.id
    ) {
      return;
    }
    this.spotHeatmapHandles = buildSpotHeatmapMeshes(
      this.floor,
      this.spotMap,
      this.placeables,
      this.flowers,
      this.theme,
      this.spotHighlightFlowerId,
    );
    this.scene.add(this.spotHeatmapHandles.root);
  }

  setSpotFinderHeatmap(
    spotMap: FloorSpotMap | null,
    highlightFlowerId: string | null = null,
  ): void {
    if (this.lifecycle === "disposed") return;
    this.spotMap = spotMap;
    this.spotHighlightFlowerId = highlightFlowerId;
    if (this.lifecycle !== "active") return;
    this.rebuildSpotHeatmap();
    this.requestRender();
  }

  clearSpotFinderHeatmap(): void {
    this.setSpotFinderHeatmap(null, null);
  }

  registerRoomLabelElement(roomId: string, el: HTMLElement | null): void {
    if (this.lifecycle === "disposed") return;
    if (el) {
      this.roomLabelEls.set(roomId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.roomLabelEls.delete(roomId);
    }
  }

  registerZoneLabelElement(zoneId: string, el: HTMLElement | null): void {
    if (this.lifecycle === "disposed") return;
    if (el) {
      this.zoneLabelEls.set(zoneId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.zoneLabelEls.delete(zoneId);
    }
  }

  registerBadgeElement(flowerId: string, el: HTMLElement | null): void {
    if (this.lifecycle === "disposed") return;
    if (el) {
      this.badgeEls.set(flowerId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.badgeEls.delete(flowerId);
    }
  }

  registerSpotPinElement(pinId: string, el: HTMLElement | null): void {
    if (this.lifecycle === "disposed") return;
    if (el) {
      this.spotPinEls.set(pinId, el);
      this.overlaysDirty = true;
      this.requestRender();
    } else {
      this.spotPinEls.delete(pinId);
    }
  }

  setSpotPinAnchors(anchors: SpotPinAnchor[]): void {
    if (this.lifecycle === "disposed") return;
    this.spotPinAnchors = anchors;
    this.overlaysDirty = true;
    this.requestRender();
  }

  registerPickerHighlightPinElement(el: HTMLElement | null): void {
    if (this.lifecycle === "disposed") return;
    this.pickerHighlightPinEl = el;
    if (el) {
      this.overlaysDirty = true;
      this.requestRender();
    }
  }

  setPickerHighlightFlower(flowerId: string | null): void {
    if (this.lifecycle === "disposed") return;
    if (this.pickerHighlightFlowerId === flowerId) return;
    this.pickerHighlightFlowerId = flowerId;
    this.overlaysDirty = true;
    this.requestRender();
  }

  setSpotFinderMode(enabled: boolean): void {
    if (this.lifecycle === "disposed") return;
    if (this.spotFinderDeclutter === enabled) return;
    this.spotFinderDeclutter = enabled;
    this.overlaysDirty = true;
    this.requestRender();
  }

  private applyThemeLighting(theme: ThemeMode): void {
    this.dirLight.position.set(10, 18, 12);
    this.dirLight.target.position.set(0, 0, 0);
    this.dirLight.target.updateMatrixWorld();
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

  private fitShadowCameraToBounds(): void {
    const bounds = this.floorplanHandles?.bounds ?? {
      minX: -4,
      maxX: 4,
      minZ: -4,
      maxZ: 4,
      centerX: 0,
      centerZ: 0,
      radius: 5,
    };
    const extent = Math.max(4, bounds.radius + 2.5);
    const cam = this.dirLight.shadow.camera;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = Math.max(40, extent * 4 + 24);
    cam.updateProjectionMatrix();
  }

  private applySunLighting(): void {
    if (!this.sunMode) {
      this.renderer.shadowMap.enabled = false;
      this.dirLight.castShadow = false;
      this.floorplanHandles?.setShadowCastingEnabled(false);
      this.floorplanHandles?.setLightmap(null, 1.0);
      this.disablePortalBounceLights();
      this.furnitureHandles?.setShadowsEnabled(false);
      this.plantsHandles?.setShadowsEnabled(false);
      this.applyThemeLighting(this.theme);
      return;
    }

    const bounds = this.floorplanHandles?.bounds ?? {
      centerX: 0,
      centerZ: 0,
      radius: 5,
    };
    const northAngleDeg = this.floor?.north_angle_deg ?? 0;
    const pos = computeSolarPosition(
      this.sunDate,
      this.sunLocation.latitude,
      this.sunLocation.longitude,
    );

    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.floorplanHandles?.setShadowCastingEnabled(true);
    this.furnitureHandles?.setShadowsEnabled(true);
    this.plantsHandles?.setShadowsEnabled(true);
    this.fitShadowCameraToBounds();

    const useBaker = this.getLightingMode() === "SunRealistic";
    if (!useBaker) {
      this.floorplanHandles?.setLightmap(null, 1.0);
      this.disablePortalBounceLights();
    }

    if (!pos.isDaylight) {
      // Dim, readable twilight state when sun is below horizon.
      this.dirLight.castShadow = false;
      this.dirLight.intensity = 0;
      this.disablePortalBounceLights();
      this.scene.background = new THREE.Color(this.theme === "dark" ? 0x0f141d : 0x2a3446);
      this.hemiLight.color.setHex(0x9fb6d8);
      this.hemiLight.groundColor.setHex(0x28303d);
      this.hemiLight.intensity = 0.52;
      this.ambientLight.intensity = 0.28;
      if (useBaker && this.sunlightBaker) {
        this.sunlightBaker.setLightingState(pos, { x: 0, y: -1, z: 0 }, this.theme);
      }
      return;
    }

    const dir = solarPositionToLightDirection(pos, northAngleDeg);
    const sunDist = Math.max(18, bounds.radius * 2.8);
    this.dirLight.target.position.set(bounds.centerX, 0, bounds.centerZ);
    this.dirLight.target.updateMatrixWorld();
    this.dirLight.position.set(
      bounds.centerX + dir.x * sunDist,
      dir.y * sunDist,
      bounds.centerZ + dir.z * sunDist,
    );
    this.dirLight.castShadow = true;

    // Smooth color & intensity transition from golden hour (0–18°) to full sun.
    // Keep direct sun vivid even when Room Light is ON so sunlit areas never darken.
    const tElev = Math.max(0, Math.min(1, pos.elevationDeg / 18));
    this.dirLight.color.copy(this.sunLowColor).lerp(this.sunHighColor, tElev);
    this.dirLight.intensity = 0.65 + tElev * 1.15;

    if (this.theme === "dark") {
      this.scene.background = new THREE.Color(0x161c26);
      this.hemiLight.color.setHex(0xcbd8ec);
      this.hemiLight.groundColor.setHex(0x232830);
      this.hemiLight.intensity = useBaker ? 0.32 + tElev * 0.14 : 0.48 + tElev * 0.16;
      this.ambientLight.intensity = useBaker ? 0.14 : 0.2;
    } else {
      const skyLow = 0xd9d2c9;
      const skyHigh = 0xe9eef4;
      this.scene.background = new THREE.Color(skyLow).lerp(new THREE.Color(skyHigh), tElev);
      this.hemiLight.color.setHex(0xf4f7fc);
      this.hemiLight.groundColor.setHex(0xc5bdb1);
      this.hemiLight.intensity = useBaker ? 0.34 + tElev * 0.14 : 0.5 + tElev * 0.22;
      this.ambientLight.intensity = useBaker ? 0.12 : 0.18;
    }

    if (useBaker) {
      this.ensureSunlightBaker();
      if (this.sunlightBaker) {
        if (this.bakerGeometryDirty) {
          this.syncBakerGeometry();
        }
        this.sunlightBaker.setLightingState(pos, dir, this.theme);
      }
      this.updatePortalBounceLights(pos.elevationDeg, dir);
    }
  }

  private ensurePortalBounceLights(): void {
    if (this.isTouchDevice || this.portalBounceLights.length > 0) return;
    const MAX_PORTAL_LIGHTS = 4;
    for (let i = 0; i < MAX_PORTAL_LIGHTS; i++) {
      const spot = new THREE.SpotLight(0xffe6bd, 0, 11.5, Math.PI * 0.46, 0.92, 1.0);
      spot.castShadow = true;
      spot.shadow.mapSize.set(512, 512);
      spot.shadow.bias = -0.001;
      spot.shadow.normalBias = 0.035;
      spot.shadow.camera.near = 0.25;
      spot.shadow.camera.far = 12.0;
      spot.visible = false;
      this.scene.add(spot);
      this.scene.add(spot.target);
      this.portalBounceLights.push(spot);
    }
  }

  private disablePortalBounceLights(): void {
    for (const spot of this.portalBounceLights) {
      spot.intensity = 0;
      spot.visible = false;
      spot.castShadow = false;
    }
  }

  private updatePortalBounceLights(
    elevationDeg: number,
    sunDir: { x: number; y: number; z: number },
  ): void {
    this.ensurePortalBounceLights();
    if (this.portalBounceLights.length === 0) return;

    const sinElev = Math.max(0.05, Math.sin((elevationDeg * Math.PI) / 180));
    const scored = this.exteriorPortals
      .map((portal) => {
        const rawDot = portal.nx * sunDir.x + portal.nz * sunDir.z;
        const sunIncidence =
          portal.outwardSign === 0 ? Math.abs(rawDot) : Math.max(0, rawDot * portal.outwardSign);
        const score = portal.areaM2 * (0.25 + 1.15 * sunIncidence);
        return { portal, sunIncidence, score };
      })
      .sort((a, b) => b.score - a.score);

    for (let i = 0; i < this.portalBounceLights.length; i++) {
      const spot = this.portalBounceLights[i]!;
      const entry = scored[i];
      if (!entry) {
        spot.intensity = 0;
        spot.visible = false;
        spot.castShadow = false;
        continue;
      }

      const { portal, sunIncidence } = entry;
      const inSign = portal.outwardSign !== 0 ? -portal.outwardSign : 1;
      const inNx = portal.nx * inSign;
      const inNz = portal.nz * inSign;

      // Place the portal spotlight slightly outside the opening so plants right
      // next to the glass never get a close-range hotspot while light still
      // streams cleanly through the opening into the room.
      const px = portal.cx - inNx * 0.45;
      const py = Math.max(1.55, portal.cy + 0.3);
      const pz = portal.cz - inNz * 0.45;

      spot.position.set(px, py, pz);
      spot.target.position.set(
        portal.cx + inNx * 3.8,
        Math.max(0.3, py - 1.05),
        portal.cz + inNz * 3.8,
      );
      spot.target.updateMatrixWorld();

      const areaFactor = Math.min(2.1, Math.sqrt(Math.max(0.4, portal.areaM2)));
      const intensity = areaFactor * Math.sqrt(sinElev) * (4.2 + 10.5 * sunIncidence);

      spot.color
        .copy(this.bounceSkyColor)
        .lerp(this.bounceWarmColor, Math.min(1, 0.4 + sunIncidence * 0.6));
      spot.intensity = intensity;
      spot.castShadow = true;
      spot.visible = true;
    }
  }

  private ensureSunlightBaker(): void {
    if (this.getLightingMode() !== "SunRealistic") return;
    if (!this.sunlightBaker) {
      this.sunlightBaker = new ProgressiveSunlightBaker(this.renderer);
      this.bakerGeometryDirty = true;
    }
  }

  private syncBakerGeometry(): void {
    if (!this.floor || !this.floorplanHandles) return;
    const occlusion = buildSunlightOcclusionScene(this.floor, this.placeables, this.openingStates);
    this.exteriorPortals = occlusion.portals.filter((p) => p.isExterior);
    if (this.sunlightBaker) {
      this.sunlightBaker.setGeometry({
        floor: this.floor,
        bounds: this.floorplanHandles.bounds,
        receivers: this.floorplanHandles.lightmapReceivers,
        placeables: this.placeables,
        openingStates: this.openingStates,
      });
    }
    this.bakerGeometryDirty = false;
  }

  setSunMode(enabled: boolean): void {
    if (this.lifecycle !== "active") return;
    if (this.sunMode === enabled) return;
    this.sunMode = enabled;
    if (!enabled && this.sunlightBaker) {
      this.sunlightBaker.dispose();
      this.sunlightBaker = null;
      this.bakerGeometryDirty = true;
    }
    this.applySunLighting();
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  setWateringRunMode(enabled: boolean): void {
    if (this.lifecycle !== "active") return;
    if (this.wateringRunMode === enabled) return;
    this.wateringRunMode = enabled;
    this.plantsHandles?.setWateringRunMode(enabled);
    this.plantsHandles?.setWateringRunWateredIds(this.wateringRunWateredIds);
    this.overlaysDirty = true;
    this.requestRender();
  }

  setWateringRunWateredIds(ids: ReadonlySet<string>): void {
    if (this.lifecycle !== "active") return;
    this.wateringRunWateredIds = ids;
    this.plantsHandles?.setWateringRunWateredIds(ids);
    this.overlaysDirty = true;
    this.requestRender();
  }

  setRealisticSunLighting(enabled: boolean): void {
    if (this.lifecycle !== "active") return;
    if (this.isTouchDevice) return;
    if (this.realisticSunLighting === enabled) return;
    this.realisticSunLighting = enabled;
    if (!enabled && this.sunlightBaker) {
      this.sunlightBaker.dispose();
      this.sunlightBaker = null;
      this.bakerGeometryDirty = true;
    }
    if (this.sunMode) {
      this.applySunLighting();
      this.renderer.shadowMap.needsUpdate = true;
      this.requestRender();
    }
  }

  setSunScrubbing(scrubbing: boolean): void {
    if (this.lifecycle !== "active") return;
    if (this.sunScrubbing === scrubbing) return;
    this.sunScrubbing = scrubbing;
    if (!scrubbing && this.getLightingMode() === "SunRealistic") {
      this.sunlightBaker?.reset();
      this.requestRender();
    }
  }

  setSunState(date: Date, location: HomeLocation): void {
    if (this.lifecycle !== "active") return;
    this.sunDate = date;
    this.sunLocation = location;
    if (this.sunMode) {
      this.applySunLighting();
      this.renderer.shadowMap.needsUpdate = true;
      this.requestRender();
    }
  }

  private getActivePlantsHandles(): PlantsSceneHandles | null {
    return this.plantsHandles;
  }

  setTheme(theme: ThemeMode): void {
    if (this.lifecycle !== "active") return;
    if (this.theme === theme) return;
    this.theme = theme;
    this.applySunLighting();
    this.floorplanHandles?.applyTheme(theme);
    this.furnitureHandles?.applyTheme(theme);
    this.plantsHandles?.applyTheme(theme);
    this.spotHeatmapHandles?.applyTheme(theme);
    this.requestRender();
  }

  setWallMode(mode: WallCutawayMode): void {
    if (this.lifecycle !== "active") return;
    if (this.wallMode === mode) return;
    this.wallMode = mode;
    this.cutawayDirty = true;
    this.requestRender();
  }

  private computeOpeningStatesKey(
    floor: Floor | null,
    openingStates: Record<string, OpeningStateReading>,
  ): string {
    if (!floor) return "";
    const parts: string[] = [];
    for (const wall of Object.values(floor.walls)) {
      for (const op of wall.openings ?? []) {
        const isOpen = openingStates[op.id]?.is_open ?? op.kind === "door";
        parts.push(`${op.id}:${isOpen ? 1 : 0}`);
      }
    }
    parts.sort();
    return parts.join("|");
  }

  private rebuildFloorplanMeshes(): void {
    if (!this.floor) return;
    if (this.sunlightBaker) {
      this.sunlightBaker.dispose();
      this.sunlightBaker = null;
    }

    if (this.floorplanHandles) {
      this.scene.remove(this.floorplanHandles.root);
      this.floorplanHandles.dispose();
      this.floorplanHandles = null;
    }
    this.floorplanHandles = buildFloorplanMeshes(this.floor, this.theme, this.openingStates);
    this.openingStatesKey = this.computeOpeningStatesKey(this.floor, this.openingStates);
    this.scene.add(this.floorplanHandles.root);
    this.cutawayDirty = true;
    this.bakerGeometryDirty = true;
    this.applySunLighting();
    this.renderer.shadowMap.needsUpdate = true;
  }

  setOpeningStates(openingStates: Record<string, OpeningStateReading>): void {
    if (this.lifecycle !== "active") return;
    this.openingStates = openingStates;
    if (!this.floor) return;
    const nextKey = this.computeOpeningStatesKey(this.floor, openingStates);
    if (nextKey === this.openingStatesKey) return;
    this.rebuildFloorplanMeshes();
    this.requestRender();
  }

  setFloorplan(floor: Floor): void {
    if (this.lifecycle !== "active") return;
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

    if (this.furnitureHandles) {
      this.scene.remove(this.furnitureHandles.root);
      this.furnitureHandles.dispose();
      this.furnitureHandles = null;
    }

    this.rebuildFloorplanMeshes();

    if (this.spotMap && this.spotMap.floor_id !== floor.id) {
      this.spotMap = null;
      this.spotHighlightFlowerId = null;
      this.disposeSpotHeatmap();
    } else if (this.spotMap) {
      this.rebuildSpotHeatmap();
    }

    if (isNewFloor) {
      this.resetCamera();
    } else {
      this.requestRender();
    }
  }

  setPlaceables(placeables: PlaceableItem[]): void {
    if (this.lifecycle !== "active") return;
    this.placeables = placeables;
    if (this.furnitureHandles) {
      this.scene.remove(this.furnitureHandles.root);
      this.furnitureHandles.dispose();
      this.furnitureHandles = null;
    }
    this.furnitureHandles = buildFurnitureMeshes(placeables, this.theme);
    this.furnitureHandles.setShadowsEnabled(this.sunMode);
    this.scene.add(this.furnitureHandles.root);

    // Re-sync plant shadows & vertical guide lines against updated furniture surfaces
    this.rebuildPlants();
    if (this.spotMap) {
      this.rebuildSpotHeatmap();
    }
    this.bakerGeometryDirty = true;
    if (this.getLightingMode() === "SunRealistic") {
      this.applySunLighting();
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.requestRender();
  }

  private rebuildPlants(): void {
    if (this.plantsHandles) {
      this.scene.remove(this.plantsHandles.root);
      this.plantsHandles.dispose();
      this.plantsHandles = null;
    }

    const detailTier: PlantDetailTier =
      this.basePlantDetailTier === "high" && this.flowers.length > HIGH_DETAIL_MAX_FLOWERS
        ? "low"
        : this.basePlantDetailTier;

    this.plantsHandles = buildPlantsMeshes(
      this.flowers,
      this.flowerStatuses,
      this.theme,
      this.placeables,
      detailTier,
    );
    this.plantsHandles.setShadowsEnabled(this.sunMode);
    this.plantsHandles.setWateringRunMode(this.wateringRunMode);
    this.plantsHandles.setWateringRunWateredIds(this.wateringRunWateredIds);
    this.scene.add(this.plantsHandles.root);
  }

  setFlowers(flowers: Flower[], statuses: Record<string, ComputedFlowerStatus>): void {
    if (this.lifecycle !== "active") return;
    this.flowers = flowers;
    this.flowerStatuses = statuses;
    this.flowerById = new Map(flowers.map((f) => [f.id, f]));
    this.overlaysDirty = true;

    this.rebuildPlants();
    if (this.spotMap) {
      this.rebuildSpotHeatmap();
    }

    if (this.hoveredFlowerId && !this.flowerById.has(this.hoveredFlowerId)) {
      this.hoveredFlowerId = null;
      this.callbacks.onHoverChange(null);
    }

    this.requestRender();
  }

  resetCamera(): void {
    if (this.lifecycle !== "active") return;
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
    if (this.lifecycle !== "active") return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;

    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.setSize(w, h, false);
    this.overlaysDirty = true;
    this.requestRender();
  }

  /** Schedule an on-demand frame render if one is not already queued. */
  requestRender(): void {
    if (this.lifecycle !== "active") return;
    if (this.inTick) {
      this.renderRequestedInTick = true;
      return;
    }
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly handleControlsChange = (): void => {
    if (this.lifecycle === "active" && this.pickerCameraBaseline) {
      const posDeltaSq = this.camera.position.distanceToSquared(this.pickerCameraBaseline.pos);
      const targetDeltaSq = this.controls.target.distanceToSquared(
        this.pickerCameraBaseline.target,
      );
      if (posDeltaSq > PICKER_DISMISS_CAM_DELTA_SQ || targetDeltaSq > PICKER_DISMISS_CAM_DELTA_SQ) {
        this.pickerCameraBaseline = null;
        this.callbacks.onCameraMove?.();
      }
    }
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

  private pickNearbyFlowers(clientX: number, clientY: number, pointerType: string): string[] {
    const activePlants = this.getActivePlantsHandles();
    if (!activePlants || activePlants.handles.size === 0) {
      return [];
    }

    const raycastHitIds: string[] = [];
    if (activePlants.hitMeshes.length > 0) {
      this.updatePointerNdc(clientX, clientY);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(activePlants.hitMeshes, false);
      for (const hit of hits) {
        const id = hit.object.userData.flowerId;
        if (typeof id === "string") raycastHitIds.push(id);
      }
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    const clickX = clientX - rect.left;
    const clickY = clientY - rect.top;
    const targets = [...activePlants.handles.values()].map((handle) => {
      const baseZ = this.flowerById.get(handle.flowerId)?.z ?? 0;
      return {
        flowerId: handle.flowerId,
        worldX: handle.worldX,
        worldY: (baseZ + handle.badgeWorldY) * 0.5,
        worldZ: handle.worldZ,
      };
    });
    const radiusPx =
      this.isTouchDevice || pointerType === "touch"
        ? PLANT_PROXIMITY_RADIUS_TOUCH_PX
        : PLANT_PROXIMITY_RADIUS_PX;

    return collectNearbyPlantIds({
      raycastHitIds,
      targets,
      clickX,
      clickY,
      viewportWidth: Math.max(1, rect.width),
      viewportHeight: Math.max(1, rect.height),
      radiusPx,
      projectToNdc: (x, y, z) => {
        this.projVec.set(x, y, z);
        this.projVec.project(this.camera);
        return { x: this.projVec.x, y: this.projVec.y, z: this.projVec.z };
      },
    });
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.lifecycle !== "active") return;
    this.pointerDownInfo = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerType: e.pointerType,
    };
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.lifecycle !== "active") return;
    // Only run continuous hover raycasting for mouse/pen (not while dragging or on touch)
    if (e.pointerType === "touch" || e.buttons !== 0) return;

    const flowerId = this.raycastFlower(e.clientX, e.clientY);
    if (flowerId) {
      const flower = this.flowerById.get(flowerId);
      const rect = this.container.getBoundingClientRect();
      this.hoveredFlowerId = flowerId;
      this.renderer.domElement.style.cursor = "pointer";
      if (flower) {
        const status = this.flowerStatuses[flower.id];
        this.callbacks.onHoverChange({
          kind: "flower",
          id: flower.id,
          label: flower.name,
          statusState: status?.state ?? "unknown",
          isQuarantined: Boolean(status?.is_quarantined),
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
    if (!down || this.lifecycle !== "active") return;

    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const dt = performance.now() - down.time;
    const maxDist = down.pointerType === "mouse" ? TAP_MAX_DIST_MOUSE_PX : TAP_MAX_DIST_TOUCH_PX;
    if (dist > maxDist || dt > TAP_MAX_DURATION_MS) {
      return;
    }

    const flowerIds = this.pickNearbyFlowers(e.clientX, e.clientY, down.pointerType);
    if (flowerIds.length === 0) {
      this.pickerCameraBaseline = null;
      this.callbacks.onEmptyTap?.();
      return;
    }
    if (flowerIds.length === 1) {
      this.pickerCameraBaseline = null;
      this.callbacks.onSelectFlower(flowerIds[0]!, { x: e.clientX, y: e.clientY });
      return;
    }
    if (this.callbacks.onSelectFlowers) {
      this.pickerCameraBaseline = {
        pos: this.camera.position.clone(),
        target: this.controls.target.clone(),
      };
      const rect = this.container.getBoundingClientRect();
      this.callbacks.onSelectFlowers(flowerIds, {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      return;
    }
    this.pickerCameraBaseline = null;
    this.callbacks.onSelectFlower(flowerIds[0]!, { x: e.clientX, y: e.clientY });
  };

  private readonly handlePointerCancel = (): void => {
    this.pointerDownInfo = null;
    if (this.hoveredFlowerId !== null) {
      this.hoveredFlowerId = null;
      this.callbacks.onHoverChange(null);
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
    if (this.lifecycle === "disposed") return;
    this.lifecycle = "context_lost";
    this.pointerDownInfo = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.callbacks.onContextLostChange?.(true);
  };

  private readonly handleContextRestored = (): void => {
    if (this.lifecycle === "disposed") return;
    this.lifecycle = "active";
    if (this.sunlightBaker) {
      this.sunlightBaker.dispose();
      this.sunlightBaker = null;
    }
    this.floorplanHandles?.setLightmap(null, 1.0);
    this.bakerGeometryDirty = true;
    this.cutawayDirty = true;
    this.overlaysDirty = true;
    this.applySunLighting();
    this.renderer.shadowMap.needsUpdate = true;
    if (this.spotMap) {
      this.rebuildSpotHeatmap();
    }
    this.callbacks.onContextLostChange?.(false);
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
      const showRoomLabels = !this.spotFinderDeclutter && camDist < 28;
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
        if (sx < 24 || sx > this.width - 24 || sy < 24 || sy > this.height - 24) {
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
        if (sx < 24 || sx > this.width - 24 || sy < 24 || sy > this.height - 24) {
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

        if (this.spotFinderDeclutter) {
          el.style.visibility = "hidden";
          continue;
        }

        this.projVec.set(handle.worldX, handle.badgeWorldY, handle.worldZ);
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) {
          el.style.visibility = "hidden";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
        if (sx < 12 || sx > this.width - 12 || sy < 12 || sy > this.height - 12) {
          el.style.visibility = "hidden";
          continue;
        }
        el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
        el.style.visibility = "visible";
      }
    }

    // Imperatively project Spot Finder ranked callout pins to their exact (x, y, z) surface anchors
    for (const anchor of this.spotPinAnchors) {
      const el = this.spotPinEls.get(anchor.id);
      if (!el) continue;

      this.projVec.set(anchor.x, anchor.y + 0.02, anchor.z);
      this.projVec.project(this.camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) {
        el.style.visibility = "hidden";
        continue;
      }
      const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
      if (sx < 16 || sx > this.width - 16 || sy < 16 || sy > this.height - 16) {
        el.style.visibility = "hidden";
        continue;
      }
      el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
      el.style.visibility = "visible";
    }

    // Imperatively project the hovered/focused plant callout pin while the proximity picker is open
    if (this.pickerHighlightPinEl) {
      const handle = this.pickerHighlightFlowerId
        ? activePlants?.handles.get(this.pickerHighlightFlowerId)
        : undefined;
      if (!handle) {
        this.pickerHighlightPinEl.style.visibility = "hidden";
      } else {
        this.projVec.set(handle.worldX, handle.badgeWorldY, handle.worldZ);
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) {
          this.pickerHighlightPinEl.style.visibility = "hidden";
        } else {
          const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
          const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
          if (sx < 16 || sx > this.width - 16 || sy < 16 || sy > this.height - 16) {
            this.pickerHighlightPinEl.style.visibility = "hidden";
          } else {
            this.pickerHighlightPinEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
            this.pickerHighlightPinEl.style.visibility = "visible";
          }
        }
      }
    }
  }

  private readonly tick = (nowMs: number): void => {
    this.rafId = null;
    if (this.lifecycle !== "active") return;

    this.inTick = true;
    this.renderRequestedInTick = false;

    let controlsMoved = false;
    let anyWallAnimating = false;
    let bakerActive = false;
    let anyPulseAnimating = false;
    try {
      const dt = Math.min(Math.max((nowMs - this.lastFrameMs) / 1000, 0), 0.1);
      this.lastFrameMs = nowMs;

      controlsMoved = this.controls.update();

      // Desktop progressive GPU lightmap baking (sleeps completely once converged)
      if (
        this.getLightingMode() === "SunRealistic" &&
        !this.sunScrubbing &&
        this.sunlightBaker &&
        this.floorplanHandles &&
        !this.sunlightBaker.isComplete()
      ) {
        if (this.bakerGeometryDirty) {
          this.syncBakerGeometry();
        }
        const stepped = this.sunlightBaker.step();
        if (stepped) {
          const lmIntensity = this.theme === "dark" ? 1.55 : 1.45;
          this.floorplanHandles.setLightmap(this.sunlightBaker.getTexture(), lmIntensity);
        }
        bakerActive = stepped && !this.sunlightBaker.isComplete();
      }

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
          const target = this.wallTargetMap.get(wallId) ?? DEFAULT_WALL_HEIGHT_RATIO;
          const next = instant ? target : dampHeightRatio(handle.currentRatio, target, dt);
          this.floorplanHandles.setWallHeightRatio(wallId, next);
          if (Math.abs(target - next) >= CUTAWAY_SNAP_EPSILON) {
            anyWallAnimating = true;
          }
        }

        for (const [vertexId, mesh] of this.floorplanHandles.pillarMeshes.entries()) {
          const target = this.pillarTargetMap.get(vertexId) ?? DEFAULT_WALL_HEIGHT_RATIO;
          const next = instant ? target : dampHeightRatio(mesh.scale.y, target, dt);
          mesh.scale.y = next;
          if (Math.abs(target - next) >= CUTAWAY_SNAP_EPSILON) {
            anyWallAnimating = true;
          }
        }
      }

      if (this.wateringRunMode && this.plantsHandles) {
        anyPulseAnimating = this.plantsHandles.updatePulse(nowMs / 1000, detectReducedMotion());
      }

      this.renderer.render(this.scene, this.camera);
      this.syncOverlayPositions();
    } finally {
      this.inTick = false;
    }

    // Sleep cleanly when idle; schedule strictly ONE next RAF while orbiting/damping, animating walls, pulsing Watering Run rings, or baking lightmap.
    if (
      (controlsMoved ||
        anyWallAnimating ||
        bakerActive ||
        anyPulseAnimating ||
        this.renderRequestedInTick) &&
      this.rafId === null &&
      this.lifecycle === "active"
    ) {
      this.renderRequestedInTick = false;
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    if (this.lifecycle === "disposed") return;
    this.lifecycle = "disposed";
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.roomLabelEls.clear();
    this.zoneLabelEls.clear();
    this.badgeEls.clear();
    this.spotPinEls.clear();
    this.spotPinAnchors = [];
    this.pickerHighlightPinEl = null;
    this.pickerHighlightFlowerId = null;
    this.pickerCameraBaseline = null;

    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointercancel", this.handlePointerCancel);
    canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    canvas.removeEventListener("webglcontextrestored", this.handleContextRestored);

    this.controls.removeEventListener("change", this.handleControlsChange);
    this.controls.dispose();

    for (const spot of this.portalBounceLights) {
      this.scene.remove(spot);
      this.scene.remove(spot.target);
      spot.dispose();
    }
    this.portalBounceLights.length = 0;

    if (this.sunlightBaker) {
      this.sunlightBaker.dispose();
      this.sunlightBaker = null;
    }

    this.disposeSpotHeatmap();
    this.spotMap = null;
    this.spotHighlightFlowerId = null;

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

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
