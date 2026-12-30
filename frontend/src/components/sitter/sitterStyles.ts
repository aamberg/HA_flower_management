/**
 * Standalone light-theme CSS injected into the Plant Sitter Guide preview and print iframes.
 * Kept isolated from Home Assistant's Shadow DOM and dark mode so printouts are always crisp.
 */
export const SITTER_PRINT_STYLES = `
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
