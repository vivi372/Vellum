// 채팅 기반 스킬 저장 승인(chat:skill_approval_request) 구독 및 응답 훅

import { useCallback, useEffect, useState } from "react";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { resolveSkillApproval } from "../api/skillApprovalApi";
import type { ChatDoneEvent, ChatErrorEvent } from "../types/chat";
import type {
  ChatSkillApprovalRequestPayload,
  SkillApprovalItem,
} from "../types/skillApproval";

export interface UseSkillApprovalResult {
  pendingSkillApprovals: SkillApprovalItem[];
  resolvingSkillIds: Record<string, boolean>;
  approveSkill: (requestId: string) => Promise<void>;
  rejectSkill: (requestId: string) => Promise<void>;
}

/**
 * `chat:skill_approval_request` 이벤트를 구독해 `SkillApprovalCard` 상태와 승인/취소 IPC를 관리합니다.
 */
export function useSkillApproval(
  sessionId: string | null,
  onSkillApproved?: () => void
): UseSkillApprovalResult {
  const [approvals, setApprovals] = useState<SkillApprovalItem[]>([]);
  const [resolvingSkillIds, setResolvingSkillIds] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    setApprovals([]);
    setResolvingSkillIds({});
  }, [sessionId]);

  const handleRequest = useCallback(
    (payload: ChatSkillApprovalRequestPayload) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setApprovals((prev) => {
        if (prev.some((item) => item.id === payload.requestId)) {
          return prev;
        }
        return [
          ...prev,
          {
            id: payload.requestId,
            sessionId: payload.sessionId,
            skillName: payload.skillName,
            description: payload.description,
            content: payload.content,
            isOverwrite: payload.isOverwrite,
            status: "pending",
          },
        ];
      });
    },
    [sessionId]
  );

  const handleDoneOrError = useCallback(
    (payload: ChatDoneEvent | ChatErrorEvent) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setApprovals((prev) => prev.filter((item) => item.status !== "pending"));
      setResolvingSkillIds({});
    },
    [sessionId]
  );

  useTauriEvent<ChatSkillApprovalRequestPayload>(
    TAURI_EVENTS.CHAT_SKILL_APPROVAL_REQUEST,
    handleRequest,
    Boolean(sessionId)
  );
  useTauriEvent<ChatDoneEvent>(
    TAURI_EVENTS.CHAT_DONE,
    handleDoneOrError,
    Boolean(sessionId)
  );
  useTauriEvent<ChatErrorEvent>(
    TAURI_EVENTS.CHAT_ERROR,
    handleDoneOrError,
    Boolean(sessionId)
  );

  const resolve = useCallback(
    async (requestId: string, approved: boolean) => {
      setResolvingSkillIds((prev) => ({ ...prev, [requestId]: true }));
      try {
        await resolveSkillApproval({ requestId, approved });
        setApprovals((prev) =>
          prev.map((item) =>
            item.id === requestId
              ? { ...item, status: approved ? "approved" : "rejected" }
              : item
          )
        );
        if (approved && onSkillApproved) {
          onSkillApproved();
        }
      } catch {
        setApprovals((prev) => prev.filter((item) => item.id !== requestId));
      } finally {
        setResolvingSkillIds((prev) => {
          const next = { ...prev };
          delete next[requestId];
          return next;
        });
      }
    },
    [onSkillApproved]
  );

  const approveSkill = useCallback(
    async (requestId: string) => {
      await resolve(requestId, true);
    },
    [resolve]
  );

  const rejectSkill = useCallback(
    async (requestId: string) => {
      await resolve(requestId, false);
    },
    [resolve]
  );

  return {
    pendingSkillApprovals: approvals,
    resolvingSkillIds,
    approveSkill,
    rejectSkill,
  };
}
