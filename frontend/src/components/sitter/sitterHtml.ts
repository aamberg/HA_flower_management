import { parseIsoDate } from "../../api/status";
import type { Language } from "../../api/types";
import type { Translator } from "../../i18n";
import { escapeHtml, sanitizeImageDataUrl } from "./sitterEscape";
import { getPinColor, renderSitterFloorSvg } from "./sitterFloorSvg";
import { formatMediumPrintDate, formatShortPrintDate, formatSitterTaskLabel } from "./sitterPhotos";
import { parseLocalDateKey } from "./sitterSchedule";
import type { SitterFloorSection, SitterGuideModel, SitterPlantEntry } from "./sitterTypes";

const SPROUT_PLACEHOLDER_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#2e7d4f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="M12 21v-8" />` +
  `<path d="M12 13C12 8.5 8 5.5 4 6c0 4 3 7.5 8 7z" />` +
  `<path d="M12 11c0-4 3.5-7 8-6.5 0 3.8-3 7-8 6.5z" />` +
  `</svg>`;

const PRINT_STYLES = `
:root { color-scheme: light; }
@page { size: auto; margin: 12mm; }
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #1b241d;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font-size: 12px;
  line-height: 1.42;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.guide-root {
  max-width: 900px;
  margin: 0 auto;
  padding: 20px 24px 32px;
}
.guide-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 2px solid #2e7d4f;
  margin-bottom: 14px;
}
.guide-title-block h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: #1b241d;
  letter-spacing: -0.01em;
}
.guide-subtitle {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: #4f5f53;
}
.guide-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  text-align: right;
  font-size: 11.5px;
  color: #4f5f53;
  flex-shrink: 0;
}
.guide-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: #e8f3ec;
  color: #1f5c39;
  border: 1px solid #b9dac5;
  font-size: 11px;
  font-weight: 600;
}
.sitter-notes-box {
  margin: 0 0 14px;
  padding: 10px 13px;
  border-radius: 8px;
  background: #f4f8f5;
  border: 1px solid #cfe0d4;
  border-left: 4px solid #2e7d4f;
  break-inside: avoid;
}
.sitter-notes-title {
  margin: 0 0 3px;
  font-size: 12px;
  font-weight: 700;
  color: #1f5c39;
}
.sitter-notes-body {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 12px;
  color: #1b241d;
}
.legend-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 6px 10px;
  margin-bottom: 14px;
  border-radius: 8px;
  background: #f6f8f6;
  border: 1px solid #dde5df;
  font-size: 11px;
  color: #3f4e43;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 999px;
  display: inline-block;
}
.legend-ring {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  border: 2px dashed #6d28d9;
  display: inline-block;
}
.floor-section {
  margin-bottom: 24px;
}
.floor-section.page-break {
  break-before: page;
  page-break-before: always;
}
.floor-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin: 0 0 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid #d5e0d8;
}
.floor-heading h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: #1b241d;
}
.floor-count {
  font-size: 11.5px;
  color: #55665a;
}
.map-frame {
  margin: 0 0 14px;
  border-radius: 10px;
  overflow: hidden;
  break-inside: avoid;
}
.sitter-floor-svg {
  display: block;
  width: 100%;
  height: auto;
  max-height: 410px;
}
.group-block {
  margin-bottom: 14px;
}
.group-heading {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0 0 7px;
  font-size: 13.5px;
  font-weight: 700;
  color: #214a32;
}
.group-subtitle {
  font-size: 11.5px;
  font-weight: 500;
  color: #5e6f63;
}
.group-badge {
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px dashed #2e7d4f;
  color: #2e7d4f;
  background: #f1f8f3;
}
.cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.plant-card {
  display: flex;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid #d5dfd7;
  background: #ffffff;
  break-inside: avoid;
  page-break-inside: avoid;
}
.plant-card.quarantined {
  border-color: #a78bfa;
  background: #fbf9ff;
}
.plant-thumb-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
  width: 58px;
}
.pin-badge {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}
.pin-badge.quarantined {
  box-shadow: 0 0 0 2px #ffffff, 0 0 0 3.5px #6d28d9;
}
.plant-thumb {
  width: 56px;
  height: 56px;
  border-radius: 8px;
  object-fit: cover;
  border: 1px solid #dce4de;
  background: #f1f5f2;
  display: block;
}
.plant-thumb-placeholder {
  width: 56px;
  height: 56px;
  border-radius: 8px;
  border: 1px solid #dce4de;
  background: #eef4f0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.plant-body {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.plant-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
}
.plant-name {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: #1b241d;
  line-height: 1.25;
}
.plant-species {
  font-size: 11px;
  font-style: italic;
  color: #55665a;
}
.plant-location {
  font-size: 11px;
  color: #4f5f53;
}
.quarantine-chip {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 999px;
  background: #ede9fe;
  color: #5b21b6;
  border: 1px solid #c4b5fd;
  font-size: 10px;
  font-weight: 700;
  flex-shrink: 0;
}
.quarantine-note {
  padding: 3px 6px;
  border-radius: 5px;
  background: #f5f3ff;
  border-left: 3px solid #6d28d9;
  font-size: 10.5px;
  color: #4c1d95;
}
.detail-list {
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2.5px;
  font-size: 11px;
  color: #2c3a30;
}
.detail-label {
  font-weight: 600;
  color: #3f5244;
}
.status-overdue { color: #b91c1c; font-weight: 600; }
.status-due { color: #9a5b00; font-weight: 600; }
.status-muted { color: #647468; }
.task-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}
.task-chip {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  border: 1px solid #cfe0d4;
  background: #f2f8f4;
  color: #1f5c39;
}
.task-chip.water-overdue {
  background: #fef2f2;
  border-color: #fecaca;
  color: #991b1b;
}
.task-chip.fertilize {
  background: #fefce8;
  border-color: #fde68a;
  color: #854d0e;
}
.task-chip.rotate {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1e40af;
}
.care-note {
  margin-top: 2px;
  padding-top: 3px;
  border-top: 1px dashed #dde6df;
  font-size: 10.5px;
  color: #3d4e42;
}
.checklist-page {
  break-before: page;
  page-break-before: always;
}
.checklist-page h2 {
  margin: 0 0 4px;
  font-size: 17px;
  font-weight: 700;
  color: #1b241d;
}
.checklist-subtitle {
  margin: 0 0 10px;
  font-size: 11.5px;
  color: #55665a;
}
.checklist-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
}
.checklist-table th {
  text-align: left;
  padding: 6px 8px;
  background: #eef4f0;
  border-top: 1px solid #c5d4c9;
  border-bottom: 1.5px solid #2e7d4f;
  color: #1f3c2a;
  font-weight: 700;
}
.checklist-table td {
  padding: 5px 8px;
  border-bottom: 1px solid #dde6df;
  vertical-align: top;
}
.checklist-floor-row td {
  background: #f5f9f6;
  font-weight: 700;
  color: #1f5c39;
  padding: 5px 8px;
  border-top: 1px solid #c5d4c9;
}
.checklist-pin {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  color: #ffffff;
  font-size: 10px;
  font-weight: 700;
}
.check-list-cell {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
}
.check-box-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.check-square {
  display: inline-block;
  width: 11px;
  height: 11px;
  border: 1.3px solid #2c3a30;
  border-radius: 2px;
  background: #ffffff;
  flex-shrink: 0;
}
.empty-state {
  padding: 18px;
  border-radius: 10px;
  background: #f6f8f6;
  border: 1px dashed #c8d4cb;
  color: #55665a;
  text-align: center;
}
@media print {
  .guide-root {
    max-width: none;
    padding: 0;
  }
  .cards-grid {
    gap: 8px;
  }
}
`;

