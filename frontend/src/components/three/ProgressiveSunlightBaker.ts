/**
 * Desktop-only progressive GPU lightmap baker for realistic room-filling
 * sunlight in 3D Sun Mode.
 *
 * Accumulates soft direct sun penumbras, upper-hemisphere sky-dome light
 * entering through windows/terrace doors, and 1-bounce warm window-portal
 * illumination into a ping-pong HalfFloat lightmap atlas over ~48 samples
 * (~0.4–0.8 s at 2 samples/frame), then stops completely until sun state or
 * floorplan geometry changes.
 */

import * as THREE from "three";
import type { Floor, OpeningStateReading, PlaceableItem, ThemeMode } from "../../api/types";
import type { SolarPosition, Vec3 } from "../../geometry/sunPosition";
import { buildSunlightOcclusionScene, type SunlightPortal } from "../../geometry/sunlightEstimate";
import type { FloorBounds3D, FloorplanLightmapReceivers } from "./FloorplanMeshBuilder";

export const LIGHTMAP_RESOLUTION = 512;
export const LIGHTMAP_TOTAL_SAMPLES = 48;
export const LIGHTMAP_SAMPLES_PER_FRAME = 2;

export type BakerStatus = "uninitialized" | "baking" | "complete" | "disposed";

const DEG_TO_RAD = Math.PI / 180;

interface BakeConfig {
  floor: Floor;
  bounds: FloorBounds3D;
  receivers: FloorplanLightmapReceivers;
  placeables: ReadonlyArray<PlaceableItem>;
  openingStates?: Record<string, OpeningStateReading>;
}

/** Deterministic Fibonacci upper-hemisphere directions for sky-dome sampling. */
const SKY_DOME_SAMPLES: ReadonlyArray<Vec3> = (() => {
  const count = 32;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    // Elevation from ~14° to ~78° so sky light enters windows realistically
    const sinE = 0.24 + u * 0.74;
    const cosE = Math.sqrt(Math.max(0, 1 - sinE * sinE));
    const phi = i * golden;
    out.push({
      x: cosE * Math.cos(phi),
      y: sinE,
      z: cosE * Math.sin(phi),
    });
  }
  return out;
})();

/** Small deterministic disk offsets for soft sunbeam penumbra jitter. */
const SUN_DISK_JITTER: ReadonlyArray<[number, number]> = [
  [0, 0],
  [0.032, 0.014],
  [-0.028, 0.024],
  [0.015, -0.034],
  [-0.035, -0.012],
  [0.026, 0.028],
  [-0.014, 0.036],
  [0.038, -0.008],
  [-0.022, -0.03],
  [0.008, 0.022],
  [-0.018, 0.006],
  [0.02, -0.018],
];

export class ProgressiveSunlightBaker {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly res: number;

  private readonly rtA: THREE.WebGLRenderTarget;
  private readonly rtB: THREE.WebGLRenderTarget;
  private readonly bakeScene: THREE.Scene;
  private readonly bakeCamera: THREE.OrthographicCamera;

  private readonly bakeDirLight: THREE.DirectionalLight;
  private readonly bakeBounceLight: THREE.SpotLight;
  private readonly bakeAmbient: THREE.AmbientLight;

  private readonly bakeMat: THREE.MeshLambertMaterial;
  private readonly occluderMat: THREE.MeshBasicMaterial;
  private readonly dilateScene: THREE.Scene;
  private readonly dilateMat: THREE.ShaderMaterial;
  private readonly dilateQuadGeom: THREE.PlaneGeometry;

  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private exteriorPortals: SunlightPortal[] = [];
  private bounds: FloorBounds3D = {
    minX: -4,
    maxX: 4,
    minZ: -4,
    maxZ: 4,
    centerX: 0,
    centerZ: 0,
    radius: 5,
  };

  private sunDir: Vec3 = { x: 0.4, y: 0.8, z: 0.4 };
  private solarPos: SolarPosition = {
    azimuthDeg: 180,
    elevationDeg: 45,
    isDaylight: true,
  };
  private theme: ThemeMode = "light";

  private sampleIndex = 0;
  private pingPong = false;
  private hasGeometry = false;
  private disposed = false;

  private readonly prevClearColor = new THREE.Color();
  private readonly sunLowColor = new THREE.Color(0xffb169);
  private readonly sunHighColor = new THREE.Color(0xfff7e8);
  private readonly skyColor = new THREE.Color(0xdbe8ff);
  private readonly bounceColor = new THREE.Color(0xffe9c8);

