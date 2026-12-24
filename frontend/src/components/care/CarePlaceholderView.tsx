import { CheckCircle2, Droplets } from "lucide-react";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
} from "../../api/types";
import type { Translator } from "../../i18n";

export interface CarePlaceholderViewProps {
  t: Translator;
  floors: Floor[];
  selectedFloorId: string | null;
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  onWaterFlower: (flowerId: string) => Promise<void>;
  onOpenFlowerDetails: (flowerId: string) => void;
}

export function CarePlaceholderView({
  t,
  floors,
  selectedFloorId,
  flowers,
  flowerStatuses,
  onWaterFlower,
  onOpenFlowerDetails,
}: CarePlaceholderViewProps) {
  const floorById = new Map(floors.map((floor) => [floor.id, floor]));
  const selectedFloor = selectedFloorId
    ? floorById.get(selectedFloorId) ?? null
    : null;

  const scopedFlowers = selectedFloorId
    ? flowers.filter((flower) => flower.floor_id === selectedFloorId)
    : flowers;

  const dueFlowers = scopedFlowers
    .map((flower) => ({
      flower,
      status: flowerStatuses[flower.id],
    }))
    .filter(
      (entry) =>
        entry.status?.state === "overdue" ||
        entry.status?.state === "due_soon",
    )
    .sort((a, b) => {
      const rankA = a.status?.state === "overdue" ? 0 : 1;
      const rankB = b.status?.state === "overdue" ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return a.flower.name.localeCompare(b.flower.name);
    });

  const getLocationLabel = (flower: Flower): string => {
    const floor = floorById.get(flower.floor_id);
    if (!floor) return t("summary.unassigned");
    const zone = flower.zone_id ? floor.zones?.[flower.zone_id] : null;
    const room = flower.room_id ? floor.rooms?.[flower.room_id] : null;
    if (zone && room) return `${zone.name} · ${room.name} · ${floor.name}`;
    if (zone) return `${zone.name} · ${floor.name}`;
    if (room) return `${room.name} · ${floor.name}`;
    return `${t("summary.unassigned")} · ${floor.name}`;
  };

  return (
    <main className="fm-main fm-care-placeholder">
      <div className="fm-care-placeholder-inner">
        <header className="fm-care-placeholder-header">
          <div>
            <h1>{t("care.placeholderTitle")}</h1>
            <p>
              {selectedFloor
                ? t("care.placeholderSubtitleFloor", {
                    floor: selectedFloor.name,
                  })
                : t("care.placeholderSubtitle")}
            </p>
          </div>
          {dueFlowers.length > 0 && (
            <span className="fm-pill fm-pill-overdue">
              {t("topbar.duePill", { count: dueFlowers.length })}
            </span>
          )}
        </header>

        {dueFlowers.length === 0 ? (
          <section className="fm-care-empty-card">
            <CheckCircle2 size={32} className="fm-care-empty-icon" aria-hidden="true" />
            <h2>{t("care.allCaughtUp")}</h2>
            <p>{t("care.allCaughtUpHint")}</p>
          </section>
        ) : (
          <ul className="fm-care-list">
            {dueFlowers.map(({ flower, status }) => {
              const state = status?.state ?? "unknown";
              return (
                <li key={flower.id} className="fm-care-row">
                  <button
                    type="button"
                    className="fm-care-row-main"
                    onClick={() => onOpenFlowerDetails(flower.id)}
                  >
                    <span className="fm-care-row-title">{flower.name}</span>
                    <span className="fm-care-row-sub">
                      {getLocationLabel(flower)}
                    </span>
                  </button>
                  <span className={`fm-pill fm-pill-${state}`}>
                    {t(`status.${state}`)}
                  </span>
                  <button
                    type="button"
                    className="fm-btn fm-btn-primary fm-care-water-btn"
                    onClick={() => void onWaterFlower(flower.id)}
                  >
                    <Droplets size={14} aria-hidden="true" />
                    <span>{t("care.waterNow")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
