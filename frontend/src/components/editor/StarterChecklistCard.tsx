import { Check, Circle, Image as ImageIcon, X } from "lucide-react";
import type { Translator } from "../../i18n";

export interface StarterChecklistCardProps {
  t: Translator;
  hasRoom: boolean;
  hasOpening: boolean;
  hasPlant: boolean;
  hasBlueprint?: boolean;
  onImportBlueprint?: () => void;
  onDismiss: () => void;
}

export function StarterChecklistCard({
  t,
  hasRoom,
  hasOpening,
  hasPlant,
  hasBlueprint = false,
  onImportBlueprint,
  onDismiss,
}: StarterChecklistCardProps) {
  const steps = [
    { id: "room", label: t("starter.stepRoom"), done: hasRoom },
    { id: "opening", label: t("starter.stepOpening"), done: hasOpening },
    { id: "plant", label: t("starter.stepPlant"), done: hasPlant },
  ];
  const doneCount = steps.filter((step) => step.done).length;

  return (
    <aside className="fm-starter-card" role="status" aria-label={t("starter.title")}>
      <div className="fm-starter-header">
        <div className="fm-starter-heading">
          <span className="fm-starter-title">{t("starter.title")}</span>
          <span className="fm-starter-progress">
            {doneCount}/{steps.length}
          </span>
        </div>
        <button
          type="button"
          className="fm-starter-close"
          onClick={onDismiss}
          aria-label={t("starter.dismiss")}
          title={t("starter.dismiss")}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <ol className="fm-starter-list">
        {steps.map((step) => (
          <li
            key={step.id}
            className={step.done ? "fm-starter-step fm-starter-step-done" : "fm-starter-step"}
          >
            <span className="fm-starter-step-icon" aria-hidden="true">
              {step.done ? <Check size={12} /> : <Circle size={12} />}
            </span>
            <span className="fm-starter-step-label">{step.label}</span>
          </li>
        ))}
      </ol>

      {onImportBlueprint && !hasBlueprint && (
        <button type="button" className="fm-starter-blueprint-btn" onClick={onImportBlueprint}>
          <ImageIcon size={13} aria-hidden="true" />
          <span>{t("starter.importBlueprint")}</span>
        </button>
      )}
    </aside>
  );
}
