import { useEffect, useRef, useState } from "react";
import { Check, Droplets } from "lucide-react";

export type WaterButtonPhase = "idle" | "filling" | "splashing" | "fading";

export const WATER_FILL_MS = 950;
export const WATER_SPLASH_HOLD_MS = 1000;
export const WATER_FADE_MS = 350;

export interface WaterSequenceTimers {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

export interface StartWaterSequenceOptions {
  onWater: () => Promise<void> | void;
  onPhase: (phase: WaterButtonPhase) => void;
  reducedMotion: boolean;
  timers?: WaterSequenceTimers;
}

const DEFAULT_TIMERS: WaterSequenceTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

/**
 * Pure async/timer sequence controller for WaterNowButton.
 * Returns a `cancel()` function that aborts pending timers and ignores stale resolutions.
 */
export function startWaterSequence({
  onWater,
  onPhase,
  reducedMotion,
  timers = DEFAULT_TIMERS,
}: StartWaterSequenceOptions): () => void {
  let cancelled = false;
  const activeTimers: ReturnType<typeof setTimeout>[] = [];

  const clearAll = () => {
    for (const id of activeTimers) {
      timers.clearTimeout(id);
    }
    activeTimers.length = 0;
  };

  const schedule = (fn: () => void, ms: number) => {
    const id = timers.setTimeout(() => {
      if (!cancelled) fn();
    }, ms);
    activeTimers.push(id);
  };

  let waterPromise: Promise<void>;
  try {
    waterPromise = Promise.resolve(onWater());
  } catch (err) {
    waterPromise = Promise.reject(err);
  }

  if (reducedMotion) {
    onPhase("splashing");
    waterPromise.then(
      () => {
        if (cancelled) return;
        schedule(() => onPhase("idle"), WATER_SPLASH_HOLD_MS);
      },
      () => {
        if (cancelled) return;
        clearAll();
        onPhase("idle");
      },
    );
  } else {
    onPhase("filling");
    const fillDelay = new Promise<void>((resolve) => {
      schedule(resolve, WATER_FILL_MS);
    });

    Promise.all([waterPromise, fillDelay]).then(
      () => {
        if (cancelled) return;
        onPhase("splashing");
        schedule(() => {
          onPhase("fading");
          schedule(() => {
            onPhase("idle");
          }, WATER_FADE_MS);
        }, WATER_SPLASH_HOLD_MS);
      },
      () => {
        if (cancelled) return;
        clearAll();
        onPhase("idle");
      },
    );
  }

  return () => {
    cancelled = true;
    clearAll();
  };
}

interface DropletSpec {
  id: number;
  left: string;
  top: string;
  dx: string;
  dy: string;
  size: string;
  delay: string;
  rot: string;
}

const DROPLETS: readonly DropletSpec[] = [
  {
    id: 0,
    left: "96%",
    top: "24%",
    dx: "18px",
    dy: "-16px",
    size: "6px",
    delay: "0ms",
    rot: "-35deg",
  },
  {
    id: 1,
    left: "99%",
    top: "48%",
    dx: "22px",
    dy: "-4px",
    size: "7px",
    delay: "25ms",
    rot: "-8deg",
  },
  {
    id: 2,
    left: "96%",
    top: "74%",
    dx: "17px",
    dy: "15px",
    size: "5px",
    delay: "15ms",
    rot: "38deg",
  },
  {
    id: 3,
    left: "84%",
    top: "6%",
    dx: "10px",
    dy: "-18px",
    size: "5px",
    delay: "40ms",
    rot: "-60deg",
  },
  {
    id: 4,
    left: "86%",
    top: "94%",
    dx: "11px",
    dy: "17px",
    size: "6px",
    delay: "30ms",
    rot: "55deg",
  },
  {
    id: 5,
    left: "66%",
    top: "4%",
    dx: "-4px",
    dy: "-15px",
    size: "5px",
    delay: "55ms",
    rot: "-100deg",
  },
  {
    id: 6,
    left: "70%",
    top: "96%",
    dx: "2px",
    dy: "14px",
    size: "4px",
    delay: "50ms",
    rot: "82deg",
  },
  {
    id: 7,
    left: "100%",
    top: "60%",
    dx: "14px",
    dy: "8px",
    size: "4px",
    delay: "60ms",
    rot: "25deg",
  },
];

export interface WaterNowButtonProps {
  /** Resets animation state when the target flower changes. */
  resetKey: string;
  /** Idle label (e.g. "Watered Now" / "Jetzt gegossen"). */
  label: string;
  /** Confirmation label shown after the splash (e.g. "Watered!" / "Gegossen!"). */
  doneLabel: string;
  /** Triggered immediately on click. If it rejects, the animation resets cleanly. */
  onWater: () => Promise<void> | void;
  /** Additional button classes (e.g. "fm-btn-primary fm-drawer-action-water"). */
  className?: string;
  /** Icon size in px (defaults to 14). */
  iconSize?: number;
  /** External disabled state. */
  disabled?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function WaterNowButton({
  resetKey,
  label,
  doneLabel,
  onWater,
  className = "",
  iconSize = 14,
  disabled = false,
}: WaterNowButtonProps) {
  const [phase, setPhase] = useState<WaterButtonPhase>("idle");
  const cancelRef = useRef<(() => void) | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset button animation phase whenever resetKey changes
  useEffect(() => {
    cancelRef.current?.();
    cancelRef.current = null;
    setPhase("idle");
  }, [resetKey]);

  useEffect(() => {
    return () => {
      cancelRef.current?.();
      cancelRef.current = null;
    };
  }, []);

  const handleClick = () => {
    if (disabled || phase !== "idle") return;
    cancelRef.current?.();
    cancelRef.current = startWaterSequence({
      onWater,
      onPhase: (next) => {
        if (next === "idle") {
          cancelRef.current = null;
        }
        setPhase(next);
      },
      reducedMotion: prefersReducedMotion(),
    });
  };

  const isConfirmed = phase === "splashing";
  const isBusy = phase !== "idle";

  return (
    <button
      type="button"
      className={`fm-btn fm-water-btn fm-water-btn--${phase} ${className}`.trim()}
      data-water-phase={phase}
      aria-busy={isBusy || undefined}
      disabled={disabled}
      onClick={handleClick}
    >
      <span className="fm-water-btn-clip" aria-hidden="true">
        <span className="fm-water-fill">
          <svg
            className="fm-water-wave"
            viewBox="0 0 24 80"
            preserveAspectRatio="none"
            focusable="false"
          >
            <path d="M0 0 H10 C22 14, 2 26, 12 40 C22 54, 2 66, 10 80 H0 Z" />
          </svg>
        </span>
      </span>

      {phase === "splashing" && (
        <>
          <span className="fm-water-ripple" aria-hidden="true" />
          <span className="fm-water-droplets" aria-hidden="true">
            {DROPLETS.map((drop) => (
              <span
                key={drop.id}
                className="fm-water-droplet"
                style={
                  {
                    left: drop.left,
                    top: drop.top,
                    width: drop.size,
                    height: drop.size,
                    "--fm-drop-dx": drop.dx,
                    "--fm-drop-dy": drop.dy,
                    "--fm-drop-delay": drop.delay,
                    "--fm-drop-rot": drop.rot,
                  } as React.CSSProperties
                }
              />
            ))}
          </span>
        </>
      )}

      <span className="fm-water-btn-content">
        {isConfirmed ? (
          <Check size={iconSize} className="fm-water-icon-check" aria-hidden="true" />
        ) : (
          <Droplets size={iconSize} aria-hidden="true" />
        )}
        <span>{isConfirmed ? doneLabel : label}</span>
      </span>
    </button>
  );
}
