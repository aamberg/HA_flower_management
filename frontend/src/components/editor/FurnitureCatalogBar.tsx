import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  FURNITURE_CATALOG_LIST,
  FURNITURE_CATEGORIES,
} from "../../furniture/catalog";
import type { FurnitureCategory } from "../../furniture/types";
import type { Translator } from "../../i18n";
import { FurnitureSymbol2D } from "./FurnitureSymbol2D";

export interface FurnitureCatalogBarProps {
  t: Translator;
  selectedCatalogId: string;
  onSelectCatalogId: (catalogId: string) => void;
}

const MIN_ROWS = 1;
const MAX_ROWS = 5;
const DEFAULT_ROWS = 1;
const DEFAULT_WIDTH_PX = 540;
const MIN_WIDTH_PX = 280;
const MAX_WIDTH_PX = 1200;
const ITEM_HEIGHT_PX = 86;
const GRID_GAP_PX = 8;
const ROW_STEP_PX = ITEM_HEIGHT_PX + GRID_GAP_PX;
const STORAGE_KEY = "fm_furniture_catalog_size_v1";

interface CatalogSize {
  width: number;
  rows: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function loadSavedSize(): CatalogSize {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { width: DEFAULT_WIDTH_PX, rows: DEFAULT_ROWS };
    const parsed = JSON.parse(raw) as Partial<CatalogSize>;
    const width =
      typeof parsed.width === "number" && Number.isFinite(parsed.width)
        ? clamp(Math.round(parsed.width), MIN_WIDTH_PX, MAX_WIDTH_PX)
        : DEFAULT_WIDTH_PX;
    const rows =
      typeof parsed.rows === "number" && Number.isFinite(parsed.rows)
        ? clamp(Math.round(parsed.rows), MIN_ROWS, MAX_ROWS)
        : DEFAULT_ROWS;
    return { width, rows };
  } catch {
    return { width: DEFAULT_WIDTH_PX, rows: DEFAULT_ROWS };
  }
}

