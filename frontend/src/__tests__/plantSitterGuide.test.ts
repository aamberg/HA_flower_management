import { afterEach, describe, expect, it, vi } from "vitest";
import { computeFlowerStatus } from "../api/status";
import type { ComputedFlowerStatus, Floor, Flower, PlaceableItem } from "../api/types";
import { escapeHtml, sanitizeImageDataUrl } from "../components/sitter/sitterEscape";
import { renderSitterFloorSvg, resolvePinPositions } from "../components/sitter/sitterFloorSvg";
import { buildSitterGuideHtml } from "../components/sitter/sitterHtml";
import { resolvePhotoToDataUrl } from "../components/sitter/sitterPhotos";
import { triggerIframePrint } from "../components/sitter/sitterPrint";
import {
  buildSitterGuideModel,
  formatLocalDateKey,
  parseLocalDateKey,
  projectVacationTasks,
} from "../components/sitter/sitterSchedule";
import { createTranslator } from "../i18n";

function makeFloor(overrides: Partial<Floor> = {}): Floor {
  return {
    id: "fl1",
    name: "Ground Floor",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: 45,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 5, y: 0 },
      v3: { id: "v3", x: 5, y: 4 },
      v4: { id: "v4", x: 0, y: 4 },
    },
    walls: {
      w1: {
        id: "w1",
        start_vertex_id: "v1",
        end_vertex_id: "v2",
        openings: [{ id: "op1", kind: "window", offset_m: 2.5, width_m: 1.4 }],
      },
      w2: {
        id: "w2",
        start_vertex_id: "v2",
        end_vertex_id: "v3",
        openings: [{ id: "op2", kind: "terrace_double", offset_m: 2, width_m: 1.8 }],
      },
      w3: {
        id: "w3",
        start_vertex_id: "v3",
        end_vertex_id: "v4",
        openings: [{ id: "op3", kind: "door", offset_m: 1.2, width_m: 0.9 }],
      },
      w4: { id: "w4", start_vertex_id: "v4", end_vertex_id: "v1" },
    },
    rooms: {
      r1: {
        id: "r1",
        name: "Living Room",
        vertex_ids: ["v1", "v2", "v3", "v4"],
        wall_ids: ["w1", "w2", "w3", "w4"],
        floor_color: "#e6efe8",
      },
    },
    zones: {
      z1: {
        id: "z1",
        name: "Window Nook",
        points: [
          { x: 0.4, y: 0.2 },
          { x: 2.4, y: 0.2 },
          { x: 2.4, y: 1.0 },
          { x: 0.4, y: 1.0 },
        ],
        floor_color: "#2e7d4f",
      },
    },
    ...overrides,
  };
}

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "f1",
    data_version: 1,
    floor_id: "fl1",
    room_id: "r1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1.2,
    y: 0.6,
    z: 0,
    diameter_m: 0.45,
    watering_interval_days: 4,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makePlaceable(overrides: Partial<PlaceableItem> = {}): PlaceableItem {
  return {
    id: "p1",
    kind: "furniture",
    floor_id: "fl1",
    room_id: "r1",
    catalog_id: "sofa",
    x: 2.5,
    y: 2.5,
    rotation_rad: 0,
    width_m: 2.0,
    depth_m: 0.9,
    height_m: 0.85,
    can_place_flowers: false,
    can_wall_mount: false,
    metadata: {},
    ...overrides,
  };
}

describe("sitterEscape", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>alert("x'y") & z</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&#39;y&quot;) &amp; z&lt;/script&gt;",
    );
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(42)).toBe("42");
  });

  it("allows only safe data:image URLs", () => {
    expect(sanitizeImageDataUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );
    expect(sanitizeImageDataUrl("data:image/webp;base64,AAAA")).toBe("data:image/webp;base64,AAAA");
    expect(sanitizeImageDataUrl("data:image/svg+xml;charset=utf-8,%3Csvg%3E")).toBe(
      "data:image/svg+xml;charset=utf-8,%3Csvg%3E",
    );
    expect(sanitizeImageDataUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeImageDataUrl("https://evil.example/a.png")).toBeNull();
    expect(sanitizeImageDataUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeImageDataUrl('data:image/png;base64,AAA" onclick="alert(1)')).toBeNull();
  });

  it("returns null immediately for empty photo URLs", async () => {
    expect(await resolvePhotoToDataUrl("")).toBeNull();
    expect(await resolvePhotoToDataUrl("   ")).toBeNull();
  });
});

