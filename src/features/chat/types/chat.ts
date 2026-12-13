/** 메시지 발화 주체 */
export type ChatRole = "user" | "model" | "tool";

/** SQLite `messages` 테이블과 매핑되는 채팅 메시지 DTO */
export interface ChatMessage {
  id: string;
  sessionId: string;
  role: ChatRole;
  content: string;
  toolMeta?: string | null;
  createdAt: number;
}

/** `send_chat_message` 커맨드 요청 페이로드 */
export interface SendChatMessageRequest {
  sessionId: string;
  message: string;
  planMode?: boolean;
  skills?: string[];
}

/** `abort_chat` 커맨드 요청 페이로드 */
export interface AbortChatRequest {
  sessionId: string;
}

/** `retry_chat` 커맨드 요청 페이로드 */
export interface RetryChatRequest {
  sessionId: string;
}

/** `get_messages` 커맨드 요청 페이로드 */
export interface GetMessagesRequest {
  sessionId: string;
  limit?: number;
  beforeCreatedAt?: number;
}

/** `get_messages` 커서 기반 페이징 응답 DTO */
export interface GetMessagesResponse {
  messages: ChatMessage[];
  hasMore: boolean;
  nextCursor: number | null;
}

/** `chat:chunk` 이벤트 페이로드 */
export interface ChatChunkEvent {
  sessionId: string;
  text: string;
}

/** `chat:done` 이벤트 페이로드 */
export interface ChatDoneEvent {
  sessionId: string;
  cachedContentTokenCount?: number | null;
  retryAvailable?: boolean;
}

/** `chat:error` 이벤트 페이로드 */
export interface ChatErrorEvent {
  sessionId: string;
  code: string;
  message: string;
}

/** `chat:tool_status` 이벤트 페이로드 */
export interface ChatToolStatusPayload {
  sessionId: string;
  toolName: string;
  status: "running" | "completed" | "failed";
  summary?: string;
}

/** 기존 호환용 별칭 */
export type ToolStatusEvent = ChatToolStatusPayload;
export type ChatDonePayload = ChatDoneEvent;

/** `chat:mcp_approval_request` 이벤트 페이로드 */
export interface ChatMcpApprovalRequestPayload {
  requestId: string;
  sessionId: string;
  serverName: string;
  command: string;
  args: string[];
  envKeys: string[];
}

/** `resolve_mcp_approval` IPC 요청 페이로드 */
export interface ResolveMcpApprovalRequest {
  requestId: string;
  approved: boolean;
}
