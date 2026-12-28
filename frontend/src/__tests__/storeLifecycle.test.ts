import { describe, expect, it, vi } from "vitest";
import { HaApiClient } from "../api/HaApiClient";
import type { FlowerManagementStatePayload, HomeAssistant } from "../api/types";
import {
  MutationErrorTracker,
  PayloadSyncGuard,
  startStoreConnection,
} from "../state/storeLifecycle";

function makePayload(tag: string): FlowerManagementStatePayload {
  return {
    data: {
      schema_version: 1,
      floors: [
        {
          id: "floor-1",
          name: tag,
          order: 0,
          wall_height_m: 2.5,
          wall_thickness_m: 0.15,
          vertices: {},
          walls: {},
          rooms: {},
          zones: {},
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
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("PayloadSyncGuard", () => {
  it("prevents stale getState() responses from overwriting newer WS pushes", () => {
    const guard = new PayloadSyncGuard();
    const req1 = guard.beginRequest();
    guard.acceptPush();

    expect(guard.shouldApply(req1)).toBe(false);

    const req2 = guard.beginRequest();
    expect(guard.shouldApply(req2)).toBe(true);
  });

  it("prevents out-of-order concurrent requests from overwriting newer responses", () => {
    const guard = new PayloadSyncGuard();
    const olderReq = guard.beginRequest();
    const newerReq = guard.beginRequest();

    expect(guard.shouldApply(newerReq)).toBe(true);
    expect(guard.shouldApply(olderReq)).toBe(false);
  });
});

describe("MutationErrorTracker", () => {
  it("preserves an active error when a concurrent mutation succeeds", () => {
    const tracker = new MutationErrorTracker();
    const opA = tracker.beginOperation();
    const opB = tracker.beginOperation();
    expect(opA).toBeLessThan(opB);

    const errA = tracker.createError("Mutation A failed");
    // opB started before errA was recorded, so opB succeeding must not clobber errA
    expect(tracker.clearOnSuccess(errA, opB)).toBe(errA);
  });

  it("clears an active error when a subsequent mutation started after the error succeeds", () => {
    const tracker = new MutationErrorTracker();
    const errA = tracker.createError("Mutation A failed");
    const opRetry = tracker.beginOperation();

    expect(tracker.clearOnSuccess(errA, opRetry)).toBeNull();
  });
});

describe("startStoreConnection", () => {
  it("immediately unsubscribes if disposed while client.subscribe() is still pending", async () => {
    const subDeferred = deferred<() => void>();
    const unsubSpy = vi.fn();
    const onPayload = vi.fn();
    const onReady = vi.fn();
    const onError = vi.fn();
    const syncGuard = new PayloadSyncGuard();

    const session = startStoreConnection({
      getState: async () => makePayload("initial"),
      subscribe: () => subDeferred.promise,
      syncGuard,
      onPayload,
      onReady,
      onError,
    });

    // Wait for getState() to resolve and subscribe() to start
    await Promise.resolve();
    await Promise.resolve();
    expect(onReady).toHaveBeenCalledTimes(1);

    // Unmount while subscribe() is still pending
    session.dispose();
    expect(unsubSpy).not.toHaveBeenCalled();

    // Now subscribe() resolves: cleanup must invoke unsubSpy immediately
    subDeferred.resolve(unsubSpy);
    await Promise.resolve();
    await Promise.resolve();
    expect(unsubSpy).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports initial getState() error without calling onReady or subscribe()", async () => {
    const subscribeSpy = vi.fn();
    const onReady = vi.fn();
    const onError = vi.fn();
    const syncGuard = new PayloadSyncGuard();

    startStoreConnection({
      getState: async () => {
        throw new Error("WS disconnected");
      },
      subscribe: subscribeSpy,
      syncGuard,
      onPayload: vi.fn(),
      onReady,
      onError,
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onReady).not.toHaveBeenCalled();
    expect(subscribeSpy).not.toHaveBeenCalled();
  });

  it("advances PayloadSyncGuard on WS push so an older in-flight getState() cannot overwrite it", async () => {
    const pushHolder: { cb: ((p: FlowerManagementStatePayload) => void) | null } = { cb: null };
    const appliedNames: string[] = [];
    const syncGuard = new PayloadSyncGuard();

    const session = startStoreConnection({
      getState: async () => makePayload("initial"),
      subscribe: async (cb) => {
        pushHolder.cb = cb;
        return () => undefined;
      },
      syncGuard,
      onPayload: (p) => appliedNames.push(p.data.floors[0]!.name),
      onReady: vi.fn(),
      onError: vi.fn(),
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(appliedNames).toEqual(["initial"]);

    // Simulate a getState() started before a WS push arrives
    const staleReq = syncGuard.beginRequest();
    pushHolder.cb?.(makePayload("ws-newer"));
    expect(appliedNames).toEqual(["initial", "ws-newer"]);

    // Stale getState() resolves after WS push -> rejected
    expect(syncGuard.shouldApply(staleReq)).toBe(false);
    session.dispose();
  });
});

describe("HaApiClient subscription lifecycle", () => {
  it("retries WS subscription automatically when hass.connection arrives via setHass()", async () => {
    const hassWithoutConn: HomeAssistant = {
      callWS: vi.fn(),
    };
    const client = new HaApiClient(hassWithoutConn);
    const received: string[] = [];

    const unsub = await client.subscribe((payload) => {
      received.push(payload.data.floors[0]!.name);
    });

    // Later, hass.connection becomes available
    const callbackHolder: { cb: ((msg: unknown) => void) | null } = { cb: null };
    const realUnsub = vi.fn();
    let subscribeCalls = 0;
    const subscribeMessage = async <T = unknown>(callback: (msg: T) => void) => {
      subscribeCalls += 1;
      callbackHolder.cb = callback as (msg: unknown) => void;
      return realUnsub;
    };

    client.setHass({
      callWS: vi.fn(),
      connection: { subscribeMessage },
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(subscribeCalls).toBe(1);

    callbackHolder.cb?.(makePayload("from-late-connection"));
    expect(received).toEqual(["from-late-connection"]);

    unsub();
    expect(realUnsub).toHaveBeenCalledTimes(1);
    client.dispose();
  });

  it("unsubscribes cleanly if cancelled while a late setHass() subscription is in flight", async () => {
    const client = new HaApiClient({ callWS: vi.fn() });
    const unsub = await client.subscribe(vi.fn());

    const subDeferred = deferred<() => void>();
    const realUnsub = vi.fn();
    client.setHass({
      callWS: vi.fn(),
      connection: {
        subscribeMessage: () => subDeferred.promise,
      },
    });

    // Cancel while subscribeMessage is pending
    unsub();
    subDeferred.resolve(realUnsub);
    await Promise.resolve();
    await Promise.resolve();

    expect(realUnsub).toHaveBeenCalledTimes(1);
    client.dispose();
  });
});