describe("sitterSchedule date parsing & task projection", () => {
  it("parses and formats local YYYY-MM-DD keys strictly", () => {
    const dt = parseLocalDateKey("2026-05-14");
    expect(dt).not.toBeNull();
    expect(formatLocalDateKey(dt!)).toBe("2026-05-14");
    expect(parseLocalDateKey("2026-02-30")).toBeNull();
    expect(parseLocalDateKey("not-a-date")).toBeNull();
  });

  it("projects watering, fertilize, and rotate tasks within a summer vacation window", () => {
    const now = new Date(2026, 5, 1, 10, 0, 0); // Jun 1, 2026
    const flower = makeFlower({
      watering_interval_days: 3,
      watering_history: [{ id: "w1", timestamp: new Date(2026, 4, 30, 10, 0, 0).toISOString() }], // next Jun 2
      fertilize_interval_days: 7,
      fertilize_winter_pause: true,
      rotate_interval_days: 5,
      care_history: [
        { id: "c1", type: "fertilize", timestamp: new Date(2026, 4, 28, 10, 0, 0).toISOString() }, // next Jun 4
        { id: "c2", type: "rotate", timestamp: new Date(2026, 4, 29, 10, 0, 0).toISOString() }, // next Jun 3
      ],
    });
    const status = computeFlowerStatus(flower, null, now, { latitude: 52.52 });

    const tasks = projectVacationTasks({
      flower,
      status,
      startDate: "2026-06-01",
      endDate: "2026-06-10",
      now,
      latitude: 52.52,
    });

    const summary = tasks.map((task) => `${task.dateKey}:${task.kind}`);
    expect(summary).toEqual([
      "2026-06-02:water",
      "2026-06-03:rotate",
      "2026-06-04:fertilize",
      "2026-06-05:water",
      "2026-06-08:water",
      "2026-06-08:rotate",
    ]);
  });

  it("respects winter dormancy pause for fertilizing and resumes across winter->spring boundary", () => {
    const now = new Date(2026, 1, 20, 12, 0, 0); // Feb 20, 2026 (Northern winter)
    const flower = makeFlower({
      watering_interval_days: 10,
      watering_history: [{ id: "w1", timestamp: new Date(2026, 1, 18, 12, 0, 0).toISOString() }],
      fertilize_interval_days: 7,
      fertilize_winter_pause: true,
      rotate_interval_days: 7,
      care_history: [
        { id: "c1", type: "fertilize", timestamp: new Date(2026, 1, 17, 12, 0, 0).toISOString() }, // Feb 24 (skip), Mar 3 (emit!)
        { id: "c2", type: "rotate", timestamp: new Date(2026, 1, 17, 12, 0, 0).toISOString() }, // Feb 24 (emit!), Mar 3 (emit!)
      ],
    });
    const status = computeFlowerStatus(flower, null, now, { latitude: 52.52 });
    expect(status.fertilize_status?.state).toBe("paused_winter");

    const tasks = projectVacationTasks({
      flower,
      status,
      startDate: "2026-02-20",
      endDate: "2026-03-05",
      now,
      latitude: 52.52,
    });

    const fertDates = tasks.filter((t) => t.kind === "fertilize").map((t) => t.dateKey);
    const rotateDates = tasks.filter((t) => t.kind === "rotate").map((t) => t.dateKey);
    expect(fertDates).toEqual(["2026-03-03"]);
    expect(rotateDates).toEqual(["2026-02-24", "2026-03-03"]);
  });

  it("skips fertilizing in southern hemisphere winter (July) when latitude < 0", () => {
    const now = new Date(2026, 6, 1, 12, 0, 0); // Jul 1, 2026
    const flower = makeFlower({
      watering_interval_days: 10,
      watering_history: [],
      fertilize_interval_days: 7,
      fertilize_winter_pause: true,
      care_history: [
        { id: "c1", type: "fertilize", timestamp: new Date(2026, 5, 28, 12, 0, 0).toISOString() },
      ],
    });
    const status = computeFlowerStatus(flower, null, now, { latitude: -33.86 });
    const tasks = projectVacationTasks({
      flower,
      status,
      startDate: "2026-07-01",
      endDate: "2026-07-20",
      now,
      latitude: -33.86,
    });
    expect(tasks.filter((t) => t.kind === "fertilize")).toEqual([]);
  });

  it("marks overdue summer fertilizing as overdue even with default fertilize_winter_pause", () => {
    const now = new Date(2026, 6, 15, 12, 0, 0); // Jul 15, 2026 (summer)
    const flower = makeFlower({
      watering_interval_days: 7,
      watering_history: [],
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      care_history: [
        { id: "c1", type: "fertilize", timestamp: new Date(2026, 5, 20, 12, 0, 0).toISOString() },
      ],
    });
    const status = computeFlowerStatus(flower, null, now, { latitude: 52.52 });
    expect(status.fertilize_status?.state).toBe("overdue");

    const tasks = projectVacationTasks({
      flower,
      status,
      startDate: "2026-07-15",
      endDate: "2026-08-05",
      now,
      latitude: 52.52,
    });
    const fertTasks = tasks.filter((t) => t.kind === "fertilize");
    expect(fertTasks[0]).toMatchObject({ dateKey: "2026-07-15", overdue: true });
    expect(fertTasks[1]).toMatchObject({ dateKey: "2026-07-29", overdue: false });
  });

  it("does not snap an autumn-fertilized winter-dormant plant as overdue on March 1", () => {
    const now = new Date(2026, 1, 20, 12, 0, 0); // Feb 20, 2026 (winter)
    const flower = makeFlower({
      watering_interval_days: 10,
      watering_history: [],
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      care_history: [
        { id: "c1", type: "fertilize", timestamp: new Date(2025, 9, 1, 12, 0, 0).toISOString() }, // Oct 1, 2025
      ],
    });
    const status = computeFlowerStatus(flower, null, now, { latitude: 52.52 });
    expect(status.fertilize_status?.state).toBe("paused_winter");

    const tasks = projectVacationTasks({
      flower,
      status,
      startDate: "2026-03-01",
      endDate: "2026-03-20",
      now,
      latitude: 52.52,
    });
    const fertTasks = tasks.filter((t) => t.kind === "fertilize");
    // Cadence from Oct 15 + 14*10d = Mar 4 (not falsely overdue on Mar 1)
    expect(fertTasks.every((t) => !t.overdue)).toBe(true);
    expect(fertTasks[0]?.dateKey).not.toBe("2026-03-01");
  });

  it("steps fractional adaptive watering intervals cumulatively without whole-day drift", () => {
    const now = new Date(2026, 5, 1, 12, 0, 0);
    const flower = makeFlower({
      watering_interval_days: 3.5,
      watering_history: [{ id: "w1", timestamp: new Date(2026, 4, 30, 12, 0, 0).toISOString() }],
    });
    const status = computeFlowerStatus(flower, null, now);
    const tasks = projectVacationTasks({
      flower,
      status,
      startDate: "2026-06-01",
      endDate: "2026-06-20",
      now,
    });
    // May 30 12:00 + 3.5d = Jun 3 00:00; +0 (Jun 3), +4 (Jun 7), +7 (Jun 10), +11 (Jun 14), +14 (Jun 17)
    expect(tasks.filter((t) => t.kind === "water").map((t) => t.dateKey)).toEqual([
      "2026-06-03",
      "2026-06-07",
      "2026-06-10",
      "2026-06-14",
      "2026-06-17",
    ]);
  });

  it("returns no projected tasks for an invalid or reversed date range", () => {
    const now = new Date(2026, 5, 1, 12, 0, 0);
    const flower = makeFlower({
      watering_interval_days: 2,
      watering_history: [{ id: "w1", timestamp: now.toISOString() }],
    });
    const status = computeFlowerStatus(flower, null, now);
    expect(
      projectVacationTasks({
        flower,
        status,
        startDate: "2026-06-10",
        endDate: "2026-06-05",
        now,
      }),
    ).toEqual([]);
  });

  it("groups mutually exclusively (Zone -> Room -> Unassigned) with unique sequential pins", () => {
    const floor1 = makeFloor({ id: "fl1", name: "Ground Floor", order: 0 });
    const floor2 = makeFloor({
      id: "fl2",
      name: "Upper Floor",
      order: 1,
      rooms: {
        r2: { id: "r2", name: "Study", vertex_ids: ["v1", "v2", "v3", "v4"], wall_ids: [] },
      },
      zones: {},
    });
    const flowers = [
      makeFlower({ id: "f_zone", name: "Calathea", floor_id: "fl1", room_id: "r1", zone_id: "z1" }),
      makeFlower({ id: "f_room", name: "Ficus", floor_id: "fl1", room_id: "r1", zone_id: null }),
      makeFlower({ id: "f_none", name: "Ivy", floor_id: "fl1", room_id: null, zone_id: null }),
      makeFlower({ id: "f_up", name: "Pothos", floor_id: "fl2", room_id: "r2", zone_id: null }),
    ];

    const model = buildSitterGuideModel({
      floors: [floor2, floor1], // intentionally unsorted input
      flowers,
      placeables: [],
      flowerStatuses: {},
      options: {
        floorId: null,
        startDate: null,
        endDate: null,
        notes: " Spare key under mat ",
        generatedAt: new Date(2026, 5, 1),
        language: "en",
      },
      allFloorsLabel: "All Floors",
      unassignedLabel: "Unassigned",
    });

    expect(model.totalPlants).toBe(4);
    expect(model.floors.map((s) => s.floor.id)).toEqual(["fl1", "fl2"]);
    expect(model.floors[0]!.groups.map((g) => g.kind)).toEqual(["zone", "room", "unassigned"]);
    expect(model.floors[0]!.groups[0]!.entries.map((e) => e.flower.id)).toEqual(["f_zone"]);
    expect(model.floors[0]!.groups[0]!.entries[0]!.locationLabel).toBe("Window Nook · Living Room");
    expect(model.floors[0]!.groups[1]!.entries.map((e) => e.flower.id)).toEqual(["f_room"]);
    expect(model.floors[0]!.groups[2]!.entries.map((e) => e.flower.id)).toEqual(["f_none"]);
    expect(model.allEntries.map((e) => e.pin)).toEqual([1, 2, 3, 4]);
    expect(model.notes).toBe("Spare key under mat");

    // Single-floor scope filters strictly
    const single = buildSitterGuideModel({
      floors: [floor1, floor2],
      flowers,
      placeables: [],
      flowerStatuses: {},
      options: {
        floorId: "fl2",
        startDate: null,
        endDate: null,
        notes: "",
        generatedAt: new Date(2026, 5, 1),
        language: "en",
      },
      allFloorsLabel: "All Floors",
      unassignedLabel: "Unassigned",
    });
    expect(single.scopeLabel).toBe("Upper Floor");
    expect(single.totalPlants).toBe(1);
    expect(single.allEntries[0]!.pin).toBe(1);
  });
});

