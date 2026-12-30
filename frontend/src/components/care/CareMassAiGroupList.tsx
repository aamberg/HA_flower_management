import { Bug, Check, Home, MapPin, Minus, Sprout, SquareDashed } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ComputedFlowerStatus } from "../../api/types";
import type { Translator } from "../../i18n";
import type { CareFlowerItem, CareGroup } from "./careGrouping";
import { getGroupSelectionSummary } from "./massAiSelection";

export interface CareMassAiGroupListProps {
  t: Translator;
  groups: readonly CareGroup[];
  selectedIds: ReadonlySet<string>;
  thumbUrls: Record<string, string>;
  hasFloatingBar: boolean;
  formatStatusBadge: (status: ComputedFlowerStatus | undefined) => string;
  onToggleFlower: (flowerId: string) => void;
  onToggleGroup: (flowerIds: readonly string[]) => void;
}

function GroupIcon({ kind }: { kind: CareGroup["kind"] }) {
  if (kind === "zone") {
    return <SquareDashed size={15} className="fm-careview-group-icon" aria-hidden="true" />;
  }
  if (kind === "room") {
    return <Home size={15} className="fm-careview-group-icon" aria-hidden="true" />;
  }
  return <MapPin size={15} className="fm-careview-group-icon" aria-hidden="true" />;
}

interface SelectAllCheckboxProps {
  label: string;
  state: "none" | "partial" | "all";
  onToggle: () => void;
}

function SelectAllCheckbox({ label, state, onToggle }: SelectAllCheckboxProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const checked = state === "all";
  const indeterminate = state === "partial";

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <label className="fm-mass-ai-checkbox-hit" title={label}>
      <input
        ref={inputRef}
        type="checkbox"
        className="fm-mass-ai-checkbox-native"
        checked={checked}
        aria-checked={indeterminate ? "mixed" : checked}
        aria-label={label}
        onChange={onToggle}
      />
      <span
        className={`fm-mass-ai-checkbox ${checked ? "is-checked" : ""} ${indeterminate ? "is-indeterminate" : ""}`}
        aria-hidden="true"
      >
        {checked && <Check size={14} strokeWidth={3} />}
        {indeterminate && <Minus size={14} strokeWidth={3} />}
      </span>
    </label>
  );
}

interface MassAiFlowerRowProps {
  t: Translator;
  item: CareFlowerItem;
  isSelected: boolean;
  thumbUrls: Record<string, string>;
  formatStatusBadge: (status: ComputedFlowerStatus | undefined) => string;
  onToggleFlower: (flowerId: string) => void;
}

function MassAiFlowerRow({
  t,
  item,
  isSelected,
  thumbUrls,
  formatStatusBadge,
  onToggleFlower,
}: MassAiFlowerRowProps) {
  const { flower, status, state, isSnoozed, isQuarantined } = item;
  const latestPhoto = flower.photos.length > 0 ? flower.photos[flower.photos.length - 1] : null;
  const thumbUrl = latestPhoto ? thumbUrls[latestPhoto.id] : undefined;
  const hasPhoto = Boolean(latestPhoto);

  return (
    <li className={`fm-careview-row fm-mass-ai-row ${isSelected ? "is-selected" : ""}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isSelected}
        aria-label={t("care.massAiSelectPlantAria", { name: flower.name })}
        className="fm-mass-ai-row-btn"
        onClick={() => onToggleFlower(flower.id)}
      >
        <span className="fm-careview-thumb" aria-hidden="true">
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="fm-careview-thumb-img" />
          ) : (
            <Sprout size={18} />
          )}
        </span>

        <span className="fm-careview-row-body fm-mass-ai-row-body">
          <span className="fm-careview-row-title-line">
            <span className="fm-careview-row-title">{flower.name}</span>
            {flower.species && <span className="fm-careview-row-species">· {flower.species}</span>}
          </span>
          <span className="fm-careview-row-meta">
            <span className={`fm-pill ${isSnoozed ? "fm-pill-snoozed" : `fm-pill-${state}`}`}>
              {formatStatusBadge(status)}
            </span>
            {isQuarantined && (
              <span className="fm-pill fm-care-pill-quarantine">
                <Bug size={11} aria-hidden="true" />
                <span>{t("care.pillQuarantine")}</span>
              </span>
            )}
            <span className={`fm-mass-ai-photo-indicator ${hasPhoto ? "has-photo" : "no-photo"}`}>
              {hasPhoto ? t("care.massAiPhotoAttached") : t("care.massAiNoPhoto")}
            </span>
          </span>
        </span>

        <span className="fm-mass-ai-row-check-wrap" aria-hidden="true">
          <span className={`fm-mass-ai-checkbox ${isSelected ? "is-checked" : ""}`}>
            {isSelected && <Check size={14} strokeWidth={3} />}
          </span>
        </span>
      </button>
    </li>
  );
}

export function CareMassAiGroupList({
  t,
  groups,
  selectedIds,
  thumbUrls,
  hasFloatingBar,
  formatStatusBadge,
  onToggleFlower,
  onToggleGroup,
}: CareMassAiGroupListProps) {
  return (
    <div className={`fm-careview-groups ${hasFloatingBar ? "has-mass-ai-bar" : ""}`}>
      {groups.map((group) => {
        const groupIds = group.items.map((item) => item.flower.id);
        const summary = getGroupSelectionSummary(groupIds, selectedIds);
        const selectionLabel =
          summary.totalCount > 0 && summary.selectedCount === summary.totalCount
            ? t("care.massAiGroupAllSelected", { count: summary.selectedCount })
            : t("care.massAiGroupCount", {
                selected: summary.selectedCount,
                total: summary.totalCount,
              });

        return (
          <section
            key={group.key}
            className="fm-careview-group fm-mass-ai-group"
            aria-label={group.title}
          >
            <header className="fm-careview-group-header fm-mass-ai-group-header">
              <div className="fm-careview-group-title-wrap fm-mass-ai-group-title-wrap">
                <GroupIcon kind={group.kind} />
                <h2 className="fm-careview-group-title">{group.title}</h2>
                {group.subtitle && (
                  <span className="fm-careview-group-sub">· {group.subtitle}</span>
                )}
                <span className="fm-mass-ai-group-count">{selectionLabel}</span>
              </div>

              <div className="fm-mass-ai-group-right">
                {group.floorName && (
                  <span className="fm-careview-group-floor">{group.floorName}</span>
                )}
                <SelectAllCheckbox
                  label={t("care.massAiSelectGroupAria", { group: group.title })}
                  state={summary.state}
                  onToggle={() => onToggleGroup(groupIds)}
                />
              </div>
            </header>

            <ul className="fm-careview-list">
              {group.items.map((item) => (
                <MassAiFlowerRow
                  key={item.flower.id}
                  t={t}
                  item={item}
                  isSelected={selectedIds.has(item.flower.id)}
                  thumbUrls={thumbUrls}
                  formatStatusBadge={formatStatusBadge}
                  onToggleFlower={onToggleFlower}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