  private bakeUniforms: {
    uPrevLightmap: { value: THREE.Texture | null };
    uBlendWeight: { value: number };
    uMinFloor: { value: number };
  };

  constructor(renderer: THREE.WebGLRenderer, res: number = LIGHTMAP_RESOLUTION) {
    this.renderer = renderer;
    this.res = res;

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(this.res, this.res, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(this.res, this.res, rtOpts);
    this.rtA.texture.channel = 1;
    this.rtB.texture.channel = 1;

    this.bakeScene = new THREE.Scene();
    this.bakeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    this.bakeCamera.position.set(0, 0, 5);

    this.bakeDirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.bakeDirLight.castShadow = true;
    this.bakeDirLight.shadow.mapSize.set(1024, 1024);
    this.bakeDirLight.shadow.bias = -0.0006;
    this.bakeDirLight.shadow.normalBias = 0.03;
    this.bakeScene.add(this.bakeDirLight);
    this.bakeScene.add(this.bakeDirLight.target);

    // Shadow-casting inward window-portal bounce spotlight (zero bleed through solid walls).
    // Uses Three.js physical candela units so light fills a 4–6 m room realistically.
    this.bakeBounceLight = new THREE.SpotLight(0xffe9c8, 0, 12.0, Math.PI * 0.48, 0.9, 1.2);
    this.bakeBounceLight.castShadow = true;
    this.bakeBounceLight.shadow.mapSize.set(512, 512);
    this.bakeBounceLight.shadow.bias = -0.0008;
    this.bakeBounceLight.shadow.normalBias = 0.03;
    this.bakeBounceLight.shadow.camera.near = 0.15;
    this.bakeBounceLight.shadow.camera.far = 12.5;
    this.bakeScene.add(this.bakeBounceLight);
    this.bakeScene.add(this.bakeBounceLight.target);

    this.bakeAmbient = new THREE.AmbientLight(0xffffff, 0.12);
    this.bakeScene.add(this.bakeAmbient);

    this.bakeUniforms = {
      uPrevLightmap: { value: this.rtA.texture },
      uBlendWeight: { value: 1.0 },
      uMinFloor: { value: 0.24 },
    };

    // Unwrap every receiver mesh into its UV1 atlas coordinates while using
    // Three.js's built-in Lambert lighting & shadow map sampling.
    // `side: THREE.DoubleSide` prevents UV1-space winding from culling valid faces,
    // and we preserve the true 3D `vNormal` without flipping by UV-space `gl_FrontFacing`.
    this.bakeMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    });
    this.bakeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uPrevLightmap = this.bakeUniforms.uPrevLightmap;
      shader.uniforms.uBlendWeight = this.bakeUniforms.uBlendWeight;
      shader.uniforms.uMinFloor = this.bakeUniforms.uMinFloor;

