import { Bug, Leaf } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComputedFlowerStatus, Flower } from "../../api/types";
import type { Translator } from "../../i18n";
import { computeClampedMenuPosition, type PlantPickerAnchor } from "./plantPicking";

export interface PlantPickerMenuProps {
  t: Translator;
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  anchor: PlantPickerAnchor;
  containerRef: RefObject<HTMLDivElement | null>;
  getPhotoUrl?: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  activeFlowerId: string | null;
  onActiveFlowerChange: (flowerId: string | null) => void;
  onSelect: (flowerId: string) => void;
  onClose: () => void;
}

const ESTIMATED_MENU_WIDTH_PX = 256;
const ESTIMATED_HEADER_HEIGHT_PX = 36;
const ESTIMATED_ROW_HEIGHT_PX = 52;

function getLatestPhotoId(flower: Flower): string | null {
  if (!flower.photos || flower.photos.length === 0) return null;
  return flower.photos[flower.photos.length - 1]?.id ?? null;
}

function getNextPickerFlowerId(
  flowers: readonly Flower[],
  activeFlowerId: string | null,
  delta: 1 | -1,
): string | null {
  if (flowers.length === 0) return null;
  const currentIndex = flowers.findIndex((f) => f.id === activeFlowerId);
  if (currentIndex === -1) {
    return (delta > 0 ? flowers[0] : flowers[flowers.length - 1])?.id ?? null;
  }
  const nextIndex = (currentIndex + delta + flowers.length) % flowers.length;
  return flowers[nextIndex]?.id ?? null;
}

