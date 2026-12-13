// 세션별 작업 계획(sessions.plan_json) 복원, 실시간 구독 및 초기화를 관리하는 훅

import { useCallback, useEffect, useRef, useState } from "react";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { clearSessionPlan, getSessionPlan } from "../api/chatApi";
import type { ChatPlanUpdatedPayload, SessionPlan } from "../types/plan";

export interface UseSessionPlanResult {
  plan: SessionPlan | null;
  isLoading: boolean;
  clearPlan: () => Promise<void>;
}

/**
 * 활성 세션의 작업 계획(`SessionPlan`)을 조회·복원하고 `chat:plan_updated` 이벤트를 실시간 반영합니다.
 */
export function useSessionPlan(sessionId: string | null): UseSessionPlanResult {
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const activeSessionRef = useRef<string | null>(sessionId);
  const liveEventAppliedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    activeSessionRef.current = sessionId;
    liveEventAppliedRef.current = false;
    setPlan(null);

    if (!sessionId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    void getSessionPlan(sessionId)
      .then((loaded) => {
        if (
          !cancelled &&
          activeSessionRef.current === sessionId &&
          !liveEventAppliedRef.current
        ) {
          setPlan(loaded ?? null);
        }
      })
      .catch(() => {
        if (
          !cancelled &&
          activeSessionRef.current === sessionId &&
          !liveEventAppliedRef.current
        ) {
          setPlan(null);
        }
      })
      .finally(() => {
        if (!cancelled && activeSessionRef.current === sessionId) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const handlePlanUpdated = useCallback(
    (payload: ChatPlanUpdatedPayload) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      liveEventAppliedRef.current = true;
      setPlan(payload.plan ?? null);
    },
    [sessionId]
  );

  useTauriEvent<ChatPlanUpdatedPayload>(
    TAURI_EVENTS.CHAT_PLAN_UPDATED,
    handlePlanUpdated,
    Boolean(sessionId)
  );

  const clearPlan = useCallback(async () => {
    if (!sessionId) {
      setPlan(null);
      return;
    }
    await clearSessionPlan(sessionId);
    liveEventAppliedRef.current = true;
    setPlan(null);
  }, [sessionId]);

  return {
    plan,
    isLoading,
    clearPlan,
  };
}
