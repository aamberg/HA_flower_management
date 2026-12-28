import { RotateCcw } from "lucide-react";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { normalizeNorthAngleDeg } from "../../api/status";
import type { Translator } from "../../i18n";

export interface CompassWidgetProps {
  t: Translator;
  angleDeg: number;
  onChange: (angleDeg: number) => void;
}

const SNAP_COARSE_DEG = 15;
const SNAP_FINE_DEG = 1;

function formatAngle(angle: number): string {
  const norm = normalizeNorthAngleDeg(angle);
  return Number.isInteger(norm) ? String(norm) : norm.toFixed(1);
}

function pointerToNorthAngle(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  fineSnap: boolean,
): number {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  // 0° = straight up (-Y), clockwise positive (+X = 90°, +Y = 180°, -X = 270°).
  const rawDeg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
  const step = fineSnap ? SNAP_FINE_DEG : SNAP_COARSE_DEG;
  return normalizeNorthAngleDeg(Math.round(rawDeg / step) * step);
}

export const CompassWidget = memo(function CompassWidget({ t, angleDeg, onChange }: CompassWidgetProps) {
  const dialRef = useRef<HTMLDivElement | null>(null);
  const committedAngle = normalizeNorthAngleDeg(angleDeg);
  const [dragAngle, setDragAngle] = useState<number | null>(null);
  const [inputValue, setInputValue] = useState<string>(() =>
    formatAngle(committedAngle),
  );
  const [isEditing, setIsEditing] = useState(false);

  const displayedAngle = dragAngle ?? committedAngle;

  useEffect(() => {
    if (!isEditing && dragAngle === null) {
      setInputValue(formatAngle(committedAngle));
    }
  }, [committedAngle, dragAngle, isEditing]);

  const commitAngle = (raw: string) => {
    setIsEditing(false);
    const parsed = Number.parseFloat(raw.replace(",", "."));
    if (!Number.isFinite(parsed)) {
      setInputValue(formatAngle(committedAngle));
      return;
    }
    const normalized = normalizeNorthAngleDeg(parsed);
    setInputValue(formatAngle(normalized));
    if (normalized !== committedAngle) {
      onChange(normalized);
    }
  };

  const handleDialPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const dial = dialRef.current;
    if (!dial) return;
    dial.setPointerCapture(e.pointerId);
    const next = pointerToNorthAngle(
      e.clientX,
      e.clientY,
      dial.getBoundingClientRect(),
      e.shiftKey,
    );
    setDragAngle(next);
    setInputValue(formatAngle(next));
  };

  const handleDialPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragAngle === null) return;
    e.stopPropagation();
    const dial = dialRef.current;
    if (!dial) return;
    const next = pointerToNorthAngle(
      e.clientX,
      e.clientY,
      dial.getBoundingClientRect(),
      e.shiftKey,
    );
    setDragAngle(next);
    setInputValue(formatAngle(next));
  };

  const handleDialPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragAngle === null) return;
    e.stopPropagation();
    const dial = dialRef.current;
    if (dial?.hasPointerCapture(e.pointerId)) {
      dial.releasePointerCapture(e.pointerId);
    }
    const finalAngle = dial
      ? pointerToNorthAngle(
          e.clientX,
          e.clientY,
          dial.getBoundingClientRect(),
          e.shiftKey,
        )
      : dragAngle;
    setDragAngle(null);
    setInputValue(formatAngle(finalAngle));
    if (finalAngle !== committedAngle) {
      onChange(finalAngle);
    }
  };

  const handleInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setIsEditing(false);
      setInputValue(formatAngle(committedAngle));
      e.currentTarget.blur();
    }
  };

  return (
    <div
      className="fm-compass-widget"
      aria-label={t("editor.compassTitle")}
      title={t("editor.compassHint")}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div
        ref={dialRef}
        className={`fm-compass-dial ${dragAngle !== null ? "is-dragging" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label={t("editor.compassDragAria")}
        aria-valuemin={0}
        aria-valuemax={359.9}
        aria-valuenow={displayedAngle}
        aria-valuetext={`${formatAngle(displayedAngle)}°`}
        onPointerDown={handleDialPointerDown}
        onPointerMove={handleDialPointerMove}
        onPointerUp={handleDialPointerUp}
        onPointerCancel={handleDialPointerUp}
        onKeyDown={(e) => {
          const step = e.shiftKey ? SNAP_FINE_DEG : SNAP_COARSE_DEG;
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            onChange(normalizeNorthAngleDeg(committedAngle + step));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(normalizeNorthAngleDeg(committedAngle - step));
          }
        }}
      >
        <svg viewBox="0 0 64 64" className="fm-compass-svg" aria-hidden="true">
          <circle cx="32" cy="32" r="29" className="fm-compass-ring" />
          {[0, 90, 180, 270].map((tick) => (
            <line
              key={tick}
              x1="32"
              y1="4"
              x2="32"
              y2="8"
              className="fm-compass-tick"
              transform={`rotate(${tick} 32 32)`}
            />
          ))}
          <g transform={`rotate(${displayedAngle} 32 32)`}>
            <polygon points="32,9 27,32 37,32" className="fm-compass-needle-n" />
            <polygon points="32,55 27,32 37,32" className="fm-compass-needle-s" />
            <circle cx="32" cy="32" r="3" className="fm-compass-hub" />
            <text
              x="32"
              y="20"
              textAnchor="middle"
              className="fm-compass-label-n"
              transform={`rotate(${-displayedAngle} 32 16)`}
            >
              {t("editor.northShort")}
            </text>
          </g>
        </svg>
      </div>

      <div className="fm-compass-controls">
        <span className="fm-compass-title">{t("editor.compassTitle")}</span>
        <div className="fm-compass-input-row">
          <input
            type="text"
            inputMode="decimal"
            enterKeyHint="done"
            className="fm-compass-input"
            aria-label={t("editor.compassInputAria")}
            value={inputValue}
            onFocus={() => setIsEditing(true)}
            onChange={(e) => setInputValue(e.target.value)}
            onBlur={() => commitAngle(inputValue)}
            onKeyDown={handleInputKeyDown}
          />
          <span className="fm-compass-unit" aria-hidden="true">
            °
          </span>
          <button
            type="button"
            className="fm-compass-reset-btn"
            aria-label={t("editor.compassReset")}
            title={t("editor.compassReset")}
            disabled={committedAngle === 0 && dragAngle === null}
            onClick={() => {
              setDragAngle(null);
              setInputValue("0");
              if (committedAngle !== 0) {
                onChange(0);
              }
            }}
          >
            <RotateCcw size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
});
