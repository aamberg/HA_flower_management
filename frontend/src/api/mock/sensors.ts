import type {
  BinarySensorOption,
  ClimateReading,
  ClimateSensorKind,
  ClimateSensorOption,
  MoistureSensorOption,
  OpeningStateReading,
} from "../types";

export const MOCK_MOISTURE_SENSORS: Record<string, { friendly_name: string; value: number }> = {
  "sensor.living_room_monstera_moisture": {
    friendly_name: "Living Room Monstera Moisture",
    value: 46,
  },
  "sensor.kitchen_basil_moisture": {
    friendly_name: "Kitchen Basil Soil Moisture",
    value: 19,
  },
  "sensor.bedroom_fern_moisture": {
    friendly_name: "Bedroom Fern Soil Moisture",
    value: 58,
  },
};

export const MOCK_TEMPERATURE_SENSORS: Record<
  string,
  { friendly_name: string; state: string; unit: string }
> = {
  "sensor.living_room_temperature": {
    friendly_name: "Living Room Temperature",
    state: "21.4",
    unit: "°C",
  },
  "sensor.kitchen_temperature": {
    friendly_name: "Kitchen Temperature",
    state: "22.1",
    unit: "°C",
  },
  "sensor.bedroom_temperature": {
    friendly_name: "Bedroom Temperature",
    state: "18.8",
    unit: "°C",
  },
  "sensor.window_nook_temperature": {
    friendly_name: "Window Nook Temperature",
    state: "23.2",
    unit: "°C",
  },
  "sensor.balcony_temperature": {
    friendly_name: "Balcony Temperature",
    state: "14.6",
    unit: "°C",
  },
  "sensor.hallway_temperature": {
    friendly_name: "Hallway Temperature (Unavailable)",
    state: "unavailable",
    unit: "°C",
  },
};

export const MOCK_HUMIDITY_SENSORS: Record<
  string,
  { friendly_name: string; state: string; unit: string }
> = {
  "sensor.living_room_humidity": {
    friendly_name: "Living Room Humidity",
    state: "48",
    unit: "%",
  },
  "sensor.kitchen_humidity": {
    friendly_name: "Kitchen Humidity",
    state: "54",
    unit: "%",
  },
  "sensor.bedroom_humidity": {
    friendly_name: "Bedroom Humidity",
    state: "51",
    unit: "%",
  },
  "sensor.window_nook_humidity": {
    friendly_name: "Window Nook Humidity",
    state: "44",
    unit: "%",
  },
  "sensor.balcony_humidity": {
    friendly_name: "Balcony Humidity",
    state: "67",
    unit: "%",
  },
};

const PRIORITY_OPENING_DEVICE_CLASSES = new Set(["door", "window", "opening", "garage_door"]);

export const MOCK_BINARY_SENSORS: Record<
  string,
  { friendly_name: string; state: string; device_class?: string }
> = {
  "binary_sensor.living_room_window": {
    friendly_name: "Living Room Window",
    state: "off",
    device_class: "window",
  },
  "binary_sensor.kitchen_window": {
    friendly_name: "Kitchen Window (Open)",
    state: "on",
    device_class: "window",
  },
  "binary_sensor.bedroom_door": {
    friendly_name: "Bedroom Door (Closed)",
    state: "off",
    device_class: "door",
  },
  "binary_sensor.balcony_terrace_door": {
    friendly_name: "Balcony Terrace Door (Open)",
    state: "on",
    device_class: "door",
  },
  "binary_sensor.hallway_motion": {
    friendly_name: "Hallway Motion",
    state: "off",
    device_class: "motion",
  },
  "binary_sensor.garden_gate_unavailable": {
    friendly_name: "Garden Gate (Unavailable)",
    state: "unavailable",
    device_class: "opening",
  },
};

export function readMockMoistureValue(entityId: string | null | undefined): number | null {
  if (!entityId) {
    return null;
  }
  const sensor = MOCK_MOISTURE_SENSORS[entityId];
  return sensor ? sensor.value : null;
}

export function readMockOpeningState(
  kind: string,
  entityId: string | null | undefined,
): OpeningStateReading {
  const defaultOpen = kind === "door";
  if (!entityId) {
    return {
      is_open: defaultOpen,
      source: "default",
      entity_id: null,
      available: false,
    };
  }
  const sensor = MOCK_BINARY_SENSORS[entityId];
  if (!sensor || sensor.state === "unknown" || sensor.state === "unavailable") {
    return {
      is_open: defaultOpen,
      source: "default",
      entity_id: entityId,
      available: false,
    };
  }
  if (sensor.state === "on") {
    return {
      is_open: true,
      source: "sensor",
      entity_id: entityId,
      available: true,
    };
  }
  if (sensor.state === "off") {
    return {
      is_open: false,
      source: "sensor",
      entity_id: entityId,
      available: true,
    };
  }
  return {
    is_open: defaultOpen,
    source: "default",
    entity_id: entityId,
    available: false,
  };
}

export function readMockClimateSensor(entityId: string | null | undefined): ClimateReading | null {
  if (!entityId) {
    return null;
  }
  const entry = MOCK_TEMPERATURE_SENSORS[entityId] ?? MOCK_HUMIDITY_SENSORS[entityId];
  if (!entry) {
    return {
      entity_id: entityId,
      value: null,
      unit: null,
      available: false,
    };
  }
  const num = Number.parseFloat(entry.state);
  if (!Number.isFinite(num)) {
    return {
      entity_id: entityId,
      value: null,
      unit: entry.unit,
      available: false,
    };
  }
  return {
    entity_id: entityId,
    value: num,
    unit: entry.unit,
    available: true,
  };
}

export function listMockMoistureSensors(): MoistureSensorOption[] {
  return Object.entries(MOCK_MOISTURE_SENSORS).map(([entityId, info]) => ({
    entity_id: entityId,
    friendly_name: info.friendly_name,
    state: String(info.value),
    unit_of_measurement: "%",
  }));
}

export function listMockClimateSensors(kind: ClimateSensorKind): ClimateSensorOption[] {
  const source = kind === "temperature" ? MOCK_TEMPERATURE_SENSORS : MOCK_HUMIDITY_SENSORS;
  return Object.entries(source).map(([entityId, info]) => ({
    entity_id: entityId,
    friendly_name: info.friendly_name,
    state: info.state,
    unit_of_measurement: info.unit,
  }));
}

export function listMockOpeningSensors(): BinarySensorOption[] {
  return Object.entries(MOCK_BINARY_SENSORS)
    .map(([entityId, info]) => ({
      entity_id: entityId,
      friendly_name: info.friendly_name,
      state: info.state,
      device_class: info.device_class,
    }))
    .sort((a, b) => {
      const aPrio = a.device_class && PRIORITY_OPENING_DEVICE_CLASSES.has(a.device_class) ? 0 : 1;
      const bPrio = b.device_class && PRIORITY_OPENING_DEVICE_CLASSES.has(b.device_class) ? 0 : 1;
      if (aPrio !== bPrio) return aPrio - bPrio;
      return a.friendly_name.localeCompare(b.friendly_name);
    });
}
