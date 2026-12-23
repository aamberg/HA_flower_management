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
import { diningChairItem } from "./items/dining_chair";
import { diningTableItem } from "./items/dining_table";
import { doubleBedItem } from "./items/double_bed";
import { dresserItem } from "./items/dresser";
import { kitchenCounterItem } from "./items/kitchen_counter";
import { kitchenSinkItem } from "./items/kitchen_sink";
import { kitchenStoveItem } from "./items/kitchen_stove";
import { laptopItem } from "./items/laptop";
import { nightstandItem } from "./items/nightstand";
import { officeChairItem } from "./items/office_chair";
import { pcMonitorItem } from "./items/pc_monitor";
import { plantStandItem } from "./items/plant_stand";
import { refrigeratorItem } from "./items/refrigerator";
import { sideboardItem } from "./items/sideboard";
import { sofaItem } from "./items/sofa";
import { tvItem } from "./items/tv";
import { tvStandItem } from "./items/tv_stand";
import { wallShelfItem } from "./items/wall_shelf";
import { wardrobeItem } from "./items/wardrobe";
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
  { id: "electronics", labelKey: "furniture.category.electronics" },
];

export const FURNITURE_CATALOG_LIST: readonly FurnitureCatalogItem[] = [
  diningTableItem,
  coffeeTableItem,
  plantStandItem,
  deskItem,
  sideboardItem,
  tvStandItem,
  dresserItem,
  wardrobeItem,
  bookshelfItem,
  wallShelfItem,
  kitchenCounterItem,
  refrigeratorItem,
  kitchenStoveItem,
  kitchenSinkItem,
  sofaItem,
  armchairItem,
  diningChairItem,
  officeChairItem,
  bedItem,
  doubleBedItem,
  nightstandItem,
  tvItem,
  pcMonitorItem,
  laptopItem,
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
