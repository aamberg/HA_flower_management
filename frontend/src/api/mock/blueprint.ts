import { roundMeters } from "../status";
import type { BlueprintRotationDeg, FloorBlueprint, UpdateBlueprintInput } from "../types";

export const BLUEPRINT_DEFAULT_SPAN_M = 10.0;
export const BLUEPRINT_MIN_METERS_PER_PX = 0.0001;
export const BLUEPRINT_MAX_METERS_PER_PX = 10.0;
export const BLUEPRINT_MIN_OFFSET_M = -1000.0;
export const BLUEPRINT_MAX_OFFSET_M = 1000.0;
export const BLUEPRINT_MIN_OPACITY = 0.05;
export const BLUEPRINT_MAX_OPACITY = 1.0;
export const BLUEPRINT_DEFAULT_OPACITY = 0.45;
export const BLUEPRINT_FALLBACK_WIDTH_PX = 1600;
export const BLUEPRINT_FALLBACK_HEIGHT_PX = 1000;

const VALID_ROTATIONS = new Set<number>([0, 90, 180, 270]);

export function computeDefaultMetersPerPx(widthPx: number, heightPx: number): number {
  const longestSide = Math.max(1, widthPx, heightPx);
  const raw = BLUEPRINT_DEFAULT_SPAN_M / longestSide;
  const clamped = Math.max(BLUEPRINT_MIN_METERS_PER_PX, Math.min(BLUEPRINT_MAX_METERS_PER_PX, raw));
  return Number(clamped.toFixed(6));
}

export function normalizeFloorBlueprint(raw: unknown): FloorBlueprint | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  const filename = typeof obj.filename === "string" ? obj.filename.trim() : "";
  const widthPx =
    typeof obj.width_px === "number" && Number.isFinite(obj.width_px)
      ? Math.trunc(obj.width_px)
      : 0;
  const heightPx =
    typeof obj.height_px === "number" && Number.isFinite(obj.height_px)
      ? Math.trunc(obj.height_px)
      : 0;
  if (!id || !filename || widthPx < 1 || heightPx < 1) {
    return undefined;
  }

  const rawMpp = obj.meters_per_px;
  const mpp =
    typeof rawMpp === "number" && Number.isFinite(rawMpp)
      ? Number(
          Math.max(
            BLUEPRINT_MIN_METERS_PER_PX,
            Math.min(BLUEPRINT_MAX_METERS_PER_PX, rawMpp),
          ).toFixed(6),
        )
      : computeDefaultMetersPerPx(widthPx, heightPx);

  const rawOx = obj.offset_x_m;
  const offsetX =
    typeof rawOx === "number" && Number.isFinite(rawOx)
      ? roundMeters(Math.max(BLUEPRINT_MIN_OFFSET_M, Math.min(BLUEPRINT_MAX_OFFSET_M, rawOx)))
      : 0;

  const rawOy = obj.offset_y_m;
  const offsetY =
    typeof rawOy === "number" && Number.isFinite(rawOy)
      ? roundMeters(Math.max(BLUEPRINT_MIN_OFFSET_M, Math.min(BLUEPRINT_MAX_OFFSET_M, rawOy)))
      : 0;

  const rawRot = obj.rotation_deg;
  const rotationDeg: BlueprintRotationDeg =
    typeof rawRot === "number" && VALID_ROTATIONS.has(rawRot)
      ? (rawRot as BlueprintRotationDeg)
      : 0;

  const rawOpacity = obj.opacity;
  const opacity =
    typeof rawOpacity === "number" && Number.isFinite(rawOpacity)
      ? Number(
          Math.max(BLUEPRINT_MIN_OPACITY, Math.min(BLUEPRINT_MAX_OPACITY, rawOpacity)).toFixed(3),
        )
      : BLUEPRINT_DEFAULT_OPACITY;

  return {
    id,
    filename,
    width_px: widthPx,
    height_px: heightPx,
    meters_per_px: mpp,
    offset_x_m: offsetX,
    offset_y_m: offsetY,
    rotation_deg: rotationDeg,
    opacity,
    visible: obj.visible !== undefined ? Boolean(obj.visible) : true,
    locked: Boolean(obj.locked),
    calibrated: Boolean(obj.calibrated),
    uploaded_at: typeof obj.uploaded_at === "string" ? obj.uploaded_at.trim().slice(0, 64) : "",
  };
}

