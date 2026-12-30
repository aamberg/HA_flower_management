import {
  Droplets,
  FlaskConical,
  RefreshCw,
  RotateCcw,
  Scissors,
  Shovel,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CareEvent, CareEventType, Language, WateringEvent } from "../../api/types";
import type { Translator } from "../../i18n";
import {
  formatCareLogDateTime,
  getCareEventLabelKey,
  mergeCareLogEntries,
} from "./careLifecycleHelpers";

export interface CareLogSectionProps {
  t: Translator;
  language: Language;
  flowerId: string;
  wateringHistory: readonly WateringEvent[];
  careHistory: readonly CareEvent[] | undefined;
  watering: boolean;
  onLogWateringWithNote: (note: string) => Promise<boolean>;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  onDeleteCareEvent: (flowerId: string, eventId: string) => Promise<void>;
}

function CareEntryIcon({ type }: { type: CareEventType }) {
  if (type === "fertilize") return <FlaskConical size={13} aria-hidden="true" />;
  if (type === "rotate") return <RefreshCw size={13} aria-hidden="true" />;
  if (type === "repot") return <Shovel size={13} aria-hidden="true" />;
  if (type === "prune") return <Scissors size={13} aria-hidden="true" />;
  return <Stethoscope size={13} aria-hidden="true" />;
}

export function CareLogSection({
  t,
  language,
  flowerId,
  wateringHistory,
  careHistory,
  watering,
  onLogWateringWithNote,
  onUnwaterFlower,
  onDeleteCareEvent,
}: CareLogSectionProps) {
  const [waterNote, setWaterNote] = useState("");
  const mountedRef = useRef(true);
  const activeFlowerIdRef = useRef(flowerId);
  activeFlowerIdRef.current = flowerId;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset draft watering note when switching plants
  useEffect(() => {
    setWaterNote("");
  }, [flowerId]);

  const entries = useMemo(
    () => mergeCareLogEntries(wateringHistory, careHistory),
    [wateringHistory, careHistory],
  );

  const handleLog = async () => {
    if (watering) return;
    const targetFlowerId = flowerId;
    const ok = await onLogWateringWithNote(waterNote.trim());
    if (ok && mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
      setWaterNote("");
    }
  };

  return (
    <section className="fm-drawer-section" data-testid="care-log-section">
      <h3 className="fm-drawer-section-title">{t("plant.careLogTitle")}</h3>

      <div className="fm-water-row">
        <input
          type="text"
          className="fm-input"
          placeholder={t("plant.waterNotePlaceholder")}
          value={waterNote}
          onChange={(e) => setWaterNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleLog();
          }}
        />
        <button
          type="button"
          className="fm-btn"
          disabled={watering}
          onClick={() => void handleLog()}
        >
          <Droplets size={14} aria-hidden="true" />
          <span>{t("plant.logWatering")}</span>
        </button>
      </div>

      {entries.length === 0 ? (
        <p className="fm-quickmenu-sub">{t("plant.careLogEmpty")}</p>
      ) : (
        <ul className="fm-history-list">
          {entries.map((entry) => {
            const isWater = entry.kind === "water";
            const badgeClass = isWater
              ? "fm-care-log-badge is-water"
              : `fm-care-log-badge is-${entry.type}`;
            return (
              <li
                key={`${entry.kind}-${entry.id}`}
                className="fm-history-item"
                data-testid={`care-log-entry-${entry.kind}`}
              >
                <div className="fm-history-main">
                  <div className="fm-history-head">
                    <span className={badgeClass}>
                      {isWater ? (
                        <Droplets size={12} aria-hidden="true" />
                      ) : (
                        <CareEntryIcon type={entry.type} />
                      )}
                      <span>
                        {isWater ? t("plant.careEvent.water") : t(getCareEventLabelKey(entry.type))}
                      </span>
                    </span>
                    <span className="fm-care-log-time">
                      {formatCareLogDateTime(entry.timestamp, language)}
                    </span>
                    {isWater && entry.source === "auto" && (
                      <span className="fm-history-source-badge fm-history-source-auto">
                        {t("plant.wateringSourceAuto")}
                      </span>
                    )}
                    {isWater && entry.source === "nfc" && (
                      <span className="fm-history-source-badge fm-history-source-nfc">
                        {t("plant.wateringSourceNfc")}
                      </span>
                    )}
                  </div>
                  {entry.note && <span className="fm-history-note">{entry.note}</span>}
                </div>
                {isWater ? (
                  <button
                    type="button"
                    className="fm-btn fm-btn-compact"
                    onClick={() => void onUnwaterFlower(flowerId, entry.id)}
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>{t("plant.undoWatering")}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="fm-btn fm-btn-compact"
                    aria-label={t("plant.deleteCareEvent")}
                    onClick={() => void onDeleteCareEvent(flowerId, entry.id)}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    <span>{t("plant.deleteCareEvent")}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
