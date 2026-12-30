import { Info, Sparkles, Sprout, X } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import type { Flower } from "../../api/types";
import type { Translator } from "../../i18n";

export interface AskAgainPopoverProps {
  flower: Pick<Flower, "id" | "name" | "species" | "photos">;
  initialHintName?: string;
  initialHintSpecies?: string;
  thumbUrl?: string;
  t: Translator;
  onCancel: () => void;
  onSubmit: (hintName?: string, hintSpecies?: string) => void;
}

export function AskAgainPopover({
  flower,
  initialHintName,
  initialHintSpecies,
  thumbUrl,
  t,
  onCancel,
  onSubmit,
}: AskAgainPopoverProps) {
  const titleId = useId();
  const nameInputId = useId();
  const speciesInputId = useId();

  const [hintName, setHintName] = useState<string>(() => initialHintName ?? flower.name ?? "");
  const [hintSpecies, setHintSpecies] = useState<string>(
    () => initialHintSpecies ?? flower.species ?? "",
  );

  // Capture-phase Escape closes only this sub-popover, never the parent FlowerAiPopover.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      onCancel();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onCancel]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = hintName.trim();
    const trimmedSpecies = hintSpecies.trim();
    onSubmit(trimmedName || undefined, trimmedSpecies || undefined);
  };

  return (
    <div className="fm-ask-again-backdrop" role="presentation">
      <div
        className="fm-ask-again-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="fm-ask-again-header">
          <div className="fm-ai-header-text">
            <div className="fm-ai-title-row">
              <Sparkles size={16} className="fm-ai-title-icon" aria-hidden="true" />
              <h3 id={titleId} className="fm-ask-again-title">
                {t("plant.flowerAi.askAgainTitle", { name: flower.name })}
              </h3>
            </div>
            <p className="fm-ask-again-subtitle">{t("plant.flowerAi.askAgainSubtitle")}</p>
          </div>
          <button
            type="button"
            className="fm-ai-close-btn"
            aria-label={t("plant.flowerAi.askAgainCloseAria")}
            onClick={onCancel}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className="fm-ask-again-form" onSubmit={handleSubmit}>
          <div className="fm-ask-again-body">
            <div className="fm-ask-again-grid">
              {thumbUrl ? (
                <img src={thumbUrl} alt={flower.name} className="fm-ask-again-thumb" />
              ) : (
                <div className="fm-ask-again-thumb fm-ai-thumb-placeholder" aria-hidden="true">
                  <Sprout size={32} />
                </div>
              )}

              <div className="fm-ask-again-fields">
                <div className="fm-ask-again-field">
                  <label htmlFor={nameInputId} className="fm-ask-again-label">
                    {t("plant.flowerAi.askAgainNameLabel")}
                  </label>
                  <input
                    id={nameInputId}
                    type="text"
                    className="fm-ask-again-input"
                    value={hintName}
                    maxLength={120}
                    placeholder={t("plant.flowerAi.askAgainNamePlaceholder")}
                    onChange={(event) => setHintName(event.target.value)}
                  />
                </div>

                <div className="fm-ask-again-field">
                  <label htmlFor={speciesInputId} className="fm-ask-again-label">
                    {t("plant.flowerAi.askAgainSpeciesLabel")}
                  </label>
                  <input
                    id={speciesInputId}
                    type="text"
                    className="fm-ask-again-input"
                    value={hintSpecies}
                    maxLength={120}
                    placeholder={t("plant.flowerAi.askAgainSpeciesPlaceholder")}
                    onChange={(event) => setHintSpecies(event.target.value)}
                  />
                </div>
              </div>
            </div>

            {flower.photos.length > 0 && (
              <div className="fm-ask-again-photo-note">
                <Info size={15} aria-hidden="true" />
                <span>{t("plant.flowerAi.askAgainPhotoNote")}</span>
              </div>
            )}
          </div>

          <div className="fm-ask-again-footer">
            <button type="button" className="fm-ai-btn fm-ai-btn-cancel" onClick={onCancel}>
              {t("plant.flowerAi.cancel")}
            </button>
            <button type="submit" className="fm-ai-btn fm-ai-btn-ask-solid">
              <Sparkles size={14} aria-hidden="true" />
              <span>{t("plant.flowerAi.askAgain")}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
