import type { Locator, Page } from "playwright";

export type DemoLang = "en" | "de";
export type DemoTheme = "light" | "dark";

export interface Point {
  x: number;
  y: number;
}

export interface DemoChapterContext {
  page: Page;
  lang: DemoLang;
  pause: (ms: number) => Promise<void>;
  moveToPoint: (x: number, y: number, durationMs?: number) => Promise<void>;
  moveTo: (locator: Locator, durationMs?: number) => Promise<Point>;
  clickSmooth: (locator: Locator, options?: { durationMs?: number; pauseAfterMs?: number }) => Promise<void>;
  dragSmooth: (from: Point, to: Point, options?: { steps?: number; stepDelayMs?: number }) => Promise<void>;
  showCaption: (title: string, subtitle?: string) => Promise<void>;
  hideCaption: () => Promise<void>;
  ensureLang: (lang: DemoLang) => Promise<void>;
  ensureTheme: (theme: DemoTheme) => Promise<void>;
  selectTopTab: (index: 0 | 1 | 2) => Promise<void>;
}

export interface DemoChapter {
  id: string;
  title: Record<DemoLang, string>;
  subtitle: Record<DemoLang, string>;
  /** Seconds to trim from the start of the raw recording (initial blank/load frames). */
  trimStartSec?: number;
  run: (ctx: DemoChapterContext) => Promise<void>;
}
