import type { AiPlantResult, Flower, PlantArchetype, PotStyle } from "../../api/types";
import { getEffectivePlantHeightM, selectPotStyle } from "../three/ProceduralPlantBuilder";

/**
 * Explicit keyed discriminated union for in-flight / settled AskAI requests.
 * Scoped to a specific `flowerId` and monotonic `requestId` so switching plants
 * while a request is in flight immediately resets UI state and ignores stale responses.
 */
export type AskAiState =
  | { status: "idle"; flowerId: string }
  | { status: "loading"; flowerId: string; requestId: number }
  | { status: "success"; flowerId: string; result: AiPlantResult }
  | { status: "error"; flowerId: string; message: string };

export interface AskAiView {
  askingAi: boolean;
  aiError: string | null;
  lastAiResult: AiPlantResult | null;
}

export function createIdleAskAiState(flowerId: string): AskAiState {
  return { status: "idle", flowerId };
}

export function startAskAiState(flowerId: string, requestId: number): AskAiState {
  return { status: "loading", flowerId, requestId };
}

export function resolveAskAiState(
  current: AskAiState,
  targetFlowerId: string,
  requestId: number,
  activeFlowerId: string,
  result: AiPlantResult | null,
): AskAiState {
  if (
    activeFlowerId !== targetFlowerId ||
    current.status !== "loading" ||
    current.flowerId !== targetFlowerId ||
    current.requestId !== requestId
  ) {
    return current;
  }
  if (!result) {
    return { status: "idle", flowerId: targetFlowerId };
  }
  return { status: "success", flowerId: targetFlowerId, result };
}

export function rejectAskAiState(
  current: AskAiState,
  targetFlowerId: string,
  requestId: number,
  activeFlowerId: string,
  message: string,
): AskAiState {
  if (
    activeFlowerId !== targetFlowerId ||
    current.status !== "loading" ||
    current.flowerId !== targetFlowerId ||
    current.requestId !== requestId
  ) {
    return current;
  }
  return { status: "error", flowerId: targetFlowerId, message };
}

export function clearAskAiSuggestedName(current: AskAiState, targetFlowerId: string): AskAiState {
  if (current.status !== "success" || current.flowerId !== targetFlowerId) {
    return current;
  }
  return {
    ...current,
    result: { ...current.result, suggested_name: undefined },
  };
}

export function clearAskAiSuggestedArchetype(
  current: AskAiState,
  targetFlowerId: string,
): AskAiState {
  if (current.status !== "success" || current.flowerId !== targetFlowerId) {
    return current;
  }
  return {
    ...current,
    result: { ...current.result, suggested_archetype: undefined },
  };
}

export function shouldShowArchetypeSuggestion(
  flower: Pick<Flower, "plant_archetype">,
  lastAiResult: AiPlantResult | null,
): lastAiResult is AiPlantResult & { suggested_archetype: PlantArchetype } {
  if (!lastAiResult?.suggested_archetype) return false;
  return (
    Boolean(flower.plant_archetype) && flower.plant_archetype !== lastAiResult.suggested_archetype
  );
}

export function getAskAiView(state: AskAiState, activeFlowerId: string): AskAiView {
  if (state.flowerId !== activeFlowerId) {
    return { askingAi: false, aiError: null, lastAiResult: null };
  }
  return {
    askingAi: state.status === "loading",
    aiError: state.status === "error" ? state.message : null,
    lastAiResult: state.status === "success" ? state.result : null,
  };
}

/**
 * Editable form draft values for inline Rename and the Setup tab.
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

export const SETUP_DRAFT_FIELDS: readonly FlowerDraftField[] = [
  "interval",
  "adaptiveWatering",
  "autoWaterDetection",
  "dueSoon",
  "moistureEntity",
  "moistureThreshold",
  "diameter",
  "height",
  "z",
  "nfcTag",
  "plantArchetype",
  "potStyle",
  "potColor",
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
