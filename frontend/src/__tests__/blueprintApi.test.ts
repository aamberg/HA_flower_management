import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HaApiClient } from "../api/HaApiClient";
import { MockApiClient } from "../api/MockApiClient";
import type { FloorBlueprint, HomeAssistant } from "../api/types";

function makePngHeaderFile(width: number, height: number, name = "plan.png"): File {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return new File([bytes], name, { type: "image/png" });
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeFakeResponse(ok = true, status = 200, jsonBody: unknown = {}): Response {
  return {
    ok,
    status,
    blob: async () => new Blob(["fake-webp"], { type: "image/webp" }),
    json: async () => jsonBody,
  } as unknown as Response;
}

describe("MockApiClient blueprint operations and persistence", () => {
  const storageMap = new Map<string, string>();

  beforeEach(() => {
    storageMap.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => {
        storageMap.set(key, val);
      },
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uploads, reads URL, updates metadata, persists across reloads, and deletes", async () => {
    const client = new MockApiClient({ persist: true });
    const stateBefore = await client.getState();
    const floorId = stateBefore.data.floors[0]!.id;

    const uploaded = await client.uploadBlueprint(floorId, makePngHeaderFile(2000, 1000));
    expect(uploaded.width_px).toBe(2000);
    expect(uploaded.height_px).toBe(1000);
    expect(uploaded.meters_per_px).toBe(0.005);
    expect(uploaded.opacity).toBe(0.45);
    expect(uploaded.visible).toBe(true);
    expect(uploaded.locked).toBe(false);
    expect(uploaded.calibrated).toBe(false);

    const url = await client.getBlueprintUrl(uploaded.id);
    expect(url.startsWith("data:image/png;base64,")).toBe(true);

    const updated = await client.updateBlueprint({
      floor_id: floorId,
      meters_per_px: 0.0085,
      offset_x_m: 1.23456,
      offset_y_m: -0.5,
      rotation_deg: 90,
      opacity: 0.65,
      visible: false,
      locked: true,
      calibrated: true,
    });
    expect(updated.blueprint.meters_per_px).toBe(0.0085);
    expect(updated.blueprint.offset_x_m).toBe(1.235);
    expect(updated.blueprint.offset_y_m).toBe(-0.5);
    expect(updated.blueprint.rotation_deg).toBe(90);
    expect(updated.blueprint.opacity).toBe(0.65);
    expect(updated.blueprint.visible).toBe(false);
    expect(updated.blueprint.locked).toBe(true);
    expect(updated.blueprint.calibrated).toBe(true);

    // Reload from localStorage -> blueprint metadata & preview URL persist
    const reloaded = new MockApiClient({ persist: true });
    const reloadedState = await reloaded.getState();
    const reloadedFloor = reloadedState.data.floors.find((f) => f.id === floorId);
    expect(reloadedFloor?.blueprint).toEqual(updated.blueprint);
    expect(await reloaded.getBlueprintUrl(uploaded.id)).toBe(url);

    // Rejects invalid bounds
    await expect(reloaded.updateBlueprint({ floor_id: floorId, opacity: 0.01 })).rejects.toThrow(
      "opacity",
    );
    await expect(reloaded.updateBlueprint({ floor_id: floorId, meters_per_px: 0 })).rejects.toThrow(
      "meters_per_px",
    );

    // Delete blueprint clears metadata and URL
    await reloaded.deleteBlueprint(floorId);
    const afterDelete = await reloaded.getState();
    expect(afterDelete.data.floors.find((f) => f.id === floorId)?.blueprint).toBeUndefined();
    expect(await reloaded.getBlueprintUrl(uploaded.id)).toBe("");
  });

  it("cleans up old blueprint URL on replace and on floor deletion", async () => {
    const client = new MockApiClient({ persist: false });
    await client.upsertFloor({ floor_id: "floor_extra", name: "Attic" });

    const bp1 = await client.uploadBlueprint("floor_extra", makePngHeaderFile(800, 600));
    const bp2 = await client.uploadBlueprint("floor_extra", makePngHeaderFile(1200, 900));
    expect(await client.getBlueprintUrl(bp1.id)).toBe("");
    expect(await client.getBlueprintUrl(bp2.id)).not.toBe("");

    await client.deleteFloor("floor_extra");
    expect(await client.getBlueprintUrl(bp2.id)).toBe("");
  });

  it("persists core mock state even when blueprint localStorage quota is exceeded", async () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => {
        if (key === "ha_flower_management_mock_blueprints_v1") {
          throw new Error("QuotaExceededError");
        }
        storageMap.set(key, val);
      },
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
    });

    const client = new MockApiClient({ persist: true });
    const floorId = (await client.getState()).data.floors[0]!.id;
    await client.uploadBlueprint(floorId, makePngHeaderFile(1000, 800));
    await client.upsertFloor({ floor_id: "floor_persisted", name: "Sunroom" });

    const reloaded = new MockApiClient({ persist: true });
    const reloadedState = await reloaded.getState();
    expect(reloadedState.data.floors.some((f) => f.id === "floor_persisted")).toBe(true);
  });
});

