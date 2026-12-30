import { normalizeHexColor, normalizeNorthAngleDeg } from "../../api/status";
import type { Floor, PlaceableItem, WallOpening } from "../../api/types";
import { getFurnitureItem } from "../../furniture/catalog";
import {
  distance2D,
  getRoomPolygon,
  polygonArea,
  polygonCentroid,
} from "../../geometry/pointInPolygon";
import type { Translator } from "../../i18n";
import { escapeHtml } from "./sitterEscape";
import type { SitterPlantEntry } from "./sitterTypes";

const SVG_WIDTH = 760;
const SVG_MARGIN_PX = 28;
const WORLD_PADDING_M = 0.55;
const PIN_RADIUS_PX = 12;

export interface ResolvedPinPosition {
  pin: number;
  anchorX: number;
  anchorY: number;
  drawX: number;
  drawY: number;
  offsetPx: number;
}

interface FloorTransform {
  minX: number;
  minY: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  toX: (wx: number) => number;
  toY: (wy: number) => number;
}

function fmt(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

function computeFloorBounds(
  floor: Floor,
  placeables: PlaceableItem[],
  entries: SitterPlantEntry[],
): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const expand = (x: number, y: number, pad = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x - pad < minX) minX = x - pad;
    if (y - pad < minY) minY = y - pad;
    if (x + pad > maxX) maxX = x + pad;
    if (y + pad > maxY) maxY = y + pad;
  };

  for (const v of Object.values(floor.vertices ?? {})) {
    expand(v.x, v.y);
  }
  for (const zone of Object.values(floor.zones ?? {})) {
    for (const pt of zone.points ?? []) {
      expand(pt.x, pt.y);
    }
  }
  for (const item of placeables) {
    const r = Math.hypot(item.width_m, item.depth_m) / 2;
    expand(item.x, item.y, r);
  }
  for (const entry of entries) {
    expand(entry.flower.x, entry.flower.y, Math.max(0.25, entry.flower.diameter_m / 2));
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 6, maxY: 4 };
  }

  return {
    minX: minX - WORLD_PADDING_M,
    minY: minY - WORLD_PADDING_M,
    maxX: maxX + WORLD_PADDING_M,
    maxY: maxY + WORLD_PADDING_M,
  };
}

function buildTransform(bounds: {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}): FloorTransform {
  const worldW = Math.max(1.5, bounds.maxX - bounds.minX);
  const worldH = Math.max(1.5, bounds.maxY - bounds.minY);
  const usableW = SVG_WIDTH - SVG_MARGIN_PX * 2 - 44; // room for north compass top-right
  const maxUsableH = 440;
  const scale = Math.min(usableW / worldW, maxUsableH / worldH, 92);
  const contentW = worldW * scale;
  const contentH = worldH * scale;
  const height = Math.max(240, Math.round(contentH + SVG_MARGIN_PX * 2 + 18));
  const offsetX = (SVG_WIDTH - contentW) / 2 - 14;
  const offsetY = (height - contentH - 12) / 2;

  return {
    minX: bounds.minX,
    minY: bounds.minY,
    scale,
    offsetX,
    offsetY,
    width: SVG_WIDTH,
    height,
    toX: (wx: number) => offsetX + (wx - bounds.minX) * scale,
    toY: (wy: number) => offsetY + (wy - bounds.minY) * scale,
  };
}

/**
 * Deterministically spread nearby numbered pins apart so overlapping plants on
 * windowsills or stands stay individually readable while preserving anchor dots.
 */
export function resolvePinPositions(
  items: ReadonlyArray<{ pin: number; anchorX: number; anchorY: number }>,
  pinRadiusPx = PIN_RADIUS_PX,
): ResolvedPinPosition[] {
  const minDist = pinRadiusPx * 2 + 2.5;
  const nodes = items.map((item) => ({
    pin: item.pin,
    anchorX: item.anchorX,
    anchorY: item.anchorY,
    drawX: item.anchorX,
    drawY: item.anchorY,
  }));

  if (nodes.length > 1) {
    for (let iter = 0; iter < 18; iter += 1) {
      let moved = false;
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i]!;
          const b = nodes[j]!;
          const dx = b.drawX - a.drawX;
          const dy = b.drawY - a.drawY;
          const dist = Math.hypot(dx, dy);
          if (dist < minDist) {
            moved = true;
            // Deterministic angular fallback when two plants share exact coordinates
            const angle =
              dist > 0.01 ? Math.atan2(dy, dx) : ((a.pin + b.pin) * 2.39996) % (Math.PI * 2);
            const push = (minDist - dist) / 2 + 0.25;
            const px = Math.cos(angle) * push;
            const py = Math.sin(angle) * push;
            a.drawX -= px;
            a.drawY -= py;
            b.drawX += px;
            b.drawY += py;
          }
        }
      }
      if (!moved) break;
    }
  }

  return nodes.map((n) => ({
    ...n,
    offsetPx: Math.hypot(n.drawX - n.anchorX, n.drawY - n.anchorY),
  }));
}

