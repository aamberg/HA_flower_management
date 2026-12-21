import type { TranslationKey } from "./en";

export const de: Record<TranslationKey, string> = {
  "app.title": "Pflanzenverwaltung",
  "app.loading": "Grundriss wird geladen…",
  "app.errorPrefix": "Fehler:",
  "app.devBadge": "Dev-Modus",

  "views.editor": "Editor",
  "views.3d": "3D-Ansicht",
  "views.pixel": "Pixel",

  "floors.label": "Etage",
  "floors.add": "Etage hinzufügen",
  "floors.newNamePrompt": "Name der neuen Etage",
  "floors.defaultNewName": "Obergeschoss",

  "status.ok": "Versorgt",
  "status.due_soon": "Bald fällig",
  "status.overdue": "Gießen nötig",
  "status.unknown": "Unkonfiguriert",
  "status.empty": "Keine Pflanzen",
  "status.lowMoisture": "Geringe Bodenfeuchte",

  "theme.light": "Hell",
  "theme.dark": "Dunkel",
  "theme.toggleAria": "Helles oder dunkles Design umschalten",
  "lang.toggleAria": "Sprache wechseln",

  "shell.editorTitle": "2D-Grundriss-Editor",
  "shell.editorSubtitle":
    "Interaktiver 2D-Wand- & Raum-Editor (in Metern) folgt in Phase 2. Live-Etagen- & Pflanzendaten sind unten verbunden.",
  "shell.3dTitle": "3D-Architekturansicht",
  "shell.3dSubtitle":
    "Three.js-3D-Szene mit 2,5 m hohen Wänden und dynamischem 80% → 30% Raumausschnitt folgt in Phase 4.",
  "shell.pixelTitle": "Pixel-Szene",
  "shell.pixelSubtitle":
    "Echtzeit-Pixel-Art-Post-Processing über der gemeinsamen 3D-Szene folgt in Phase 5.",

  "summary.rooms": "Räume",
  "summary.plants": "Pflanzen",
  "summary.walls": "Wände",
  "summary.unassigned": "Außerhalb von Räumen",
  "summary.waterNow": "Jetzt gegossen",
  "summary.noRooms": "Noch keine Räume auf dieser Etage.",
  "summary.noPlants": "Noch keine Pflanzen auf dieser Etage.",
  "summary.diameter": "Durchmesser",
  "summary.moisture": "Feuchte",
  "summary.nextWater": "Nächstes Gießen",
  "summary.overdueBy": "Überfällig",
  "summary.inHours": "in {hours} Std.",
  "summary.inDays": "in {days} T.",
  "summary.resetDemo": "Demo-Daten zurücksetzen",
};
