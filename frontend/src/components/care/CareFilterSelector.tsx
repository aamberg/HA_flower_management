import { Check, ChevronDown, Sparkles } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Translator } from "../../i18n";
import type { CareFilter, CareFilterCounts } from "./careGrouping";

export interface CareFilterOption {
  id: CareFilter;
  label: string;
  count: number;
}

export interface CareFilterOptionGroups {
  primary: CareFilterOption[];
  massAi: CareFilterOption;
}

export interface CareFilterSelectorProps {
  t: Translator;
  value: CareFilter;
  counts: CareFilterCounts;
  onChange: (filter: CareFilter) => void;
}

/**
 * Build the Care filter dropdown options in canonical order:
 * All Due, Overdue, Due Soon, Healthy, Snoozed, Quarantine (when > 0),
 * Unconfigured (when > 0), divider, Mass AI Action (N).
 */
export function buildCareFilterOptions(
  t: Translator,
  counts: CareFilterCounts,
): CareFilterOptionGroups {
  const primary: CareFilterOption[] = [
    { id: "all_due", label: t("care.filterAllDue"), count: counts.all_due },
    { id: "overdue", label: t("care.filterOverdue"), count: counts.overdue },
    { id: "due_soon", label: t("care.filterDueSoon"), count: counts.due_soon },
    { id: "ok", label: t("care.filterHealthy"), count: counts.ok },
    { id: "snoozed", label: t("care.filterSnoozed"), count: counts.snoozed },
  ];
  if (counts.quarantine > 0) {
    primary.push({
      id: "quarantine",
      label: t("care.filterQuarantine"),
      count: counts.quarantine,
    });
  }
  if (counts.unknown > 0) {
    primary.push({
      id: "unknown",
      label: t("care.filterUnconfigured"),
      count: counts.unknown,
    });
  }
  return {
    primary,
    massAi: {
      id: "mass_ai",
      label: t("care.filterMassAi"),
      count: counts.mass_ai,
    },
  };
}

function getOptionDotClass(id: CareFilter): string {
  switch (id) {
    case "overdue":
      return "is-overdue";
    case "due_soon":
      return "is-due-soon";
    case "ok":
      return "is-ok";
    case "snoozed":
      return "is-snoozed";
    case "quarantine":
      return "is-quarantine";
    case "unknown":
      return "is-unknown";
    case "all_due":
      return "is-all-due";
    case "mass_ai":
      return "is-mass-ai";
  }
}

