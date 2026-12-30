import type { ComputedFlowerStatus, Floor, Flower, Language, PlaceableItem } from "../../api/types";
import type { CareGroupKind } from "../care/careGrouping";

export type SitterTaskKind = "water" | "fertilize" | "rotate";

export interface SitterProjectedTask {
  kind: SitterTaskKind;
  /** Local YYYY-MM-DD key. */
  dateKey: string;
  /** Local midnight Date. */
  date: Date;
  overdue: boolean;
}

export interface SitterGuideOptions {
  /** Null means all floors. */
  floorId: string | null;
  /** Optional local YYYY-MM-DD start date. */
  startDate: string | null;
  /** Optional local YYYY-MM-DD end date. */
  endDate: string | null;
  /** Free-text instructions / emergency contact notes. */
  notes: string;
  /** Generation timestamp (injectable for deterministic tests). */
  generatedAt: Date;
  language: Language;
  /** Optional home latitude so winter fertilize pause respects hemisphere. */
  latitude?: number | null;
  /** Map of flower ID -> sanitized data: image URL for embedded print thumbnails. */
  photoDataUrls?: Record<string, string>;
}

export interface SitterPlantEntry {
  pin: number;
  flower: Flower;
  status: ComputedFlowerStatus | undefined;
  floor: Floor;
  roomName: string | null;
  zoneName: string | null;
  locationLabel: string;
  groupKind: CareGroupKind;
  tasks: SitterProjectedTask[];
}

export interface SitterFloorGroup {
  key: string;
  kind: CareGroupKind;
  title: string;
  subtitle: string | null;
  entries: SitterPlantEntry[];
}

export interface SitterFloorSection {
  floor: Floor;
  placeables: PlaceableItem[];
  groups: SitterFloorGroup[];
  entries: SitterPlantEntry[];
}

export interface SitterGuideModel {
  scopeLabel: string;
  floors: SitterFloorSection[];
  allEntries: SitterPlantEntry[];
  totalPlants: number;
  hasDateRange: boolean;
  dateRangeInvalid: boolean;
  startDate: string | null;
  endDate: string | null;
  notes: string;
  generatedAt: Date;
}
