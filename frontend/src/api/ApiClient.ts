import type {
  AiPlantResult,
  AskAiInput,
  BinarySensorOption,
  ClimateSensorKind,
  ClimateSensorOption,
  Flower,
  FlowerManagementStatePayload,
  MoistureSensorOption,
  PlaceableItem,
  PlantPhoto,
  SaveFloorplanInput,
  UpsertFloorInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WaterFlowerInput,
  WateringEvent,
} from "./types";

export interface ApiClient {
  getState(): Promise<FlowerManagementStatePayload>;
  subscribe(
    onUpdate: (state: FlowerManagementStatePayload) => void,
  ): Promise<() => void>;
  saveFloorplan(
    input: SaveFloorplanInput,
  ): Promise<FlowerManagementStatePayload>;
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
  unwaterFlower(
    flowerId: string,
    eventId: string,
  ): Promise<FlowerManagementStatePayload>;
  uploadPhoto(flowerId: string, file: File): Promise<PlantPhoto>;
  deletePhoto(photoId: string): Promise<void>;
  getPhotoUrl(photoId: string, size?: "full" | "thumb"): Promise<string>;
  askAi(input: AskAiInput): Promise<AiPlantResult>;
  listMoistureSensors(): MoistureSensorOption[];
  listClimateSensors(kind: ClimateSensorKind): ClimateSensorOption[];
  listOpeningSensors(): BinarySensorOption[];
}