describe("sitterFloorSvg & resolvePinPositions", () => {
  it("declusters identical/overlapping pins deterministically while leaving distant pins alone", () => {
    const overlap = resolvePinPositions([
      { pin: 1, anchorX: 100, anchorY: 100 },
      { pin: 2, anchorX: 100, anchorY: 100 },
      { pin: 3, anchorX: 300, anchorY: 200 },
    ]);
    const dist12 = Math.hypot(
      overlap[0]!.drawX - overlap[1]!.drawX,
      overlap[0]!.drawY - overlap[1]!.drawY,
    );
    expect(dist12).toBeGreaterThanOrEqual(24);
    expect(overlap[0]!.offsetPx).toBeGreaterThan(0);
    expect(overlap[2]!.offsetPx).toBe(0);
  });

  it("renders valid SVG with walls, openings, compass, furniture, pins, and escaped labels", () => {
    const t = createTranslator("en");
    const floor = makeFloor({
      rooms: {
        r1: {
          id: "r1",
          name: `Living <img src=x onerror=alert(1)>`,
          vertex_ids: ["v1", "v2", "v3", "v4"],
          wall_ids: ["w1", "w2", "w3", "w4"],
          floor_color: "invalid-color",
        },
      },
    });
    const flower = makeFlower({ id: "f1", name: "Monstera" });
    const status: ComputedFlowerStatus = {
      state: "overdue",
      reason: "schedule",
      last_watered_at: null,
      next_water_at: null,
      hours_until_water: -5,
      moisture_value: null,
      is_snoozed: false,
      snoozed_until: null,
      is_quarantined: true,
      quarantine_note: "Isolate",
    };
    const model = buildSitterGuideModel({
      floors: [floor],
      flowers: [flower],
      placeables: [makePlaceable({ label: `<script>x</script>` })],
      flowerStatuses: { f1: status },
      options: {
        floorId: null,
        startDate: null,
        endDate: null,
        notes: "",
        generatedAt: new Date(2026, 5, 1),
        language: "en",
      },
      allFloorsLabel: "All Floors",
      unassignedLabel: "Unassigned",
    });

    const svg = renderSitterFloorSvg({
      floor,
      placeables: model.floors[0]!.placeables,
      entries: model.floors[0]!.entries,
      t,
    });

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain("rotate(45)"); // north compass
    expect(svg).toContain(">1</text>"); // pin #1
    expect(svg).toContain("#6d28d9"); // quarantine dashed ring
    expect(svg).toContain("#c62828"); // overdue pin fill
    expect(svg).not.toContain("<img src=x");
    expect(svg).not.toContain("<script>x</script>");
    expect(svg).toContain("&lt;img src=x");
    expect(svg).toContain("&lt;script&gt;x");
  });
});

