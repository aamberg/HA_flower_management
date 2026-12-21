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
  "floors.rename": "Rename Floor",
  "floors.delete": "Delete Floor",
  "floors.saveName": "Save",
  "floors.cancel": "Cancel",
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

  "editor.toolSelect": "Select",
  "editor.toolRoom": "Room",
  "editor.toolWall": "Wall",
  "editor.toolFlower": "Flower",
  "editor.gridSnap": "Grid Snap",
  "editor.zoomIn": "Zoom In",
  "editor.zoomOut": "Zoom Out",
  "editor.resetView": "Fit View",
  "editor.canvasAria": "2D Floorplan Canvas",
  "editor.hintSelect":
    "Click a wall, room, or plant to inspect. Drag plants or vertices to move. Drag background to pan.",
  "editor.hintRoom":
    "Drag on the grid to place a rectangular room, or enter exact W × D meters in the Inspector.",
  "editor.hintWall":
    "Click to start and chain walls. Type meters (e.g. 3.5) + Enter to lock exact length. Esc to finish.",
  "editor.hintFlower":
    "Click anywhere on the floorplan to place a new flower (auto-assigned to its room).",
  "editor.liveLength": "Exact length: {value} m (Enter to lock)",
  "editor.defaultFlowerName": "New Flower",

  "inspector.title": "Inspector",
  "inspector.nothingSelected":
    "Select a wall, room, or flower on the canvas to edit exact meter dimensions.",
  "inspector.wallTitle": "Wall Segment",
  "inspector.wallLength": "Length (m)",
  "inspector.keepRectAligned": "Keep rectangular room aligned",
  "inspector.applyLength": "Apply Length",
  "inspector.deleteWall": "Delete Wall",
  "inspector.roomTitle": "Room",
  "inspector.roomName": "Room Name",
  "inspector.roomArea": "Area",
  "inspector.saveRoom": "Save Name",
  "inspector.flowerTitle": "Flower",
  "inspector.flowerName": "Plant Name",
  "inspector.flowerSpecies": "Species",
  "inspector.flowerRoom": "Assigned Room",
  "inspector.flowerDiameter": "Diameter (m)",
  "inspector.flowerPosition": "Position (m)",
  "inspector.deleteFlower": "Remove Flower",
  "inspector.quickRoomTitle": "Add Exact Room",
  "inspector.widthM": "Width (m)",
  "inspector.depthM": "Depth (m)",
  "inspector.optionalName": "Room Name (optional)",
  "inspector.placeRoom": "Add Room",
  "inspector.floorStats": "Floor Summary",
} as const;

export type TranslationKey = keyof typeof en;
