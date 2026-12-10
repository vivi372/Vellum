use serde::{Deserialize, Serialize};

/// 대화 세션 엔티티 및 Tauri IPC 응답 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub title: String,
    pub workspace_path: Option<String>,
    pub context_anchor_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
}
