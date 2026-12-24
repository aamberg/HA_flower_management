import { CalendarDays, Droplet } from "lucide-react";
import { useMemo, useState } from "react";
import type {
  ComputedFlowerStatus,
  Flower,
  Language,
} from "../../api/types";
import type { Translator } from "../../i18n";
import {
  computeCareForecast,
  forecastDropletCount,
  type CareForecastDay,
} from "./careForecast";

export interface CareForecastCardProps {
  t: Translator;
  language: Language;
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  selectedFloorId: string | null;
  onOpenFlowerDetails: (flowerId: string) => void;
}

export function CareForecastCard({
  t,
  language,
  flowers,
  flowerStatuses,
  selectedFloorId,
  onOpenFlowerDetails,
}: CareForecastCardProps) {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

  const days = useMemo(
    () =>
      computeCareForecast({
        flowers,
        flowerStatuses,
        selectedFloorId,
      }),
    [flowers, flowerStatuses, selectedFloorId],
  );

  const weekdayFormatter = useMemo(
    () => new Intl.DateTimeFormat(language, { weekday: "short" }),
    [language],
  );

  const fullDateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        weekday: "long",
        month: "short",
        day: "numeric",
      }),
    [language],
  );

  const selectedDay: CareForecastDay | null = selectedDayKey
    ? days.find((d) => d.dateKey === selectedDayKey) ?? null
    : null;

  return (
    <section
      className="fm-care-forecast-card"
      aria-label={t("care.forecastTitle")}
    >
      <header className="fm-care-forecast-header">
        <CalendarDays size={16} className="fm-care-forecast-icon" aria-hidden="true" />
        <h2>{t("care.forecastTitle")}</h2>
      </header>

      <div className="fm-care-forecast-strip" role="list">
        {days.map((day) => {
          const count = day.flowers.length;
          const droplets = forecastDropletCount(count);
          const isSelected = selectedDayKey === day.dateKey;
          const label = day.isToday
            ? t("care.forecastToday")
            : weekdayFormatter.format(day.date);

          return (
            <button
              key={day.dateKey}
              type="button"
              role="listitem"
              aria-pressed={isSelected}
              title={t("care.forecastDayTooltip", {
                day: fullDateFormatter.format(day.date),
                count,
              })}
              aria-label={t("care.forecastDayTooltip", {
                day: fullDateFormatter.format(day.date),
                count,
              })}
              className={`fm-care-forecast-day ${day.isToday ? "is-today" : ""} ${isSelected ? "is-selected" : ""}`}
              onClick={() =>
                setSelectedDayKey((prev) =>
                  prev === day.dateKey ? null : day.dateKey,
                )
              }
            >
              <span className="fm-care-forecast-label">{label}</span>
              <span
                className={`fm-care-forecast-dots ${count === 0 ? "is-empty" : ""}`}
                aria-hidden="true"
              >
                {droplets === 0 ? (
                  <span className="fm-care-forecast-empty-dot" />
                ) : (
                  Array.from({ length: droplets }).map((_, idx) => (
                    <Droplet key={idx} size={9} fill="currentColor" />
                  ))
                )}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDay && (
        <div className="fm-care-forecast-preview">
          <div className="fm-care-forecast-preview-head">
            <span>
              {selectedDay.isToday
                ? t("care.forecastToday")
                : fullDateFormatter.format(selectedDay.date)}
            </span>
            <span className="fm-care-forecast-preview-count">
              {t("care.forecastCountBadge", {
                count: selectedDay.flowers.length,
              })}
            </span>
          </div>

          {selectedDay.flowers.length === 0 ? (
            <p className="fm-care-forecast-preview-empty">
              {t("care.forecastNoneDue")}
            </p>
          ) : (
            <ul className="fm-care-forecast-preview-list">
              {selectedDay.flowers.map((flower) => (
                <li key={flower.id}>
                  <button
                    type="button"
                    className="fm-care-forecast-preview-item"
                    onClick={() => onOpenFlowerDetails(flower.id)}
                  >
                    <span className="fm-care-forecast-preview-name">
                      {flower.name}
                    </span>
                    {flower.species && (
                      <span className="fm-care-forecast-preview-species">
                        {flower.species}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