function formatWateringLine(entry: SitterPlantEntry, t: Translator, language: Language): string {
  const { flower, status } = entry;
  const effectiveInterval = status?.effective_interval_days ?? flower.watering_interval_days;
  const intervalText =
    effectiveInterval && effectiveInterval > 0
      ? t("sitter.everyDays", {
          days: Number.isInteger(effectiveInterval)
            ? effectiveInterval
            : Math.round(effectiveInterval * 10) / 10,
        })
      : t("sitter.noSchedule");

  if (status?.is_snoozed && status.snoozed_until) {
    const dt = parseIsoDate(status.snoozed_until);
    const label = dt ? formatShortPrintDate(dt, language) : status.snoozed_until;
    return `${escapeHtml(intervalText)} · <span class="status-muted">${escapeHtml(t("sitter.snoozedUntil", { date: label }))}</span>`;
  }

  if (status?.state === "overdue") {
    const reason = status.reason === "low_moisture" ? t("status.lowMoisture") : t("status.overdue");
    return `${escapeHtml(intervalText)} · <span class="status-overdue">${escapeHtml(reason)}</span>`;
  }

  if (status?.next_water_at) {
    const dt = parseIsoDate(status.next_water_at);
    if (dt) {
      const dueClass = status.state === "due_soon" ? "status-due" : "status-muted";
      return `${escapeHtml(intervalText)} · <span class="${dueClass}">${escapeHtml(t("sitter.nextDue", { date: formatShortPrintDate(dt, language) }))}</span>`;
    }
  }

  return escapeHtml(intervalText);
}

