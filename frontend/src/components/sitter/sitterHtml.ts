import { parseIsoDate } from "../../api/status";
import type { CareEvent, Language } from "../../api/types";
import type { Translator } from "../../i18n";
import { escapeHtml, sanitizeImageDataUrl } from "./sitterEscape";
import { getPinColor, renderSitterFloorSvg } from "./sitterFloorSvg";
import { formatMediumPrintDate, formatShortPrintDate, formatSitterTaskLabel } from "./sitterPhotos";
import { parseLocalDateKey } from "./sitterSchedule";
import { SITTER_PRINT_STYLES } from "./sitterStyles";
import type { SitterFloorSection, SitterGuideModel, SitterPlantEntry } from "./sitterTypes";

const SPROUT_PLACEHOLDER_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#2e7d4f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="M12 21v-8" />` +
  `<path d="M12 13C12 8.5 8 5.5 4 6c0 4 3 7.5 8 7z" />` +
  `<path d="M12 11c0-4 3.5-7 8-6.5 0 3.8-3 7-8 6.5z" />` +
  `</svg>`;

function pickLatestRepotNote(careHistory: readonly CareEvent[] | undefined): string | null {
  if (!careHistory || careHistory.length === 0) return null;
  let bestNote: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const ev of careHistory) {
    if (ev.type !== "repot") continue;
    const note = ev.note?.trim();
    if (!note) continue;
    const parsed = parseIsoDate(ev.timestamp);
    const ms = parsed ? parsed.getTime() : Number.NEGATIVE_INFINITY;
    if (bestNote === null || ms >= bestMs) {
      bestNote = note;
      bestMs = ms;
    }
  }
  return bestNote;
}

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
  const latestRepotNote = pickLatestRepotNote(flower.care_history);
  if (latestRepotNote) {
    careNotes.push(`${t("sitter.labelRepotNote")}: ${latestRepotNote}`);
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
    `<style>${SITTER_PRINT_STYLES}</style>` +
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
