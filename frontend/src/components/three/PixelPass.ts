/**
 * Mobile-first lightweight Hybrid Pixel-Art post-processing pass for View 3 (Pixel).
 *
 * Uses a single low-resolution `WebGLRenderTarget` (`NearestFilter` + `DepthTexture`)
 * followed by a full-screen quad shader that adds:
 * 1. Crisp nearest-neighbor upscaling at `pixelSize` (2, 3, or 4 logical px).
 * 2. Subtle linearized depth-discontinuity silhouette outlines around walls & 2.5D plants.
 * 3. Gentle 4x4 ordered Bayer dithering & tonal quantization for a cohesive cozy pixel look.
 *
 * Avoids a second normal-buffer scene render pass so mobile/tablet GPU cost stays low
 * and `alphaTest` 2.5D plant sprites retain accurate silhouette edges.
 */

import * as THREE from "three";

export type PixelScale = 2 | 3 | 4;
export const PIXEL_SCALES: readonly PixelScale[] = [2, 3, 4] as const;

export function nextPixelScale(current: PixelScale): PixelScale {
  const idx = PIXEL_SCALES.indexOf(current);
  return PIXEL_SCALES[(idx + 1) % PIXEL_SCALES.length]!;
}

/** Pure helper computing clamped integer offscreen render-target dimensions. */
export function computePixelTargetSize(
  cssWidth: number,
  cssHeight: number,
  pixelSize: PixelScale,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.floor(cssWidth));
  const safeH = Math.max(1, Math.floor(cssHeight));
  const scale = Math.max(1, pixelSize);
  return {
    width: Math.max(1, Math.floor(safeW / scale)),
    height: Math.max(1, Math.floor(safeH / scale)),
  };
}

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform float uCameraNear;
uniform float uCameraFar;
uniform vec3 uOutlineColor;
uniform float uOutlineStrength;
uniform float uDitherStrength;

varying vec2 vUv;

float linearizeDepth(float depthSample) {
  float zNdc = depthSample * 2.0 - 1.0;
  return (2.0 * uCameraNear * uCameraFar) /
         max(0.0001, (uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear)));
}

