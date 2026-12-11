use serde::{Deserialize, Serialize};

/// 프론트엔드/백엔드 공용 전역 스킬 설정 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillConfig {
    pub name: String,
    pub description: String,
    pub content: String,
    pub enabled: bool,
}

/// `chat:skill_approval_request` Tauri 이벤트 페이로드
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChatSkillApprovalRequestEvent {
    pub request_id: String,
    pub session_id: String,
    pub skill_name: String,
    pub description: String,
    pub content: String,
    pub is_overwrite: bool,
}

/// 채팅 기반 `save_skill` 승인 대기 결과
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SkillApprovalOutcome {
    Approved,
    Rejected,
}
