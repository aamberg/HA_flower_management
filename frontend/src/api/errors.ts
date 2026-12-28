/**
 * Extracts a human-readable error message from any thrown value.
 *
 * Home Assistant's `hass.callWS(...)` rejects with plain `{ code, message }`
 * objects rather than `Error` instances, which would otherwise stringify to
 * `"[object Object]"`.
 */
export function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message || err.name || "Unknown error";
  }
  if (typeof err === "string") {
    return err;
  }
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === "string" && obj.message.trim().length > 0) {
      return obj.message.trim();
    }
    if (obj.error && typeof obj.error === "object") {
      const nestedMsg = (obj.error as Record<string, unknown>).message;
      if (typeof nestedMsg === "string" && nestedMsg.trim().length > 0) {
        return nestedMsg.trim();
      }
    }
    if (typeof obj.code === "string" && obj.code.trim().length > 0) {
      return obj.code.trim();
    }
    try {
      const json = JSON.stringify(err);
      if (json && json !== "{}") {
        return json;
      }
    } catch {
      // Fall through to String(err) for circular objects
    }
  }
  return String(err);
}
