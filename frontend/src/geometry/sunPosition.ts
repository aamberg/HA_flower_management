/**
 * Zero-dependency solar position & 3D light direction math.
 *
 * Implements NOAA / Spencer solar equations accurate to ~0.1–0.5°, with no
 * DOM or Three.js dependencies.
 *
 * Coordinate convention (matching HA Flower Management):
 * - True compass azimuth: 0° = North, 90° = East, 180° = South, 270° = West.
 * - Floor `north_angle_deg`: clockwise degrees from top of 2D canvas (-Y / 3D -Z).
 * - Output 3D direction vector `(x, y, z)` points FROM the scene TOWARD the sun.
 */

export interface SolarPosition {
  /** Clockwise degrees from true North in [0, 360). */
  azimuthDeg: number;
  /** Angle above the horizon in [-90, 90] degrees. */
  elevationDeg: number;
  /** True when the sun is strictly above the geometric horizon. */
  isDaylight: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

function normalizeDeg360(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return mod === 0 ? 0 : mod;
}

function toJulianDay(date: Date): number {
  return date.getTime() / 86_400_000 + 2_440_587.5;
}

/**
 * Compute solar azimuth and elevation for a UTC instant and geographic location.
 */
export function computeSolarPosition(
  date: Date,
  latitudeDeg: number,
  longitudeDeg: number,
): SolarPosition {
  const jd = toJulianDay(date);
  const jc = (jd - 2_451_545.0) / 36_525.0;

  const geomMeanLongSunDeg = normalizeDeg360(
    280.46646 + jc * (36_000.76983 + jc * 0.0003032),
  );
  const geomMeanAnomSunDeg =
    357.52911 + jc * (35_999.05029 - 0.0001537 * jc);
  const eccentEarthOrbit =
    0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);

  const mRad = geomMeanAnomSunDeg * DEG_TO_RAD;
  const sunEqOfCtr =
    Math.sin(mRad) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) +
    Math.sin(2 * mRad) * (0.019993 - 0.000101 * jc) +
    Math.sin(3 * mRad) * 0.000289;

  const sunTrueLongDeg = geomMeanLongSunDeg + sunEqOfCtr;
  const omegaRad = (125.04 - 1934.136 * jc) * DEG_TO_RAD;
  const sunAppLongDeg = sunTrueLongDeg - 0.00569 - 0.00478 * Math.sin(omegaRad);

  const meanObliqEclipticDeg =
    23 +
    (26 + (21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813))) / 60) / 60;
  const obliqCorrDeg = meanObliqEclipticDeg + 0.00256 * Math.cos(omegaRad);

  const obliqCorrRad = obliqCorrDeg * DEG_TO_RAD;
  const sunAppLongRad = sunAppLongDeg * DEG_TO_RAD;
  const sinDecl = Math.sin(obliqCorrRad) * Math.sin(sunAppLongRad);
  const declRad = Math.asin(Math.max(-1, Math.min(1, sinDecl)));

  const varY = Math.tan(obliqCorrRad / 2) ** 2;
  const l0Rad = geomMeanLongSunDeg * DEG_TO_RAD;
  const eqOfTimeMinutes =
    4 *
    RAD_TO_DEG *
    (varY * Math.sin(2 * l0Rad) -
      2 * eccentEarthOrbit * Math.sin(mRad) +
      4 * eccentEarthOrbit * varY * Math.sin(mRad) * Math.cos(2 * l0Rad) -
      0.5 * varY * varY * Math.sin(4 * l0Rad) -
      1.25 * eccentEarthOrbit * eccentEarthOrbit * Math.sin(2 * mRad));

  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60_000;
  const trueSolarTimeMinutes =
    ((utcMinutes + eqOfTimeMinutes + 4 * longitudeDeg) % 1440 + 1440) % 1440;

  const hourAngleDeg =
    trueSolarTimeMinutes / 4 < 0
      ? trueSolarTimeMinutes / 4 + 180
      : trueSolarTimeMinutes / 4 - 180;
  const hourAngleRad = hourAngleDeg * DEG_TO_RAD;
  const latRad = Math.max(-89.99, Math.min(89.99, latitudeDeg)) * DEG_TO_RAD;

  const cosZenith = Math.max(
    -1,
    Math.min(
      1,
      Math.sin(latRad) * Math.sin(declRad) +
        Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad),
    ),
  );
  const zenithRad = Math.acos(cosZenith);
  const elevationDeg = 90 - zenithRad * RAD_TO_DEG;

  const sinZenith = Math.sin(zenithRad);
  let azimuthDeg = 180;
  if (sinZenith > 1e-6) {
    const cosAzRaw =
      (Math.sin(latRad) * cosZenith - Math.sin(declRad)) /
      (Math.cos(latRad) * sinZenith);
    const cosAz = Math.max(-1, Math.min(1, cosAzRaw));
    const azBase = Math.acos(cosAz) * RAD_TO_DEG;
    azimuthDeg =
      hourAngleDeg > 0
        ? normalizeDeg360(azBase + 180)
        : normalizeDeg360(540 - azBase);
  }

  return {
    azimuthDeg,
    elevationDeg,
    isDaylight: elevationDeg > 0,
  };
}