function formatCareTaskLine(
  intervalDays: number | null | undefined,
  taskState: string | undefined,
  nextAtIso: string | null | undefined,
  pausedInWinterLabel: string,
  t: Translator,
  language: Language,
): string | null {
  if (!intervalDays || intervalDays <= 0) return null;
  const base = t("sitter.everyDays", { days: intervalDays });
  if (taskState === "paused_winter") {
    return `${escapeHtml(base)} · <span class="status-muted">${escapeHtml(pausedInWinterLabel)}</span>`;
  }
  if (taskState === "overdue") {
    return `${escapeHtml(base)} · <span class="status-overdue">${escapeHtml(t("sitter.taskOverdue"))}</span>`;
  }
  if (nextAtIso) {
    const dt = parseIsoDate(nextAtIso);
    if (dt) {
      const cls = taskState === "due_soon" ? "status-due" : "status-muted";
      return `${escapeHtml(base)} · <span class="${cls}">${escapeHtml(t("sitter.nextDue", { date: formatShortPrintDate(dt, language) }))}</span>`;
    }
  }
  return escapeHtml(base);
}

function renderTaskChips(entry: SitterPlantEntry, t: Translator, language: Language): string {
  if (entry.tasks.length === 0) return "";
  return (
    `<div class="task-chips">` +
    entry.tasks
      .map((task) => {
        const cls =
          task.kind === "water"
            ? task.overdue
              ? "task-chip water-overdue"
              : "task-chip"
            : `task-chip ${task.kind}`;
        const label = `${formatShortPrintDate(task.date, language)} · ${formatSitterTaskLabel(t, task.kind)}`;
        return `<span class="${cls}">${escapeHtml(label)}</span>`;
      })
      .join("") +
    `</div>`
  );
}

