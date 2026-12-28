import {
  computeFlowerStatus,
  computeRoomStatus,
  computeZoneStatus,
  resolveFlowerClimateMetrics,
} from "../status";
import type {
  ComputedFlowerStatus,
  ComputedRoomStatus,
  ComputedZoneStatus,
  FlowerManagementData,
  FlowerManagementStatePayload,
  LastScannedTag,
  OpeningStateReading,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../types";
import { DEFAULT_MOCK_LOCATION } from "./seedData";
import { readMockClimateSensor, readMockMoistureValue, readMockOpeningState } from "./sensors";

export function buildMockStatePayload(
  data: FlowerManagementData,
  lastScannedTag: LastScannedTag | null,
  now: Date = new Date(),
): FlowerManagementStatePayload {
  const roomClimate: Record<string, RoomClimateReadings> = {};
  const zoneClimate: Record<string, ZoneClimateReadings> = {};
  for (const floor of data.floors) {
    for (const [roomId, room] of Object.entries(floor.rooms)) {
      roomClimate[roomId] = {
        temperature: readMockClimateSensor(room.temperature_entity_id),
        humidity: readMockClimateSensor(room.humidity_entity_id),
      };
    }
    for (const [zoneId, zone] of Object.entries(floor.zones ?? {})) {
      zoneClimate[zoneId] = {
        temperature: readMockClimateSensor(zone.temperature_entity_id),
        humidity: readMockClimateSensor(zone.humidity_entity_id),
      };
    }
  }

  const flowerStatuses: Record<string, ComputedFlowerStatus> = {};
  for (const [flowerId, flower] of Object.entries(data.flowers)) {
    const moistureValue = readMockMoistureValue(flower.moisture_entity_id);
    const { temperatureC, humidityPct } = resolveFlowerClimateMetrics(
      flower,
      roomClimate,
      zoneClimate,
    );
    flowerStatuses[flowerId] = computeFlowerStatus(flower, moistureValue, now, {
      latitude: DEFAULT_MOCK_LOCATION.latitude,
      temperatureC,
      humidityPct,
    });
  }

  const roomStatuses: Record<string, ComputedRoomStatus> = {};
  const zoneStatuses: Record<string, ComputedZoneStatus> = {};
  for (const floor of data.floors) {
    for (const roomId of Object.keys(floor.rooms)) {
      roomStatuses[roomId] = computeRoomStatus(roomId, data.flowers, flowerStatuses);
    }
    for (const zoneId of Object.keys(floor.zones ?? {})) {
      zoneStatuses[zoneId] = computeZoneStatus(zoneId, data.flowers, flowerStatuses);
    }
  }

  const openingStates: Record<string, OpeningStateReading> = {};
  for (const floor of data.floors) {
    for (const wall of Object.values(floor.walls)) {
      for (const opening of wall.openings ?? []) {
        openingStates[opening.id] = readMockOpeningState(opening.kind, opening.contact_entity_id);
      }
    }
  }

  return {
    data: structuredClone(data),
    flower_statuses: flowerStatuses,
    room_statuses: roomStatuses,
    zone_statuses: zoneStatuses,
    room_climate: roomClimate,
    zone_climate: zoneClimate,
    opening_states: openingStates,
    ai_available: true,
    location: { ...DEFAULT_MOCK_LOCATION },
    last_scanned_tag: lastScannedTag ? { ...lastScannedTag } : null,
  };
}