/**
 * Convert solar azimuth/elevation + floor North angle to a unit 3D vector
 * pointing FROM the floorplan center TOWARD the sun.
 *
 * When `northAngleDeg = 0`, North is `-Z` and East is `+X`.
 */
export function solarPositionToLightDirection(
  position: Pick<SolarPosition, "azimuthDeg" | "elevationDeg">,
  northAngleDeg: number,
): Vec3 {
  const elevRad = position.elevationDeg * DEG_TO_RAD;
  const cosElev = Math.cos(elevRad);
  const worldBearingRad =
    normalizeDeg360(position.azimuthDeg + northAngleDeg) * DEG_TO_RAD;
  return {
    x: cosElev * Math.sin(worldBearingRad),
    y: Math.sin(elevRad),
    z: -cosElev * Math.cos(worldBearingRad),
  };
}

export function formatTimeMinutes(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function getZoneParts(
  date: Date,
  timeZone?: string,
): { year: number; month: number; day: number; hour: number; minute: number } {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || undefined,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) =>
      Number.parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);
    const hourRaw = get("hour");
    return {
      year: get("year"),
      month: get("month"),
      day: get("day"),
      hour: hourRaw === 24 ? 0 : hourRaw,
      minute: get("minute"),
    };
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
    };
  }
}

/** Return current date (`YYYY-MM-DD`) and minutes-since-midnight in the given timezone. */
export function getCurrentDateAndMinutes(timeZone?: string): {
  dateIso: string;
  minutes: number;
} {
  const p = getZoneParts(new Date(), timeZone);
  const dateIso = `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  return { dateIso, minutes: p.hour * 60 + p.minute };
}

/**
 * Convert a wall-clock date (`YYYY-MM-DD`) and minutes-since-midnight in `timeZone`
 * into the exact UTC `Date` (DST-aware via Intl).
 */
export function buildDateAtLocalMinutes(
  dateIso: string,
  minutes: number,
  timeZone?: string,
): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return new Date();
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const clamped = Math.max(0, Math.min(1439, Math.round(minutes)));
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;

  // Initial UTC guess treating wall clock as UTC, then adjust by zone offset.
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const guessParts = getZoneParts(new Date(guessUtcMs), timeZone);
  const representedUtcMs = Date.UTC(
    guessParts.year,
    guessParts.month - 1,
    guessParts.day,
    guessParts.hour,
    guessParts.minute,
    0,
    0,
  );
  const offsetMs = representedUtcMs - guessUtcMs;
  const corrected = new Date(guessUtcMs - offsetMs);

  // One refinement pass handles DST boundary transitions cleanly.
  const refinedParts = getZoneParts(corrected, timeZone);
  const refinedUtcMs = Date.UTC(
    refinedParts.year,
    refinedParts.month - 1,
    refinedParts.day,
    refinedParts.hour,
    refinedParts.minute,
    0,
    0,
  );
  const residualMs = refinedUtcMs - guessUtcMs;
  return new Date(corrected.getTime() - residualMs);
}