export function PlantPickerMenu({
  t,
  flowers,
  flowerStatuses,
  anchor,
  containerRef,
  getPhotoUrl,
  activeFlowerId,
  onActiveFlowerChange,
  onSelect,
  onClose,
}: PlantPickerMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [pos, setPos] = useState(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const estHeight = ESTIMATED_HEADER_HEIGHT_PX + flowers.length * ESTIMATED_ROW_HEIGHT_PX + 8;
    return computeClampedMenuPosition(
      anchor,
      { width: ESTIMATED_MENU_WIDTH_PX, height: estHeight },
      { width: rect?.width ?? 800, height: rect?.height ?? 600 },
    );
  });

  // Measure actual rendered size and re-clamp to keep the menu strictly inside the 3D viewport
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-clamp when row count changes at same anchor
  useLayoutEffect(() => {
    const menuEl = menuRef.current;
    const containerEl = containerRef.current;
    if (!menuEl || !containerEl) return;
    const menuRect = menuEl.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();
    const next = computeClampedMenuPosition(
      anchor,
      { width: menuRect.width, height: menuRect.height },
      { width: containerRect.width, height: containerRect.height },
    );
    setPos((prev) => (prev.left === next.left && prev.top === next.top ? prev : next));
  }, [anchor, containerRef, flowers.length]);

  // Fetch thumbnail URLs for visible picker rows (cleanly revoking blob URLs on unmount/change)
  const photoEntries = useMemo(
    () =>
      flowers
        .map((f) => ({ flowerId: f.id, photoId: getLatestPhotoId(f) }))
        .filter((entry): entry is { flowerId: string; photoId: string } => Boolean(entry.photoId)),
    [flowers],
  );
  const photoEntriesKey = useMemo(
    () => photoEntries.map((e) => `${e.flowerId}:${e.photoId}`).join("|"),
    [photoEntries],
  );

  // Fetch thumbnail URLs for visible picker rows.
  // Do NOT revoke returned blob: URLs — HaApiClient caches and owns their lifecycle.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by photoEntriesKey to avoid redundant re-fetches on object identity churn
  useEffect(() => {
    if (!getPhotoUrl || photoEntries.length === 0) {
      setThumbUrls({});
      return;
    }
    let cancelled = false;
    const activeIds = new Set(photoEntries.map((e) => e.flowerId));
    setThumbUrls((prev) => {
      const next: Record<string, string> = {};
      let pruned = false;
      for (const [id, url] of Object.entries(prev)) {
        if (activeIds.has(id)) {
          next[id] = url;
        } else {
          pruned = true;
        }
      }
      return pruned ? next : prev;
    });

    for (const { flowerId, photoId } of photoEntries) {
      void getPhotoUrl(photoId, "thumb")
        .then((url) => {
          if (cancelled) return;
          setThumbUrls((prev) => (prev[flowerId] === url ? prev : { ...prev, [flowerId]: url }));
        })
        .catch(() => {
          // Leave fallback icon in place if thumbnail fails to load
        });
    }

    return () => {
      cancelled = true;
    };
  }, [photoEntriesKey, getPhotoUrl]);

  // Dismiss on outside click (Shadow DOM-safe via composedPath)
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const menuEl = menuRef.current;
      if (!menuEl) return;
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      if (path.includes(menuEl) || menuEl.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [onClose]);

  // Keyboard navigation: ArrowUp / ArrowDown / Enter / Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (flowers.length === 0) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const nextId = getNextPickerFlowerId(
          flowers,
          activeFlowerId,
          e.key === "ArrowDown" ? 1 : -1,
        );
        if (nextId) onActiveFlowerChange(nextId);
        return;
      }
      if (e.key === "Enter" && activeFlowerId) {
        e.preventDefault();
        e.stopPropagation();
        onSelect(activeFlowerId);
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [flowers, activeFlowerId, onActiveFlowerChange, onSelect, onClose]);

  return (
    <div
      ref={menuRef}
      className="fm-3d-picker"
      style={{ transform: `translate3d(${pos.left}px, ${pos.top}px, 0)` }}
      role="menu"
      aria-label={t("scene3d.pickerAria")}
      data-testid="plant-picker-menu"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="fm-3d-picker-header">{t("scene3d.pickerHeader")}</div>
      <div className="fm-3d-picker-list">
        {flowers.map((flower) => {
          const status = flowerStatuses[flower.id];
          const statusState = status?.state ?? "unknown";
          const isQuarantined = Boolean(status?.is_quarantined);
          const isActive = flower.id === activeFlowerId;
          const species = flower.species?.trim();
          const thumbUrl = thumbUrls[flower.id];

          return (
            <button
              key={flower.id}
              type="button"
              role="menuitem"
              className={`fm-3d-picker-item${isActive ? " is-active" : ""}`}
              data-testid={`plant-picker-item-${flower.id}`}
              onPointerEnter={() => onActiveFlowerChange(flower.id)}
              onFocus={() => onActiveFlowerChange(flower.id)}
              onClick={() => onSelect(flower.id)}
            >
              <span className="fm-3d-picker-thumb" aria-hidden="true">
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt=""
                    className="fm-3d-picker-thumb-img"
                    onError={() =>
                      setThumbUrls((prev) => {
                        if (!(flower.id in prev)) return prev;
                        const next = { ...prev };
                        delete next[flower.id];
                        return next;
                      })
                    }
                  />
                ) : (
                  <Leaf size={16} />
                )}
              </span>
              <span className="fm-3d-picker-meta">
                <span className="fm-3d-picker-name">{flower.name}</span>
                {species && <span className="fm-3d-picker-species">{species}</span>}
              </span>
              <span className="fm-3d-picker-trailing">
                {isQuarantined && (
                  <span
                    className="fm-3d-picker-quarantine"
                    title={t("care.pillQuarantine")}
                    aria-label={t("care.pillQuarantine")}
                  >
                    <Bug size={14} aria-hidden="true" />
                  </span>
                )}
                <span
                  className={`fm-3d-picker-dot fm-3d-picker-dot-${statusState}`}
                  aria-label={t(`status.${statusState}`)}
                  title={t(`status.${statusState}`)}
                />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
