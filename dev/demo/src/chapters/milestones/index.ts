import type { DemoChapter } from "../../types.ts";

/**
 * Registry of on-demand GitHub Milestone highlight chapters.
 * New milestone chapters are authored by the `demo-video` skill under
 * `dev/demo/src/chapters/milestones/<version>-<slug>.ts` and registered here.
 */
export const MILESTONE_CHAPTERS: Record<string, DemoChapter> = {};
