import {
  Check,
  FlaskConical,
  Loader2,
  Plus,
  RefreshCw,
  Scissors,
  Shovel,
  Snowflake,
  Stethoscope,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  CareEvent,
  CareEventType,
  ComputedCareTaskStatus,
  ComputedFlowerStatus,
  Flower,
  Language,
  LogCareEventInput,
} from "../../api/types";
import type { Translator } from "../../i18n";
import {
  CARE_LOG_NOTE_TYPES,
  type CareLogNoteType,
  formatCareTaskStatusLabel,
  formatShortCareDate,
  getCareEventLabelKey,
  MAX_CARE_NOTE_LEN,
} from "./careLifecycleHelpers";

export interface CareLifecycleCardProps {
  t: Translator;
  language: Language;
  flower: Flower;
  status: ComputedFlowerStatus | undefined;
  noteFormOpen: boolean;
  onNoteFormOpenChange: (open: boolean) => void;
  onLogCareEvent: (input: LogCareEventInput) => Promise<CareEvent | null>;
}

function CareNoteTypeIcon({ type }: { type: CareLogNoteType }) {
  if (type === "repot") return <Shovel size={13} aria-hidden="true" />;
  if (type === "prune") return <Scissors size={13} aria-hidden="true" />;
  return <Stethoscope size={13} aria-hidden="true" />;
}

function QuickLogButton({
  t,
  task,
  busy,
  done,
  disabled,
  onClick,
}: {
  t: Translator;
  task: "fertilize" | "rotate";
  busy: boolean;
  done: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = task === "fertilize" ? FlaskConical : RefreshCw;
  const labelKey = task === "fertilize" ? "plant.careQuickFertilize" : "plant.careQuickRotate";
  return (
    <button
      type="button"
      className={`fm-btn fm-btn-compact fm-lifecycle-quick-btn ${done ? "is-done" : ""}`}
      disabled={disabled}
      data-testid={`quick-log-${task}-btn`}
      onClick={onClick}
    >
      {busy ? (
        <Loader2 size={13} className="fm-spin" aria-hidden="true" />
      ) : done ? (
        <Check size={13} aria-hidden="true" />
      ) : (
        <Icon size={13} aria-hidden="true" />
      )}
      <span>{done ? t("plant.careLoggedDone") : t(labelKey)}</span>
    </button>
  );
}

function ScheduledTaskRow({
  t,
  language,
  task,
  intervalDays,
  taskStatus,
  busyTask,
  doneTask,
  onQuickLog,
}: {
  t: Translator;
  language: Language;
  task: "fertilize" | "rotate";
  intervalDays: number;
  taskStatus: ComputedCareTaskStatus | undefined;
  busyTask: CareEventType | null;
  doneTask: "fertilize" | "rotate" | null;
  onQuickLog: (task: "fertilize" | "rotate") => void;
}) {
  const state = taskStatus?.state ?? "unconfigured";
  const lastDate = formatShortCareDate(taskStatus?.last_at, language);
  const Icon = task === "fertilize" ? FlaskConical : RefreshCw;

  return (
    <div className="fm-lifecycle-row" data-testid={`care-task-row-${task}`}>
      <span className={`fm-lifecycle-row-icon is-${task}`} aria-hidden="true">
        <Icon size={15} />
      </span>
      <div className="fm-lifecycle-row-info">
        <div className="fm-lifecycle-row-head">
          <span className="fm-lifecycle-row-name">{t(getCareEventLabelKey(task))}</span>
          <span
            className={`fm-lifecycle-badge fm-lifecycle-badge-${state}`}
            data-testid={`care-task-badge-${task}`}
          >
            {task === "fertilize" && state === "paused_winter" && (
              <Snowflake size={11} aria-hidden="true" />
            )}
            <span>{formatCareTaskStatusLabel(t, taskStatus, intervalDays)}</span>
          </span>
        </div>
        <span className="fm-lifecycle-row-meta">
          {t("plant.careEveryDays", { days: intervalDays })}
          {lastDate ? ` · ${t("plant.careLastLogged", { date: lastDate })}` : ""}
        </span>
      </div>
      <QuickLogButton
        t={t}
        task={task}
        busy={busyTask === task}
        done={doneTask === task}
        disabled={busyTask !== null}
        onClick={() => onQuickLog(task)}
      />
    </div>
  );
}

function CareNoteInlineForm({
  t,
  noteType,
  noteText,
  busyTask,
  onChangeType,
  onChangeText,
  onSubmit,
}: {
  t: Translator;
  noteType: CareLogNoteType;
  noteText: string;
  busyTask: CareEventType | null;
  onChangeType: (type: CareLogNoteType) => void;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="fm-lifecycle-note-form" data-testid="care-log-note-form">
      <div
        className="fm-lifecycle-type-pills"
        role="radiogroup"
        aria-label={t("plant.careNoteTypeAria")}
      >
        {CARE_LOG_NOTE_TYPES.map((type) => {
          const isSelected = noteType === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`fm-lifecycle-type-pill ${isSelected ? "is-selected" : ""}`}
              onClick={() => onChangeType(type)}
            >
              <CareNoteTypeIcon type={type} />
              <span>{t(getCareEventLabelKey(type))}</span>
            </button>
          );
        })}
      </div>
      <div className="fm-lifecycle-note-input-row">
        <input
          type="text"
          maxLength={MAX_CARE_NOTE_LEN}
          className="fm-input"
          placeholder={t("plant.careNotePlaceholder")}
          value={noteText}
          aria-label={t("plant.careNotePlaceholder")}
          onChange={(e) => onChangeText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSubmit();
          }}
        />
        <button
          type="button"
          className="fm-btn fm-btn-primary fm-btn-compact"
          disabled={busyTask !== null}
          data-testid="care-log-note-save-btn"
          onClick={onSubmit}
        >
          {busyTask === noteType ? (
            <Loader2 size={13} className="fm-spin" aria-hidden="true" />
          ) : (
            <Check size={13} aria-hidden="true" />
          )}
          <span>{t("plant.careNoteSave")}</span>
        </button>
      </div>
    </div>
  );
}

