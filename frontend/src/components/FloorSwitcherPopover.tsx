import {
  Check,
  ChevronDown,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Floor } from "../api/types";
import type { Translator } from "../i18n";

export interface FloorSwitcherPopoverProps {
  t: Translator;
  floors: Floor[];
  activeFloorId: string | null;
  showAllFloorsOption?: boolean;
  selectedCareFloorId?: string | null;
  onSelectFloor: (floorId: string) => void;
  onSelectCareFloor?: (floorId: string | null) => void;
  onAddFloor: () => void;
  onRenameFloor: (floorId: string, name: string) => void;
  onDeleteFloor: (floorId: string) => void;
}

export function FloorSwitcherPopover({
  t,
  floors,
  activeFloorId,
  showAllFloorsOption = false,
  selectedCareFloorId = null,
  onSelectFloor,
  onSelectCareFloor,
  onAddFloor,
  onRenameFloor,
  onDeleteFloor,
}: FloorSwitcherPopoverProps) {
  const [open, setOpen] = useState(false);
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selectedFloorId = showAllFloorsOption
    ? selectedCareFloorId
    : activeFloorId;
  const selectedFloor = selectedFloorId
    ? floors.find((floor) => floor.id === selectedFloorId) ?? null
    : null;

  const triggerLabel =
    showAllFloorsOption && selectedCareFloorId === null
      ? t("floors.allFloors")
      : selectedFloor?.name ?? t("floors.label");

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const path = event.composedPath();
      if (!path.includes(container)) {
        setOpen(false);
        setEditingFloorId(null);
        setConfirmDeleteId(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (editingFloorId !== null) {
        setEditingFloorId(null);
        return;
      }
      if (confirmDeleteId !== null) {
        setConfirmDeleteId(null);
        return;
      }
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, editingFloorId, confirmDeleteId]);

  const closePopover = () => {
    setOpen(false);
    setEditingFloorId(null);
    setConfirmDeleteId(null);
  };

  const handleToggle = () => {
    if (open) {
      closePopover();
    } else {
      setOpen(true);
    }
  };

  const handlePickAllFloors = () => {
    onSelectCareFloor?.(null);
    closePopover();
  };

  const handlePickFloor = (floorId: string) => {
    if (showAllFloorsOption && onSelectCareFloor) {
      onSelectCareFloor(floorId);
    } else {
      onSelectFloor(floorId);
    }
    closePopover();
  };

  const startRename = (floor: Floor) => {
    setConfirmDeleteId(null);
    setRenameDraft(floor.name);
    setEditingFloorId(floor.id);
  };

  const commitRename = (floorId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameFloor(floorId, trimmed);
    }
    setEditingFloorId(null);
  };

  const requestDelete = (floorId: string) => {
    if (floors.length <= 1) return;
    setEditingFloorId(null);
    setConfirmDeleteId(floorId);
  };

  const confirmDelete = (floorId: string) => {
    if (floors.length <= 1) return;
    onDeleteFloor(floorId);
    setConfirmDeleteId(null);
  };

  const handleAddFloor = () => {
    onAddFloor();
    setEditingFloorId(null);
    setConfirmDeleteId(null);
  };

  return (
    <div className="fm-floor-switcher" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="fm-floor-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("floors.manage")}
        title={t("floors.manage")}
        onClick={handleToggle}
      >
        <Layers size={14} className="fm-floor-trigger-icon" aria-hidden="true" />
        <span className="fm-floor-trigger-label">{triggerLabel}</span>
        <ChevronDown
          size={14}
          className={
            open ? "fm-floor-chevron fm-floor-chevron-open" : "fm-floor-chevron"
          }
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className="fm-floor-popover"
          role="menu"
          aria-label={t("floors.label")}
        >
          {showAllFloorsOption && (
            <>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={selectedCareFloorId === null}
                className={
                  selectedCareFloorId === null
                    ? "fm-floor-option fm-floor-option-active"
                    : "fm-floor-option"
                }
                onClick={handlePickAllFloors}
              >
                <span className="fm-floor-check" aria-hidden="true">
                  {selectedCareFloorId === null && <Check size={14} />}
                </span>
                <span className="fm-floor-option-name">
                  {t("floors.allFloors")}
                </span>
              </button>
              <div className="fm-floor-popover-divider" />
            </>
          )}

          <div className="fm-floor-list">
            {floors.map((floor) => {
              const isSelected = showAllFloorsOption
                ? selectedCareFloorId === floor.id
                : activeFloorId === floor.id;
              const isEditing = editingFloorId === floor.id;
              const isConfirmingDelete = confirmDeleteId === floor.id;

              if (isEditing) {
                return (
                  <form
                    key={floor.id}
                    className="fm-floor-inline-edit"
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitRename(floor.id);
                    }}
                  >
                    <input
                      type="text"
                      className="fm-input fm-floor-rename-input"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      aria-label={t("floors.rename")}
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="fm-btn fm-btn-icon fm-btn-primary"
                      title={t("floors.saveName")}
                      aria-label={t("floors.saveName")}
                    >
                      <Check size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="fm-btn fm-btn-icon"
                      onClick={() => setEditingFloorId(null)}
                      title={t("floors.cancel")}
                      aria-label={t("floors.cancel")}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </form>
                );
              }

              if (isConfirmingDelete) {
                return (
                  <div
                    key={floor.id}
                    className="fm-floor-confirm-delete"
                    role="alertdialog"
                    aria-label={t("floors.confirmDelete")}
                  >
                    <span className="fm-floor-confirm-text">
                      {t("floors.confirmDelete")}
                    </span>
                    <div className="fm-floor-confirm-actions">
                      <button
                        type="button"
                        className="fm-btn fm-btn-danger fm-floor-confirm-btn"
                        onClick={() => confirmDelete(floor.id)}
                      >
                        {t("floors.confirmDeleteAction")}
                      </button>
                      <button
                        type="button"
                        className="fm-btn fm-floor-confirm-btn"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        {t("floors.cancel")}
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={floor.id}
                  className={
                    isSelected
                      ? "fm-floor-item fm-floor-item-active"
                      : "fm-floor-item"
                  }
                >
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    className="fm-floor-option"
                    onClick={() => handlePickFloor(floor.id)}
                  >
                    <span className="fm-floor-check" aria-hidden="true">
                      {isSelected && <Check size={14} />}
                    </span>
                    <span className="fm-floor-option-name">{floor.name}</span>
                  </button>
                  <div className="fm-floor-item-actions">
                    <button
                      type="button"
                      className="fm-floor-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        startRename(floor);
                      }}
                      title={t("floors.rename")}
                      aria-label={`${t("floors.rename")}: ${floor.name}`}
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="fm-floor-action-btn fm-floor-action-danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        requestDelete(floor.id);
                      }}
                      disabled={floors.length <= 1}
                      title={t("floors.delete")}
                      aria-label={`${t("floors.delete")}: ${floor.name}`}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="fm-floor-popover-divider" />

          <button
            type="button"
            role="menuitem"
            className="fm-floor-add-btn"
            onClick={handleAddFloor}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{t("floors.add")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
