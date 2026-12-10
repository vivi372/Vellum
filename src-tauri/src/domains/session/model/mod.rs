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

/// 작업 폴더 지연 로딩 탐색기 트리 노드 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTreeNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub extension: Option<String>,
}
