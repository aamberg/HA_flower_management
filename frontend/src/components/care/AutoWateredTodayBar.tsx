import { ChevronDown, ChevronUp, Droplets, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Language } from "../../api/types";
import type { Translator } from "../../i18n";
import type { AutoWateredTodayItem } from "./careAutoWatered";

export interface AutoWateredTodayBarProps {
  t: Translator;
  language: Language;
  items: AutoWateredTodayItem[];
  defaultExpanded?: boolean;
  onOpenFlowerDetails: (flowerId: string) => void;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
}

function formatAutoWateredTime(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    timeStyle: "short",
  }).format(date);
}

export function AutoWateredTodayBar({
  t,
  language,
  items,
  defaultExpanded = false,
  onOpenFlowerDetails,
  onUnwaterFlower,
}: AutoWateredTodayBarProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [undoingEventIds, setUndoingEventIds] = useState<Record<string, boolean>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (items.length === 0 && expanded) {
      setExpanded(false);
    }
  }, [items.length, expanded]);

  if (items.length === 0) {
    return null;
  }

  const handleUndo = async (flowerId: string, eventId: string) => {
    if (undoingEventIds[eventId]) return;
    setUndoingEventIds((prev) => ({ ...prev, [eventId]: true }));
    try {
      await onUnwaterFlower(flowerId, eventId);
    } finally {
      if (mountedRef.current) {
        setUndoingEventIds((prev) => {
          const next = { ...prev };
          delete next[eventId];
          return next;
        });
      }
    }
  };

  return (
    <section className="fm-care-autowatered" aria-label={t("care.autoWateredTodayAria")}>
      <button
        type="button"
        className="fm-care-autowatered-toggle"
        aria-expanded={expanded}
        aria-controls="fm-care-autowatered-list"
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="fm-care-autowatered-title">
          <Droplets size={15} className="fm-care-autowatered-icon" aria-hidden="true" />
          <span>{t("care.autoWateredToday", { count: items.length })}</span>
        </span>
        {expanded ? (
          <ChevronUp size={16} className="fm-care-autowatered-chevron" aria-hidden="true" />
        ) : (
          <ChevronDown size={16} className="fm-care-autowatered-chevron" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <ul id="fm-care-autowatered-list" className="fm-care-autowatered-list">
          {items.map(({ flower, event, locationLabel, floorName }) => {
            const isUndoing = Boolean(undoingEventIds[event.id]);
            const timeText = formatAutoWateredTime(event.timestamp, language);

            return (
              <li key={event.id} className="fm-care-autowatered-row">
                <button
                  type="button"
                  className="fm-care-autowatered-row-main"
                  onClick={() => onOpenFlowerDetails(flower.id)}
                >
                  <span className="fm-care-autowatered-name">{flower.name}</span>
                  <span className="fm-care-autowatered-meta">
                    <span>{locationLabel}</span>
                    {floorName && <span>· {floorName}</span>}
                    <span>· {timeText}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="fm-btn fm-btn-compact fm-care-autowatered-undo"
                  disabled={isUndoing}
                  aria-busy={isUndoing}
                  onClick={() => void handleUndo(flower.id, event.id)}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>{isUndoing ? t("care.autoWateredUndoing") : t("care.undo")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
