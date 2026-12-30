import type { ComputedFlowerStatus, Flower } from "../../api/types";
import type { Translator } from "../../i18n";

export function formatCareStatusBadge(
  t: Translator,
  status: ComputedFlowerStatus | undefined,
): string {
  if (status?.is_snoozed) {
    if (status.snoozed_until) {
      const remainingMs = new Date(status.snoozed_until).getTime() - Date.now();
      const remainingHours = Math.max(1, Math.round(remainingMs / 3_600_000));
      if (remainingHours >= 24) {
        return t("care.snoozedDaysLeft", {
          days: Math.round(remainingHours / 24),
        });
      }
      return t("care.snoozedHoursLeft", { hours: remainingHours });
    }
    return t("care.snoozedBadge");
  }
  const state = status?.state ?? "unknown";
  if (state === "overdue") {
    if (status?.reason === "low_moisture") {
      return t("status.lowMoisture");
    }
    if (status?.hours_until_water !== null && status?.hours_until_water !== undefined) {
      const overdueHours = Math.max(1, Math.round(Math.abs(status.hours_until_water)));
      if (overdueHours >= 24) {
        return t("care.overdueDays", { days: Math.round(overdueHours / 24) });
      }
      return t("care.overdueHours", { hours: overdueHours });
    }
    return t("status.overdue");
  }
  if (state === "due_soon") {
    if (status?.hours_until_water !== null && status?.hours_until_water !== undefined) {
      const hours = Math.max(1, Math.round(status.hours_until_water));
      return t("care.dueInHours", { hours });
    }
    return t("status.due_soon");
  }
  return t(`status.${state}`);
}

export function formatCareHint(
  t: Translator,
  flower: Flower,
  status: ComputedFlowerStatus | undefined,
): string | null {
  const parts: string[] = [];
  if (status?.moisture_value !== null && status?.moisture_value !== undefined) {
    parts.push(
      t("care.soilMoistureHint", {
        value: Math.round(status.moisture_value),
      }),
    );
  }
  if (flower.watering_interval_days !== null) {
    if (
      flower.adaptive_watering_enabled &&
      status?.effective_interval_days !== null &&
      status?.effective_interval_days !== undefined
    ) {
      const formattedDays = Number(status.effective_interval_days.toFixed(1));
      parts.push(t("care.everyDaysAdaptiveHint", { days: formattedDays }));
    } else {
      parts.push(t("care.everyDaysHint", { days: flower.watering_interval_days }));
    }
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