function renderPlantCard(
  entry: SitterPlantEntry,
  photoDataUrls: Record<string, string>,
  hasDateRange: boolean,
  t: Translator,
  language: Language,
): string {
  const { flower, status } = entry;
  const pinColor = getPinColor(entry);
  const quarantined = Boolean(status?.is_quarantined);
  const safePhoto = sanitizeImageDataUrl(photoDataUrls[flower.id]);
  const thumbHtml = safePhoto
    ? `<img src="${escapeHtml(safePhoto)}" alt="${escapeHtml(flower.name)}" class="plant-thumb" />`
    : `<div class="plant-thumb-placeholder" aria-hidden="true">${SPROUT_PLACEHOLDER_SVG}</div>`;

  const details: string[] = [
    `<li><span class="detail-label">${escapeHtml(t("sitter.labelWater"))}:</span> ${formatWateringLine(entry, t, language)}</li>`,
  ];

  const fertilizeText = formatCareTaskLine(
    flower.fertilize_interval_days,
    status?.fertilize_status?.state,
    status?.fertilize_status?.next_at,
    t("sitter.winterPaused"),
    t,
    language,
  );
  if (fertilizeText) {
    details.push(
      `<li><span class="detail-label">${escapeHtml(t("sitter.labelFertilize"))}:</span> ${fertilizeText}</li>`,
    );
  }

  const rotateText = formatCareTaskLine(
    flower.rotate_interval_days,
    status?.rotate_status?.state,
    status?.rotate_status?.next_at,
    "",
    t,
    language,
  );
  if (rotateText) {
    details.push(
      `<li><span class="detail-label">${escapeHtml(t("sitter.labelRotate"))}:</span> ${rotateText}</li>`,
    );
  }

  if (flower.moisture_entity_id) {
    const threshold =
      typeof flower.moisture_low_threshold === "number"
        ? t("sitter.sensorThreshold", { threshold: flower.moisture_low_threshold })
        : t("sitter.sensorLinked");
    const current =
      typeof status?.moisture_value === "number" ? ` (${Math.round(status.moisture_value)}%)` : "";
    details.push(
      `<li><span class="detail-label">${escapeHtml(t("sitter.labelSensor"))}:</span> ${escapeHtml(threshold + current)}</li>`,
    );
  }

  const careNotes: string[] = [];
  if (flower.care_info?.summary?.trim()) {
    careNotes.push(flower.care_info.summary.trim());
  }
  if (flower.care_info?.watering_notes?.trim()) {
    careNotes.push(flower.care_info.watering_notes.trim());
  }
  const latestRepot = (flower.care_history ?? [])
    .filter((ev) => ev.type === "repot" && ev.note?.trim())
    .at(-1);
  if (latestRepot?.note) {
    careNotes.push(`${t("sitter.labelRepotNote")}: ${latestRepot.note.trim()}`);
  }

  return (
    `<article class="plant-card${quarantined ? " quarantined" : ""}">` +
    `<div class="plant-thumb-col">` +
    `<span class="pin-badge${quarantined ? " quarantined" : ""}" style="background:${pinColor}">${entry.pin}</span>` +
    thumbHtml +
    `</div>` +
    `<div class="plant-body">` +
    `<div class="plant-header">` +
    `<div>` +
    `<h4 class="plant-name">${escapeHtml(flower.name)}</h4>` +
    (flower.species ? `<div class="plant-species">${escapeHtml(flower.species)}</div>` : "") +
    `<div class="plant-location">${escapeHtml(entry.locationLabel)}</div>` +
    `</div>` +
    (quarantined
      ? `<span class="quarantine-chip">${escapeHtml(t("sitter.quarantineBadge"))}</span>`
      : "") +
    `</div>` +
    (quarantined && status?.quarantine_note
      ? `<div class="quarantine-note">${escapeHtml(status.quarantine_note)}</div>`
      : "") +
    `<ul class="detail-list">${details.join("")}</ul>` +
    (hasDateRange ? renderTaskChips(entry, t, language) : "") +
    (careNotes.length > 0
      ? `<div class="care-note">${escapeHtml(careNotes.join(" · "))}</div>`
      : "") +
    `</div>` +
    `</article>`
  );
}

function renderFloorSection(
  section: SitterFloorSection,
  index: number,
  model: SitterGuideModel,
  photoDataUrls: Record<string, string>,
  t: Translator,
  language: Language,
): string {
  const mapSvg = renderSitterFloorSvg({
    floor: section.floor,
    placeables: section.placeables,
    entries: section.entries,
    t,
  });

  const groupsHtml =
    section.groups.length === 0
      ? `<div class="empty-state">${escapeHtml(t("sitter.noPlantsOnFloor"))}</div>`
      : section.groups
          .map((group) => {
            const cardsHtml = group.entries
              .map((entry) =>
                renderPlantCard(entry, photoDataUrls, model.hasDateRange, t, language),
              )
              .join("");
            return (
              `<div class="group-block">` +
              `<h3 class="group-heading">` +
              `<span>${escapeHtml(group.title)}</span>` +
              (group.kind === "zone"
                ? `<span class="group-badge">${escapeHtml(t("sitter.zoneBadge"))}</span>`
                : "") +
              (group.subtitle
                ? `<span class="group-subtitle">· ${escapeHtml(group.subtitle)}</span>`
                : "") +
              `</h3>` +
              `<div class="cards-grid">${cardsHtml}</div>` +
              `</div>`
            );
          })
          .join("");

  return (
    `<section class="floor-section${index > 0 ? " page-break" : ""}">` +
    `<div class="floor-heading">` +
    `<h2>${escapeHtml(section.floor.name)}</h2>` +
    `<span class="floor-count">${escapeHtml(t("sitter.plantCount", { count: section.entries.length }))}</span>` +
    `</div>` +
    `<div class="map-frame">${mapSvg}</div>` +
    groupsHtml +
    `</section>`
  );
}