export function CareFilterSelector({ t, value, counts, onChange }: CareFilterSelectorProps) {
  const [open, setOpen] = useState(false);
  const [pendingFocusIndex, setPendingFocusIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const optionGroups = useMemo(() => buildCareFilterOptions(t, counts), [t, counts]);
  const allOptions = useMemo(() => [...optionGroups.primary, optionGroups.massAi], [optionGroups]);

  const selectedOption =
    allOptions.find((option) => option.id === value) ?? optionGroups.primary[0]!;
  const isMassAiActive = value === "mass_ai";

  // Keep option refs array aligned when conditional items disappear (e.g. quarantine -> 0).
  useEffect(() => {
    if (optionRefs.current.length > allOptions.length) {
      optionRefs.current.length = allOptions.length;
    }
  }, [allOptions.length]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (!path.includes(container)) {
        setOpen(false);
        setPendingFocusIndex(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || pendingFocusIndex === null) return;
    const clampedIndex = Math.max(0, Math.min(pendingFocusIndex, allOptions.length - 1));
    optionRefs.current[clampedIndex]?.focus();
    setPendingFocusIndex(null);
  }, [open, pendingFocusIndex, allOptions.length]);

  const closeMenu = (restoreFocus: boolean) => {
    setOpen(false);
    setPendingFocusIndex(null);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const openMenuAt = (index: number) => {
    setPendingFocusIndex(index);
    setOpen(true);
  };

  const selectOption = (filter: CareFilter) => {
    onChange(filter);
    closeMenu(true);
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (open) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      }
      return;
    }
    const selectedIndex = Math.max(
      0,
      allOptions.findIndex((option) => option.id === value),
    );
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMenuAt(selectedIndex);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      openMenuAt(allOptions.length - 1);
    }
  };

  const handleOptionKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const lastIndex = allOptions.length - 1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        optionRefs.current[(index + 1) % allOptions.length]?.focus();
        break;
      case "ArrowUp":
        event.preventDefault();
        optionRefs.current[(index - 1 + allOptions.length) % allOptions.length]?.focus();
        break;
      case "Home":
        event.preventDefault();
        optionRefs.current[0]?.focus();
        break;
      case "End":
        event.preventDefault();
        optionRefs.current[lastIndex]?.focus();
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        break;
      case "Tab":
        closeMenu(true);
        break;
      case "Enter":
      case " ": {
        event.preventDefault();
        const option = allOptions[index];
        if (option) selectOption(option.id);
        break;
      }
    }
  };

  const renderOption = (option: CareFilterOption, index: number) => {
    const selected = value === option.id;
    const isMassAi = option.id === "mass_ai";
    const isQuarantine = option.id === "quarantine";
    const optionClasses = [
      "fm-care-filter-option",
      selected ? "is-selected" : "",
      isMassAi ? "is-mass-ai" : "",
      isQuarantine ? "is-quarantine" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button
        key={option.id}
        ref={(el) => {
          optionRefs.current[index] = el;
        }}
        type="button"
        role="option"
        aria-selected={selected}
        className={optionClasses}
        onClick={() => selectOption(option.id)}
        onKeyDown={(event) => handleOptionKeyDown(event, index)}
      >
        <span className="fm-care-filter-option-leading">
          {isMassAi ? (
            <Sparkles size={14} className="fm-care-filter-sparkles" aria-hidden="true" />
          ) : (
            <span
              className={`fm-care-filter-dot ${getOptionDotClass(option.id)}`}
              aria-hidden="true"
            />
          )}
          <span className="fm-care-filter-option-label">{option.label}</span>
        </span>
        <span className="fm-care-filter-option-trailing">
          <span className="fm-care-filter-option-count">{option.count}</span>
          <span className="fm-care-filter-check" aria-hidden="true">
            {selected && <Check size={14} />}
          </span>
        </span>
      </button>
    );
  };

  const triggerClasses = [
    "fm-care-filter-trigger",
    isMassAiActive ? "is-mass-ai" : "",
    value === "quarantine" ? "is-quarantine" : "",
    open ? "is-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="fm-care-filter-row">
      <div className="fm-care-filter-selector" ref={containerRef}>
        <button
          ref={triggerRef}
          type="button"
          className={triggerClasses}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label={t("care.filterCurrentAria", {
            filter: selectedOption.label,
            count: selectedOption.count,
          })}
          onClick={() => {
            if (open) {
              closeMenu(false);
            } else {
              const selectedIndex = Math.max(
                0,
                allOptions.findIndex((option) => option.id === value),
              );
              openMenuAt(selectedIndex);
            }
          }}
          onKeyDown={handleTriggerKeyDown}
        >
          {isMassAiActive ? (
            <Sparkles size={15} className="fm-care-filter-sparkles" aria-hidden="true" />
          ) : (
            <span
              className={`fm-care-filter-dot ${getOptionDotClass(selectedOption.id)}`}
              aria-hidden="true"
            />
          )}
          <span className="fm-care-filter-trigger-label">{selectedOption.label}</span>
          <span className="fm-care-filter-count">{selectedOption.count}</span>
          <ChevronDown size={15} className="fm-care-filter-chevron" aria-hidden="true" />
        </button>

        {open && (
          <div
            id={listboxId}
            className="fm-care-filter-menu"
            role="listbox"
            aria-label={t("care.filterMenuAria")}
          >
            {optionGroups.primary.map((option, index) => renderOption(option, index))}
            <div className="fm-care-filter-divider" role="presentation" aria-hidden="true" />
            {renderOption(optionGroups.massAi, optionGroups.primary.length)}
          </div>
        )}
      </div>

      {isMassAiActive && <span className="fm-care-filter-hint">{t("care.massAiHelper")}</span>}
    </div>
  );
}
