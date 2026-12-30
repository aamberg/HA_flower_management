import { Check, Loader2, ShieldAlert, ShieldCheck, Stethoscope } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CareEvent } from "../../api/types";
import type { Translator } from "../../i18n";

export interface QuarantineBannerProps {
  t: Translator;
  flowerId: string;
  note?: string | null;
  onLogTreatment: () => Promise<CareEvent | null>;
  onClearQuarantine: () => Promise<boolean>;
}

export function QuarantineBanner({
  t,
  flowerId,
  note,
  onLogTreatment,
  onClearQuarantine,
}: QuarantineBannerProps) {
  const [logging, setLogging] = useState(false);
  const [justLogged, setJustLogged] = useState(false);
  const [clearing, setClearing] = useState(false);
  const mountedRef = useRef(true);
  const activeFlowerIdRef = useRef(flowerId);
  activeFlowerIdRef.current = flowerId;
  const loggedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (loggedTimerRef.current !== null) {
        window.clearTimeout(loggedTimerRef.current);
        loggedTimerRef.current = null;
      }
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset transient feedback when switching plants
  useEffect(() => {
    if (loggedTimerRef.current !== null) {
      window.clearTimeout(loggedTimerRef.current);
      loggedTimerRef.current = null;
    }
    setJustLogged(false);
    setLogging(false);
    setClearing(false);
  }, [flowerId]);

  const handleLogTreatment = async () => {
    if (logging || clearing) return;
    const targetFlowerId = flowerId;
    setLogging(true);
    try {
      const event = await onLogTreatment();
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !event) return;
      if (loggedTimerRef.current !== null) {
        window.clearTimeout(loggedTimerRef.current);
      }
      setJustLogged(true);
      loggedTimerRef.current = window.setTimeout(() => {
        loggedTimerRef.current = null;
        if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
          setJustLogged(false);
        }
      }, 1800);
    } finally {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setLogging(false);
      }
    }
  };

  const handleClearQuarantine = async () => {
    if (logging || clearing) return;
    const targetFlowerId = flowerId;
    setClearing(true);
    try {
      await onClearQuarantine();
    } finally {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setClearing(false);
      }
    }
  };

  const trimmedNote = note?.trim();

  return (
    <div
      className="fm-drawer-quarantine-banner"
      role="status"
      data-testid="drawer-quarantine-banner"
    >
      <div className="fm-drawer-quarantine-main">
        <ShieldAlert size={15} className="fm-drawer-quarantine-icon" aria-hidden="true" />
        <div className="fm-drawer-quarantine-copy">
          <span className="fm-drawer-quarantine-title">{t("plant.quarantineBannerTitle")}</span>
          {trimmedNote && <span className="fm-drawer-quarantine-note">{trimmedNote}</span>}
        </div>
      </div>
      <div className="fm-drawer-quarantine-actions">
        <button
          type="button"
          className={`fm-drawer-quarantine-btn ${justLogged ? "is-done" : ""}`}
          disabled={logging || clearing}
          data-testid="quarantine-log-treatment-btn"
          onClick={() => void handleLogTreatment()}
        >
          {logging ? (
            <Loader2 size={12} className="fm-spin" aria-hidden="true" />
          ) : justLogged ? (
            <Check size={12} aria-hidden="true" />
          ) : (
            <Stethoscope size={12} aria-hidden="true" />
          )}
          <span>{justLogged ? t("plant.careLoggedDone") : t("plant.quarantineLogTreatment")}</span>
        </button>
        <button
          type="button"
          className="fm-drawer-quarantine-btn fm-drawer-quarantine-btn-clear"
          disabled={logging || clearing}
          data-testid="quarantine-clear-btn"
          onClick={() => void handleClearQuarantine()}
        >
          {clearing ? (
            <Loader2 size={12} className="fm-spin" aria-hidden="true" />
          ) : (
            <ShieldCheck size={12} aria-hidden="true" />
          )}
          <span>{t("plant.quarantineClear")}</span>
        </button>
      </div>
    </div>
  );
}