function renderChecklistCells(
  entry: SitterPlantEntry,
  hasDateRange: boolean,
  t: Translator,
  language: Language,
): string {
  if (hasDateRange) {
    if (entry.tasks.length === 0) {
      return `<span class="status-muted">${escapeHtml(t("sitter.noTasksInWindow"))}</span>`;
    }
    return (
      `<div class="check-list-cell">` +
      entry.tasks
        .map(
          (task) =>
            `<span class="check-box-item"><span class="check-square"></span>` +
            `<span>${escapeHtml(`${formatShortPrintDate(task.date, language)} · ${formatSitterTaskLabel(t, task.kind)}`)}</span></span>`,
        )
        .join("") +
      `</div>`
    );
  }

  const fallbackChecks: string[] = [t("sitter.taskWater")];
  if (entry.flower.fertilize_interval_days && entry.flower.fertilize_interval_days > 0) {
    fallbackChecks.push(t("sitter.taskFertilize"));
  }
  if (entry.flower.rotate_interval_days && entry.flower.rotate_interval_days > 0) {
    fallbackChecks.push(t("sitter.taskRotate"));
  }
  return (
    `<div class="check-list-cell">` +
    fallbackChecks
      .map(
        (label) =>
          `<span class="check-box-item"><span class="check-square"></span><span>${escapeHtml(label)}</span></span>`,
      )
      .join("") +
    `</div>`
  );
}

function renderChecklistPage(model: SitterGuideModel, t: Translator, language: Language): string {
  const rows: string[] = [];

  for (const section of model.floors) {
    if (section.entries.length === 0) continue;
    if (model.floors.length > 1) {
      rows.push(
        `<tr class="checklist-floor-row"><td colspan="4">${escapeHtml(section.floor.name)}</td></tr>`,
      );
    }
    for (const entry of section.entries) {
      const pinColor = getPinColor(entry);
      rows.push(
        `<tr>` +
          `<td><span class="checklist-pin" style="background:${pinColor}">${entry.pin}</span></td>` +
          `<td><strong>${escapeHtml(entry.flower.name)}</strong>${entry.status?.is_quarantined ? ` <span class="quarantine-chip">${escapeHtml(t("sitter.quarantineBadge"))}</span>` : ""}</td>` +
          `<td>${escapeHtml(entry.locationLabel)}</td>` +
          `<td>${renderChecklistCells(entry, model.hasDateRange, t, language)}</td>` +
          `</tr>`,
      );
    }
  }

  const tableHtml =
    rows.length === 0
      ? `<div class="empty-state">${escapeHtml(t("sitter.noPlantsTotal"))}</div>`
      : `<table class="checklist-table">` +
        `<thead><tr>` +
        `<th style="width:42px">#</th>` +
        `<th style="width:24%">${escapeHtml(t("sitter.colPlant"))}</th>` +
        `<th style="width:24%">${escapeHtml(t("sitter.colLocation"))}</th>` +
        `<th>${escapeHtml(model.hasDateRange ? t("sitter.colTasksWindow") : t("sitter.colTasksGeneral"))}</th>` +
        `</tr></thead>` +
        `<tbody>${rows.join("")}</tbody>` +
        `</table>`;

  const rangeSubtitle =
    model.hasDateRange && model.startDate && model.endDate
      ? formatRangeLabel(model.startDate, model.endDate, language, t)
      : t("sitter.checklistSubtitleGeneral");

  return (
    `<section class="checklist-page">` +
    `<h2>${escapeHtml(t("sitter.checklistTitle"))}</h2>` +
    `<p class="checklist-subtitle">${escapeHtml(rangeSubtitle)}</p>` +
    tableHtml +
    `</section>`
  );
}

