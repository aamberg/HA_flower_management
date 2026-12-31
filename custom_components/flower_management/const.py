"""Constants for the Flower Management integration."""

from __future__ import annotations

DOMAIN = "flower_management"

STORAGE_KEY = "flower_management"
STORAGE_VERSION = 1
SCHEMA_VERSION = 1
# Independent per-flower schema version (do NOT tie to manifest.json version).
# Bump whenever Flower fields or AI-populated flower data change.
FLOWER_DATA_VERSION = 1

# Spatial & physical defaults (all persisted in meters, rounded to 0.001 m)
COORD_PRECISION = 3
DEFAULT_WALL_HEIGHT_M = 2.5
DEFAULT_WALL_THICKNESS_M = 0.15
DEFAULT_NORTH_ANGLE_DEG = 0.0
DEFAULT_FLOWER_DIAMETER_M = 0.35
DEFAULT_FLOWER_Z_M = 0.0
MIN_FLOWER_HEIGHT_M = 0.05
MAX_FLOWER_HEIGHT_M = 4.0
DEFAULT_DUE_SOON_HOURS = 24
MOISTURE_GRACE_HOURS = 1
DEFAULT_FLOOR_ID = "floor_1"
DEFAULT_FLOOR_NAME = "Ground Floor"

# Wall opening enums & limits
WALL_OPENING_KINDS = ("window", "door", "terrace_single", "terrace_double")
WALL_OPENING_SWING_SIDES = ("left", "right")
WALL_OPENING_HINGES = ("start", "end")
MAX_OPENINGS_PER_WALL = 32

# Placeable / furniture enums & defaults
PLACEABLE_KINDS = ("furniture", "decoration", "ha_entity")
DEFAULT_PLACEABLE_WIDTH_M = 0.5
DEFAULT_PLACEABLE_DEPTH_M = 0.5
DEFAULT_PLACEABLE_HEIGHT_M = 0.75
MAX_PLACEABLES = 500

# Plant light levels & environmental needs bounds
PLANT_LIGHT_LEVELS = ("full_sun", "bright_indirect", "medium_indirect", "low_light")
PLANT_ARCHETYPES = (
    "broadleaf",
    "trailing",
    "tree",
    "palm_fern",
    "succulent",
    "orchid",
    "bushy_herb",
)
POT_STYLES = (
    "classic",
    "cylinder",
    "ribbed",
    "raised_stand",
)
CARE_TEMP_MIN_LOWER_C = -10.0
CARE_TEMP_MIN_UPPER_C = 45.0
CARE_TEMP_MAX_LOWER_C = -10.0
CARE_TEMP_MAX_UPPER_C = 50.0
CARE_HUMIDITY_MIN_PCT = 0.0
CARE_HUMIDITY_MAX_PCT = 100.0

# Flower status values
STATUS_OK = "ok"
STATUS_DUE_SOON = "due_soon"
STATUS_OVERDUE = "overdue"
STATUS_UNKNOWN = "unknown"
ROOM_STATUS_EMPTY = "empty"

# Flower status reasons
REASON_SCHEDULE = "schedule"
REASON_LOW_MOISTURE = "low_moisture"
REASON_SNOOZED = "snoozed"
REASON_UNCONFIGURED = "unconfigured"

# Snooze, batch watering & NFC limits
MAX_SNOOZE_DAYS = 30
MAX_BATCH_WATER_SIZE = 200
MAX_NFC_TAG_ID_LENGTH = 128

# Watering event sources & auto-watering detection thresholds
WATERING_EVENT_SOURCE_MANUAL = "manual"
WATERING_EVENT_SOURCE_AUTO = "auto"
WATERING_EVENT_SOURCE_NFC = "nfc"
WATERING_EVENT_SOURCES = (
    WATERING_EVENT_SOURCE_MANUAL,
    WATERING_EVENT_SOURCE_AUTO,
    WATERING_EVENT_SOURCE_NFC,
)
AUTO_WATER_MOISTURE_JUMP_PCT = 15.0
AUTO_WATER_WINDOW_MINUTES = 30
AUTO_WATER_COOLDOWN_HOURS = 6
AUTO_WATER_MAX_BUFFER_READINGS = 500

# Event names
EVENT_TAG_SCANNED = "tag_scanned"
EVENT_FLOWER_TAG_SCANNED = f"{DOMAIN}_tag_scanned"

# Sidebar panel & static assets
PANEL_URL_PATH = "flower-management"
PANEL_TITLE = "Flower Management"
PANEL_ICON = "mdi:flower"
PANEL_MODULE_NAME = "flower-management-panel"
STATIC_FRONTEND_URL = "/flower_management_static"

# Config & Options Flow keys
CONF_AI_PROVIDER = "ai_provider"
CONF_AI_TASK_ENTITY_ID = "ai_task_entity_id"
CONF_AI_API_KEY = "ai_api_key"
CONF_AI_BASE_URL = "ai_base_url"
CONF_AI_MODEL = "ai_model"
CONF_AI_IS_LOCAL = "ai_is_local"
CONF_AI_TIMEOUT_SECONDS = "ai_timeout_seconds"
CONF_DEFAULT_DUE_SOON_HOURS = "default_due_soon_hours"
CONF_DEFAULT_WALL_HEIGHT_M = "default_wall_height_m"
CONF_DEFAULT_WALL_THICKNESS_M = "default_wall_thickness_m"
CONF_NFC_AUTO_WATER = "nfc_auto_water"
CONF_ENABLE_CALENDAR = "enable_calendar"
CONF_ENABLE_TODO = "enable_todo"
CONF_PANEL_THEME = "panel_theme"

