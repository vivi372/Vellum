// 채팅 내 register_mcp_server 승인 요청(oneshot) 상태 관리 훅

import { useCallback, useEffect, useState } from "react";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { resolveMcpApproval } from "../api/chatApi";
import type {
  ChatDoneEvent,
  ChatErrorEvent,
  ChatMcpApprovalRequestPayload,
} from "../types/chat";

export interface UseMcpApprovalResult {
  pendingApprovals: ChatMcpApprovalRequestPayload[];
  resolvingIds: string[];
  approve: (requestId: string) => Promise<void>;
  reject: (requestId: string) => Promise<void>;
}

/**
 * `chat:mcp_approval_request` 이벤트를 구독하고 `[연결 승인]` / `[취소]` 응답을 백엔드에 전달하는 훅입니다.
 */
export function useMcpApproval(sessionId: string | null): UseMcpApprovalResult {
  const [pendingApprovals, setPendingApprovals] = useState<
    ChatMcpApprovalRequestPayload[]
  >([]);
  const [resolvingIds, setResolvingIds] = useState<string[]>([]);

  useEffect(() => {
    setPendingApprovals([]);
    setResolvingIds([]);
  }, [sessionId]);

  const handleRequest = useCallback(
    (payload: ChatMcpApprovalRequestPayload) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setPendingApprovals((prev) => {
        if (prev.some((item) => item.requestId === payload.requestId)) {
          return prev;
        }
        return [...prev, payload];
      });
    },
    [sessionId]
  );

  // 턴 종료(chat:done) 또는 중단/오류(chat:error) 시 백엔드에서 이미 정리된 만료 승인 카드를 즉시 비웁니다.
  const handleTurnEnded = useCallback(
    (payload: { sessionId: string }) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setPendingApprovals([]);
      setResolvingIds([]);
    },
    [sessionId]
  );

  useTauriEvent<ChatMcpApprovalRequestPayload>(
    TAURI_EVENTS.CHAT_MCP_APPROVAL_REQUEST,
    handleRequest,
    Boolean(sessionId)
  );
  useTauriEvent<ChatDoneEvent>(
    TAURI_EVENTS.CHAT_DONE,
    handleTurnEnded,
    Boolean(sessionId)
  );
  useTauriEvent<ChatErrorEvent>(
    TAURI_EVENTS.CHAT_ERROR,
    handleTurnEnded,
    Boolean(sessionId)
  );

  const respond = useCallback(async (requestId: string, approved: boolean) => {
    setResolvingIds((prev) => [...prev, requestId]);
    try {
      await resolveMcpApproval({ requestId, approved });
      setPendingApprovals((prev) =>
        prev.filter((item) => item.requestId !== requestId)
      );
    } catch (err) {
      // 이미 만료/종료된 승인 채널이면 대기 목록에서 제거해 UI 고착을 방지합니다.
      setPendingApprovals((prev) =>
        prev.filter((item) => item.requestId !== requestId)
      );
      throw err;
    } finally {
      setResolvingIds((prev) => prev.filter((id) => id !== requestId));
    }
  }, []);

  const approve = useCallback(
    async (requestId: string) => respond(requestId, true),
    [respond]
  );

  const reject = useCallback(
    async (requestId: string) => respond(requestId, false),
    [respond]
  );

  return {
    pendingApprovals,
    resolvingIds,
    approve,
    reject,
  };
}
