import { useCallback, useEffect, useState } from "react";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import {
  createSession,
  deleteSession,
  getSessions,
  renameSession,
} from "../api/sessionApi";
import type { CreateSessionPayload, Session } from "../types/session";

export interface UseSessionsResult {
  sessions: Session[];
  activeSessionId: string | null;
  isLoading: boolean;
  isMutating: boolean;
  selectSession: (sessionId: string | null) => void;
  refreshSessions: () => Promise<Session[]>;
  createNewSession: (payload?: CreateSessionPayload) => Promise<Session>;
  removeSession: (sessionId: string) => Promise<void>;
  renameSessionTitle: (sessionId: string, title: string) => Promise<Session>;
}

/**
 * 세션 목록 조회, 생성, 삭제 및 활성 세션 선택 상태를 관리하는 비-UI 코어 훅입니다.
 */
export function useSessions(autoLoad = true): UseSessionsResult {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  const refreshSessions = useCallback(async (): Promise<Session[]> => {
    setIsLoading(true);
    try {
      const list = await getSessions();
      setSessions(list);
      return list;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const createNewSession = useCallback(
    async (payload?: CreateSessionPayload): Promise<Session> => {
      setIsMutating(true);
      try {
        const created = await createSession(payload);
        setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
        setActiveSessionId(created.id);
        return created;
      } finally {
        setIsMutating(false);
      }
    },
    []
  );

  const removeSession = useCallback(
    async (sessionId: string): Promise<void> => {
      setIsMutating(true);
      try {
        await deleteSession({ sessionId });
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        setActiveSessionId((prevActive) =>
          prevActive === sessionId ? null : prevActive
        );
      } finally {
        setIsMutating(false);
      }
    },
    []
  );

  const renameSessionTitle = useCallback(
    async (sessionId: string, title: string): Promise<Session> => {
      setIsMutating(true);
      try {
        const updated = await renameSession({ sessionId, title });
        setSessions((prev) =>
          prev.map((s) => (s.id === updated.id ? updated : s))
        );
        return updated;
      } finally {
        setIsMutating(false);
      }
    },
    []
  );

  useEffect(() => {
    if (autoLoad) {
      void refreshSessions().catch(() => {
        // 에러 알림은 tauriClient의 UX 태그 분기 핸들러에서 처리됨
      });
    }
  }, [autoLoad, refreshSessions]);

  const handleTitleUpdated = useCallback(
    (payload: { sessionId: string; title: string }) => {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === payload.sessionId ? { ...s, title: payload.title } : s
        )
      );
    },
    []
  );

  useTauriEvent<{ sessionId: string; title: string }>(
    TAURI_EVENTS.SESSION_TITLE_UPDATED,
    handleTitleUpdated,
    true
  );

  return {
    sessions,
    activeSessionId,
    isLoading,
    isMutating,
    selectSession: setActiveSessionId,
    refreshSessions,
    createNewSession,
    removeSession,
    renameSessionTitle,
  };
}