export function CareLifecycleCard({
  t,
  language,
  flower,
  status,
  noteFormOpen,
  onNoteFormOpenChange,
  onLogCareEvent,
}: CareLifecycleCardProps) {
  const [busyTask, setBusyTask] = useState<CareEventType | null>(null);
  const [doneTask, setDoneTask] = useState<"fertilize" | "rotate" | null>(null);
  const [noteType, setNoteType] = useState<CareLogNoteType>("repot");
  const [noteText, setNoteText] = useState("");
  const mountedRef = useRef(true);
  const activeFlowerIdRef = useRef(flower.id);
  activeFlowerIdRef.current = flower.id;
  const doneTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset transient card state when switching plants
  useEffect(() => {
    if (doneTimerRef.current !== null) {
      window.clearTimeout(doneTimerRef.current);
      doneTimerRef.current = null;
    }
    setDoneTask(null);
    setBusyTask(null);
    setNoteText("");
    setNoteType("repot");
  }, [flower.id]);

  const fertilizeInterval =
    typeof flower.fertilize_interval_days === "number" && flower.fertilize_interval_days > 0
      ? flower.fertilize_interval_days
      : null;
  const rotateInterval =
    typeof flower.rotate_interval_days === "number" && flower.rotate_interval_days > 0
      ? flower.rotate_interval_days
      : null;

  const flashDone = (task: "fertilize" | "rotate", targetFlowerId: string) => {
    if (doneTimerRef.current !== null) {
      window.clearTimeout(doneTimerRef.current);
    }
    setDoneTask(task);
    doneTimerRef.current = window.setTimeout(() => {
      doneTimerRef.current = null;
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setDoneTask(null);
      }
    }, 1600);
  };

  const handleQuickLog = async (task: "fertilize" | "rotate") => {
    if (busyTask !== null) return;
    const targetFlowerId = flower.id;
    setBusyTask(task);
    try {
      const event = await onLogCareEvent({ flower_id: targetFlowerId, care_type: task });
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !event) return;
      flashDone(task, targetFlowerId);
    } finally {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setBusyTask(null);
      }
    }
  };

  const handleSubmitNote = async () => {
    if (busyTask !== null) return;
    const targetFlowerId = flower.id;
    const trimmed = noteText.trim();
    setBusyTask(noteType);
    try {
      const event = await onLogCareEvent({
        flower_id: targetFlowerId,
        care_type: noteType,
        note: trimmed || undefined,
      });
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !event) return;
      setNoteText("");
      onNoteFormOpenChange(false);
    } finally {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setBusyTask(null);
      }
    }
  };

  return (
    <section
      className="fm-drawer-section fm-lifecycle-card"
      aria-label={t("plant.careLifecycleTitle")}
      data-testid="care-lifecycle-card"
    >
      <div className="fm-drawer-section-header">
        <h3 className="fm-drawer-section-title">{t("plant.careLifecycleTitle")}</h3>
        <button
          type="button"
          className={`fm-btn fm-btn-compact fm-lifecycle-note-toggle ${noteFormOpen ? "is-active" : ""}`}
          aria-expanded={noteFormOpen}
          data-testid="care-log-note-toggle"
          onClick={() => onNoteFormOpenChange(!noteFormOpen)}
        >
          {noteFormOpen ? (
            <X size={13} aria-hidden="true" />
          ) : (
            <Plus size={13} aria-hidden="true" />
          )}
          <span>{noteFormOpen ? t("floors.cancel") : t("plant.logCareNote")}</span>
        </button>
      </div>

      {(fertilizeInterval !== null || rotateInterval !== null) && (
        <div className="fm-lifecycle-rows">
          {fertilizeInterval !== null && (
            <ScheduledTaskRow
              t={t}
              language={language}
              task="fertilize"
              intervalDays={fertilizeInterval}
              taskStatus={status?.fertilize_status}
              busyTask={busyTask}
              doneTask={doneTask}
              onQuickLog={(task) => void handleQuickLog(task)}
            />
          )}
          {rotateInterval !== null && (
            <ScheduledTaskRow
              t={t}
              language={language}
              task="rotate"
              intervalDays={rotateInterval}
              taskStatus={status?.rotate_status}
              busyTask={busyTask}
              doneTask={doneTask}
              onQuickLog={(task) => void handleQuickLog(task)}
            />
          )}
        </div>
      )}

      {(fertilizeInterval === null || rotateInterval === null) && (
        <div className="fm-lifecycle-unconfigured-actions">
          {fertilizeInterval === null && (
            <QuickLogButton
              t={t}
              task="fertilize"
              busy={busyTask === "fertilize"}
              done={doneTask === "fertilize"}
              disabled={busyTask !== null}
              onClick={() => void handleQuickLog("fertilize")}
            />
          )}
          {rotateInterval === null && (
            <QuickLogButton
              t={t}
              task="rotate"
              busy={busyTask === "rotate"}
              done={doneTask === "rotate"}
              disabled={busyTask !== null}
              onClick={() => void handleQuickLog("rotate")}
            />
          )}
        </div>
      )}

      {noteFormOpen && (
        <CareNoteInlineForm
          t={t}
          noteType={noteType}
          noteText={noteText}
          busyTask={busyTask}
          onChangeType={setNoteType}
          onChangeText={setNoteText}
          onSubmit={() => void handleSubmitNote()}
        />
      )}
    </section>
  );
}
