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
  "floors.rename": "Etage umbenennen",
  "floors.delete": "Etage löschen",
  "floors.saveName": "Speichern",
  "floors.cancel": "Abbrechen",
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

  "editor.toolSelect": "Auswahl",
  "editor.toolRoom": "Raum",
  "editor.toolWall": "Wand",
  "editor.toolFlower": "Pflanze",
  "editor.gridSnap": "Rasterfang",
  "editor.zoomIn": "Vergrößern",
  "editor.zoomOut": "Verkleinern",
  "editor.resetView": "Ansicht einpassen",
  "editor.canvasAria": "2D-Grundriss-Zeichenfläche",
  "editor.hintSelect":
    "Wand, Raum oder Pflanze anklicken. Pflanzen oder Ecken zum Verschieben ziehen. Hintergrund zum Verschieben ziehen.",
  "editor.hintRoom":
    "Auf dem Raster ziehen, um einen rechteckigen Raum zu platzieren, oder exakte B × T Meter rechts eingeben.",
  "editor.hintWall":
    "Klicken zum Zeichnen verbundener Wände. Meter eintippen (z. B. 3.5) + Enter für exakte Länge. Esc zum Beenden.",
  "editor.hintFlower":
    "Auf den Grundriss klicken, um eine neue Pflanze zu platzieren (automatische Raumzuordnung).",
  "editor.liveLength": "Exakte Länge: {value} m (Enter zum Übernehmen)",
  "editor.defaultFlowerName": "Neue Pflanze",

  "inspector.title": "Inspektor",
  "inspector.nothingSelected":
    "Wand, Raum oder Pflanze auf dem Grundriss auswählen, um exakte Metermaße zu bearbeiten.",
  "inspector.wallTitle": "Wandsegment",
  "inspector.wallLength": "Länge (m)",
  "inspector.keepRectAligned": "Rechteckigen Raum ausgerichtet halten",
  "inspector.applyLength": "Länge anwenden",
  "inspector.deleteWall": "Wand löschen",
  "inspector.roomTitle": "Raum",
  "inspector.roomName": "Raumname",
  "inspector.roomArea": "Fläche",
  "inspector.saveRoom": "Namen speichern",
  "inspector.flowerTitle": "Pflanze",
  "inspector.flowerName": "Pflanzenname",
  "inspector.flowerSpecies": "Art",
  "inspector.flowerRoom": "Zugeordneter Raum",
  "inspector.flowerDiameter": "Durchmesser (m)",
  "inspector.flowerPosition": "Position (m)",
  "inspector.deleteFlower": "Pflanze entfernen",
  "inspector.quickRoomTitle": "Exakten Raum hinzufügen",
  "inspector.widthM": "Breite (m)",
  "inspector.depthM": "Tiefe (m)",
  "inspector.optionalName": "Raumname (optional)",
  "inspector.placeRoom": "Raum hinzufügen",
  "inspector.floorStats": "Etagen-Übersicht",
};