export function applyBlueprintUpdate(
  blueprint: FloorBlueprint,
  input: UpdateBlueprintInput,
): FloorBlueprint {
  if (input.meters_per_px !== undefined) {
    if (
      !Number.isFinite(input.meters_per_px) ||
      input.meters_per_px < BLUEPRINT_MIN_METERS_PER_PX ||
      input.meters_per_px > BLUEPRINT_MAX_METERS_PER_PX
    ) {
      throw new Error("meters_per_px is out of bounds");
    }
    blueprint.meters_per_px = Number(input.meters_per_px.toFixed(6));
  }
  if (input.offset_x_m !== undefined) {
    if (
      !Number.isFinite(input.offset_x_m) ||
      input.offset_x_m < BLUEPRINT_MIN_OFFSET_M ||
      input.offset_x_m > BLUEPRINT_MAX_OFFSET_M
    ) {
      throw new Error("offset_x_m is out of bounds");
    }
    blueprint.offset_x_m = roundMeters(input.offset_x_m);
  }
  if (input.offset_y_m !== undefined) {
    if (
      !Number.isFinite(input.offset_y_m) ||
      input.offset_y_m < BLUEPRINT_MIN_OFFSET_M ||
      input.offset_y_m > BLUEPRINT_MAX_OFFSET_M
    ) {
      throw new Error("offset_y_m is out of bounds");
    }
    blueprint.offset_y_m = roundMeters(input.offset_y_m);
  }
  if (input.rotation_deg !== undefined) {
    if (!VALID_ROTATIONS.has(input.rotation_deg)) {
      throw new Error("rotation_deg must be one of 0, 90, 180, 270");
    }
    blueprint.rotation_deg = input.rotation_deg;
  }
  if (input.opacity !== undefined) {
    if (
      !Number.isFinite(input.opacity) ||
      input.opacity < BLUEPRINT_MIN_OPACITY ||
      input.opacity > BLUEPRINT_MAX_OPACITY
    ) {
      throw new Error("opacity is out of bounds");
    }
    blueprint.opacity = Number(input.opacity.toFixed(3));
  }
  if (input.visible !== undefined) blueprint.visible = Boolean(input.visible);
  if (input.locked !== undefined) blueprint.locked = Boolean(input.locked);
  if (input.calibrated !== undefined) blueprint.calibrated = Boolean(input.calibrated);
  return blueprint;
}

function parsePngDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width_px: number; height_px: number } | null {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width > 0 && height > 0 ? { width_px: width, height_px: height } : null;
}

function parseWebpDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width_px: number; height_px: number } | null {
  if (
    bytes.length < 30 ||
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x45 ||
    bytes[10] !== 0x42 ||
    bytes[11] !== 0x50
  ) {
    return null;
  }
  const chunk = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  if (chunk === "VP8X") {
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return width > 0 && height > 0 ? { width_px: width, height_px: height } : null;
  }
  if (chunk === "VP8 ") {
    const width = view.getUint16(26, true) & 0x3fff;
    const height = view.getUint16(28, true) & 0x3fff;
    return width > 0 && height > 0 ? { width_px: width, height_px: height } : null;
  }
  if (chunk === "VP8L") {
    const bits = view.getUint32(21, true);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width_px: width, height_px: height } : null;
  }
  return null;
}

function parseJpegDimensions(
  bytes: Uint8Array,
  view: DataView,
): { width_px: number; height_px: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 9 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1]!;
    const segLen = view.getUint16(offset + 2, false);
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = view.getUint16(offset + 5, false);
      const width = view.getUint16(offset + 7, false);
      return width > 0 && height > 0 ? { width_px: width, height_px: height } : null;
    }
    if (segLen < 2) break;
    offset += 2 + segLen;
  }
  return null;
}

export function parseImageDimensions(bytes: Uint8Array): { width_px: number; height_px: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return (
    parsePngDimensions(bytes, view) ??
    parseWebpDimensions(bytes, view) ??
    parseJpegDimensions(bytes, view) ?? {
      width_px: BLUEPRINT_FALLBACK_WIDTH_PX,
      height_px: BLUEPRINT_FALLBACK_HEIGHT_PX,
    }
  );
}

export function createMockBlueprint(
  blueprintId: string,
  widthPx: number,
  heightPx: number,
  uploadedAt: string,
): FloorBlueprint {
  return {
    id: blueprintId,
    filename: `${blueprintId}.webp`,
    width_px: widthPx,
    height_px: heightPx,
    meters_per_px: computeDefaultMetersPerPx(widthPx, heightPx),
    offset_x_m: 0,
    offset_y_m: 0,
    rotation_deg: 0,
    opacity: BLUEPRINT_DEFAULT_OPACITY,
    visible: true,
    locked: false,
    calibrated: false,
    uploaded_at: uploadedAt,
  };
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType || "application/octet-stream"};base64,${btoa(binary)}`;
}

export async function readBlueprintFile(file: File): Promise<{
  dataUrl: string;
  width_px: number;
  height_px: number;
}> {
  let headerBytes: Uint8Array | null = null;
  let dataUrl: string;

  if (typeof FileReader !== "undefined") {
    dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Failed to read blueprint file"));
      reader.readAsDataURL(file);
    });
    if (typeof file.slice === "function") {
      try {
        const headerSlice = file.slice(0, 65536);
        if (typeof headerSlice.arrayBuffer === "function") {
          headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
        }
      } catch {
        headerBytes = null;
      }
    }
  } else if (typeof file.arrayBuffer === "function") {
    const fullBytes = new Uint8Array(await file.arrayBuffer());
    headerBytes = fullBytes;
    dataUrl = bytesToDataUrl(fullBytes, file.type || "image/png");
  } else {
    throw new Error("Failed to read blueprint file");
  }

  const dims =
    headerBytes !== null
      ? parseImageDimensions(headerBytes)
      : {
          width_px: BLUEPRINT_FALLBACK_WIDTH_PX,
          height_px: BLUEPRINT_FALLBACK_HEIGHT_PX,
        };

  return { dataUrl, ...dims };
}