float bayer4x4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  int x = int(c.x);
  int y = int(c.y);
  int idx = y * 4 + x;
  if (idx == 0) return 0.0 / 16.0;
  if (idx == 1) return 8.0 / 16.0;
  if (idx == 2) return 2.0 / 16.0;
  if (idx == 3) return 10.0 / 16.0;
  if (idx == 4) return 12.0 / 16.0;
  if (idx == 5) return 4.0 / 16.0;
  if (idx == 6) return 14.0 / 16.0;
  if (idx == 7) return 6.0 / 16.0;
  if (idx == 8) return 3.0 / 16.0;
  if (idx == 9) return 11.0 / 16.0;
  if (idx == 10) return 1.0 / 16.0;
  if (idx == 11) return 9.0 / 16.0;
  if (idx == 12) return 15.0 / 16.0;
  if (idx == 13) return 7.0 / 16.0;
  if (idx == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

void main() {
  vec2 texel = 1.0 / max(uResolution, vec2(1.0));
  vec2 snappedUv = (floor(vUv * uResolution) + 0.5) * texel;

  vec4 baseSample = texture2D(tDiffuse, snappedUv);
  gl_FragColor = vec4(baseSample.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 color = gl_FragColor.rgb;

  // Depth-discontinuity silhouette outline (4-neighbor cross)
  float dC = linearizeDepth(texture2D(tDepth, snappedUv).r);
  float dL = linearizeDepth(texture2D(tDepth, snappedUv + vec2(-texel.x, 0.0)).r);
  float dR = linearizeDepth(texture2D(tDepth, snappedUv + vec2(texel.x, 0.0)).r);
  float dU = linearizeDepth(texture2D(tDepth, snappedUv + vec2(0.0, texel.y)).r);
  float dD = linearizeDepth(texture2D(tDepth, snappedUv + vec2(0.0, -texel.y)).r);

  // Foreground silhouette test: neighbor is significantly farther than center pixel
  float maxJump = max(max(dL - dC, dR - dC), max(dU - dC, dD - dC));
  float relJump = maxJump / max(1.0, dC);
  float edge = smoothstep(0.045, 0.11, relJump);

  // Subtle 4x4 ordered Bayer dithering + gentle 28-step quantization
  float bayer = bayer4x4(vUv * uResolution) - 0.5;
  float levels = 28.0;
  vec3 quantized = floor(clamp(color + bayer / levels, 0.0, 1.0) * levels + 0.5) / levels;
  color = mix(color, quantized, uDitherStrength);

  // Blend crisp dark outline
  color = mix(color, uOutlineColor, edge * uOutlineStrength);

  gl_FragColor = vec4(color, 1.0);
}
`;

export class PixelPass {
  private cssWidth: number;
  private cssHeight: number;
  private pixelSize: PixelScale;

  private renderTarget: THREE.WebGLRenderTarget;
  private depthTexture: THREE.DepthTexture;
  private readonly quadScene: THREE.Scene;
  private readonly quadCamera: THREE.OrthographicCamera;
  private readonly quadGeom: THREE.PlaneGeometry;
  private readonly quadMat: THREE.ShaderMaterial;

  constructor(
    cssWidth: number,
    cssHeight: number,
    pixelSize: PixelScale = 2,
  ) {
    this.cssWidth = Math.max(1, Math.floor(cssWidth));
    this.cssHeight = Math.max(1, Math.floor(cssHeight));
    this.pixelSize = pixelSize;

    const { width, height } = computePixelTargetSize(
      this.cssWidth,
      this.cssHeight,
      this.pixelSize,
    );

    this.depthTexture = this.createDepthTexture(width, height);
    this.renderTarget = this.createRenderTarget(width, height, this.depthTexture);

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeom = new THREE.PlaneGeometry(2, 2);
    this.quadMat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        tDepth: { value: this.depthTexture },
        uResolution: { value: new THREE.Vector2(width, height) },
        uCameraNear: { value: 0.1 },
        uCameraFar: { value: 120.0 },
        uOutlineColor: { value: new THREE.Color(0x1e1714) },
        uOutlineStrength: { value: 0.42 },
        uDitherStrength: { value: 0.28 },
      },
    });

    const quadMesh = new THREE.Mesh(this.quadGeom, this.quadMat);
    quadMesh.frustumCulled = false;
    this.quadScene.add(quadMesh);
  }

  private createDepthTexture(width: number, height: number): THREE.DepthTexture {
    const dt = new THREE.DepthTexture(width, height);
    dt.format = THREE.DepthFormat;
    dt.type = THREE.UnsignedIntType;
    dt.minFilter = THREE.NearestFilter;
    dt.magFilter = THREE.NearestFilter;
    dt.generateMipmaps = false;
    return dt;
  }

  private createRenderTarget(
    width: number,
    height: number,
    depthTexture: THREE.DepthTexture,
  ): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
    });
    rt.depthTexture = depthTexture;
    return rt;
  }

  private rebuildTarget(): void {
    const { width, height } = computePixelTargetSize(
      this.cssWidth,
      this.cssHeight,
      this.pixelSize,
    );
    if (
      this.renderTarget.width === width &&
      this.renderTarget.height === height
    ) {
      return;
    }

    const oldTarget = this.renderTarget;
    const oldDepth = this.depthTexture;

    this.depthTexture = this.createDepthTexture(width, height);
    this.renderTarget = this.createRenderTarget(width, height, this.depthTexture);

    this.quadMat.uniforms.tDiffuse!.value = this.renderTarget.texture;
    this.quadMat.uniforms.tDepth!.value = this.depthTexture;
    (this.quadMat.uniforms.uResolution!.value as THREE.Vector2).set(
      width,
      height,
    );

    oldTarget.dispose();
    oldDepth.dispose();
  }

  setPixelSize(pixelSize: PixelScale): void {
    if (this.pixelSize === pixelSize) return;
    this.pixelSize = pixelSize;
    this.rebuildTarget();
  }

  setTheme(theme: "light" | "dark"): void {
    const outlineColor = this.quadMat.uniforms.uOutlineColor!.value as THREE.Color;
    if (theme === "dark") {
      outlineColor.setHex(0x0c0e14);
      this.quadMat.uniforms.uOutlineStrength!.value = 0.5;
    } else {
      outlineColor.setHex(0x211915);
      this.quadMat.uniforms.uOutlineStrength!.value = 0.4;
    }
  }

  resize(cssWidth: number, cssHeight: number): void {
    const w = Math.max(1, Math.floor(cssWidth));
    const h = Math.max(1, Math.floor(cssHeight));
    if (w === this.cssWidth && h === this.cssHeight) return;
    this.cssWidth = w;
    this.cssHeight = h;
    this.rebuildTarget();
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
  ): void {
    this.quadMat.uniforms.uCameraNear!.value = camera.near;
    this.quadMat.uniforms.uCameraFar!.value = camera.far;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, camera);

    renderer.setRenderTarget(prevTarget);
    renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.renderTarget.dispose();
    this.depthTexture.dispose();
    this.quadGeom.dispose();
    this.quadMat.dispose();
    this.quadScene.clear();
  }
}