      shader.vertexShader =
        "attribute vec2 uv1;\nvarying vec2 vBakeUv;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
           vBakeUv = uv1;
           gl_Position = vec4(uv1 * 2.0 - 1.0, 0.0, 1.0);`,
        );

      shader.fragmentShader =
        "uniform sampler2D uPrevLightmap;\nuniform float uBlendWeight;\nuniform float uMinFloor;\nvarying vec2 vBakeUv;\n" +
        shader.fragmentShader
          .replace(
            "#include <normal_fragment_begin>",
            `#include <normal_fragment_begin>
             normal = normalize( vNormal );`,
          )
          .replace(
            "#include <dithering_fragment>",
            `vec3 sampleRgb = max(gl_FragColor.rgb, vec3(uMinFloor));
             vec3 prevRgb = texture2D(uPrevLightmap, vBakeUv).rgb;
             gl_FragColor = vec4(mix(prevRgb, sampleRgb, uBlendWeight), 1.0);
             #include <dithering_fragment>`,
          );
    };

    // Invisible occluder material for ceilings, closed doors, and furniture shadow casters
    this.occluderMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      shadowSide: THREE.DoubleSide,
    });

    // Edge-dilation background pass so 2 px atlas gutters match adjacent texels
    this.dilateScene = new THREE.Scene();
    this.dilateQuadGeom = new THREE.PlaneGeometry(2, 2);
    this.dilateMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPrevLightmap: { value: this.rtA.texture },
        uTexel: { value: 1 / this.res },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uPrevLightmap;
        uniform float uTexel;
        varying vec2 vUv;
        void main() {
          vec4 c = texture2D(uPrevLightmap, vUv);
          if (c.a > 0.5) {
            gl_FragColor = c;
            return;
          }
          // Pull color from nearest valid neighbor texel to eliminate UV chart seams
          vec4 n1 = texture2D(uPrevLightmap, vUv + vec2(uTexel, 0.0));
          vec4 n2 = texture2D(uPrevLightmap, vUv - vec2(uTexel, 0.0));
          vec4 n3 = texture2D(uPrevLightmap, vUv + vec2(0.0, uTexel));
          vec4 n4 = texture2D(uPrevLightmap, vUv - vec2(0.0, uTexel));
          vec3 acc = vec3(0.0);
          float w = 0.0;
          if (n1.a > 0.5) { acc += n1.rgb; w += 1.0; }
          if (n2.a > 0.5) { acc += n2.rgb; w += 1.0; }
          if (n3.a > 0.5) { acc += n3.rgb; w += 1.0; }
          if (n4.a > 0.5) { acc += n4.rgb; w += 1.0; }
          if (w > 0.0) {
            gl_FragColor = vec4(acc / w, 0.0);
          } else {
            gl_FragColor = vec4(0.24, 0.24, 0.24, 0.0);
          }
        }
      `,
    });
    const quad = new THREE.Mesh(this.dilateQuadGeom, this.dilateMat);
    quad.frustumCulled = false;
    this.dilateScene.add(quad);
  }

  /** Rebuild the isolated bake scene whenever floorplan, openings, or furniture change. */
  setGeometry(config: BakeConfig): void {
    if (this.disposed) return;
    this.clearGeometry();

    this.bounds = config.bounds;
    const extent = Math.max(4, this.bounds.radius + 2.5);
    const cam = this.bakeDirLight.shadow.camera;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = Math.max(40, extent * 4 + 24);
    cam.updateProjectionMatrix();

    // 1. Add full-height room floor receivers (shared BufferGeometry with uv1)
    for (const floorMesh of config.receivers.floorMeshes) {
      floorMesh.updateWorldMatrix(true, false);
      const clone = new THREE.Mesh(floorMesh.geometry, this.bakeMat);
      clone.matrixAutoUpdate = false;
      clone.matrix.copy(floorMesh.matrixWorld);
      clone.matrixWorld.copy(floorMesh.matrixWorld);
      clone.castShadow = false;
      clone.receiveShadow = true;
      clone.frustumCulled = false;
      this.bakeScene.add(clone);
    }

    // 2. Add full-height wall masonry receivers (un-cutaway scale.y = 1!)
    for (const wallEntry of config.receivers.wallReceivers) {
      const clone = new THREE.Mesh(wallEntry.geometry, this.bakeMat);
      clone.matrixAutoUpdate = false;
      clone.matrix.copy(wallEntry.fullHeightMatrixWorld);
      clone.matrixWorld.copy(wallEntry.fullHeightMatrixWorld);
      clone.castShadow = true;
      clone.receiveShadow = true;
      clone.frustumCulled = false;
      this.bakeScene.add(clone);
    }

    // 3. Add full-height room ceilings & closed doors as shadow occluders
    for (const occluder of config.receivers.occluderMeshes) {
      occluder.updateWorldMatrix(true, false);
      const clone = new THREE.Mesh(occluder.geometry, this.occluderMat);
      clone.matrixAutoUpdate = false;
      clone.matrix.copy(occluder.matrixWorld);
      clone.matrixWorld.copy(occluder.matrixWorld);
      clone.castShadow = true;
      clone.receiveShadow = false;
      clone.frustumCulled = false;
      this.bakeScene.add(clone);
    }

    // 4. Add furniture bounding boxes as shadow casters
    for (const item of config.placeables) {
      if (item.floor_id !== config.floor.id) continue;
      const w = Math.max(0.05, item.width_m);
      const d = Math.max(0.05, item.depth_m);
      const h = Math.max(0.05, item.height_m);
      const z = Math.max(0, item.z ?? 0);
      const geom = new THREE.BoxGeometry(w, h, d);
      this.ownedGeometries.push(geom);
      const mesh = new THREE.Mesh(geom, this.occluderMat);
      mesh.position.set(item.x, z + h / 2, item.y);
      mesh.rotation.y = -(item.rotation_rad ?? 0);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      this.bakeScene.add(mesh);
    }

    // 5. Extract exterior window/terrace portals for 1-bounce room-filling light
    const occlusion = buildSunlightOcclusionScene(
      config.floor,
      config.placeables,
      config.openingStates,
    );
    this.exteriorPortals = occlusion.portals.filter((p) => p.isExterior);

    this.hasGeometry = true;
    this.reset();
  }

  private clearGeometry(): void {
    // Keep only our 3 lights + targets in bakeScene
    const keep = new Set<THREE.Object3D>([
      this.bakeDirLight,
      this.bakeDirLight.target,
      this.bakeBounceLight,
      this.bakeBounceLight.target,
      this.bakeAmbient,
    ]);
    for (let i = this.bakeScene.children.length - 1; i >= 0; i--) {
      const child = this.bakeScene.children[i]!;
      if (!keep.has(child)) {
        this.bakeScene.remove(child);
      }
    }
    for (const g of this.ownedGeometries) {
      g.dispose();
    }
    this.ownedGeometries.length = 0;
  }

  setLightingState(solarPos: SolarPosition, sunDir: Vec3, theme: ThemeMode): void {
    if (this.disposed) return;
    this.solarPos = solarPos;
    this.sunDir = sunDir;
    this.theme = theme;
    this.reset();
  }

  private clearTargets(): void {
    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.getClearColor(this.prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();

    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(this.rtA);
    this.renderer.clear(true, false, false);
    this.renderer.setRenderTarget(this.rtB);
    this.renderer.clear(true, false, false);

    this.renderer.setClearColor(this.prevClearColor, prevClearAlpha);
    this.renderer.autoClear = prevAutoClear;
    this.renderer.setRenderTarget(prevTarget);
  }

  reset(): void {
    if (this.disposed) return;
    this.sampleIndex = 0;
    this.pingPong = false;
    this.clearTargets();
  }

  getStatus(): BakerStatus {
    if (this.disposed) return "disposed";
    if (!this.hasGeometry) return "uninitialized";
    return this.isComplete() ? "complete" : "baking";
  }

  isComplete(): boolean {
    if (this.disposed || !this.hasGeometry) {
      return false;
    }
    if (!this.solarPos.isDaylight) {
      return this.sampleIndex >= 1;
    }
    return this.sampleIndex >= LIGHTMAP_TOTAL_SAMPLES;
  }

  getSampleCount(): number {
    return this.sampleIndex;
  }

  getTexture(): THREE.Texture {
    return this.pingPong ? this.rtB.texture : this.rtA.texture;
  }

  /**
   * Run up to `maxSamples` progressive lightmap accumulation steps.
   * Returns `true` if a new sample was rendered.
   */
  step(maxSamples: number = LIGHTMAP_SAMPLES_PER_FRAME): boolean {
    if (this.disposed || !this.hasGeometry || this.isComplete()) return false;

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    const prevShadowEnabled = this.renderer.shadowMap.enabled;
    const prevShadowType = this.renderer.shadowMap.type;
    const prevToneMapping = this.renderer.toneMapping;

    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;

    let rendered = false;
    const count = Math.max(1, maxSamples);

    for (let s = 0; s < count && !this.isComplete(); s++) {
      this.renderSingleSample(this.sampleIndex);
      this.sampleIndex++;
      rendered = true;
    }

    this.renderer.toneMapping = prevToneMapping;
    this.renderer.shadowMap.type = prevShadowType;
    this.renderer.shadowMap.enabled = prevShadowEnabled;
    this.renderer.autoClear = prevAutoClear;
    this.renderer.setRenderTarget(prevTarget);

    return rendered;
  }

  private renderSingleSample(k: number): void {
    const readRt = this.pingPong ? this.rtB : this.rtA;
    const writeRt = this.pingPong ? this.rtA : this.rtB;

    const minFloor = this.theme === "dark" ? 0.14 : 0.16;
    this.bakeUniforms.uMinFloor.value = minFloor;
    this.bakeUniforms.uPrevLightmap.value = readRt.texture;
    this.bakeUniforms.uBlendWeight.value = k === 0 ? 1.0 : 1.0 / (k + 1);

    const sunDist = Math.max(18, this.bounds.radius * 2.8);
    this.bakeDirLight.target.position.set(this.bounds.centerX, 0, this.bounds.centerZ);
    this.bakeDirLight.target.updateMatrixWorld();

    if (!this.solarPos.isDaylight) {
      // Night: uniform readable twilight floor
      this.bakeDirLight.intensity = 0;
      this.bakeDirLight.castShadow = false;
      this.bakeBounceLight.intensity = 0;
      this.bakeBounceLight.castShadow = false;
      this.bakeAmbient.intensity = minFloor;
    } else {
      const tElev = Math.max(0, Math.min(1, this.solarPos.elevationDeg / 22));
      const sinElev = Math.max(0.05, Math.sin(this.solarPos.elevationDeg * DEG_TO_RAD));
      this.bakeAmbient.intensity = minFloor * 0.7;

      const isDirectSunSample = k % 5 < 2;
      if (isDirectSunSample) {
        // Direct sun with subtle angular jitter for soft penumbras
        const [jx, jz] = SUN_DISK_JITTER[k % SUN_DISK_JITTER.length]!;
        const dx = this.sunDir.x + jx;
        const dy = Math.max(0.05, this.sunDir.y + jz * 0.4);
        const dz = this.sunDir.z + jz;
        const invLen = 1 / Math.hypot(dx, dy, dz);
        this.bakeDirLight.position.set(
          this.bounds.centerX + dx * invLen * sunDist,
          dy * invLen * sunDist,
          this.bounds.centerZ + dz * invLen * sunDist,
        );
        this.bakeDirLight.color.copy(this.sunLowColor).lerp(this.sunHighColor, tElev);
        this.bakeDirLight.intensity = 2.2 + tElev * 2.0;
        this.bakeDirLight.castShadow = true;
      } else {
        // Sky-dome hemisphere sample: floods soft daylight through every window
        const skyDir = SKY_DOME_SAMPLES[k % SKY_DOME_SAMPLES.length]!;
        this.bakeDirLight.position.set(
          this.bounds.centerX + skyDir.x * sunDist,
          skyDir.y * sunDist,
          this.bounds.centerZ + skyDir.z * sunDist,
        );
        this.bakeDirLight.color.copy(this.skyColor);
        this.bakeDirLight.intensity = 1.1 + 1.1 * Math.sqrt(sinElev);
        this.bakeDirLight.castShadow = true;
      }

      // 1-Bounce room-filling portal spotlight cycling through exterior windows/doors
      if (this.exteriorPortals.length > 0) {
        const portal = this.exteriorPortals[k % this.exteriorPortals.length]!;
        const rawDot = portal.nx * this.sunDir.x + portal.nz * this.sunDir.z;
        const sunIncidence =
          portal.outwardSign === 0 ? Math.abs(rawDot) : Math.max(0, rawDot * portal.outwardSign);

        // Inward direction into the room
        const inSign = portal.outwardSign !== 0 ? -portal.outwardSign : 1;
        const inNx = portal.nx * inSign;
        const inNz = portal.nz * inSign;

        // Place virtual bounce spotlight slightly inside the opening, aimed across the room
        const px = portal.cx + inNx * 0.26;
        const py = Math.max(1.05, portal.cy);
        const pz = portal.cz + inNz * 0.26;
        this.bakeBounceLight.position.set(px, py, pz);
        this.bakeBounceLight.target.position.set(
          px + inNx * 4.0,
          Math.max(0.35, py - 0.55),
          pz + inNz * 4.0,
        );
        this.bakeBounceLight.target.updateMatrixWorld();

        const areaFactor = Math.min(2.6, Math.sqrt(Math.max(0.4, portal.areaM2)));
        // Unbiased Monte Carlo scaling: 1 of N exterior portals is sampled per pass,
        // so multiply by N so large floorplans with many windows stay equally bright.
        const portalScale = Math.max(1.0, this.exteriorPortals.length);
        // Physical candela intensity for Three.js r155+ lighting
        const bounceStrength =
          areaFactor * Math.sqrt(sinElev) * (6.0 + 18.0 * sunIncidence) * portalScale;

        this.bakeBounceLight.color
          .copy(this.skyColor)
          .lerp(this.bounceColor, Math.min(1, 0.4 + sunIncidence * 0.6));
        this.bakeBounceLight.intensity = bounceStrength;
        this.bakeBounceLight.castShadow = true;
      } else {
        this.bakeBounceLight.intensity = 0;
        this.bakeBounceLight.castShadow = false;
      }
    }

    this.renderer.setRenderTarget(writeRt);
    if (k === 0) {
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear(true, false, false);
    } else {
      // Background dilation pass fills 2 px gutters between UV1 charts
      this.dilateMat.uniforms.uPrevLightmap!.value = readRt.texture;
      this.renderer.render(this.dilateScene, this.bakeCamera);
    }

    // Render all lightmap receivers unwrapped into their UV1 coordinates
    this.renderer.render(this.bakeScene, this.bakeCamera);

    this.pingPong = !this.pingPong;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hasGeometry = false;
    this.clearGeometry();
    this.rtA.dispose();
    this.rtB.dispose();
    this.bakeMat.dispose();
    this.occluderMat.dispose();
    this.dilateMat.dispose();
    this.dilateQuadGeom.dispose();
  }
}
