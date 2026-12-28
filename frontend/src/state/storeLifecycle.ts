import type { FlowerManagementStatePayload } from "../api/types";

export type StoreLoadState = "loading" | "ready" | "error";

/**
 * Monotonic sequence guard preventing stale `getState()` or out-of-order
 * mutation responses from overwriting newer WebSocket state pushes.
 */
export class PayloadSyncGuard {
  private seq = 0;
  private lastAppliedSeq = 0;

  /** Capture a sequence token before starting an async state fetch/mutation. */
  public beginRequest(): number {
    this.seq += 1;
    return this.seq;
  }

  /**
   * Advance the sequence for a live WebSocket push.
   * Live pushes always supersede any in-flight request started earlier.
   */
  public acceptPush(): number {
    this.seq += 1;
    this.lastAppliedSeq = this.seq;
    return this.seq;
  }

  /**
   * Returns true if the response for `requestSeq` is at least as fresh as the
   * latest applied payload, advancing `lastAppliedSeq`.
   */
  public shouldApply(requestSeq: number): boolean {
    if (requestSeq < this.lastAppliedSeq) {
      return false;
    }
    this.lastAppliedSeq = requestSeq;
    return true;
  }
}

export interface StoreErrorRecord {
  message: string;
  recordedAtSeq: number;
}

/**
 * Prevents concurrent mutations from clobbering each other's error messages:
 * - Starting a mutation never wipes an active error.
 * - Completing a mutation clears an active error only if that mutation started
 *   *after* the error was recorded (i.e. a subsequent user action succeeded).
 */
export class MutationErrorTracker {
  private seq = 0;

  public beginOperation(): number {
    this.seq += 1;
    return this.seq;
  }

  public createError(message: string): StoreErrorRecord {
    this.seq += 1;
    return { message, recordedAtSeq: this.seq };
  }

  public clearOnSuccess(
    current: StoreErrorRecord | null,
    operationStartSeq: number,
  ): StoreErrorRecord | null {
    if (!current) return null;
    return operationStartSeq > current.recordedAtSeq ? null : current;
  }
}

export interface StoreConnectionSession {
  dispose: () => void;
}

/**
 * Runs the initial `getState()` + `subscribe()` lifecycle with strict unmount
 * cancellation checks both before AND after `await client.subscribe(...)` so
 * unmounting while `subscribe()` is pending immediately unsubscribes and never
 * leaks a listener.
 */
export function startStoreConnection(opts: {
  getState: () => Promise<FlowerManagementStatePayload>;
  subscribe: (onUpdate: (payload: FlowerManagementStatePayload) => void) => Promise<() => void>;
  syncGuard: PayloadSyncGuard;
  onPayload: (payload: FlowerManagementStatePayload) => void;
  onReady: () => void;
  onError: (err: unknown) => void;
}): StoreConnectionSession {
  let active = true;
  let unsubscribe: (() => void) | undefined;

  void (async () => {
    try {
      const requestSeq = opts.syncGuard.beginRequest();
      const payload = await opts.getState();
      if (!active) return;
      if (opts.syncGuard.shouldApply(requestSeq)) {
        opts.onPayload(payload);
      }
      opts.onReady();

      const unsub = await opts.subscribe((next) => {
        if (!active) return;
        opts.syncGuard.acceptPush();
        opts.onPayload(next);
      });
      if (!active) {
        unsub();
        return;
      }
      unsubscribe = unsub;
    } catch (err) {
      if (!active) return;
      opts.onError(err);
    }
  })();

  return {
    dispose: () => {
      active = false;
      unsubscribe?.();
      unsubscribe = undefined;
    },
  };
}
