import type { DemoChapter } from "../../types.ts";
import { v085FlowerAiChapter } from "./v0.8.5-flower-ai.ts";

/**
 * Registry of on-demand GitHub Milestone highlight chapters.
 * New milestone chapters are authored by the `demo-video` skill under
 * `dev/demo/src/chapters/milestones/<version>-<slug>.ts` and registered here.
 */
export const MILESTONE_CHAPTERS: Record<string, DemoChapter> = {
  "v0.8.5": v085FlowerAiChapter,
};
