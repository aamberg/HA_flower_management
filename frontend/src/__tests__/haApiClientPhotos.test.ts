import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HaApiClient } from "../api/HaApiClient";
import type { HomeAssistant } from "../api/types";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeFakeResponse(ok = true, status = 200): Response {
  return {
    ok,
    status,
    blob: async () => new Blob(["fake-webp"], { type: "image/webp" }),
    json: async () => ({}),
  } as unknown as Response;
}

describe("HaApiClient photo fetch deduplication and Blob URL lifecycle", () => {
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
      const url = `blob:test-${++nextBlobId}`;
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

  it("deduplicates concurrent getPhotoUrl calls into 1 HTTP request and 1 ObjectURL", async () => {
    const deferred = createDeferred<Response>();
    const fetchWithAuth = vi.fn(() => deferred.promise);
    const client = new HaApiClient({
      callWS: vi.fn(),
      fetchWithAuth,
    } as unknown as HomeAssistant);

    const p1 = client.getPhotoUrl("photo-1", "thumb");
    const p2 = client.getPhotoUrl("photo-1", "thumb");
    const p3 = client.getPhotoUrl("photo-1", "thumb");

    expect(fetchWithAuth).toHaveBeenCalledTimes(1);

    deferred.resolve(makeFakeResponse());
    const [u1, u2, u3] = await Promise.all([p1, p2, p3]);

    expect(u1).toBe("blob:test-1");
    expect(u2).toBe("blob:test-1");
    expect(u3).toBe("blob:test-1");
    expect(createdUrls).toEqual(["blob:test-1"]);
    expect(revokedUrls).toEqual([]);

    // Subsequent call hits cache with zero extra requests
    const u4 = await client.getPhotoUrl("photo-1", "thumb");
    expect(u4).toBe("blob:test-1");
    expect(fetchWithAuth).toHaveBeenCalledTimes(1);
    expect(createdUrls).toEqual(["blob:test-1"]);
  });

  it("never caches a zombie ObjectURL when deletePhoto completes during an in-flight fetch", async () => {
    const fetchDeferred = createDeferred<Response>();
    const fetchWithAuth = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return Promise.resolve(makeFakeResponse(true, 200));
      }
      if (url.includes("/photos/photo-del")) {
        return fetchDeferred.promise;
      }
      return Promise.resolve(makeFakeResponse(true, 200));
    });
    const client = new HaApiClient({
      callWS: vi.fn(),
      fetchWithAuth,
    } as unknown as HomeAssistant);

    const inFlight = client.getPhotoUrl("photo-del", "thumb");
    await client.deletePhoto("photo-del");

    // In-flight fetch resolves AFTER deletePhoto completed
    fetchDeferred.resolve(makeFakeResponse(true, 200));
    await expect(inFlight).rejects.toThrow("was deleted while loading");

    // Zero leaked ObjectURLs created
    expect(createdUrls).toEqual([]);
    // Subsequent requests fail immediately without issuing HTTP requests
    await expect(client.getPhotoUrl("photo-del", "thumb")).rejects.toThrow("no longer available");
    expect(fetchWithAuth).toHaveBeenCalledTimes(2); // 1 GET + 1 DELETE only
  });

  it("revokes cached full and thumb URLs on deletePhoto and dispose", async () => {
    const fetchWithAuth = vi.fn(() => Promise.resolve(makeFakeResponse(true, 200)));
    const client = new HaApiClient({
      callWS: vi.fn(),
      fetchWithAuth,
    } as unknown as HomeAssistant);

    const uFull = await client.getPhotoUrl("p1", "full");
    const uThumb = await client.getPhotoUrl("p1", "thumb");
    const uOther = await client.getPhotoUrl("p2", "thumb");

    await client.deletePhoto("p1");
    expect(revokedUrls).toEqual([uFull, uThumb]);

    client.dispose();
    expect(revokedUrls).toEqual([uFull, uThumb, uOther]);
  });

  it("clears in-flight entry on fetch error so a subsequent retry can succeed", async () => {
    let attempt = 0;
    const fetchWithAuth = vi.fn(() => {
      attempt += 1;
      if (attempt === 1) {
        return Promise.resolve(makeFakeResponse(false, 500));
      }
      return Promise.resolve(makeFakeResponse(true, 200));
    });
    const client = new HaApiClient({
      callWS: vi.fn(),
      fetchWithAuth,
    } as unknown as HomeAssistant);

    await expect(client.getPhotoUrl("p-retry", "thumb")).rejects.toThrow("500");
    const url = await client.getPhotoUrl("p-retry", "thumb");
    expect(url).toBe("blob:test-1");
    expect(fetchWithAuth).toHaveBeenCalledTimes(2);
  });
});
