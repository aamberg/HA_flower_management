import { describe, expect, it } from "vitest";
import type {
  ComputedFlowerStatus,
  Floor,
  RoomClimateReadings,
} from "../api/types";
import {
  computeSunlightBarPercents,
  formatClimateReading,
  formatDrawerStatusPill,
  resolveFlowerClimate,
  resolveFlowerLocationSubtitle,
} from "../components/plant/flowerDetailsHelpers";
import { createTranslator } from "../i18n";

const floorFixture: Pick<Floor, "rooms" | "zones"> = {
  rooms: {
    r1: {
      id: "r1",
      name: "Living Room",
      vertex_ids: [],
      wall_ids: [],
    },
  },
  zones: {
    z1: {
      id: "z1",
      name: "Window Nook",
      points: [],
    },
    z2: {
      id: "z2",
      name: "Balcony",
      points: [],
    },
  },
};

describe("flowerDetailsHelpers", () => {
  describe("resolveFlowerLocationSubtitle", () => {
    it("formats Zone · Room when both zone and room exist", () => {
      expect(
        resolveFlowerLocationSubtitle(
          { zone_id: "z1", room_id: "r1" },
          floorFixture,
          "Outside Rooms",
        ),
      ).toBe("Window Nook · Living Room");
    });

    it("returns Zone alone for standalone outdoor zones", () => {
      expect(
        resolveFlowerLocationSubtitle(
          { zone_id: "z2", room_id: null },
          floorFixture,
          "Outside Rooms",
        ),
      ).toBe("Balcony");
    });

    it("returns Room alone when no zone is assigned", () => {
      expect(
        resolveFlowerLocationSubtitle(
          { zone_id: null, room_id: "r1" },
          floorFixture,
          "Outside Rooms",
        ),
      ).toBe("Living Room");
    });

    it("falls back to unassigned label when neither matches", () => {
      expect(
        resolveFlowerLocationSubtitle(
          { zone_id: null, room_id: null },
          floorFixture,
          "Outside Rooms",
        ),
      ).toBe("Outside Rooms");
    });
  });

  describe("resolveFlowerClimate", () => {
    const roomClimate: Record<string, RoomClimateReadings> = {
      r1: {
        temperature: {
          entity_id: "sensor.lr_temp",
          value: 21.5,
          unit: "°C",
          available: true,
        },
        humidity: {
          entity_id: "sensor.lr_hum",
          value: 52,
          unit: "%",
          available: true,
        },
      },
    };
    const zoneClimate: Record<string, RoomClimateReadings> = {
      z1: {
        temperature: {
          entity_id: "sensor.nook_temp",
          value: 23.2,
          unit: "°C",
          available: true,
        },
        humidity: null,
      },
    };

    it("prefers zone reading and falls back to room per metric", () => {
      const resolved = resolveFlowerClimate(
        { zone_id: "z1", room_id: "r1" },
        roomClimate,
        zoneClimate,
      );
      expect(resolved?.temperature?.value).toBe(23.2);
      expect(resolved?.humidity?.value).toBe(52);
    });

    it("returns null when no available readings exist", () => {
      expect(
        resolveFlowerClimate({ zone_id: null, room_id: "missing" }, roomClimate),
      ).toBeNull();
    });

    it("formats climate readings cleanly", () => {
      expect(
        formatClimateReading({
          entity_id: "sensor.t",
          value: 22.4,
          unit: "°C",
          available: true,
        }),
      ).toBe("22.4 °C");
      expect(
        formatClimateReading({
          entity_id: "sensor.h",
          value: 54,
          unit: "%",
          available: true,
        }),
      ).toBe("54%");
    });
  });

  describe("formatDrawerStatusPill", () => {
    const tEn = createTranslator("en");
    const tDe = createTranslator("de");

    it("formats Healthy with days remaining in EN and DE", () => {
      const status: ComputedFlowerStatus = {
        state: "ok",
        reason: "schedule",
        last_watered_at: null,
        next_water_at: null,
        hours_until_water: 96,
        moisture_value: null,
        is_snoozed: false,
        snoozed_until: null,
      };
      expect(formatDrawerStatusPill(tEn, status)).toBe("Healthy · 4d left");
      expect(formatDrawerStatusPill(tDe, status)).toBe("Versorgt · noch 4 T.");
    });

    it("formats Due Soon with hours remaining", () => {
      const status: ComputedFlowerStatus = {
        state: "due_soon",
        reason: "schedule",
        last_watered_at: null,
        next_water_at: null,
        hours_until_water: 8,
        moisture_value: null,
        is_snoozed: false,
        snoozed_until: null,
      };
      expect(formatDrawerStatusPill(tEn, status)).toBe("Due Soon · 8h left");
    });

    it("formats Overdue and low moisture states", () => {
      expect(
        formatDrawerStatusPill(tEn, {
          state: "overdue",
          reason: "low_moisture",
          last_watered_at: null,
          next_water_at: null,
          hours_until_water: null,
          moisture_value: 18,
          is_snoozed: false,
          snoozed_until: null,
        }),
      ).toBe("Low soil moisture");

      expect(
        formatDrawerStatusPill(tEn, {
          state: "overdue",
          reason: "schedule",
          last_watered_at: null,
          next_water_at: null,
          hours_until_water: -50,
          moisture_value: null,
          is_snoozed: false,
          snoozed_until: null,
        }),
      ).toBe("Overdue 2d");
    });

    it("formats active snooze indicator in EN and DE", () => {
      const snoozedStatus: ComputedFlowerStatus = {
        state: "ok",
        reason: "snoozed",
        last_watered_at: null,
        next_water_at: "2026-12-27T12:00:00.000Z",
        hours_until_water: 48,
        moisture_value: null,
        is_snoozed: true,
        snoozed_until: "2026-12-27T12:00:00.000Z",
      };
      expect(formatDrawerStatusPill(tEn, snoozedStatus, "en")).toMatch(
        /^Snoozed until /,
      );
      expect(formatDrawerStatusPill(tDe, snoozedStatus, "de")).toMatch(
        /^Pausiert bis /,
      );
      expect(
        formatDrawerStatusPill(
          tEn,
          { ...snoozedStatus, snoozed_until: null },
          "en",
        ),
      ).toBe("Snoozed");
    });
  });

  describe("computeSunlightBarPercents", () => {
    it("scales direct and indirect sunlight proportionally and caps total at 100%", () => {
      expect(computeSunlightBarPercents(120, 120, 480)).toEqual({
        directPct: 25,
        indirectPct: 25,
      });
      expect(computeSunlightBarPercents(360, 240, 480)).toEqual({
        directPct: 75,
        indirectPct: 25,
      });
    });
  });
});
