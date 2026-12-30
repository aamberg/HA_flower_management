import { Sparkles } from "lucide-react";
import type { Translator } from "../../i18n";

export interface MassAiSelectionBarProps {
  t: Translator;
  selectedCount: number;
  onClear: () => void;
  onAskAi: () => void;
}

export function MassAiSelectionBar({
  t,
  selectedCount,
  onClear,
  onAskAi,
}: MassAiSelectionBarProps) {
  if (selectedCount <= 0) {
    return null;
  }

  const label =
    selectedCount === 1
      ? t("care.massAiSelectedOne")
      : t("care.massAiSelectedMany", { count: selectedCount });

  return (
    <div className="fm-mass-ai-bar" role="region" aria-label={t("care.massAiBarAria")}>
      <div className="fm-mass-ai-bar-left">
        <span className="fm-mass-ai-bar-count">{label}</span>
        <button type="button" className="fm-mass-ai-bar-clear" onClick={onClear}>
          {t("care.massAiClearSelection")}
        </button>
      </div>
      <button type="button" className="fm-mass-ai-bar-submit" onClick={onAskAi}>
        <Sparkles size={15} aria-hidden="true" />
        <span>{t("care.massAiAskSelected", { count: selectedCount })}</span>
      </button>
    </div>
  );
}
