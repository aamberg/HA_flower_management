import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ComputedFlowerStatus, Flower } from "../api/types";
import type { CareGroup } from "../components/care/careGrouping";
import { CareMassAiGroupList } from "../components/care/CareMassAiGroupList";
import {
  collectOrderedSelectedIds,
  getGroupSelectionSummary,
  pruneMassAiSelection,
  resolveMassAiSelectionAfterClose,
  toggleGroupMassAiSelection,
  toggleMassAiSelection,
} from "../components/care/massAiSelection";
import { MassAiSelectionBar } from "../components/care/MassAiSelectionBar";
import { createTranslator } from "../i18n";

const tEn = createTranslator("en");
const tDe = createTranslator("de");

function makeFlower(id: string, name: string, hasPhoto: boolean): Flower {
  return {
    id,
    data_version: 1,
    floor_id: "f1",
    room_id: "r1",
    zone_id: null,
    name,
    species: "Monstera deliciosa",
    x: 0,
    y: 0,
    z: 0,
    diameter_m: 0.3,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: hasPhoto
      ? [
          {
            id: `ph_${id}`,
            timestamp: "2026-01-01T00:00:00Z",
            filename: "a.webp",
            thumb_filename: "a_thumb.webp",
          },
        ]
      : [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

const OK_STATUS: ComputedFlowerStatus = {
  state: "ok",
  reason: "schedule",
  last_watered_at: null,
  next_water_at: null,
  hours_until_water: 48,
  moisture_value: null,
  is_snoozed: false,
  snoozed_until: null,
};

describe("massAiSelection helpers", () => {
  it("toggles individual IDs cleanly without mutating previous set", () => {
    const initial = new Set<string>(["a"]);
    const added = toggleMassAiSelection(initial, "b");
    expect(Array.from(initial)).toEqual(["a"]);
    expect(Array.from(added).sort()).toEqual(["a", "b"]);

    const removed = toggleMassAiSelection(added, "a");
    expect(Array.from(removed)).toEqual(["b"]);
  });

  it("computes none / partial / all group summaries and toggles Select-All appropriately", () => {
    const groupIds = ["p1", "p2", "p3"];

    expect(getGroupSelectionSummary(groupIds, new Set())).toEqual({
      selectedCount: 0,
      totalCount: 3,
      state: "none",
    });

    const partial = new Set(["p2"]);
    expect(getGroupSelectionSummary(groupIds, partial)).toEqual({
      selectedCount: 1,
      totalCount: 3,
      state: "partial",
    });

    // Partial -> selects all remaining items in the group
    const selectedAll = toggleGroupMassAiSelection(partial, groupIds);
    expect(Array.from(selectedAll).sort()).toEqual(["p1", "p2", "p3"]);
    expect(getGroupSelectionSummary(groupIds, selectedAll)).toEqual({
      selectedCount: 3,
      totalCount: 3,
      state: "all",
    });

    // All -> deselects only items in this group (leaves other groups untouched)
    const withOther = new Set(["p1", "p2", "p3", "other"]);
    const deselected = toggleGroupMassAiSelection(withOther, groupIds);
    expect(Array.from(deselected)).toEqual(["other"]);
  });

  it("prunes out-of-scope or deleted IDs and returns same reference when unchanged", () => {
    const selected = new Set(["p1", "p2"]);
    const unchanged = pruneMassAiSelection(selected, new Set(["p1", "p2", "p3"]));
    expect(unchanged).toBe(selected);

    const pruned = pruneMassAiSelection(selected, new Set(["p2", "p3"]));
    expect(Array.from(pruned)).toEqual(["p2"]);
  });

  it("keeps selection when anySaved is false and clears when anySaved is true", () => {
    const selected = new Set(["p1", "p2"]);
    expect(resolveMassAiSelectionAfterClose(selected, false)).toBe(selected);

    const cleared = resolveMassAiSelectionAfterClose(selected, true);
    expect(cleared.size).toBe(0);
  });

  it("preserves visual group order when collecting selected flower IDs", () => {
    const groups = [
      { items: [{ flower: { id: "z1" } }, { flower: { id: "z2" } }] },
      { items: [{ flower: { id: "r1" } }] },
    ];
    const selected = new Set(["r1", "z2"]);
    expect(collectOrderedSelectedIds(groups, selected)).toEqual(["z2", "r1"]);
  });
});

describe("CareMassAiGroupList and MassAiSelectionBar", () => {
  const sampleGroup: CareGroup = {
    key: "room:f1:r1",
    kind: "room",
    title: "Living Room",
    subtitle: null,
    floorName: null,
    overdueCount: 0,
    dueSoonCount: 0,
    hasCareTaskOverdue: false,
    hasCareTaskDueSoon: false,
    items: [
      {
        flower: makeFlower("p1", "Monstera", true),
        status: OK_STATUS,
        state: "ok",
        isSnoozed: false,
        isQuarantined: false,
        fertilizeDue: false,
        rotateDue: false,
        floor: null,
        roomName: "Living Room",
        zoneName: null,
      },
      {
        flower: makeFlower("p2", "Snake Plant", false),
        status: OK_STATUS,
        state: "ok",
        isSnoozed: false,
        isQuarantined: false,
        fertilizeDue: false,
        rotateDue: false,
        floor: null,
        roomName: "Living Room",
        zoneName: null,
      },
    ],
  };

  it("renders mixed indeterminate group state, photo indicators, and zero care buttons", () => {
    const html = renderToStaticMarkup(
      createElement(CareMassAiGroupList, {
        t: tEn,
        groups: [sampleGroup],
        selectedIds: new Set(["p2"]),
        thumbUrls: {},
        hasFloatingBar: true,
        formatStatusBadge: () => "Healthy",
        onToggleFlower: () => {},
        onToggleGroup: () => {},
      }),
    );

    expect(html).toContain("1 of 2 selected");
    expect(html).toContain('aria-checked="mixed"');
    expect(html).toContain("Photo attached");
    expect(html).toContain("No photo");
    expect(html).toContain("has-mass-ai-bar");
    expect(html).not.toContain("Water All Due");
    expect(html).not.toContain("Still Moist");
    expect(html).not.toContain("fm-careview-water-btn");
  });

  it("renders concise 'N selected' subtitle when all group items are selected", () => {
    const html = renderToStaticMarkup(
      createElement(CareMassAiGroupList, {
        t: tEn,
        groups: [sampleGroup],
        selectedIds: new Set(["p1", "p2"]),
        thumbUrls: {},
        hasFloatingBar: true,
        formatStatusBadge: () => "Healthy",
        onToggleFlower: () => {},
        onToggleGroup: () => {},
      }),
    );
    expect(html).toContain("2 selected");
    expect(html).toContain('aria-checked="true"');
  });

  it("hides MassAiSelectionBar at 0 selected and renders EN/DE labels when 1+ selected", () => {
    const hidden = renderToStaticMarkup(
      createElement(MassAiSelectionBar, {
        t: tEn,
        selectedCount: 0,
        onClear: () => {},
        onAskAi: () => {},
      }),
    );
    expect(hidden).toBe("");

    const oneEn = renderToStaticMarkup(
      createElement(MassAiSelectionBar, {
        t: tEn,
        selectedCount: 1,
        onClear: () => {},
        onAskAi: () => {},
      }),
    );
    expect(oneEn).toContain("1 plant selected");
    expect(oneEn).toContain("Clear selection");
    expect(oneEn).toContain("Ask AI for selected (1)");

    const manyDe = renderToStaticMarkup(
      createElement(MassAiSelectionBar, {
        t: tDe,
        selectedCount: 4,
        onClear: () => {},
        onAskAi: () => {},
      }),
    );
    expect(manyDe).toContain("4 Pflanzen ausgewählt");
    expect(manyDe).toContain("Auswahl aufheben");
    expect(manyDe).toContain("KI für Auswahl fragen (4)");
  });
});
