use serde::{Deserialize, Serialize};

/// 채팅 메시지 엔티티 및 Tauri IPC 응답 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub session_id: String,
    pub role: String,
    pub content: String,
    pub tool_meta: Option<String>,
    pub created_at: i64,
}

/// 커서 기반 메시지 페이징 응답 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GetMessagesResponse {
    pub messages: Vec<ChatMessage>,
    pub has_more: bool,
    pub next_cursor: Option<i64>,
}

/// `chat:chunk` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatChunkEvent {
    pub session_id: String,
    pub text: String,
}

/// `chat:done` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatDoneEvent {
    pub session_id: String,
    pub cached_content_token_count: Option<i64>,
}

/// `chat:error` Tauri 이벤트 페이로드 (비동기 스트리밍/저장 오류 전파)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatErrorEvent {
    pub session_id: String,
    pub code: String,
    pub message: String,
}