function formatRangeLabel(
  startKey: string,
  endKey: string,
  language: Language,
  t: Translator,
): string {
  const start = parseLocalDateKey(startKey);
  const end = parseLocalDateKey(endKey);
  if (!start || !end) return "";
  return t("sitter.dateRangeLabel", {
    start: formatMediumPrintDate(start, language),
    end: formatMediumPrintDate(end, language),
  });
}

export interface BuildSitterGuideHtmlInput {
  model: SitterGuideModel;
  photoDataUrls?: Record<string, string>;
  t: Translator;
  language: Language;
}

/**
 * Build a complete, self-contained, strictly XSS-escaped light-theme HTML document
 * suitable for both sandboxed preview iframes and isolated print iframes.
 */
export function buildSitterGuideHtml({
  model,
  photoDataUrls = {},
  t,
  language,
}: BuildSitterGuideHtmlInput): string {
  const title = t("sitter.title");
  const rangePill =
    model.hasDateRange && model.startDate && model.endDate
      ? `<span class="guide-pill">${escapeHtml(formatRangeLabel(model.startDate, model.endDate, language, t))}</span>`
      : "";

  const notesHtml = model.notes
    ? `<div class="sitter-notes-box">` +
      `<div class="sitter-notes-title">${escapeHtml(t("sitter.notesHeading"))}</div>` +
      `<p class="sitter-notes-body">${escapeHtml(model.notes)}</p>` +
      `</div>`
    : "";

  const legendHtml =
    `<div class="legend-bar">` +
    `<span class="legend-item"><span class="legend-dot" style="background:#2e7d4f"></span>${escapeHtml(t("sitter.legendOk"))}</span>` +
    `<span class="legend-item"><span class="legend-dot" style="background:#b86e00"></span>${escapeHtml(t("sitter.legendDueSoon"))}</span>` +
    `<span class="legend-item"><span class="legend-dot" style="background:#c62828"></span>${escapeHtml(t("sitter.legendOverdue"))}</span>` +
    `<span class="legend-item"><span class="legend-ring"></span>${escapeHtml(t("sitter.legendQuarantine"))}</span>` +
    `</div>`;

  const floorsHtml =
    model.floors.length === 0
      ? `<div class="empty-state">${escapeHtml(t("sitter.noPlantsTotal"))}</div>`
      : model.floors
          .map((section, idx) =>
            renderFloorSection(section, idx, model, photoDataUrls, t, language),
          )
          .join("");

  const checklistHtml = renderChecklistPage(model, t, language);

  return (
    `<!doctype html>` +
    `<html lang="${escapeHtml(language)}">` +
    `<head>` +
    `<meta charset="utf-8" />` +
    `<meta name="viewport" content="width=device-width, initial-scale=1" />` +
    `<title>${escapeHtml(title)}</title>` +
    `<style>${PRINT_STYLES}</style>` +
    `</head>` +
    `<body>` +
    `<main class="guide-root">` +
    `<header class="guide-header">` +
    `<div class="guide-title-block">` +
    `<h1>${escapeHtml(title)}</h1>` +
    `<p class="guide-subtitle">${escapeHtml(model.scopeLabel)} · ${escapeHtml(t("sitter.plantCount", { count: model.totalPlants }))}</p>` +
    `</div>` +
    `<div class="guide-meta">` +
    rangePill +
    `<span>${escapeHtml(t("sitter.generatedOn", { date: formatMediumPrintDate(model.generatedAt, language) }))}</span>` +
    `</div>` +
    `</header>` +
    notesHtml +
    legendHtml +
    floorsHtml +
    checklistHtml +
    `</main>` +
    `</body>` +
    `</html>`
  );
}
