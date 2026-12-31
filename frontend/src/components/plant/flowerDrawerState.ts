import type { Flower, PlantArchetype, PotStyle } from "../../api/types";
import { getEffectivePlantHeightM, selectPotStyle } from "../three/ProceduralPlantBuilder";

/**
 * Editable form draft values for inline Rename, Appearance, and Setup tabs.
 */
export interface FlowerDraftValues {
  name: string;
  species: string;
  interval: string;
  adaptiveWatering: boolean;
  autoWaterDetection: boolean;
  dueSoon: string;
  moistureEntity: string;
  moistureThreshold: string;
  diameter: string;
  height: string;
  z: string;
  nfcTag: string;
  plantArchetype: PlantArchetype | "";
  potStyle: PotStyle;
  potColor: string;
  fertilizeInterval: string;
  fertilizeWinterPause: boolean;
  rotateInterval: string;
  quarantineActive: boolean;
  quarantineNote: string;
}

export type FlowerDraftField = keyof FlowerDraftValues;

export const RENAME_DRAFT_FIELDS: readonly FlowerDraftField[] = ["name", "species"];

export const AI_DRAFT_FIELDS: readonly FlowerDraftField[] = [
  "name",
  "species",
  "interval",
  "plantArchetype",
];

export const APPEARANCE_DRAFT_FIELDS: readonly FlowerDraftField[] = [
  "plantArchetype",
  "potStyle",
  "potColor",
  "diameter",
  "height",
  "z",
];

export const SETUP_DRAFT_FIELDS: readonly FlowerDraftField[] = [
  "interval",
  "adaptiveWatering",
  "autoWaterDetection",
  "dueSoon",
  "moistureEntity",
  "moistureThreshold",
  "nfcTag",
  "fertilizeInterval",
  "fertilizeWinterPause",
  "rotateInterval",
  "quarantineActive",
  "quarantineNote",
];

export function resolveAutoWaterDetectionPayload(
  moistureEntity: string,
  autoWaterDetection: boolean,
): boolean {
  return Boolean(moistureEntity.trim()) && autoWaterDetection;
}

export interface FlowerDraftState {
  flowerId: string;
  updatedAt: string;
  values: FlowerDraftValues;
  dirtyFields: ReadonlySet<FlowerDraftField>;
}

export function extractFlowerDraftValues(flower: Flower): FlowerDraftValues {
  return {
    name: flower.name,
    species: flower.species ?? "",
    interval: flower.watering_interval_days !== null ? String(flower.watering_interval_days) : "",
    adaptiveWatering: Boolean(flower.adaptive_watering_enabled),
    autoWaterDetection: Boolean(flower.auto_water_detection_enabled),
    dueSoon: String(flower.due_soon_hours),
    moistureEntity: flower.moisture_entity_id ?? "",
    moistureThreshold:
      flower.moisture_low_threshold !== null ? String(flower.moisture_low_threshold) : "",
    diameter: flower.diameter_m.toFixed(2),
    height: getEffectivePlantHeightM(flower).toFixed(2),
    z: (flower.z ?? 0).toFixed(2),
    nfcTag: flower.nfc_tag_id ?? "",
    plantArchetype: flower.plant_archetype ?? "",
    potStyle: selectPotStyle(flower),
    potColor: flower.pot_color ?? "",
    fertilizeInterval:
      typeof flower.fertilize_interval_days === "number"
        ? String(flower.fertilize_interval_days)
        : "",
    fertilizeWinterPause: flower.fertilize_winter_pause !== false,
    rotateInterval:
      typeof flower.rotate_interval_days === "number" ? String(flower.rotate_interval_days) : "",
    quarantineActive: Boolean(flower.pest_quarantine?.active),
    quarantineNote: flower.pest_quarantine?.note ?? "",
  };
}

export function createFlowerDraftState(flower: Flower): FlowerDraftState {
  return {
    flowerId: flower.id,
    updatedAt: flower.updated_at,
    values: extractFlowerDraftValues(flower),
    dirtyFields: new Set(),
  };
}

/**
 * Synchronizes drawer form drafts against an incoming `flower` prop:
 * - Switching to a different `flower.id` resets all drafts and clears dirty state.
 * - Background WS pushes with the same `(flower.id, flower.updated_at)` are a no-op
 *   (returning `prev` by reference so React skips re-rendering).
 * - Server updates with a newer `updated_at` refresh only untouched fields, preserving
 *   any in-progress unsaved edits in `dirtyFields`.
 */