describe("buildSitterGuideHtml", () => {
  it("generates escaped light-theme printable HTML with embedded data URL thumbnail and checklist page", () => {
    const t = createTranslator("en");
    const floor = makeFloor();
    const safeThumb = "data:image/png;base64,iVBORw0KGgo=";
    const flowers = [
      makeFlower({
        id: "f1",
        name: `Ficus <script>alert(1)</script>`,
        species: "Ficus elastica",
        zone_id: "z1",
        moisture_entity_id: "sensor.ficus_moisture",
        moisture_low_threshold: 35,
        watering_interval_days: 5,
        watering_history: [{ id: "w1", timestamp: "2026-06-01T10:00:00Z" }],
        rotate_interval_days: 7,
        pest_quarantine: { active: true, note: `<b>Mites</b>` },
        care_info: {
          summary: "Keep soil slightly moist & bright indirect light",
          language: "en",
          updated_at: "2026-06-01T00:00:00Z",
          source: "manual",
        },
        care_history: [
          { id: "rot1", type: "rotate", timestamp: "2026-05-20T00:00:00Z" },
          {
            id: "r1",
            type: "repot",
            timestamp: "2026-05-01T00:00:00Z",
            note: "Repotted into terracotta",
          },
          {
            id: "r_old",
            type: "repot",
            timestamp: "2025-11-01T00:00:00Z",
            note: "Stale older repot note",
          },
        ],
      }),
      makeFlower({
        id: "f2",
        name: "Snake Plant",
        room_id: "r1",
        zone_id: null,
        watering_interval_days: 14,
      }),
    ];
    const now = new Date(2026, 5, 2, 12, 0, 0);
    const statuses: Record<string, ComputedFlowerStatus> = {
      f1: computeFlowerStatus(flowers[0]!, 42, now),
      f2: computeFlowerStatus(flowers[1]!, null, now),
    };

    const model = buildSitterGuideModel({
      floors: [floor],
      flowers,
      placeables: [makePlaceable()],
      flowerStatuses: statuses,
      options: {
        floorId: null,
        startDate: "2026-06-03",
        endDate: "2026-06-10",
        notes: `Call <a href="javascript:1">Alice</a>`,
        generatedAt: now,
        language: "en",
      },
      allFloorsLabel: "All Floors",
      unassignedLabel: "Unassigned",
    });

    const html = buildSitterGuideHtml({
      model,
      photoDataUrls: {
        f1: safeThumb,
        f2: "javascript:alert(2)", // must be dropped!
      },
      t,
      language: "en",
    });

    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("color-scheme: light");
    expect(html).toContain("@page");
    expect(html).toContain("break-inside: avoid");
    expect(html).toContain("checklist-page");
    expect(html).toContain(`src="${safeThumb}"`);
    expect(html).not.toContain("javascript:alert(2)");
    expect(html).toContain("plant-thumb-placeholder"); // f2 fell back safely
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<b>Mites</b>");
    expect(html).toContain("&lt;b&gt;Mites&lt;/b&gt;");
    expect(html).not.toContain('<a href="javascript:1">');
    expect(html).toContain("Moisture &lt; 35% (42%)");
    expect(html).toContain("Repotted into terracotta");
    expect(html).not.toContain("Stale older repot note");
    expect(html).toContain(
      'Rotate:</span> Every 7 days · <span class="status-overdue">Overdue</span>',
    );
    expect(html).not.toContain(
      'Rotate:</span> Every 7 days · <span class="status-overdue">Needs Water</span>',
    );
    expect(html).toContain("check-square");
    expect(html).not.toContain("backdrop-filter");
  });
});

