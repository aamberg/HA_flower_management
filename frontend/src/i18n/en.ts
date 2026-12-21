export const en = {
  "app.title": "Flower Management",
  "app.loading": "Loading floorplan…",
  "app.errorPrefix": "Error:",
  "app.devBadge": "Dev Mode",

  "views.editor": "Editor",
  "views.3d": "3D View",
  "views.pixel": "Pixel",

  "floors.label": "Floor",
  "floors.add": "Add Floor",
  "floors.newNamePrompt": "New floor name",
  "floors.defaultNewName": "Upper Floor",

  "status.ok": "Healthy",
  "status.due_soon": "Due Soon",
  "status.overdue": "Needs Water",
  "status.unknown": "Unconfigured",
  "status.empty": "No Plants",
  "status.lowMoisture": "Low soil moisture",

  "theme.light": "Light",
  "theme.dark": "Dark",
  "theme.toggleAria": "Toggle light or dark theme",
  "lang.toggleAria": "Switch language",

  "shell.editorTitle": "2D Floorplan Editor",
  "shell.editorSubtitle":
    "Interactive 2D wall & room builder (meters) arrives in Phase 2. Live floor & plant data is connected below.",
  "shell.3dTitle": "3D Architectural View",
  "shell.3dSubtitle":
    "Three.js 3D scene with 2.5 m walls and dynamic 80% → 30% room-hover cutaway arrives in Phase 4.",
  "shell.pixelTitle": "Pixel Scene",
  "shell.pixelSubtitle":
    "Real-time low-res pixel-art post-processing over the shared 3D scene arrives in Phase 5.",

  "summary.rooms": "Rooms",
  "summary.plants": "Plants",
  "summary.walls": "Walls",
  "summary.unassigned": "Outside Rooms",
  "summary.waterNow": "Watered Now",
  "summary.noRooms": "No rooms on this floor yet.",
  "summary.noPlants": "No plants placed on this floor yet.",
  "summary.diameter": "Diameter",
  "summary.moisture": "Moisture",
  "summary.nextWater": "Next water",
  "summary.overdueBy": "Overdue",
  "summary.inHours": "in {hours}h",
  "summary.inDays": "in {days}d",
  "summary.resetDemo": "Reset Demo Data",
} as const;

export type TranslationKey = keyof typeof en;