export function syncFlowerDraftState(prev: FlowerDraftState, flower: Flower): FlowerDraftState {
  if (prev.flowerId !== flower.id) {
    return createFlowerDraftState(flower);
  }
  if (prev.updatedAt === flower.updated_at) {
    return prev;
  }
  const fresh = extractFlowerDraftValues(flower);
  if (prev.dirtyFields.size === 0) {
    return {
      flowerId: flower.id,
      updatedAt: flower.updated_at,
      values: fresh,
      dirtyFields: prev.dirtyFields,
    };
  }
  const nextValues: FlowerDraftValues = { ...fresh };
  for (const field of prev.dirtyFields) {
    assignDraftField(nextValues, field, prev.values[field]);
  }
  return {
    flowerId: flower.id,
    updatedAt: flower.updated_at,
    values: nextValues,
    dirtyFields: prev.dirtyFields,
  };
}

function assignDraftField<K extends FlowerDraftField>(
  target: FlowerDraftValues,
  field: K,
  value: FlowerDraftValues[K],
): void {
  target[field] = value;
}

export function setDraftFieldValue<K extends FlowerDraftField>(
  prev: FlowerDraftState,
  field: K,
  value: FlowerDraftValues[K],
): FlowerDraftState {
  const nextDirty = new Set(prev.dirtyFields);
  nextDirty.add(field);
  return {
    ...prev,
    values: {
      ...prev.values,
      [field]: value,
    },
    dirtyFields: nextDirty,
  };
}

/**
 * Clears the given `fields` from `dirtyFields` and refreshes them (along with any
 * other non-dirty fields) from the newly persisted `flower` snapshot.
 */
export function commitSavedDraftFields(
  prev: FlowerDraftState,
  flower: Flower,
  fields: readonly FlowerDraftField[],
): FlowerDraftState {
  if (prev.flowerId !== flower.id) {
    return createFlowerDraftState(flower);
  }
  const nextDirty = new Set(prev.dirtyFields);
  for (const field of fields) {
    nextDirty.delete(field);
  }
  const fresh = extractFlowerDraftValues(flower);
  const nextValues: FlowerDraftValues = { ...fresh };
  for (const field of nextDirty) {
    assignDraftField(nextValues, field, prev.values[field]);
  }
  return {
    flowerId: flower.id,
    updatedAt: flower.updated_at,
    values: nextValues,
    dirtyFields: nextDirty,
  };
}

/**
 * Resets only the specified `fields` back to `flower`'s current persisted values
 * (e.g. when cancelling inline rename) without disturbing other dirty fields.
 */
export function resetDraftFieldsFromFlower(
  prev: FlowerDraftState,
  flower: Flower,
  fields: readonly FlowerDraftField[],
): FlowerDraftState {
  if (prev.flowerId !== flower.id) {
    return createFlowerDraftState(flower);
  }
  const fresh = extractFlowerDraftValues(flower);
  const nextDirty = new Set(prev.dirtyFields);
  const nextValues: FlowerDraftValues = { ...prev.values };
  for (const field of fields) {
    nextDirty.delete(field);
    assignDraftField(nextValues, field, fresh[field]);
  }
  return {
    ...prev,
    values: nextValues,
    dirtyFields: nextDirty,
  };
}

/**
 * Explicit Escape key precedence for FlowerDetailsDrawer:
 * `lightbox -> snoozeMenu -> careNoteForm -> editingName -> drawer`
 */
export type DrawerEscapeAction =
  | "ignore_lightbox"
  | "close_snooze_menu"
  | "close_care_note_form"
  | "cancel_rename"
  | "close_drawer";

export interface DrawerEscapeContext {
  heroLightboxOpen: boolean;
  snoozeMenuOpen: boolean;
  careNoteFormOpen?: boolean;
  editingName: boolean;
}

export function resolveDrawerEscapeAction(ctx: DrawerEscapeContext): DrawerEscapeAction {
  if (ctx.heroLightboxOpen) return "ignore_lightbox";
  if (ctx.snoozeMenuOpen) return "close_snooze_menu";
  if (ctx.careNoteFormOpen) return "close_care_note_form";
  if (ctx.editingName) return "cancel_rename";
  return "close_drawer";
}