function saveSize(size: CatalogSize): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(size));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function FurnitureCatalogBar({
  t,
  selectedCatalogId,
  onSelectCatalogId,
}: FurnitureCatalogBarProps) {
  const [category, setCategory] = useState<FurnitureCategory | "all">("all");
  const [size, setSize] = useState<CatalogSize>(() => loadSavedSize());
  const [isResizing, setIsResizing] = useState(false);

  const catsRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startWidth: number;
    startRows: number;
    moved: boolean;
  } | null>(null);

  const items =
    category === "all"
      ? FURNITURE_CATALOG_LIST
      : FURNITURE_CATALOG_LIST.filter((item) => item.category === category);

  // Convert vertical mouse wheel into horizontal scroll for horizontal bars
  useEffect(() => {
    const attachHorizontalWheel = (el: HTMLDivElement | null) => {
      if (!el) return () => {};
      const handleWheel = (e: WheelEvent) => {
        if (el.scrollWidth <= el.clientWidth) return;
        const delta =
          Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta === 0) return;
        e.preventDefault();
        e.stopPropagation();
        el.scrollLeft += delta;
      };
      el.addEventListener("wheel", handleWheel, { passive: false });
      return () => el.removeEventListener("wheel", handleWheel);
    };

    const detachCats = attachHorizontalWheel(catsRef.current);
    const detachItems =
      size.rows === 1 ? attachHorizontalWheel(itemsRef.current) : () => {};

    return () => {
      detachCats();
      detachItems();
    };
  }, [size.rows, category]);

  const handleResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const currentWidth =
        containerRef.current?.getBoundingClientRect().width ?? size.width;
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startWidth: currentWidth,
        startRows: size.rows,
        moved: false,
      };
      setIsResizing(true);
    },
    [size.rows, size.width],
  );

  const handleResizePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        drag.moved = true;
      }
      const isMobile =
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 767px)").matches;
      if (isMobile) {
        // Mobile catalog is bottom-anchored with handle in upper-right: dragging up adds rows
        const nextRows = clamp(
          Math.round(drag.startRows - dy / ROW_STEP_PX),
          MIN_ROWS,
          MAX_ROWS,
        );
        setSize((prev) =>
          prev.rows === nextRows ? prev : { ...prev, rows: nextRows },
        );
        return;
      }

      const parentWidth =
        containerRef.current?.parentElement?.parentElement?.clientWidth ??
        window.innerWidth;
      const maxAvailableWidth = clamp(parentWidth - 110, MIN_WIDTH_PX, MAX_WIDTH_PX);
      const nextWidth = clamp(
        Math.round(drag.startWidth + dx),
        MIN_WIDTH_PX,
        maxAvailableWidth,
      );
      const nextRows = clamp(
        Math.round(drag.startRows + dy / ROW_STEP_PX),
        MIN_ROWS,
        MAX_ROWS,
      );
      setSize((prev) =>
        prev.width === nextWidth && prev.rows === nextRows
          ? prev
          : { width: nextWidth, rows: nextRows },
      );
    },
    [],
  );

  const finishResize = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, cancelled = false) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const wasClick = !cancelled && !drag.moved;
      dragRef.current = null;
      setIsResizing(false);

      if (wasClick) {
        setSize((prev) => {
          const nextRows = prev.rows >= MAX_ROWS ? MIN_ROWS : prev.rows + 1;
          const next = { ...prev, rows: nextRows };
          saveSize(next);
          return next;
        });
      } else {
        setSize((prev) => {
          saveSize(prev);
          return prev;
        });
      }
    },
    [],
  );

  const itemsGridHeight =
    size.rows > 1
      ? size.rows * ITEM_HEIGHT_PX + (size.rows - 1) * GRID_GAP_PX + 8
      : undefined;

  return (
    <div
      ref={containerRef}
      className={`fm-furniture-catalog-bar ${size.rows > 1 ? "is-multirow" : ""} ${isResizing ? "is-resizing" : ""}`}
      style={{ "--fm-catalog-width": `${size.width}px` } as React.CSSProperties}
      role="region"
      aria-label={t("furniture.catalogTitle")}
    >
      <div ref={catsRef} className="fm-furniture-catalog-cats">
        <button
          type="button"
          className={`fm-btn fm-btn-compact ${category === "all" ? "fm-btn-active" : ""}`}
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
        >
          {t("furniture.category.all")}
        </button>
        {FURNITURE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`fm-btn fm-btn-compact ${category === cat.id ? "fm-btn-active" : ""}`}
            aria-pressed={category === cat.id}
            onClick={() => setCategory(cat.id)}
          >
            {t(cat.labelKey)}
          </button>
        ))}
      </div>

      <div
        ref={itemsRef}
        className={`fm-furniture-catalog-items ${size.rows > 1 ? "is-grid" : ""}`}
        style={itemsGridHeight ? { height: `${itemsGridHeight}px` } : undefined}
      >
        {items.map((item) => {
          const pad = Math.max(item.defaultWidthM, item.defaultDepthM) * 0.16;
          const maxDim =
            Math.max(item.defaultWidthM, item.defaultDepthM) + pad * 2;
          const selected = selectedCatalogId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`fm-catalog-chip ${selected ? "is-selected" : ""}`}
              aria-pressed={selected}
              onClick={() => onSelectCatalogId(item.id)}
              title={`${t(item.labelKey)} (${item.defaultWidthM}×${item.defaultDepthM}×${item.defaultHeightM} m)`}
            >
              <svg
                className="fm-catalog-chip-icon"
                viewBox={`${-maxDim / 2} ${-maxDim / 2} ${maxDim} ${maxDim}`}
                aria-hidden="true"
              >
                <FurnitureSymbol2D
                  item={item}
                  width_m={item.defaultWidthM}
                  depth_m={item.defaultDepthM}
                  color={item.defaultColor}
                />
              </svg>
              <span className="fm-catalog-chip-label">{t(item.labelKey)}</span>
              <span className="fm-catalog-chip-dim">
                {item.defaultWidthM.toFixed(1)}×{item.defaultDepthM.toFixed(1)}m
              </span>
            </button>
          );
        })}
      </div>

      <div className="fm-catalog-resize-footer">
        {isResizing && (
          <span className="fm-catalog-size-badge" aria-live="polite">
            {t("furniture.resizeBadge", { rows: size.rows })}
          </span>
        )}
        <button
          type="button"
          className="fm-catalog-resize-handle"
          aria-label={t("furniture.resizeHandleAria", { rows: size.rows })}
          title={t("furniture.resizeHandleTitle", { rows: size.rows })}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={(e) => finishResize(e, false)}
          onPointerCancel={(e) => finishResize(e, true)}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M11 5L5 11M11 8.5L8.5 11"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );
}
