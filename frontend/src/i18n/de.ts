import type { TranslationKey } from "./en";
import { deCore } from "./de/core";
import { deEditor } from "./de/editor";
import { deFurniture } from "./de/furniture";
import { deInspector } from "./de/inspector";
import { dePlant } from "./de/plant";
import { deScene3d } from "./de/scene3d";
import { deCare } from "./de/care";
import { deBackup } from "./de/backup";
import { deSitter } from "./de/sitter";

export const de: Record<TranslationKey, string> = {
  ...deCore,
  ...deEditor,
  ...deFurniture,
  ...deInspector,
  ...dePlant,
  ...deScene3d,
  ...deCare,
  ...deBackup,
  ...deSitter,
};
