import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { normalizeHexColor } from "../../api/status";

export interface ColorPreset {
  hex: string;
  label: string;
}

export const WALL_COLOR_PRESETS: ReadonlyArray<ColorPreset> = [
  { hex: "#f1ede5", label: "Warm Plaster" },
  { hex: "#e6d8c3", label: "Cream" },
  { hex: "#9eb3a0", label: "Sage" },
  { hex: "#c97b5d", label: "Terracotta" },
  { hex: "#cfa5a0", label: "Dusty Rose" },
  { hex: "#7c93ad", label: "Slate Blue" },
  { hex: "#3c5064", label: "Deep Navy" },
  { hex: "#3f4650", label: "Charcoal" },
];

export const FLOOR_COLOR_PRESETS: ReadonlyArray<ColorPreset> = [
  { hex: "#f5efe6", label: "Warm Cream" },
  { hex: "#eef3ec", label: "Soft Sage" },
  { hex: "#edf1f7", label: "Pale Sky" },
  { hex: "#efe4d2", label: "Sand" },
  { hex: "#e8cbb8", label: "Soft Terracotta" },
  { hex: "#d6ece2", label: "Mint" },
  { hex: "#e8e3f3", label: "Lavender" },
  { hex: "#cbd5e1", label: "Cool Slate" },
];

export const DEFAULT_POT_COLOR_HEX = "#c76f4a";

export const POT_COLOR_PRESETS: ReadonlyArray<ColorPreset> = [
  { hex: "#c76f4a", label: "Terracotta" },
  { hex: "#e6dfd5", label: "Warm Ceramic" },
  { hex: "#d8c3a5", label: "Sand" },
  { hex: "#8ea18f", label: "Sage" },
  { hex: "#4a5058", label: "Charcoal" },
  { hex: "#6c8299", label: "Slate Blue" },
  { hex: "#f4f1ea", label: "Cream White" },
  { hex: "#3a5a47", label: "Deep Forest" },
];

export interface ColorPickerFieldProps {
  label: string;
  value?: string;
  defaultPreviewHex: string;
  presets: ReadonlyArray<ColorPreset>;
  resetLabel: string;
  invalidHint: string;
  customAriaLabel: string;
  onChange: (hex: string | undefined) => void;
}

export function ColorPickerField({
  label,
  value,
  defaultPreviewHex,
  presets,
  resetLabel,
  invalidHint,
  customAriaLabel,
  onChange,
}: ColorPickerFieldProps) {
  const [draft, setDraft] = useState(value ?? "");
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(value ?? "");
    setInvalid(false);
  }, [value]);

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setInvalid(false);
      setDraft("");
      if (value !== undefined) {
        onChange(undefined);
      }
      return;
    }
    const normalized = normalizeHexColor(trimmed);
    if (!normalized) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setDraft(normalized);
    if (normalized !== value) {
      onChange(normalized);
    }
  };

  const nativeValue = value ?? defaultPreviewHex;

  return (
    <div className="fm-field fm-color-picker">
      <div className="fm-color-header">
        <span>{label}</span>
        {value && (
          <button
            type="button"
            className="fm-btn fm-btn-compact fm-color-reset"
            onClick={() => {
              setDraft("");
              setInvalid(false);
              onChange(undefined);
            }}
          >
            <RotateCcw size={11} aria-hidden="true" />
            <span>{resetLabel}</span>
          </button>
        )}
      </div>

      <div className="fm-color-swatches" role="group" aria-label={label}>
        {presets.map((preset) => {
          const isActive = value === preset.hex;
          return (
            <button
              key={preset.hex}
              type="button"
              className={`fm-color-swatch ${isActive ? "fm-color-swatch-active" : ""}`}
              style={{ backgroundColor: preset.hex }}
              title={`${preset.label} (${preset.hex})`}
              aria-label={`${preset.label} (${preset.hex})`}
              aria-pressed={isActive}
              onClick={() => {
                setInvalid(false);
                setDraft(preset.hex);
                onChange(preset.hex);
              }}
            />
          );
        })}
      </div>

      <div className="fm-color-controls">
        <input
          type="color"
          className="fm-color-native"
          aria-label={customAriaLabel}
          value={nativeValue}
          onChange={(e) => {
            const normalized = normalizeHexColor(e.target.value);
            if (normalized) {
              setInvalid(false);
              setDraft(normalized);
              onChange(normalized);
            }
          }}
        />
        <input
          type="text"
          enterKeyHint="done"
          className={`fm-input fm-color-hex-input ${invalid ? "fm-input-invalid" : ""}`}
          value={draft}
          placeholder={defaultPreviewHex}
          maxLength={7}
          spellCheck={false}
          aria-label={label}
          aria-invalid={invalid}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            setInvalid(false);
            if (next.trim().length === 7) {
              const normalized = normalizeHexColor(next);
              if (normalized) {
                onChange(normalized);
              }
            }
          }}
          onBlur={() => commitDraft(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Done") {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
            }
          }}
        />
      </div>

      {invalid && (
        <div className="fm-error fm-color-error" role="alert">
          {invalidHint}
        </div>
      )}
    </div>
  );
}
