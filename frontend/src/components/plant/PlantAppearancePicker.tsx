import { Sparkles } from "lucide-react";
import { useMemo } from "react";
import { PLANT_ARCHETYPES, POT_STYLES, type PlantArchetype, type PotStyle } from "../../api/types";
import type { TranslationKey, Translator } from "../../i18n";
import {
  ColorPickerField,
  type ColorPreset,
  DEFAULT_POT_COLOR_HEX,
  POT_COLOR_PRESETS,
} from "../editor/ColorPickerField";
import { hashString, POT_COLORS } from "../three/ProceduralPlantBuilder";

const ARCHETYPE_LABEL_KEYS: Record<PlantArchetype, TranslationKey> = {
  broadleaf: "plant.archetype.broadleaf",
  trailing: "plant.archetype.trailing",
  tree: "plant.archetype.tree",
  palm_fern: "plant.archetype.palm_fern",
  succulent: "plant.archetype.succulent",
  orchid: "plant.archetype.orchid",
  bushy_herb: "plant.archetype.bushy_herb",
};

const POT_STYLE_LABEL_KEYS: Record<PotStyle, TranslationKey> = {
  classic: "plant.potStyle.classic",
  cylinder: "plant.potStyle.cylinder",
  ribbed: "plant.potStyle.ribbed",
  raised_stand: "plant.potStyle.raised_stand",
};

export function getArchetypeLabelKey(archetype: PlantArchetype): TranslationKey {
  return ARCHETYPE_LABEL_KEYS[archetype];
}

export function getPotStyleLabelKey(style: PotStyle): TranslationKey {
  return POT_STYLE_LABEL_KEYS[style];
}

const POT_COLOR_LABEL_KEYS: Record<string, TranslationKey> = {
  "#c76f4a": "plant.potColor.terracotta",
  "#e6dfd5": "plant.potColor.warmCeramic",
  "#d8c3a5": "plant.potColor.sand",
  "#8ea18f": "plant.potColor.sage",
  "#4a5058": "plant.potColor.charcoal",
  "#6c8299": "plant.potColor.slateBlue",
  "#f4f1ea": "plant.potColor.creamWhite",
  "#3a5a47": "plant.potColor.deepForest",
};

/** Resolve the exact hash-selected fallback pot color rendered in 3D when `pot_color` is unset. */
export function getDefaultPotColorHex(flowerId: string): string {
  const num = POT_COLORS[hashString(flowerId) % POT_COLORS.length];
  if (num === undefined) return DEFAULT_POT_COLOR_HEX;
  return `#${num.toString(16).padStart(6, "0")}`;
}

