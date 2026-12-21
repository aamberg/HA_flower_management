"""Constants for the Flower Management integration."""

from __future__ import annotations

DOMAIN = "flower_management"

STORAGE_KEY = "flower_management"
STORAGE_VERSION = 1
SCHEMA_VERSION = 1

# Spatial & physical defaults (all persisted in meters, rounded to 0.001 m)
COORD_PRECISION = 3
DEFAULT_WALL_HEIGHT_M = 2.5
DEFAULT_WALL_THICKNESS_M = 0.15
DEFAULT_FLOWER_DIAMETER_M = 0.35
DEFAULT_DUE_SOON_HOURS = 24
DEFAULT_FLOOR_ID = "floor_1"
DEFAULT_FLOOR_NAME = "Ground Floor"

# Flower status values
STATUS_OK = "ok"
STATUS_DUE_SOON = "due_soon"
STATUS_OVERDUE = "overdue"
STATUS_UNKNOWN = "unknown"
ROOM_STATUS_EMPTY = "empty"

# Flower status reasons
REASON_SCHEDULE = "schedule"
REASON_LOW_MOISTURE = "low_moisture"
REASON_UNCONFIGURED = "unconfigured"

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
CONF_DEFAULT_DUE_SOON_HOURS = "default_due_soon_hours"
CONF_DEFAULT_WALL_HEIGHT_M = "default_wall_height_m"
CONF_DEFAULT_WALL_THICKNESS_M = "default_wall_thickness_m"

AI_PROVIDER_HA_TASK = "ha_ai_task"
AI_PROVIDER_GEMINI = "gemini"
AI_PROVIDER_OPENAI = "openai_compatible"
AI_PROVIDERS = [
    AI_PROVIDER_HA_TASK,
    AI_PROVIDER_GEMINI,
    AI_PROVIDER_OPENAI,
]

DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1"
DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_OPENAI_MODEL = "gpt-4o-mini"

# Dispatcher signals
SIGNAL_STATE_UPDATED = f"{DOMAIN}_state_updated"
