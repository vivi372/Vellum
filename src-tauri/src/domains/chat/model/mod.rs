use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::domains::tool::model::PreviewHighlight;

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

/// `chat:tool_status` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatToolStatusEvent {
    pub session_id: String,
    pub tool_name: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
}

/// `chat:preview_trigger` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChatPreviewTriggerEvent {
    pub session_id: String,
    pub path: String,
    pub file_name: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workbook_data: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub truncated: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub highlight: Option<PreviewHighlight>,
}

/// `chat:done` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatDoneEvent {
    pub session_id: String,
    pub cached_content_token_count: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub retry_available: Option<bool>,
}

/// `chat:error` Tauri 이벤트 페이로드 (비동기 스트리밍/저장 오류 전파)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatErrorEvent {
    pub session_id: String,
    pub code: String,
    pub message: String,
}

/// `messages.tool_meta` JSON 배열에 저장되는 도구 호출 이력 항목
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ToolMetaEntry {
    pub tool_name: String,
    pub args: Value,
    pub success: bool,
    pub output: Value,
}

/// 사용자 인터뷰 단일 질문 항목 (`single_choice` | `multi_choice` | `text`)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InterviewQuestion {
    pub id: String,
    pub question: String,
    #[serde(rename = "type")]
    pub question_type: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub required: Option<bool>,
}

/// 사용자가 제출한 단일 인터뷰 답변 항목
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InterviewAnswer {
    pub question_id: String,
    pub question: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selected_options: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_answer: Option<String>,
}

/// `chat:interview_request` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatInterviewRequestPayload {
    pub request_id: String,
    pub session_id: String,
    pub title: String,
    pub questions: Vec<InterviewQuestion>,
}

/// `resolve_interview` Tauri IPC 요청 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResolveInterviewRequest {
    pub request_id: String,
    pub session_id: String,
    pub submitted: bool,
    #[serde(default)]
    pub answers: Vec<InterviewAnswer>,
}

/// `retry_chat` Tauri IPC 요청 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RetryChatRequest {
    pub session_id: String,
}

/// 세션별 에이전트 루프 재시도 체크포인트 스냅샷
#[derive(Debug, Clone)]
pub struct RetrySnapshot {
    pub session_id: String,
    pub contents: Vec<Value>,
    pub remaining_steps: u32,
    pub model: String,
    pub user_msg_id: String,
    pub user_msg_content: String,
    pub captured_secrets: Vec<String>,
    pub secret_placeholders: Vec<(String, String)>,
    pub last_error_message_id: Option<String>,
}

/// 플랜 단계 진행 상태 (`pending` | `in_progress` | `done`)
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PlanStepStatus {
    Pending,
    InProgress,
    Done,
}

/// 플랜 체크리스트의 개별 단계 항목
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlanStep {
    pub id: String,
    pub label: String,
    pub status: PlanStepStatus,
}

/// 세션별 영구 보관되는 작업 계획(`sessions.plan_json`) DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SessionPlan {
    pub session_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub steps: Vec<PlanStep>,
    pub updated_at: i64,
}

/// `chat:plan_updated` 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatPlanUpdatedPayload {
    pub session_id: String,
    pub plan: Option<SessionPlan>,
}