export function getPinColor(entry: SitterPlantEntry): string {
  const state = entry.status?.state;
  if (!entry.status?.is_snoozed && state === "overdue") return "#c62828";
  if (!entry.status?.is_snoozed && state === "due_soon") return "#b86e00";
  if (state === "unknown") return "#5f6b63";
  return "#2e7d4f";
}

function avoidPinLabelY(
  cx: number,
  cy: number,
  halfWidth: number,
  halfHeight: number,
  pins: readonly ResolvedPinPosition[],
): number {
  let y = cy;
  const clearanceY = PIN_RADIUS_PX + halfHeight + 4;
  for (const pin of pins) {
    if (Math.abs(pin.drawX - cx) < halfWidth + PIN_RADIUS_PX + 2) {
      if (Math.abs(pin.drawY - y) < clearanceY) {
        y = y >= pin.drawY ? pin.drawY + clearanceY : pin.drawY - clearanceY;
      }
    }
  }
  return y;
}

function renderRoomsSvg(floor: Floor, tr: FloorTransform): string {
  const parts: string[] = [];
  for (const room of Object.values(floor.rooms ?? {})) {
    const poly = getRoomPolygon(room, floor.vertices ?? {});
    if (poly.length < 3) continue;
    const pts = poly.map((p) => `${fmt(tr.toX(p.x))},${fmt(tr.toY(p.y))}`).join(" ");
    const customFill = normalizeHexColor(room.floor_color);
    const fill = customFill ?? "#eef3ef";
    const fillOpacity = customFill ? "0.26" : "0.95";
    parts.push(
      `<polygon points="${pts}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="#c2cec5" stroke-width="1" />`,
    );
  }
  return parts.join("");
}

function renderRoomLabelsSvg(
  floor: Floor,
  tr: FloorTransform,
  pins: readonly ResolvedPinPosition[],
): string {
  const parts: string[] = [];
  for (const room of Object.values(floor.rooms ?? {})) {
    const poly = getRoomPolygon(room, floor.vertices ?? {});
    if (poly.length < 3) continue;
    const center = polygonCentroid(poly);
    const cx = tr.toX(center.x);
    const rawCy = tr.toY(center.y);
    const area = polygonArea(poly);
    const halfW = Math.max(28, Math.min(72, room.name.length * 3.4));
    const cy = avoidPinLabelY(cx, rawCy, halfW, 11, pins);
    parts.push(
      `<text x="${fmt(cx)}" y="${fmt(cy - 3)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="#2c3a30" stroke="#fafcfa" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${escapeHtml(room.name)}</text>` +
        `<text x="${fmt(cx)}" y="${fmt(cy + 10)}" text-anchor="middle" font-size="9.5" fill="#647468" stroke="#fafcfa" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke">${area.toFixed(1)} m²</text>`,
    );
  }
  return parts.join("");
}

function renderZonesSvg(
  floor: Floor,
  tr: FloorTransform,
  pins: readonly ResolvedPinPosition[],
): string {
  const parts: string[] = [];
  for (const zone of Object.values(floor.zones ?? {})) {
    if (!zone.points || zone.points.length < 3) continue;
    const pts = zone.points.map((p) => `${fmt(tr.toX(p.x))},${fmt(tr.toY(p.y))}`).join(" ");
    const center = polygonCentroid(zone.points);
    const cx = tr.toX(center.x);
    const rawCy = tr.toY(center.y);
    const tint = normalizeHexColor(zone.floor_color) ?? "#2e7d4f";
    const halfW = Math.max(24, Math.min(64, zone.name.length * 3.1));
    const cy = avoidPinLabelY(cx, rawCy, halfW, 7, pins);
    parts.push(
      `<polygon points="${pts}" fill="${tint}" fill-opacity="0.11" stroke="${tint}" stroke-width="1.3" stroke-dasharray="5 3" />` +
        `<text x="${fmt(cx)}" y="${fmt(cy + 3)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="${tint}" stroke="#fafcfa" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke">${escapeHtml(zone.name)}</text>`,
    );
  }
  return parts.join("");
}