PANEL_THEME_AUTO = "auto"
PANEL_THEME_EMERALD_DARK = "emerald_dark"
PANEL_THEME_EMERALD_LIGHT = "emerald_light"
PANEL_THEMES = [
    PANEL_THEME_AUTO,
    PANEL_THEME_EMERALD_DARK,
    PANEL_THEME_EMERALD_LIGHT,
]

AI_PROVIDER_HA_TASK = "ha_ai_task"
AI_PROVIDER_GEMINI = "gemini"
AI_PROVIDER_OPENAI = "openai_compatible"
AI_PROVIDERS = [
    AI_PROVIDER_HA_TASK,
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_OPENAI,
]

DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_OPENAI_MODEL = "gpt-4o-mini"
DEFAULT_AI_TIMEOUT_SECONDS = 60
MIN_AI_TIMEOUT_SECONDS = 10
MAX_AI_TIMEOUT_SECONDS = 600

# Dispatcher signals
SIGNAL_STATE_UPDATED = f"{DOMAIN}_state_updated"

# Photo storage & processing limits
MAX_WATERING_HISTORY_PER_FLOWER = 10
MAX_CARE_HISTORY_PER_FLOWER = 20
MAX_CARE_NOTE_LENGTH = 500
MAX_QUARANTINE_NOTE_LENGTH = 300

# Care lifecycle event types & task statuses
CARE_EVENT_TYPE_FERTILIZE = "fertilize"
CARE_EVENT_TYPE_ROTATE = "rotate"
CARE_EVENT_TYPE_REPOT = "repot"
CARE_EVENT_TYPE_PRUNE = "prune"
CARE_EVENT_TYPE_PEST_TREATMENT = "pest_treatment"
CARE_EVENT_TYPES = (
    CARE_EVENT_TYPE_FERTILIZE,
    CARE_EVENT_TYPE_ROTATE,
    CARE_EVENT_TYPE_REPOT,
    CARE_EVENT_TYPE_PRUNE,
    CARE_EVENT_TYPE_PEST_TREATMENT,
)
CARE_TASK_STATUS_OK = "ok"
CARE_TASK_STATUS_DUE_SOON = "due_soon"
CARE_TASK_STATUS_OVERDUE = "overdue"
CARE_TASK_STATUS_PAUSED_WINTER = "paused_winter"
CARE_TASK_STATUS_UNCONFIGURED = "unconfigured"
MAX_PHOTOS_PER_FLOWER = 5
MAX_MILESTONE_PHOTOS_PER_FLOWER = 12
MAX_MILESTONE_LABEL_LENGTH = 60
PHOTOS_DIR_NAME = "photos"
PHOTO_MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB
PHOTO_MULTIPART_OVERHEAD_BYTES = 64 * 1024  # 64 KB for multipart headers
PHOTO_MAX_IMAGE_PIXELS = 25_000_000  # Decompression bomb guard
PHOTO_FULL_MAX_SIDE_PX = 1280
PHOTO_FULL_QUALITY = 84
PHOTO_THUMB_MAX_SIDE_PX = 320
PHOTO_THUMB_QUALITY = 78
PHOTO_ALLOWED_FORMATS = frozenset({"JPEG", "PNG", "WEBP", "MPO", "HEIF", "HEIC"})

# Blueprint storage & processing limits
BLUEPRINTS_DIR_NAME = "blueprints"
BLUEPRINT_MAX_SIDE_PX = 2560
BLUEPRINT_WEBP_QUALITY = 88
BLUEPRINT_DEFAULT_SPAN_M = 10.0
BLUEPRINT_MIN_METERS_PER_PX = 0.0001
BLUEPRINT_MAX_METERS_PER_PX = 10.0
BLUEPRINT_MIN_OFFSET_M = -1000.0
BLUEPRINT_MAX_OFFSET_M = 1000.0
BLUEPRINT_VALID_ROTATIONS = (0, 90, 180, 270)
BLUEPRINT_MIN_OPACITY = 0.05
BLUEPRINT_MAX_OPACITY = 1.0
BLUEPRINT_DEFAULT_OPACITY = 0.45

# Backup export / import envelope & limits
BACKUP_FORMAT = "ha_flower_management_backup"
BACKUP_KIND_FULL = "full"
BACKUP_KIND_FLOORPLAN = "floorplan"
BACKUP_KIND_INVENTORY = "inventory"
BACKUP_KINDS = (BACKUP_KIND_FULL, BACKUP_KIND_FLOORPLAN, BACKUP_KIND_INVENTORY)
BACKUP_IMPORT_MODE_REPLACE = "replace"
BACKUP_IMPORT_MODE_MERGE = "merge"
BACKUP_IMPORT_MODES = (BACKUP_IMPORT_MODE_REPLACE, BACKUP_IMPORT_MODE_MERGE)
BACKUP_CONFLICT_KEEP = "keep"
BACKUP_CONFLICT_OVERWRITE = "overwrite"
BACKUP_CONFLICT_STRATEGIES = (BACKUP_CONFLICT_KEEP, BACKUP_CONFLICT_OVERWRITE)
BACKUP_MAX_IMPORT_BYTES = 2 * 1024 * 1024  # 2 MB
