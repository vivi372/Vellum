use std::collections::HashMap;

use serde::{Deserialize, Serialize};

/// 로컬 설정 스토어에 저장되는 외부 `stdio` MCP 서버 구성 (원본 `env` 포함)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct McpServerConfig {
    pub server_name: String,
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
}

fn default_enabled() -> bool {
    true
}

/// `connect_mcp_server` 및 `toggle_mcp_server` 응답 DTO
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct McpServerStatusResponse {
    pub server_name: String,
    pub enabled: bool,
    pub tools: Vec<String>,
}

/// 채팅 기반 `register_mcp_server` 승인 요청 DTO (Unit 5 접점용)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct McpApprovalRequest {
    pub request_id: String,
    pub session_id: String,
    pub server_name: String,
    pub command: String,
    pub args: Vec<String>,
    pub env_keys: Vec<String>,
}

/// 채팅 기반 MCP 연결 승인 결과 DTO (Unit 5 접점용)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct McpApprovalResult {
    pub request_id: String,
    pub approved: bool,
}