function renderFurnitureSvg(
  placeables: PlaceableItem[],
  tr: FloorTransform,
  t: Translator,
  pins: readonly ResolvedPinPosition[],
): string {
  const parts: string[] = [];
  for (const item of placeables) {
    const cx = tr.toX(item.x);
    const cy = tr.toY(item.y);
    const wPx = Math.max(6, item.width_m * tr.scale);
    const dPx = Math.max(6, item.depth_m * tr.scale);
    const deg = (item.rotation_rad * 180) / Math.PI;
    const catalog = getFurnitureItem(item.catalog_id);
    const fill = normalizeHexColor(item.color) ?? catalog?.defaultColor ?? "#d5dcd7";
    const label = item.label?.trim() || (catalog ? t(catalog.labelKey) : "");
    const occludedByPin = pins.some(
      (pin) => Math.abs(pin.drawX - cx) < wPx * 0.45 + 10 && Math.abs(pin.drawY - cy) < 16,
    );
    const showLabel = label.length > 0 && wPx >= 34 && dPx >= 18 && !occludedByPin;
    const clippedLabel = label.length > 14 ? `${label.slice(0, 13)}…` : label;
    parts.push(
      `<g transform="translate(${fmt(cx)} ${fmt(cy)}) rotate(${fmt(deg)})">` +
        `<rect x="${fmt(-wPx / 2)}" y="${fmt(-dPx / 2)}" width="${fmt(wPx)}" height="${fmt(dPx)}" rx="2.5" fill="${fill}" fill-opacity="0.34" stroke="#6f7d73" stroke-width="0.9" />` +
        (showLabel
          ? `<text x="0" y="3" text-anchor="middle" font-size="8" fill="#3a4a3f">${escapeHtml(clippedLabel)}</text>`
          : "") +
        `</g>`,
    );
  }
  return parts.join("");
}

function renderOpeningSvg(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  wallLenM: number,
  thicknessPx: number,
  scale: number,
  op: WallOpening,
): string {
  if (wallLenM <= 1e-4) return "";
  const tParam = op.offset_m / wallLenM;
  const cx = ax + (bx - ax) * tParam;
  const cy = ay + (by - ay) * tParam;
  const angleDeg = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const wPx = Math.max(8, op.width_m * scale);
  const halfW = wPx / 2;
  const halfT = Math.max(2, thicknessPx / 2);
  const swingSign = op.swing_side === "right" ? 1 : -1;
  const hingeEnd = op.hinge === "end";

  const drawLeaf = (hingeX: number, dirX: 1 | -1, leafLen: number, isGlass: boolean): string => {
    const startY = swingSign * halfT;
    const tipY = startY + swingSign * leafLen;
    const endX = hingeX + dirX * leafLen;
    const sweepFlag = dirX * swingSign > 0 ? 1 : 0;
    const stroke = isGlass ? "#3b82a6" : "#6f7d73";
    return (
      `<path d="M ${fmt(hingeX)} ${fmt(tipY)} A ${fmt(leafLen)} ${fmt(leafLen)} 0 0 ${sweepFlag} ${fmt(endX)} ${fmt(startY)}" fill="none" stroke="${stroke}" stroke-width="0.9" stroke-dasharray="2.5 2" />` +
      `<line x1="${fmt(hingeX)}" y1="${fmt(startY)}" x2="${fmt(hingeX)}" y2="${fmt(tipY)}" stroke="${stroke}" stroke-width="1.5" />`
    );
  };

  let symbol = "";
  if (op.kind === "window") {
    const gOff = Math.min(2, halfT * 0.45);
    symbol =
      `<line x1="${fmt(-halfW)}" y1="${fmt(-halfT)}" x2="${fmt(halfW)}" y2="${fmt(-halfT)}" stroke="#3b82a6" stroke-width="1" />` +
      `<line x1="${fmt(-halfW)}" y1="${fmt(halfT)}" x2="${fmt(halfW)}" y2="${fmt(halfT)}" stroke="#3b82a6" stroke-width="1" />` +
      `<line x1="${fmt(-halfW)}" y1="${fmt(-gOff)}" x2="${fmt(halfW)}" y2="${fmt(-gOff)}" stroke="#60a5c8" stroke-width="1.4" />` +
      `<line x1="${fmt(-halfW)}" y1="${fmt(gOff)}" x2="${fmt(halfW)}" y2="${fmt(gOff)}" stroke="#60a5c8" stroke-width="1.4" />`;
  } else if (op.kind === "door") {
    symbol = drawLeaf(hingeEnd ? halfW : -halfW, hingeEnd ? -1 : 1, wPx, false);
  } else if (op.kind === "terrace_single") {
    symbol =
      `<line x1="${fmt(-halfW)}" y1="0" x2="${fmt(halfW)}" y2="0" stroke="#60a5c8" stroke-width="1.3" />` +
      drawLeaf(hingeEnd ? halfW : -halfW, hingeEnd ? -1 : 1, wPx, true);
  } else {
    const leaf = wPx / 2;
    symbol =
      `<line x1="${fmt(-halfW)}" y1="0" x2="${fmt(halfW)}" y2="0" stroke="#60a5c8" stroke-width="1.3" />` +
      drawLeaf(-halfW, 1, leaf, true) +
      drawLeaf(halfW, -1, leaf, true);
  }

  return (
    `<g transform="translate(${fmt(cx)} ${fmt(cy)}) rotate(${fmt(angleDeg)})">` +
    `<rect x="${fmt(-halfW)}" y="${fmt(-halfT - 1)}" width="${fmt(wPx)}" height="${fmt(thicknessPx + 2)}" fill="#ffffff" />` +
    `<line x1="${fmt(-halfW)}" y1="${fmt(-halfT)}" x2="${fmt(-halfW)}" y2="${fmt(halfT)}" stroke="#2c3a30" stroke-width="1.2" />` +
    `<line x1="${fmt(halfW)}" y1="${fmt(-halfT)}" x2="${fmt(halfW)}" y2="${fmt(halfT)}" stroke="#2c3a30" stroke-width="1.2" />` +
    symbol +
    `</g>`
  );
}

