export interface TriggerIframePrintOptions {
  html: string;
  doc?: Document;
  win?: Window;
  restoreFocusTo?: HTMLElement | null;
  onFinished: () => void;
  onEscape?: () => void;
  loadTimeoutMs?: number;
  postReturnCleanupMs?: number;
  focusCleanupDelayMs?: number;
  hardFallbackMs?: number;
}

export interface ActivePrintSession {
  cancel: () => void;
}

const DEFAULT_LOAD_TIMEOUT_MS = 10_000;
const DEFAULT_POST_RETURN_CLEANUP_MS = 1_500;
const DEFAULT_FOCUS_CLEANUP_DELAY_MS = 400;
const DEFAULT_HARD_FALLBACK_MS = 12_000;

/**
 * Mount a hidden, script-blocked same-origin iframe, print its strictly escaped HTML,
 * and guarantee timely cleanup even when browsers suppress `afterprint` (e.g. Chrome
 * Save as PDF inside a sandboxed `srcdoc` iframe) or trap focus inside the iframe.
 */
export function triggerIframePrint({
  html,
  doc = document,
  win = window,
  restoreFocusTo = null,
  onFinished,
  onEscape,
  loadTimeoutMs = DEFAULT_LOAD_TIMEOUT_MS,
  postReturnCleanupMs = DEFAULT_POST_RETURN_CLEANUP_MS,
  focusCleanupDelayMs = DEFAULT_FOCUS_CLEANUP_DELAY_MS,
  hardFallbackMs = DEFAULT_HARD_FALLBACK_MS,
}: TriggerIframePrintOptions): ActivePrintSession {
  const iframe = doc.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-same-origin allow-modals");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("tabindex", "-1");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  let finished = false;
  let removed = false;
  let frameWin: Window | null = null;
  let loadTimer: ReturnType<typeof setTimeout> | null = null;
  let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  let hardTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = (timer: ReturnType<typeof setTimeout> | null) => {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  };

  const restoreFocus = () => {
    if (restoreFocusTo && typeof restoreFocusTo.focus === "function") {
      try {
        restoreFocusTo.focus();
      } catch {
        // ignore focus errors on detached elements
      }
    }
  };

  const handleFrameKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    event.preventDefault();
    cancel();
    onEscape?.();
  };

  const detachListeners = () => {
    win.removeEventListener("afterprint", handleAfterPrint);
    win.removeEventListener("focus", handleWindowFocus);
    if (frameWin) {
      try {
        frameWin.removeEventListener("afterprint", handleAfterPrint);
        frameWin.removeEventListener("keydown", handleFrameKeyDown, true);
      } catch {
        // frame may already be detached
      }
    }
  };

  const finishState = () => {
    if (finished) return;
    finished = true;
    clearTimer(loadTimer);
    loadTimer = null;
    onFinished();
  };

  const removeFrame = () => {
    if (removed) return;
    removed = true;
    clearTimer(loadTimer);
    clearTimer(cleanupTimer);
    clearTimer(hardTimer);
    loadTimer = null;
    cleanupTimer = null;
    hardTimer = null;
    detachListeners();
    iframe.remove();
  };

  const scheduleCleanup = (delayMs: number) => {
    if (removed) return;
    clearTimer(cleanupTimer);
    cleanupTimer = globalThis.setTimeout(() => {
      finishState();
      restoreFocus();
      removeFrame();
    }, delayMs);
  };

  const handleAfterPrint = () => {
    finishState();
    restoreFocus();
    removeFrame();
  };

  const handleWindowFocus = () => {
    if (!finished) {
      finishState();
      restoreFocus();
    }
    scheduleCleanup(focusCleanupDelayMs);
  };

  const cancel = () => {
    finishState();
    removeFrame();
  };

  iframe.addEventListener(
    "error",
    () => {
      cancel();
    },
    { once: true },
  );

  iframe.addEventListener(
    "load",
    () => {
      if (removed) return;
      clearTimer(loadTimer);
      loadTimer = null;

      let targetWin: Window | null = null;
      try {
        targetWin = iframe.contentWindow;
      } catch {
        cancel();
        return;
      }
      if (!targetWin) {
        cancel();
        return;
      }
      frameWin = targetWin;

      // Attach listeners on both parent and iframe because browsers differ on where
      // `afterprint` and post-print `focus` events fire for sandboxed `srcdoc` iframes.
      win.addEventListener("afterprint", handleAfterPrint, { once: true });
      win.addEventListener("focus", handleWindowFocus, { once: true });
      try {
        targetWin.addEventListener("afterprint", handleAfterPrint, { once: true });
        targetWin.addEventListener("keydown", handleFrameKeyDown, true);
      } catch {
        // continue gracefully even if iframe refuses listeners
      }

      hardTimer = globalThis.setTimeout(() => {
        handleAfterPrint();
      }, hardFallbackMs);

      try {
        targetWin.focus();
        targetWin.print();
      } catch {
        handleAfterPrint();
        return;
      }

      // Desktop browsers with synchronous print dialogs return here immediately after
      // the user prints or saves PDF (even if `afterprint` never fires).
      if (doc.hasFocus()) {
        finishState();
        restoreFocus();
        scheduleCleanup(postReturnCleanupMs);
      }
    },
    { once: true },
  );

  loadTimer = globalThis.setTimeout(() => {
    cancel();
  }, loadTimeoutMs);

  // Assign `srcdoc` and append ONLY after attaching `load`/`error` listeners.
  iframe.srcdoc = html;
  doc.body.appendChild(iframe);

  return { cancel };
}