describe("HaApiClient blueprint HTTP/WS and Blob URL lifecycle", () => {
  let nextBlobId = 0;
  let createdUrls: string[] = [];
  let revokedUrls: string[] = [];
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    nextBlobId = 0;
    createdUrls = [];
    revokedUrls = [];
    URL.createObjectURL = vi.fn(() => {
      const url = `blob:bp-${++nextBlobId}`;
      createdUrls.push(url);
      return url;
    });
    URL.revokeObjectURL = vi.fn((url: string) => {
      revokedUrls.push(url);
    });
  });

  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  });

  it("uploads, deduplicates fetches, updates via WS, and revokes URLs on replace/delete/dispose", async () => {
    const bp1: FloorBlueprint = {
      id: "bp_1",
      filename: "bp_1.webp",
      width_px: 1000,
      height_px: 500,
      meters_per_px: 0.01,
      offset_x_m: 0,
      offset_y_m: 0,
      rotation_deg: 0,
      opacity: 0.45,
      visible: true,
      locked: false,
      calibrated: false,
      uploaded_at: "2026-01-01T00:00:00Z",
    };
    const bp2: FloorBlueprint = { ...bp1, id: "bp_2", filename: "bp_2.webp" };

    const getDeferred = createDeferred<Response>();
    let uploadCount = 0;
    const fetchWithAuth = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "POST" && url.includes("/floors/floor_1/blueprint")) {
        uploadCount += 1;
        return Promise.resolve(makeFakeResponse(true, 201, uploadCount === 1 ? bp1 : bp2));
      }
      if (init?.method === "DELETE") {
        return Promise.resolve(makeFakeResponse(true, 200, { deleted: true }));
      }
      if (url.includes("/blueprints/bp_1")) {
        return getDeferred.promise;
      }
      return Promise.resolve(makeFakeResponse(true, 200));
    });
    const callWS = vi.fn(async () => ({ blueprint: bp1 }));
    const client = new HaApiClient({ callWS, fetchWithAuth } as unknown as HomeAssistant);

    const created1 = await client.uploadBlueprint("floor_1", makePngHeaderFile(1000, 500));
    expect(created1.id).toBe("bp_1");

    // Deduplicated concurrent fetches
    const p1 = client.getBlueprintUrl("bp_1");
    const p2 = client.getBlueprintUrl("bp_1");
    getDeferred.resolve(makeFakeResponse(true, 200));
    const [u1, u2] = await Promise.all([p1, p2]);
    expect(u1).toBe("blob:bp-1");
    expect(u2).toBe("blob:bp-1");

    // WS update sends only defined fields
    await client.updateBlueprint({ floor_id: "floor_1", opacity: 0.7, locked: true });
    expect(callWS).toHaveBeenCalledWith({
      type: "flower_management/update_blueprint",
      floor_id: "floor_1",
      opacity: 0.7,
      locked: true,
    });

    // Replacing floor blueprint revokes previous ObjectURL
    await client.uploadBlueprint("floor_1", makePngHeaderFile(1000, 500));
    expect(revokedUrls).toEqual(["blob:bp-1"]);

    // Fetch bp_2 then deleteBlueprint revokes bp_2
    const u3 = await client.getBlueprintUrl("bp_2");
    expect(u3).toBe("blob:bp-2");
    await client.deleteBlueprint("floor_1");
    expect(revokedUrls).toEqual(["blob:bp-1", "blob:bp-2"]);

    client.dispose();
  });

  it("syncs pre-existing floor blueprints from getState() and subscribe() and revokes on delete/replace", async () => {
    const bpExisting: FloorBlueprint = {
      id: "bp_existing",
      filename: "bp_existing.webp",
      width_px: 1200,
      height_px: 800,
      meters_per_px: 0.008,
      offset_x_m: 0,
      offset_y_m: 0,
      rotation_deg: 0,
      opacity: 0.45,
      visible: true,
      locked: false,
      calibrated: false,
      uploaded_at: "2026-01-01T00:00:00Z",
    };
    const bpRemote: FloorBlueprint = { ...bpExisting, id: "bp_remote", filename: "bp_remote.webp" };

    const makeState = (blueprint?: FloorBlueprint) => ({
      data: {
        schema_version: 1,
        floors: [
          {
            id: "floor_1",
            name: "Ground",
            order: 0,
            wall_height_m: 2.5,
            wall_thickness_m: 0.15,
            vertices: {},
            walls: {},
            rooms: {},
            zones: {},
            ...(blueprint ? { blueprint } : {}),
          },
        ],
        flowers: {},
        placeables: {},
      },
      flower_statuses: {},
      room_statuses: {},
      zone_statuses: {},
      room_climate: {},
      zone_climate: {},
      opening_states: {},
      ai_available: false,
    });

    const pushCallbacks: Array<(msg: unknown) => void> = [];
    const callWS = vi.fn(async () => makeState(bpExisting));
    const fetchWithAuth = vi.fn(() => Promise.resolve(makeFakeResponse(true, 200)));
    const client = new HaApiClient({
      callWS,
      fetchWithAuth,
      connection: {
        subscribeMessage: vi.fn(async (cb: (msg: unknown) => void) => {
          pushCallbacks.push(cb);
          return () => undefined;
        }),
      },
    } as unknown as HomeAssistant);

    // 1. Load pre-existing blueprint via getState() and cache its ObjectURL
    await client.getState();
    const u1 = await client.getBlueprintUrl("bp_existing");
    expect(u1).toBe("blob:bp-1");

    // 2. Subscribe and receive a remote replacement push -> revokes bp_existing
    await client.subscribe(() => undefined);
    pushCallbacks[0]?.(makeState(bpRemote));
    expect(revokedUrls).toEqual(["blob:bp-1"]);
    await expect(client.getBlueprintUrl("bp_existing")).rejects.toThrow("no longer available");

    // 3. Cache bp_remote then deleteBlueprint -> revokes bp_remote
    const u2 = await client.getBlueprintUrl("bp_remote");
    expect(u2).toBe("blob:bp-2");
    await client.deleteBlueprint("floor_1");
    expect(revokedUrls).toEqual(["blob:bp-1", "blob:bp-2"]);

    client.dispose();
  });
});