function renderWallsAndOpeningsSvg(floor: Floor, tr: FloorTransform): string {
  const wallsSvg: string[] = [];
  const openingsSvg: string[] = [];
  const verts = floor.vertices ?? {};

  for (const wall of Object.values(floor.walls ?? {})) {
    const a = verts[wall.start_vertex_id];
    const b = verts[wall.end_vertex_id];
    if (!a || !b) continue;
    const ax = tr.toX(a.x);
    const ay = tr.toY(a.y);
    const bx = tr.toX(b.x);
    const by = tr.toY(b.y);
    const thicknessPx = Math.max(3.5, (wall.thickness_m ?? floor.wall_thickness_m) * tr.scale);
    wallsSvg.push(
      `<line x1="${fmt(ax)}" y1="${fmt(ay)}" x2="${fmt(bx)}" y2="${fmt(by)}" stroke="#26332a" stroke-width="${fmt(thicknessPx)}" stroke-linecap="round" />`,
    );
    const lenM = distance2D(a, b);
    for (const op of wall.openings ?? []) {
      openingsSvg.push(renderOpeningSvg(ax, ay, bx, by, lenM, thicknessPx, tr.scale, op));
    }
  }

  return wallsSvg.join("") + openingsSvg.join("");
}

function renderCompassSvg(northAngleDeg: number, northShort: string, width: number): string {
  const angle = normalizeNorthAngleDeg(northAngleDeg);
  const cx = width - 34;
  const cy = 34;
  return (
    `<g transform="translate(${fmt(cx)} ${fmt(cy)})">` +
    `<circle cx="0" cy="0" r="22" fill="#ffffff" stroke="#c2cec5" stroke-width="1.2" />` +
    `<g transform="rotate(${fmt(angle)})">` +
    `<polygon points="0,-16 -4.5,0 4.5,0" fill="#2e7d4f" />` +
    `<polygon points="0,16 -4.5,0 4.5,0" fill="#d5dcd7" />` +
    `<circle cx="0" cy="0" r="2" fill="#26332a" />` +
    `</g>` +
    `<text x="${fmt(Math.sin((angle * Math.PI) / 180) * 14)}" y="${fmt(-Math.cos((angle * Math.PI) / 180) * 14 + 3)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#1b241d" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">${escapeHtml(northShort)}</text>` +
    `</g>`
  );
}

