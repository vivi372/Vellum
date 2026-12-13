import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  AbortChatRequest,
  GetMessagesRequest,
  GetMessagesResponse,
  ResolveMcpApprovalRequest,
  RetryChatRequest,
  SendChatMessageRequest,
} from "../types/chat";
import type { SessionPlan } from "../types/plan";

/** 백엔드 Gemini SSE 스트리밍 및 에이전트 루프를 시작합니다. */
export async function sendChatMessage(
  payload: SendChatMessageRequest
): Promise<void> {
  return invokeCommand<void>("send_chat_message", {
    sessionId: payload.sessionId,
    message: payload.message,
    planMode: payload.planMode,
    skills: payload.skills,
  });
}

/** 세션에 저장된 작업 계획(`sessions.plan_json`)을 조회합니다. */
export async function getSessionPlan(
  sessionId: string
): Promise<SessionPlan | null> {
  return invokeCommand<SessionPlan | null>("get_session_plan", {
    sessionId,
  });
}

/** 세션에 저장된 작업 계획(`sessions.plan_json`)을 초기화합니다. */
export async function clearSessionPlan(sessionId: string): Promise<void> {
  return invokeCommand<void>("clear_session_plan", {
    sessionId,
  });
}

/** 진행 중인 세션의 스트리밍을 즉시 중단합니다. */
export async function abortChat(payload: AbortChatRequest): Promise<void> {
  return invokeCommand<void>("abort_chat", {
    sessionId: payload.sessionId,
  });
}

/** 보관된 백엔드 스냅샷을 기반으로 중단/오류 지점부터 응답을 재개합니다. */
export async function retryChat(payload: RetryChatRequest): Promise<void> {
  return invokeCommand<void>("retry_chat", {
    request: {
      sessionId: payload.sessionId,
    },
  });
}

/** 커서 기반 페이징으로 세션의 메시지 목록을 조회합니다. */
export async function getMessages(
  payload: GetMessagesRequest
): Promise<GetMessagesResponse> {
  return invokeCommand<GetMessagesResponse>("get_messages", {
    sessionId: payload.sessionId,
    limit: payload.limit,
    beforeCreatedAt: payload.beforeCreatedAt,
  });
}

/** 채팅 승인 카드의 승인/취소 응답을 백엔드 `oneshot` 채널로 전달합니다. */
export async function resolveMcpApproval(
  payload: ResolveMcpApprovalRequest
): Promise<void> {
  return invokeCommand<void>("resolve_mcp_approval", {
    requestId: payload.requestId,
    approved: payload.approved,
  });
}