describe("triggerIframePrint", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function createFakePrintEnv(options: { hasFocus?: boolean; printImpl?: () => void } = {}) {
    const events: string[] = [];
    const createEmitter = () => {
      const listeners = new Map<string, Set<(ev?: unknown) => void>>();
      return {
        addEventListener: (type: string, cb: (ev?: unknown) => void) => {
          let set = listeners.get(type);
          if (!set) {
            set = new Set();
            listeners.set(type, set);
          }
          set.add(cb);
        },
        removeEventListener: (type: string, cb: (ev?: unknown) => void) => {
          listeners.get(type)?.delete(cb);
        },
        emit: (type: string, ev?: unknown) => {
          for (const cb of [...(listeners.get(type) ?? [])]) {
            cb(ev);
          }
        },
      };
    };

    const parentEmitter = createEmitter();
    const frameEmitter = createEmitter();
    const iframeEmitter = createEmitter();

    let removed = false;
    let srcdocValue = "";
    let focusRestored = 0;
    const attrs = new Map<string, string>();
    const fakeFrameWin = {
      addEventListener: frameEmitter.addEventListener,
      removeEventListener: frameEmitter.removeEventListener,
      focus: () => events.push("frame.focus"),
      print: () => {
        events.push("frame.print");
        options.printImpl?.();
      },
    };

    const fakeIframe = {
      style: {} as CSSStyleDeclaration,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      addEventListener: iframeEmitter.addEventListener,
      removeEventListener: iframeEmitter.removeEventListener,
      remove: () => {
        removed = true;
        events.push("iframe.remove");
      },
      contentWindow: fakeFrameWin,
      get srcdoc() {
        return srcdocValue;
      },
      set srcdoc(val: string) {
        events.push("iframe.srcdoc");
        srcdocValue = val;
      },
    };

    const fakeDoc = {
      createElement: () => fakeIframe,
      hasFocus: () => options.hasFocus ?? true,
      body: {
        appendChild: () => {
          events.push("body.appendChild");
        },
      },
    };

    const fakeWin = {
      addEventListener: parentEmitter.addEventListener,
      removeEventListener: parentEmitter.removeEventListener,
    };

    const restoreFocusTo = {
      focus: () => {
        focusRestored += 1;
      },
    } as unknown as HTMLElement;

    return {
      events,
      attrs,
      parentEmitter,
      frameEmitter,
      iframeEmitter,
      fakeDoc: fakeDoc as unknown as Document,
      fakeWin: fakeWin as unknown as Window,
      restoreFocusTo,
      isRemoved: () => removed,
      getFocusRestored: () => focusRestored,
    };
  }

  it("finishes immediately and restores focus when print() returns with no afterprint", () => {
    vi.useFakeTimers();
    const env = createFakePrintEnv({ hasFocus: true });
    let finishedCount = 0;

    triggerIframePrint({
      html: "<!doctype html><html><body>hi</body></html>",
      doc: env.fakeDoc,
      win: env.fakeWin,
      restoreFocusTo: env.restoreFocusTo,
      onFinished: () => {
        finishedCount += 1;
      },
      postReturnCleanupMs: 1500,
    });

    expect(env.attrs.get("sandbox")).toBe("allow-same-origin allow-modals");
    expect(env.events).toEqual(["iframe.srcdoc", "body.appendChild"]);

    env.iframeEmitter.emit("load");
    expect(finishedCount).toBe(1);
    expect(env.getFocusRestored()).toBe(1);
    expect(env.isRemoved()).toBe(false);

    vi.advanceTimersByTime(1500);
    expect(env.isRemoved()).toBe(true);
  });

  it("recovers on parent window focus for async print dialogs and forwards Escape from iframe", () => {
    vi.useFakeTimers();
    const env = createFakePrintEnv({ hasFocus: false });
    let finishedCount = 0;
    let escapedCount = 0;

    triggerIframePrint({
      html: "<!doctype html><html><body>hi</body></html>",
      doc: env.fakeDoc,
      win: env.fakeWin,
      restoreFocusTo: env.restoreFocusTo,
      onFinished: () => {
        finishedCount += 1;
      },
      onEscape: () => {
        escapedCount += 1;
      },
      focusCleanupDelayMs: 300,
    });

    env.iframeEmitter.emit("load");
    expect(finishedCount).toBe(0);

    env.frameEmitter.emit("keydown", {
      key: "Escape",
      stopPropagation: vi.fn(),
      preventDefault: vi.fn(),
    });
    expect(escapedCount).toBe(1);
    expect(finishedCount).toBe(1);
    expect(env.isRemoved()).toBe(true);

    // Second run: parent window focus closes out async print
    const env2 = createFakePrintEnv({ hasFocus: false });
    let finished2 = 0;
    triggerIframePrint({
      html: "<!doctype html><html><body>hi</body></html>",
      doc: env2.fakeDoc,
      win: env2.fakeWin,
      restoreFocusTo: env2.restoreFocusTo,
      onFinished: () => {
        finished2 += 1;
      },
      focusCleanupDelayMs: 300,
    });
    env2.iframeEmitter.emit("load");
    env2.parentEmitter.emit("focus");
    expect(finished2).toBe(1);
    expect(env2.getFocusRestored()).toBe(1);
    vi.advanceTimersByTime(300);
    expect(env2.isRemoved()).toBe(true);
  });

  it("cleans up on load timeout instead of staying stuck preparing forever", () => {
    vi.useFakeTimers();
    const env = createFakePrintEnv();
    let finishedCount = 0;

    triggerIframePrint({
      html: "<!doctype html><html><body>hi</body></html>",
      doc: env.fakeDoc,
      win: env.fakeWin,
      onFinished: () => {
        finishedCount += 1;
      },
      loadTimeoutMs: 5000,
    });

    vi.advanceTimersByTime(5000);
    expect(finishedCount).toBe(1);
    expect(env.isRemoved()).toBe(true);
  });
});