function renderScaleBarSvg(tr: FloorTransform): string {
  const candidates = [0.5, 1, 2, 5];
  let meters = 1;
  for (const c of candidates) {
    const px = c * tr.scale;
    if (px >= 42 && px <= 130) {
      meters = c;
      break;
    }
  }
  const barPx = meters * tr.scale;
  const x = 16;
  const y = tr.height - 14;
  return (
    `<g>` +
    `<line x1="${fmt(x)}" y1="${fmt(y)}" x2="${fmt(x + barPx)}" y2="${fmt(y)}" stroke="#5c6b5f" stroke-width="2" />` +
    `<line x1="${fmt(x)}" y1="${fmt(y - 4)}" x2="${fmt(x)}" y2="${fmt(y + 4)}" stroke="#5c6b5f" stroke-width="1.5" />` +
    `<line x1="${fmt(x + barPx)}" y1="${fmt(y - 4)}" x2="${fmt(x + barPx)}" y2="${fmt(y + 4)}" stroke="#5c6b5f" stroke-width="1.5" />` +
    `<text x="${fmt(x + barPx / 2)}" y="${fmt(y - 6)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#5c6b5f">${meters} m</text>` +
    `</g>`
  );
}

function renderPinsSvg(
  entries: SitterPlantEntry[],
  positioned: readonly ResolvedPinPosition[],
): string {
  if (entries.length === 0) return "";
  const entryByPin = new Map(entries.map((e) => [e.pin, e]));

  const leaders: string[] = [];
  const pins: string[] = [];

  for (const pos of positioned) {
    const entry = entryByPin.get(pos.pin);
    if (!entry) continue;
    const fill = getPinColor(entry);
    const quarantined = Boolean(entry.status?.is_quarantined);
    if (pos.offsetPx > 3) {
      leaders.push(
        `<line x1="${fmt(pos.anchorX)}" y1="${fmt(pos.anchorY)}" x2="${fmt(pos.drawX)}" y2="${fmt(pos.drawY)}" stroke="${fill}" stroke-width="1" stroke-dasharray="2 2" opacity="0.85" />` +
          `<circle cx="${fmt(pos.anchorX)}" cy="${fmt(pos.anchorY)}" r="3" fill="${fill}" stroke="#ffffff" stroke-width="1" />`,
      );
    }
    const ring = quarantined
      ? `<circle cx="${fmt(pos.drawX)}" cy="${fmt(pos.drawY)}" r="${PIN_RADIUS_PX + 2.5}" fill="none" stroke="#6d28d9" stroke-width="2" stroke-dasharray="3 2" />`
      : "";
    pins.push(
      ring +
        `<circle cx="${fmt(pos.drawX)}" cy="${fmt(pos.drawY)}" r="${PIN_RADIUS_PX}" fill="${fill}" stroke="#ffffff" stroke-width="2" />` +
        `<text x="${fmt(pos.drawX)}" y="${fmt(pos.drawY + 3.8)}" text-anchor="middle" font-size="${pos.pin >= 100 ? "8.5" : "10"}" font-weight="700" fill="#ffffff">${pos.pin}</text>`,
    );
  }

  return leaders.join("") + pins.join("");
}

export interface RenderSitterFloorSvgInput {
  floor: Floor;
  placeables: PlaceableItem[];
  entries: SitterPlantEntry[];
  t: Translator;
}

/**
 * Render a standalone, print-ready light-theme 2D SVG map for a single floor with
 * walls, openings, room/zone polygons & labels, furniture footprints, north indicator,
 * scale bar, and numbered circular pins matching plant care cards.
 */
export function renderSitterFloorSvg({
  floor,
  placeables,
  entries,
  t,
}: RenderSitterFloorSvgInput): string {
  const bounds = computeFloorBounds(floor, placeables, entries);
  const tr = buildTransform(bounds);
  const positionedPins = resolvePinPositions(
    entries.map((entry) => ({
      pin: entry.pin,
      anchorX: tr.toX(entry.flower.x),
      anchorY: tr.toY(entry.flower.y),
    })),
    PIN_RADIUS_PX,
  );

  const ariaLabel = escapeHtml(t("sitter.mapAria", { floor: floor.name }));

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tr.width} ${tr.height}" class="sitter-floor-svg" role="img" aria-label="${ariaLabel}">` +
    `<rect x="0" y="0" width="${tr.width}" height="${tr.height}" rx="10" fill="#fafcfa" stroke="#d9e2db" stroke-width="1" />` +
    renderRoomsSvg(floor, tr) +
    renderZonesSvg(floor, tr, positionedPins) +
    renderFurnitureSvg(placeables, tr, t, positionedPins) +
    renderRoomLabelsSvg(floor, tr, positionedPins) +
    renderWallsAndOpeningsSvg(floor, tr) +
    renderCompassSvg(floor.north_angle_deg ?? 0, t("editor.northShort"), tr.width) +
    renderScaleBarSvg(tr) +
    renderPinsSvg(entries, positionedPins) +
    `</svg>`
  );
}
