import type { DemoChapter } from "../types.ts";
import { editor2dChapter } from "./01-2d-editor.ts";
import { scene3dChapter } from "./02-3d-view.ts";
import { carePhotosChapter } from "./03-care-photos.ts";
import { askAiChapter } from "./04-ask-ai.ts";
import { themesI18nChapter } from "./05-themes-i18n.ts";

export const EVERGREEN_CHAPTERS: DemoChapter[] = [
  editor2dChapter,
  scene3dChapter,
  carePhotosChapter,
  askAiChapter,
  themesI18nChapter,
];
