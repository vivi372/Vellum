use std::collections::HashMap;
use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::mcp::helper::extract_env_keys;
use crate::domains::mcp::model::McpServerStatusResponse;
use crate::domains::mcp::service;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// 외부 `stdio` MCP 서버를 등록·스폰하고 도구 목록을 수집하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn connect_mcp_server(
    app: AppHandle,
    state: State<'_, AppState>,
    server_name: String,
    command: String,
    args: Vec<String>,
    env: Option<HashMap<String, String>>,
    trace_id: Option<String>,
) -> Result<McpServerStatusResponse, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let env_map = env.unwrap_or_default();
    let env_keys = extract_env_keys(&env_map);
    let span = tracing::info_span!(
        "ipc_connect_mcp_server",
        trace_id = %tid,
        server_name = %server_name,
        command = %command,
        args = ?args,
        env_keys = ?env_keys
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            server_name = %server_name,
            command = %command,
            args = ?args,
            env_keys = ?env_keys,
            "connect_mcp_server 진입"
        );

        let result =
            service::connect_mcp_server(&app, &state, server_name, command, args, env_map).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(res) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                server_name = %res.server_name,
                enabled = res.enabled,
                tools = ?res.tools,
                elapsed_ms = elapsed_ms,
                "connect_mcp_server 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "connect_mcp_server 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// `serverName` 기준 외부 MCP 서버를 활성화/비활성화하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn toggle_mcp_server(
    app: AppHandle,
    state: State<'_, AppState>,
    server_name: String,
    enabled: bool,
    trace_id: Option<String>,
) -> Result<McpServerStatusResponse, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_toggle_mcp_server",
        trace_id = %tid,
        server_name = %server_name,
        enabled = enabled
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            server_name = %server_name,
            enabled = enabled,
            "toggle_mcp_server 진입"
        );

        let result = service::toggle_mcp_server(&app, &state, server_name, enabled).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(res) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                server_name = %res.server_name,
                enabled = res.enabled,
                tools = ?res.tools,
                elapsed_ms = elapsed_ms,
                "toggle_mcp_server 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "toggle_mcp_server 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}


/// 채팅 승인 카드의 승인/취소 응답을 `oneshot` 채널로 전달하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn resolve_mcp_approval(
    state: State<'_, AppState>,
    request_id: String,
    approved: bool,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_resolve_mcp_approval",
        trace_id = %tid,
        request_id = %request_id,
        approved = approved
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            request_id = %request_id,
            approved = approved,
            "resolve_mcp_approval 진입"
        );

        let result = service::resolve_mcp_approval(&state, &request_id, approved).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                request_id = %request_id,
                approved = approved,
                elapsed_ms = elapsed_ms,
                "resolve_mcp_approval 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                request_id = %request_id,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "resolve_mcp_approval 실패: {err}"
            ),
        }

        result
    }
    .instrument(span)
    .await
}

/// 등록된 외부 MCP 서버 목록과 활성 도구 상태를 조회하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn get_mcp_servers(
    app: AppHandle,
    state: State<'_, AppState>,
    trace_id: Option<String>,
) -> Result<Vec<McpServerStatusResponse>, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_get_mcp_servers", trace_id = %tid);

    async move {
        let started = Instant::now();
        let result = service::get_mcp_servers(&app, &state).await;
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "get_mcp_servers 완료"
        );
        result
    }
    .instrument(span)
    .await
}

/// 등록된 외부 `stdio` MCP 서버를 종료·삭제하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn delete_mcp_server(
    app: AppHandle,
    state: State<'_, AppState>,
    server_name: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_delete_mcp_server",
        trace_id = %tid,
        server_name = %server_name
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            server_name = %server_name,
            "delete_mcp_server 진입"
        );

        let result = service::delete_mcp_server(&app, &state, &server_name).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;
        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                server_name = %server_name,
                result = "()",
                elapsed_ms = elapsed_ms,
                "delete_mcp_server 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                server_name = %server_name,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "delete_mcp_server 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}
