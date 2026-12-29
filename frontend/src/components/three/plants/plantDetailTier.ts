/**
 * Automatic startup fidelity tier detection for 3D procedural plants.
 *
 * Selects `"low"` on touch/mobile devices, low-core CPUs, software WebGL
 * renderers (e.g. SwiftShader/llvmpipe), or very dense floors (> 60 plants),
 * and `"high"` on hardware-accelerated desktop devices.
 */

import type * as THREE from "three";

export type PlantDetailTier = "low" | "high";

export const HIGH_DETAIL_MAX_FLOWERS = 60;
const LOW_CPU_CORE_THRESHOLD = 4;
const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|softpipe|software|mesa offscreen|microsoft basic render|angle.*basic render/i;

export interface PlantDetailTierOptions {
  isTouchDevice?: boolean;
  hardwareConcurrency?: number | null;
  renderer?: Pick<THREE.WebGLRenderer, "getContext"> | null;
  rendererName?: string | null;
  flowerCount?: number;
}

/**
 * Safely inspect the active WebGL renderer string without throwing in headless
 * or restricted browser contexts.
 */
export function getWebGLRendererName(
  renderer?: Pick<THREE.WebGLRenderer, "getContext"> | null,
): string | null {
  if (!renderer || typeof renderer.getContext !== "function") {
    return null;
  }
  try {
    const gl = renderer.getContext();
    if (!gl || typeof gl.getParameter !== "function") {
      return null;
    }
    const debugInfo =
      typeof gl.getExtension === "function" ? gl.getExtension("WEBGL_debug_renderer_info") : null;
    if (debugInfo && typeof debugInfo.UNMASKED_RENDERER_WEBGL === "number") {
      const unmasked = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === "string" && unmasked.trim()) {
        return unmasked.trim();
      }
    }
    if (typeof gl.RENDERER === "number") {
      const fallback = gl.getParameter(gl.RENDERER);
      if (typeof fallback === "string" && fallback.trim()) {
        return fallback.trim();
      }
    }
  } catch {
    // Ignore restricted/stubbed WebGL context errors.
  }
  return null;
}

export function isSoftwareWebGLRenderer(rendererName: string | null | undefined): boolean {
  if (!rendererName) {
    return false;
  }
  return SOFTWARE_RENDERER_RE.test(rendererName);
}

/**
 * Determine whether procedural 3D plants should use `"low"` or `"high"`
 * geometric fidelity on this device/floor.
 */
export function detectPlantDetailTier(options: PlantDetailTierOptions = {}): PlantDetailTier {
  if (options.isTouchDevice) {
    return "low";
  }
  if (typeof options.flowerCount === "number" && options.flowerCount > HIGH_DETAIL_MAX_FLOWERS) {
    return "low";
  }

  const cores =
    options.hardwareConcurrency !== undefined
      ? options.hardwareConcurrency
      : typeof navigator !== "undefined" && typeof navigator.hardwareConcurrency === "number"
        ? navigator.hardwareConcurrency
        : null;
  if (
    typeof cores === "number" &&
    Number.isFinite(cores) &&
    cores > 0 &&
    cores <= LOW_CPU_CORE_THRESHOLD
  ) {
    return "low";
  }

  const rendererName =
    options.rendererName !== undefined
      ? options.rendererName
      : getWebGLRendererName(options.renderer);
  if (isSoftwareWebGLRenderer(rendererName)) {
    return "low";
  }

  return "high";
}
