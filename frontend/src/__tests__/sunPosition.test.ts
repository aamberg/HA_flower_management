import { describe, expect, it } from "vitest";
import {
  buildDateAtLocalMinutes,
  computeSolarPosition,
  formatTimeMinutes,
  solarPositionToLightDirection,
} from "../geometry/sunPosition";

describe("sunPosition", () => {
  it("computes high southern solar noon near summer solstice in Berlin", () => {
    // 2026-06-21 11:10 UTC ≈ solar noon in Berlin (13.405° E)
    const date = new Date(Date.UTC(2026, 5, 21, 11, 10, 0));
    const pos = computeSolarPosition(date, 52.52, 13.405);
    expect(pos.isDaylight).toBe(true);
    // Max elevation ≈ 90 - 52.52 + 23.44 ≈ 60.9°
    expect(pos.elevationDeg).toBeGreaterThan(59);
    expect(pos.elevationDeg).toBeLessThan(63);
    // Roughly due South (180°)
    expect(pos.azimuthDeg).toBeGreaterThan(172);
    expect(pos.azimuthDeg).toBeLessThan(188);
  });

  it("computes low southern solar noon near winter solstice in Berlin", () => {
    const date = new Date(Date.UTC(2026, 11, 21, 11, 5, 0));
    const pos = computeSolarPosition(date, 52.52, 13.405);
    expect(pos.isDaylight).toBe(true);
    // Max elevation ≈ 90 - 52.52 - 23.44 ≈ 14.0°
    expect(pos.elevationDeg).toBeGreaterThan(12.5);
    expect(pos.elevationDeg).toBeLessThan(15.5);
  });

  it("reports night (negative elevation) at midnight", () => {
    const date = new Date(Date.UTC(2026, 2, 20, 23, 0, 0));
    const pos = computeSolarPosition(date, 52.52, 13.405);
    expect(pos.isDaylight).toBe(false);
    expect(pos.elevationDeg).toBeLessThan(0);
  });

  it("handles southern hemisphere (sun roughly due North at solar noon)", () => {
    // Sydney (33.87° S, 151.21° E) at ~01:55 UTC ≈ solar noon
    const date = new Date(Date.UTC(2026, 5, 21, 1, 55, 0));
    const pos = computeSolarPosition(date, -33.87, 151.21);
    expect(pos.isDaylight).toBe(true);
    expect(pos.elevationDeg).toBeGreaterThan(30);
    expect(pos.elevationDeg).toBeLessThan(35);
    // Azimuth near 0° / 360° (North)
    const distFromNorth = Math.min(pos.azimuthDeg, 360 - pos.azimuthDeg);
    expect(distFromNorth).toBeLessThan(10);
  });

  it("computes east/west azimuth on equinox morning and afternoon", () => {
    const morning = computeSolarPosition(
      new Date(Date.UTC(2026, 2, 20, 7, 0, 0)),
      52.52,
      13.405,
    );
    const afternoon = computeSolarPosition(
      new Date(Date.UTC(2026, 2, 20, 15, 0, 0)),
      52.52,
      13.405,
    );
    expect(morning.azimuthDeg).toBeGreaterThan(75);
    expect(morning.azimuthDeg).toBeLessThan(130);
    expect(afternoon.azimuthDeg).toBeGreaterThan(220);
    expect(afternoon.azimuthDeg).toBeLessThan(275);
  });

  it("maps azimuth and floor north_angle_deg into unit 3D light direction", () => {
    // Sun due North at horizon, north_angle_deg = 0 -> -Z
    const north0 = solarPositionToLightDirection(
      { azimuthDeg: 0, elevationDeg: 0 },
      0,
    );
    expect(north0.x).toBeCloseTo(0, 5);
    expect(north0.y).toBeCloseTo(0, 5);
    expect(north0.z).toBeCloseTo(-1, 5);

    // Sun due South at 45° elevation, north_angle_deg = 0 -> +Z, +Y
    const south0 = solarPositionToLightDirection(
      { azimuthDeg: 180, elevationDeg: 45 },
      0,
    );
    expect(south0.x).toBeCloseTo(0, 5);
    expect(south0.y).toBeCloseTo(Math.SQRT1_2, 5);
    expect(south0.z).toBeCloseTo(Math.SQRT1_2, 5);

    // When floor North points right (+X, north_angle_deg = 90), true North sun is at +X
    const north90 = solarPositionToLightDirection(
      { azimuthDeg: 0, elevationDeg: 0 },
      90,
    );
    expect(north90.x).toBeCloseTo(1, 5);
    expect(north90.z).toBeCloseTo(0, 5);
  });

  it("formats minutes and constructs DST-aware local dates", () => {
    expect(formatTimeMinutes(0)).toBe("00:00");
    expect(formatTimeMinutes(545)).toBe("09:05");
    expect(formatTimeMinutes(1439)).toBe("23:59");

    // Summer time in Berlin is UTC+2 -> 12:00 local == 10:00 UTC
    const summer = buildDateAtLocalMinutes("2026-06-21", 12 * 60, "Europe/Berlin");
    expect(summer.getUTCHours()).toBe(10);
    expect(summer.getUTCMinutes()).toBe(0);

    // Winter time in Berlin is UTC+1 -> 12:00 local == 11:00 UTC
    const winter = buildDateAtLocalMinutes("2026-12-21", 12 * 60, "Europe/Berlin");
    expect(winter.getUTCHours()).toBe(11);
    expect(winter.getUTCMinutes()).toBe(0);
  });
});
