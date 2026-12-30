import { enCore } from "./en/core";
import { enEditor } from "./en/editor";
import { enFurniture } from "./en/furniture";
import { enInspector } from "./en/inspector";
import { enPlant } from "./en/plant";
import { enScene3d } from "./en/scene3d";
import { enCare } from "./en/care";
import { enBackup } from "./en/backup";
import { enSitter } from "./en/sitter";

export const en = {
  ...enCore,
  ...enEditor,
  ...enFurniture,
  ...enInspector,
  ...enPlant,
  ...enScene3d,
  ...enCare,
  ...enBackup,
  ...enSitter,
} as const;

export type TranslationKey = keyof typeof en;
