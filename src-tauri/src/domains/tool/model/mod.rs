use serde::{Deserialize, Serialize};
use serde_json::Value;

/// AI 모델에 전달하는 내장 도구 스키마 정의
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ToolDefinition {
    pub name: String,
    pub description: String,
    pub parameters: Value,
}

/// `open_preview` 및 `chat:preview_trigger` 강조 정보
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PreviewHighlight {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub query: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_line: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end_line: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sheet: Option<String>,
}

/// 프리뷰 이벤트 발행용 데이터 (`Unit 5` 에이전트 루프에서 `chat:preview_trigger`로 전달)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PreviewTriggerData {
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

/// 내장 도구 실행 결과
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ToolExecutionResult {
    pub success: bool,
    pub output: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<PreviewTriggerData>,
}

/// `read_preview_file` Tauri IPC 응답 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ReadPreviewFileResponse {
    pub path: String,
    pub file_name: String,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub workbook_data: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub truncated: Option<bool>,
}