function ArchetypeSilhouetteIcon({ kind }: { kind: "auto" | PlantArchetype }) {
  if (kind === "auto") {
    return <Sparkles size={18} aria-hidden="true" />;
  }

  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "broadleaf" && (
        <>
          <path d="M12 21V11" />
          <path d="M12 13C7 13 4.5 9.5 5 5.5C8.5 5 11.5 7.5 12 11.5" />
          <path d="M12 11C17 11 19.5 7.5 19 3.5C15.5 3 12.5 5.5 12 9.5" />
          <path d="M8.5 9.2L6.5 8.5" />
          <path d="M15.5 7.2L17.5 6.5" />
        </>
      )}
      {kind === "trailing" && (
        <>
          <path d="M6 6h12" />
          <path d="M8 6c-1 4-1.5 7.5-.5 12.5" />
          <path d="M12 6c.5 4.5-.5 9 .5 14" />
          <path d="M16 6c1 3.5 1.5 7 .5 11.5" />
          <circle cx="6.5" cy="11" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="12.5" cy="14" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
        </>
      )}
      {kind === "tree" && (
        <>
          <path d="M12 21V11" />
          <path d="M12 14l-2.5-2" />
          <path d="M12 12.5l2.5-1.8" />
          <path d="M7 11.5a4.5 4.5 0 0 1 1-8.4 4.8 4.8 0 0 1 8 0 4.5 4.5 0 0 1 1 8.4z" />
        </>
      )}
      {kind === "palm_fern" && (
        <>
          <path d="M12 21c0-6 0-11 0-15" />
          <path d="M12 13C9 9.5 6.5 8 3.5 8.5" />
          <path d="M12 13C15 9.5 17.5 8 20.5 8.5" />
          <path d="M12 9.5C9.5 6.5 7.5 4.5 5 4.5" />
          <path d="M12 9.5C14.5 6.5 16.5 4.5 19 4.5" />
          <path d="M12 16C9.5 13.5 7 13 4.5 14" />
          <path d="M12 16C14.5 13.5 17 13 19.5 14" />
        </>
      )}
      {kind === "succulent" && (
        <>
          <path d="M12 21V5a2 2 0 0 0-4 0v9" />
          <path d="M12 21V5a2 2 0 0 1 4 0v9" />
          <path d="M8 13H6.5a1.5 1.5 0 0 1-1.5-1.5V9a1.5 1.5 0 0 1 3 0" />
          <path d="M16 11h1.5A1.5 1.5 0 0 0 19 9.5V7a1.5 1.5 0 0 0-3 0" />
          <path d="M8 21h8" />
        </>
      )}
      {kind === "orchid" && (
        <>
          <path d="M9 21c0-7 2-12 7-15" />
          <path d="M9 21c-2.5-.5-4.5-2-5-4 2.5-.5 4.5.5 5 2" />
          <path d="M9 21c2.5-.5 4.5-2 5-4-2.5-.5-4.5.5-5 2" />
          <circle cx="16.5" cy="6" r="2.2" />
          <circle cx="13.2" cy="9.5" r="1.8" />
        </>
      )}
      {kind === "bushy_herb" && (
        <>
          <path d="M5 19h14" />
          <path d="M6.5 19c-1.5-1.8-1.5-4.5.5-6 0-2.2 2-3.8 4.2-3.5A3.6 3.6 0 0 1 17 12c2 .8 2.5 3.6 1 5.5" />
          <path d="M9.5 19v-4.5" />
          <path d="M14.5 19v-4" />
          <path d="M12 19v-6" />
        </>
      )}
    </svg>
  );
}

function PotStyleIcon({ style }: { style: PotStyle }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {style === "classic" && (
        <>
          <rect x="3" y="4" width="14" height="3" rx="1" />
          <path d="M4.5 7l1.5 9.5h8L15.5 7" />
        </>
      )}
      {style === "cylinder" && (
        <>
          <rect x="4.5" y="4.5" width="11" height="12" rx="1.5" />
          <path d="M4.5 7.5h11" />
        </>
      )}
      {style === "ribbed" && (
        <>
          <path d="M4.5 5h11l-1 11.5h-9z" />
          <path d="M8 5.5l.3 10.5" />
          <path d="M10 5.5v10.5" />
          <path d="M12 5.5l-.3 10.5" />
        </>
      )}
      {style === "raised_stand" && (
        <>
          <rect x="5" y="4" width="10" height="8" rx="1.5" />
          <path d="M6.5 12L5 17" />
          <path d="M13.5 12L15 17" />
          <path d="M6 14.5h8" />
        </>
      )}
    </svg>
  );
}

export interface PlantAppearancePickerProps {
  t: Translator;
  variant: "drawer" | "inspector";
  /** Flower ID used to derive the exact fallback pot color shown when `potColor` is unset. */
  flowerId: string;
  /** Empty string or undefined means Auto (species/name inference). */
  archetype: PlantArchetype | "" | undefined;
  /** Resolved archetype shown as a hint when `archetype` is Auto. */
  inferredArchetype: PlantArchetype;
  potStyle: PotStyle;
  /** Empty string or undefined means automatic pot color. */
  potColor: string | undefined;
  onChangeArchetype: (next: PlantArchetype | undefined) => void;
  onChangePotStyle: (next: PotStyle) => void;
  onChangePotColor: (next: string | undefined) => void;
}

