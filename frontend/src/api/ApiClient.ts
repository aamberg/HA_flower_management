import type {
  AiPlantResult,
  ApplyAiResultInput,
  AskAiInput,
  BackupEnvelope,
  BinarySensorOption,
  CareEvent,
  ClimateSensorKind,
  ClimateSensorOption,
  ExportBackupInput,
  FloorBlueprint,
  Flower,
  FlowerManagementStatePayload,
  ImportBackupInput,
  ImportBackupResult,
  LogCareEventInput,
  MoistureSensorOption,
  PlaceableItem,
  PlantPhoto,
  SaveFloorplanInput,
  SnoozeFlowerInput,
  UpdateBlueprintInput,
  UpdatePhotoInput,
  UpsertFloorInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WaterBatchEventRef,
  WaterFlowerInput,
  WaterFlowersBatchInput,
  WateringEvent,
} from "./types";

export interface ApiClient {
  getState(): Promise<FlowerManagementStatePayload>;
  subscribe(onUpdate: (state: FlowerManagementStatePayload) => void): Promise<() => void>;
  saveFloorplan(input: SaveFloorplanInput): Promise<FlowerManagementStatePayload>;
  upsertFloor(input: UpsertFloorInput): Promise<FlowerManagementStatePayload>;
  deleteFloor(floorId: string): Promise<FlowerManagementStatePayload>;
  upsertFlower(
    input: UpsertFlowerInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload>;
  deleteFlower(flowerId: string): Promise<FlowerManagementStatePayload>;
  upsertPlaceable(
    input: UpsertPlaceableInput,
  ): Promise<{ placeable: PlaceableItem } & FlowerManagementStatePayload>;
  deletePlaceable(placeableId: string): Promise<FlowerManagementStatePayload>;
  waterFlower(
    input: WaterFlowerInput,
  ): Promise<{ event: WateringEvent } & FlowerManagementStatePayload>;
  unwaterFlower(flowerId: string, eventId: string): Promise<FlowerManagementStatePayload>;
  logCareEvent(
    input: LogCareEventInput,
  ): Promise<{ event: CareEvent } & FlowerManagementStatePayload>;
  deleteCareEvent(flowerId: string, eventId: string): Promise<FlowerManagementStatePayload>;
  snoozeFlower(
    input: SnoozeFlowerInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload>;
  waterFlowersBatch(
    input: WaterFlowersBatchInput,
  ): Promise<{ watered: WaterBatchEventRef[] } & FlowerManagementStatePayload>;
  unwaterFlowersBatch(
    events: WaterBatchEventRef[],
  ): Promise<{ removed_count: number } & FlowerManagementStatePayload>;
  uploadPhoto(flowerId: string, file: File): Promise<PlantPhoto>;
  updatePhoto(
    input: UpdatePhotoInput,
  ): Promise<{ photo: PlantPhoto } & FlowerManagementStatePayload>;
  deletePhoto(photoId: string): Promise<void>;
  getPhotoUrl(photoId: string, size?: "full" | "thumb"): Promise<string>;
  uploadBlueprint(floorId: string, file: File): Promise<FloorBlueprint>;
  getBlueprintUrl(blueprintId: string): Promise<string>;
  updateBlueprint(
    input: UpdateBlueprintInput,
  ): Promise<{ blueprint: FloorBlueprint } & FlowerManagementStatePayload>;
  deleteBlueprint(floorId: string): Promise<void>;
  askAi(input: AskAiInput): Promise<AiPlantResult>;
  applyAiResult(
    input: ApplyAiResultInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload>;
  exportBackup(input?: ExportBackupInput): Promise<{ backup: BackupEnvelope }>;
  importBackup(
    input: ImportBackupInput,
  ): Promise<ImportBackupResult & Partial<FlowerManagementStatePayload>>;
  listMoistureSensors(): MoistureSensorOption[];
  listClimateSensors(kind: ClimateSensorKind): ClimateSensorOption[];
  listOpeningSensors(): BinarySensorOption[];
}
