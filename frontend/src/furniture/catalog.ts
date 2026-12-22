/**
 * Central extensible Furniture Catalog registry.
 *
 * To add a new furniture item:
 * 1. Create `frontend/src/furniture/items/<id>.ts` exporting a `FurnitureCatalogItem`.
 * 2. Import and add it to `FURNITURE_CATALOG_LIST` below.
 * 3. Add matching `furniture.item.<id>` labels to `i18n/en.ts` and `i18n/de.ts`.
 */

import type { TranslationKey } from "../i18n/en";
import { armchairItem } from "./items/armchair";
import { bedItem } from "./items/bed";
import { bookshelfItem } from "./items/bookshelf";
import { coffeeTableItem } from "./items/coffee_table";
import { deskItem } from "./items/desk";
import { diningTableItem } from "./items/dining_table";
import { kitchenCounterItem } from "./items/kitchen_counter";
import { plantStandItem } from "./items/plant_stand";
import { sideboardItem } from "./items/sideboard";
import { sofaItem } from "./items/sofa";
import type { FurnitureCatalogItem, FurnitureCategory } from "./types";

export const FURNITURE_CATEGORIES: ReadonlyArray<{
  id: FurnitureCategory;
  labelKey: TranslationKey;
}> = [
  { id: "tables", labelKey: "furniture.category.tables" },
  { id: "storage", labelKey: "furniture.category.storage" },
  { id: "seating", labelKey: "furniture.category.seating" },
  { id: "bedroom", labelKey: "furniture.category.bedroom" },
  { id: "kitchen", labelKey: "furniture.category.kitchen" },
];

export const FURNITURE_CATALOG_LIST: readonly FurnitureCatalogItem[] = [
  diningTableItem,
  coffeeTableItem,
  plantStandItem,
  deskItem,
  sideboardItem,
  bookshelfItem,
  kitchenCounterItem,
  sofaItem,
  armchairItem,
  bedItem,
];

export const FURNITURE_CATALOG: Readonly<Record<string, FurnitureCatalogItem>> =
  Object.fromEntries(FURNITURE_CATALOG_LIST.map((item) => [item.id, item]));

export function getFurnitureItem(
  catalogId: string | undefined,
): FurnitureCatalogItem | undefined {
  if (!catalogId) {
    return undefined;
  }
  return FURNITURE_CATALOG[catalogId];
}

export function getFurnitureByCategory(
  category: FurnitureCategory,
): FurnitureCatalogItem[] {
  return FURNITURE_CATALOG_LIST.filter((item) => item.category === category);
}
