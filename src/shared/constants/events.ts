/** 백엔드에서 발행하는 Tauri 이벤트 이름 상수 (`도메인:snake_case`) */
export const TAURI_EVENTS = {
  CHAT_CHUNK: "chat:chunk",
  CHAT_TOOL_STATUS: "chat:tool_status",
  CHAT_MCP_APPROVAL_REQUEST: "chat:mcp_approval_request",
  CHAT_SKILL_APPROVAL_REQUEST: "chat:skill_approval_request",
  CHAT_INTERVIEW_REQUEST: "chat:interview_request",
  CHAT_PREVIEW_TRIGGER: "chat:preview_trigger",
  CHAT_PLAN_UPDATED: "chat:plan_updated",
  CHAT_DONE: "chat:done",
  CHAT_ERROR: "chat:error",
  SESSION_TITLE_UPDATED: "session:title_updated",
} as const;

/** 지원 모델 상수 */
export const GEMINI_MODELS = {
  HYDROGEN: "gemini-4-hydrogen",
  NEON: "gemini-4-neon",
} as const;
