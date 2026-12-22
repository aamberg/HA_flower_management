import {
  FURNITURE_CATALOG_LIST,
  FURNITURE_CATEGORIES,
} from "../../furniture/catalog";
import type { FurnitureCategory } from "../../furniture/types";
import type { Translator } from "../../i18n";
import { useState } from "react";
import { FurnitureSymbol2D } from "./FurnitureSymbol2D";

export interface FurnitureCatalogBarProps {
  t: Translator;
  selectedCatalogId: string;
  onSelectCatalogId: (catalogId: string) => void;
}

export function FurnitureCatalogBar({
  t,
  selectedCatalogId,
  onSelectCatalogId,
}: FurnitureCatalogBarProps) {
  const [category, setCategory] = useState<FurnitureCategory | "all">("all");

  const items =
    category === "all"
      ? FURNITURE_CATALOG_LIST
      : FURNITURE_CATALOG_LIST.filter((item) => item.category === category);

  return (
    <div
      className="fm-furniture-catalog-bar"
      role="region"
      aria-label={t("furniture.catalogTitle")}
    >
      <div className="fm-furniture-catalog-cats">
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
      <div className="fm-furniture-catalog-items">
        {items.map((item) => {
          const pad = Math.max(item.defaultWidthM, item.defaultDepthM) * 0.16;
          const maxDim = Math.max(item.defaultWidthM, item.defaultDepthM) + pad * 2;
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
    </div>
  );
}