export function PlantAppearancePicker({
  t,
  variant,
  flowerId,
  archetype,
  inferredArchetype,
  potStyle,
  potColor,
  onChangeArchetype,
  onChangePotStyle,
  onChangePotColor,
}: PlantAppearancePickerProps) {
  const normalizedArchetype = archetype || undefined;
  const normalizedPotColor = potColor || undefined;
  const inferredLabel = t(getArchetypeLabelKey(inferredArchetype));
  const defaultPreviewHex = useMemo(() => getDefaultPotColorHex(flowerId), [flowerId]);
  const localizedPotPresets = useMemo<ReadonlyArray<ColorPreset>>(
    () =>
      POT_COLOR_PRESETS.map((preset) => {
        const key = POT_COLOR_LABEL_KEYS[preset.hex];
        return key ? { hex: preset.hex, label: t(key) } : preset;
      }),
    [t],
  );

  return (
    <div className={`fm-appearance-picker fm-appearance-${variant}`}>
      {variant === "drawer" ? (
        <div className="fm-appearance-block">
          <div className="fm-appearance-label-row">
            <span className="fm-appearance-label">{t("plant.appearanceShapeLabel")}</span>
            {!normalizedArchetype && (
              <span className="fm-appearance-auto-hint">
                {t("plant.appearanceAutoHint", { archetype: inferredLabel })}
              </span>
            )}
          </div>
          <div
            className="fm-archetype-grid"
            role="group"
            aria-label={t("plant.appearanceShapeLabel")}
          >
            <button
              type="button"
              aria-pressed={!normalizedArchetype}
              className={`fm-archetype-tile ${!normalizedArchetype ? "is-active" : ""}`}
              title={t("plant.appearanceAutoHint", { archetype: inferredLabel })}
              onClick={() => onChangeArchetype(undefined)}
            >
              <span className="fm-archetype-icon">
                <ArchetypeSilhouetteIcon kind="auto" />
              </span>
              <span className="fm-archetype-name">{t("plant.archetype.auto")}</span>
            </button>
            {PLANT_ARCHETYPES.map((kind) => {
              const isActive = normalizedArchetype === kind;
              const label = t(getArchetypeLabelKey(kind));
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={isActive}
                  className={`fm-archetype-tile ${isActive ? "is-active" : ""}`}
                  title={label}
                  onClick={() => onChangeArchetype(kind)}
                >
                  <span className="fm-archetype-icon">
                    <ArchetypeSilhouetteIcon kind={kind} />
                  </span>
                  <span className="fm-archetype-name">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <label className="fm-field">
          <span>{t("plant.appearanceShapeLabel")}</span>
          <select
            className="fm-select"
            aria-label={t("plant.appearanceShapeLabel")}
            value={normalizedArchetype ?? ""}
            onChange={(e) => {
              const val = e.target.value as PlantArchetype | "";
              onChangeArchetype(val || undefined);
            }}
          >
            <option value="">
              {t("plant.appearanceAutoOption", { archetype: inferredLabel })}
            </option>
            {PLANT_ARCHETYPES.map((kind) => (
              <option key={kind} value={kind}>
                {t(getArchetypeLabelKey(kind))}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="fm-appearance-block">
        <span className="fm-appearance-label">{t("plant.appearancePotStyleLabel")}</span>
        <div
          className={`fm-pot-style-group ${variant === "inspector" ? "is-compact" : ""}`}
          role="group"
          aria-label={t("plant.appearancePotStyleLabel")}
        >
          {POT_STYLES.map((style) => {
            const isActive = potStyle === style;
            const label = t(getPotStyleLabelKey(style));
            return (
              <button
                key={style}
                type="button"
                aria-pressed={isActive}
                className={`fm-pot-style-pill ${isActive ? "is-active" : ""}`}
                title={label}
                onClick={() => onChangePotStyle(style)}
              >
                <PotStyleIcon style={style} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ColorPickerField
        label={t("plant.appearancePotColorLabel")}
        value={normalizedPotColor}
        defaultPreviewHex={defaultPreviewHex}
        presets={localizedPotPresets}
        resetLabel={t("inspector.colorReset")}
        invalidHint={t("inspector.colorInvalid")}
        customAriaLabel={t("inspector.colorCustomAria")}
        onChange={onChangePotColor}
      />
    </div>
  );
}
