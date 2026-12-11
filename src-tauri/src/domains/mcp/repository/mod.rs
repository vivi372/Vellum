use std::time::Instant;

use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

use crate::domains::mcp::model::McpServerConfig;
use crate::shared::error::AppError;
use crate::shared::store::{KEY_MCP_SERVERS, STORE_FILE_NAME};

/// `tauri-plugin-store`에서 저장된 외부 MCP 서버 설정 목록을 로드합니다.
pub fn load_mcp_servers(app: &AppHandle) -> Result<Vec<McpServerConfig>, AppError> {
    let started = Instant::now();
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let servers = match store.get(KEY_MCP_SERVERS) {
        Some(val) => serde_json::from_value::<Vec<McpServerConfig>>(val)
            .map_err(|e| AppError::StoreReadFailed(format!("MCP 설정 역직렬화 실패: {e}")))?,
        None => Vec::new(),
    };

    tracing::info!(
        target: "vellum::repository",
        key = KEY_MCP_SERVERS,
        count = servers.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "스토어 MCP 서버 목록 조회 완료"
    );
    Ok(servers)
}

/// `tauri-plugin-store`에 외부 MCP 서버 설정 목록(원본 `env` 포함)을 저장합니다.
pub fn save_mcp_servers(app: &AppHandle, servers: &[McpServerConfig]) -> Result<(), AppError> {
    let started = Instant::now();
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let serialized = serde_json::to_value(servers)
        .map_err(|e| AppError::StoreReadFailed(format!("MCP 설정 직렬화 실패: {e}")))?;
    store.set(KEY_MCP_SERVERS, serialized);
    store
        .save()
        .map_err(|e| AppError::StoreReadFailed(format!("스토어 저장 실패: {e}")))?;

    tracing::info!(
        target: "vellum::repository",
        key = KEY_MCP_SERVERS,
        count = servers.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "스토어 MCP 서버 목록 저장 완료"
    );
    Ok(())
}

/// `tauri-plugin-store`에서 지정된 `serverName`의 외부 MCP 서버 설정을 제거합니다.
pub fn remove_mcp_server(app: &AppHandle, server_name: &str) -> Result<bool, AppError> {
    let started = Instant::now();
    let mut servers = load_mcp_servers(app)?;
    let before = servers.len();
    servers.retain(|s| s.server_name != server_name);
    let removed = servers.len() < before;

    if removed {
        save_mcp_servers(app, &servers)?;
    }

    tracing::info!(
        target: "vellum::repository",
        key = KEY_MCP_SERVERS,
        server_name = %server_name,
        removed = removed,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "스토어 MCP 서버 삭제 처리 완료"
    );
    Ok(removed)
}
