import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  startWaterSequence,
  WATER_FADE_MS,
  WATER_FILL_MS,
  WATER_SPLASH_HOLD_MS,
  type WaterButtonPhase,
} from "../components/plant/WaterNowButton";

describe("startWaterSequence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("progresses through filling -> splashing -> fading -> idle on success", async () => {
    const phases: WaterButtonPhase[] = [];
    const onWater = vi.fn().mockResolvedValue(undefined);

    startWaterSequence({
      onWater,
      onPhase: (p) => phases.push(p),
      reducedMotion: false,
    });

    expect(phases).toEqual(["filling"]);
    expect(onWater).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(WATER_FILL_MS);
    expect(phases).toEqual(["filling", "splashing"]);

    await vi.advanceTimersByTimeAsync(WATER_SPLASH_HOLD_MS);
    expect(phases).toEqual(["filling", "splashing", "fading"]);

    await vi.advanceTimersByTimeAsync(WATER_FADE_MS);
    expect(phases).toEqual(["filling", "splashing", "fading", "idle"]);
  });

  it("waits for a slow onWater promise before entering splashing", async () => {
    const phases: WaterButtonPhase[] = [];
    let resolveWater!: () => void;
    const onWater = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveWater = resolve;
        }),
    );

    startWaterSequence({
      onWater,
      onPhase: (p) => phases.push(p),
      reducedMotion: false,
    });

    await vi.advanceTimersByTimeAsync(WATER_FILL_MS + 500);
    expect(phases).toEqual(["filling"]);

    resolveWater();
    await vi.advanceTimersByTimeAsync(0);
    expect(phases).toEqual(["filling", "splashing"]);
  });

  it("aborts and resets to idle when onWater rejects", async () => {
    const phases: WaterButtonPhase[] = [];
    const onWater = vi.fn().mockRejectedValue(new Error("network down"));

    startWaterSequence({
      onWater,
      onPhase: (p) => phases.push(p),
      reducedMotion: false,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(phases).toEqual(["filling", "idle"]);

    await vi.advanceTimersByTimeAsync(WATER_FILL_MS + WATER_SPLASH_HOLD_MS);
    expect(phases).toEqual(["filling", "idle"]);
  });

  it("skips filling and fading when prefers-reduced-motion is enabled", async () => {
    const phases: WaterButtonPhase[] = [];
    const onWater = vi.fn().mockResolvedValue(undefined);

    startWaterSequence({
      onWater,
      onPhase: (p) => phases.push(p),
      reducedMotion: true,
    });

    expect(phases).toEqual(["splashing"]);

    await vi.advanceTimersByTimeAsync(WATER_SPLASH_HOLD_MS);
    expect(phases).toEqual(["splashing", "idle"]);
  });

  it("cancels cleanly without emitting further phases", async () => {
    const phases: WaterButtonPhase[] = [];
    const onWater = vi.fn().mockResolvedValue(undefined);

    const cancel = startWaterSequence({
      onWater,
      onPhase: (p) => phases.push(p),
      reducedMotion: false,
    });

    expect(phases).toEqual(["filling"]);
    cancel();

    await vi.advanceTimersByTimeAsync(
      WATER_FILL_MS + WATER_SPLASH_HOLD_MS + WATER_FADE_MS,
    );
    expect(phases).toEqual(["filling"]);
  });
});
