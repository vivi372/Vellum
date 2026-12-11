use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;

use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, oneshot};
use tokio_util::sync::CancellationToken;

use crate::clients::mcp_stdio::McpStdioClient;
use crate::domains::mcp::helper::extract_env_keys;
use crate::domains::mcp::model::{McpApprovalRequest, McpServerConfig, McpServerStatusResponse};
use crate::domains::mcp::repository;
use crate::domains::tool::service as tool_service;
use crate::shared::error::AppError;
use crate::shared::state::{ActiveMcpServer, AppState};
use crate::shared::utils::new_id;

/// 순수 프로세스 스폰 + `tools/list` 수집 + `AppState` 등록 + `tool_cache` 재정렬 코어 (Unit 5 승인 루프 및 테스트 공용)
#[tracing::instrument(skip(state, env), fields(server_name = %server_name, command = %command, args = ?args, env_keys = ?extract_env_keys(&env)))]
pub async fn spawn_and_register_mcp(
    state: &AppState,
    server_name: String,
    command: String,
    args: Vec<String>,
    env: HashMap<String, String>,
) -> Result<McpServerStatusResponse, AppError> {
    let started = Instant::now();
    let trimmed_name = server_name.trim().to_string();
    let trimmed_cmd = command.trim().to_string();

    if trimmed_name.is_empty() || trimmed_cmd.is_empty() {
        return Err(AppError::McpSpawnFailed(
            "서버 이름과 실행 명령어는 필수입니다.".to_string(),
        ));
    }

    // 동일 serverName이 이미 활성 상태면 새 프로세스 스폰 전에 기존 프로세스를 먼저 종료·회수합니다.
    let existing_server = {
        let mut servers = state.mcp_servers.lock().await;
        servers.remove(&trimmed_name)
    };
    if let Some(old) = existing_server {
        let mut guard = old.client.lock().await;
        let _ = guard.shutdown().await;
        drop(guard);
        tool_service::rebuild_sorted_tool_cache(state).await;
    }

    let mut client = McpStdioClient::spawn_and_initialize(&trimmed_cmd, &args, &env).await?;
    let tools = match client.list_tools().await {
        Ok(list) => list,
        Err(err) => {
            let _ = client.shutdown().await;
            tracing::error!(
                target: "vellum::mcp::service",
                server_name = %trimmed_name,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "MCP tools/list 수집 실패: {err}"
            );
            return Err(AppError::McpSpawnFailed(format!(
                "'{trimmed_name}' 도구 목록 수집 실패: {err}"
            )));
        }
    };

    let tool_names: Vec<String> = tools.iter().map(|t| t.name.clone()).collect();

    {
        let mut servers = state.mcp_servers.lock().await;
        servers.insert(
            trimmed_name.clone(),
            ActiveMcpServer {
                server_name: trimmed_name.clone(),
                client: Arc::new(Mutex::new(client)),
                tools,
            },
        );
    }

    tool_service::rebuild_sorted_tool_cache(state).await;

    let res = McpServerStatusResponse {
        server_name: trimmed_name,
        enabled: true,
        tools: tool_names,
    };

    tracing::info!(
        target: "vellum::mcp::service",
        server_name = %res.server_name,
        tool_count = res.tools.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "MCP 서버 스폰 및 도구 등록 완료"
    );
    Ok(res)
}

/// 활성 MCP 서버 프로세스를 종료·회수하고 `tool_cache`에서 제거합니다.
#[tracing::instrument(skip(state), fields(server_name = %server_name))]
pub async fn stop_and_unregister_mcp(
    state: &AppState,
    server_name: &str,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed = server_name.trim();
    let removed = {
        let mut servers = state.mcp_servers.lock().await;
        servers.remove(trimmed)
    };

    if let Some(srv) = removed {
        let mut guard = srv.client.lock().await;
        let _ = guard.shutdown().await;
    }

    tool_service::rebuild_sorted_tool_cache(state).await;

    tracing::info!(
        target: "vellum::mcp::service",
        server_name = %trimmed,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "MCP 서버 비활성화 및 프로세스 회수 완료"
    );
    Ok(())
}

/// 외부 `stdio` MCP 서버 설정을 스토어에 저장하고 스폰·도구 수집을 수행합니다.
#[tracing::instrument(skip(app, state, env), fields(server_name = %server_name, command = %command, args = ?args, env_keys = ?extract_env_keys(&env)))]
pub async fn connect_mcp_server(
    app: &AppHandle,
    state: &AppState,
    server_name: String,
    command: String,
    args: Vec<String>,
    env: HashMap<String, String>,
) -> Result<McpServerStatusResponse, AppError> {
    let started = Instant::now();
    let trimmed_name = server_name.trim().to_string();

    let status = spawn_and_register_mcp(
        state,
        trimmed_name.clone(),
        command.clone(),
        args.clone(),
        env.clone(),
    )
    .await?;

    let mut stored = match repository::load_mcp_servers(app) {
        Ok(list) => list,
        Err(err) => {
            let _ = stop_and_unregister_mcp(state, &trimmed_name).await;
            return Err(err);
        }
    };
    let new_cfg = McpServerConfig {
        server_name: trimmed_name.clone(),
        command: command.trim().to_string(),
        args,
        env,
        enabled: true,
    };

    if let Some(existing) = stored.iter_mut().find(|s| s.server_name == trimmed_name) {
        *existing = new_cfg;
    } else {
        stored.push(new_cfg);
    }

    if let Err(err) = repository::save_mcp_servers(app, &stored) {
        let _ = stop_and_unregister_mcp(state, &trimmed_name).await;
        return Err(err);
    }

    tracing::info!(
        target: "vellum::mcp::service",
        server_name = %status.server_name,
        tools = ?status.tools,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "connect_mcp_server 완료"
    );
    Ok(status)
}

/// `serverName` 기준 외부 MCP 서버를 활성화 또는 비활성화로 전환합니다.
#[tracing::instrument(skip(app, state), fields(server_name = %server_name, enabled = enabled))]
pub async fn toggle_mcp_server(
    app: &AppHandle,
    state: &AppState,
    server_name: String,
    enabled: bool,
) -> Result<McpServerStatusResponse, AppError> {
    let started = Instant::now();
    let trimmed_name = server_name.trim().to_string();
    let mut stored = match repository::load_mcp_servers(app) {
        Ok(list) => list,
        Err(err) => {
            let _ = stop_and_unregister_mcp(state, &trimmed_name).await;
            return Err(err);
        }
    };

    let idx = stored
        .iter()
        .position(|s| s.server_name == trimmed_name)
        .ok_or_else(|| {
            AppError::McpProtocolFailed(format!("등록되지 않은 MCP 서버입니다: {trimmed_name}"))
        })?;

    let target_cfg = stored[idx].clone();
    let status = if enabled {
        spawn_and_register_mcp(
            state,
            target_cfg.server_name.clone(),
            target_cfg.command.clone(),
            target_cfg.args.clone(),
            target_cfg.env.clone(),
        )
        .await?
    } else {
        stop_and_unregister_mcp(state, &trimmed_name).await?;
        McpServerStatusResponse {
            server_name: trimmed_name.clone(),
            enabled: false,
            tools: Vec::new(),
        }
    };

    stored[idx].enabled = enabled;
    if let Err(err) = repository::save_mcp_servers(app, &stored) {
        if enabled {
            let _ = stop_and_unregister_mcp(state, &trimmed_name).await;
        }
        return Err(err);
    }

    tracing::info!(
        target: "vellum::mcp::service",
        server_name = %status.server_name,
        enabled = status.enabled,
        tool_count = status.tools.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "toggle_mcp_server 완료"
    );
    Ok(status)
}

/// 앱 시작 시 스토어에 저장된 활성 외부 MCP 서버를 자동 스폰하고 도구 캐시를 초기화합니다.
#[tracing::instrument(skip(app, state))]
pub async fn initialize_enabled_mcp_servers(app: &AppHandle, state: &AppState) {
    let started = Instant::now();
    let servers = match repository::load_mcp_servers(app) {
        Ok(list) => list,
        Err(err) => {
            tracing::error!(
                target: "vellum::mcp::service",
                "초기 MCP 서버 설정 로드 실패: {err}"
            );
            tool_service::rebuild_sorted_tool_cache(state).await;
            return;
        }
    };

    for cfg in servers.into_iter().filter(|s| s.enabled) {
        if let Err(err) = spawn_and_register_mcp(
            state,
            cfg.server_name.clone(),
            cfg.command,
            cfg.args,
            cfg.env,
        )
        .await
        {
            tracing::warn!(
                target: "vellum::mcp::service",
                server_name = %cfg.server_name,
                "초기 MCP 서버 스폰 실패(무시하고 계속): {err}"
            );
        }
    }

    tool_service::rebuild_sorted_tool_cache(state).await;
    tracing::info!(
        target: "vellum::mcp::service",
        elapsed_ms = started.elapsed().as_millis() as u64,
        "앱 시작 시 MCP 서버 및 도구 캐시 초기화 완료"
    );
}

/// 앱 종료 시 실행 중인 모든 외부 `stdio` MCP 자식 프로세스를 일괄 종료·회수합니다.
pub async fn shutdown_all_mcp_servers(state: &AppState) {
    let drained: Vec<ActiveMcpServer> = {
        let mut servers = state.mcp_servers.lock().await;
        servers.drain().map(|(_, v)| v).collect()
    };

    for srv in drained {
        let mut guard = srv.client.lock().await;
        let _ = guard.shutdown().await;
    }
}

/// `register_mcp_server` 승인 대기 결과
#[derive(Debug, Clone)]
pub enum McpApprovalOutcome {
    Approved(McpServerStatusResponse),
    Rejected,
}

/// `resolve_mcp_approval` IPC로부터 전달된 승인 여부를 `oneshot` 채널로 전달합니다.
#[tracing::instrument(skip(state), fields(request_id = %request_id, approved = approved))]
pub async fn resolve_mcp_approval(
    state: &AppState,
    request_id: &str,
    approved: bool,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_id = request_id.trim();
    if trimmed_id.is_empty() {
        return Err(AppError::McpProtocolFailed(
            "유효하지 않은 MCP 승인 요청 ID입니다.".to_string(),
        ));
    }

    let sender = {
        let mut approvals = state.mcp_approvals.lock().await;
        approvals.remove(trimmed_id)
    };

    let Some(tx) = sender else {
        let err = AppError::McpProtocolFailed(format!(
            "대기 중인 MCP 승인 요청을 찾을 수 없습니다: {trimmed_id}"
        ));
        tracing::warn!(
            target: "vellum::mcp::service",
            request_id = %trimmed_id,
            error_code = %err.code(),
            elapsed_ms = started.elapsed().as_millis() as u64,
            "resolve_mcp_approval 실패: {err}"
        );
        return Err(err);
    };

    tx.send(approved).map_err(|_| {
        AppError::McpProtocolFailed("MCP 승인 대기 채널이 이미 종료되었습니다.".to_string())
    })?;

    tracing::info!(
        target: "vellum::mcp::service",
        request_id = %trimmed_id,
        approved = approved,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "resolve_mcp_approval 완료"
    );
    Ok(())
}

/// `register_mcp_server` 호출 시 `oneshot` 승인 대기 후 승인되면 저장·스폰·도구 재정렬을 수행합니다.
#[allow(clippy::too_many_arguments)]
#[tracing::instrument(skip(app, state, env, cancel_token), fields(session_id = %session_id, server_name = %server_name, command = %command, env_keys = ?extract_env_keys(&env)))]
pub async fn request_and_wait_mcp_approval(
    app: &AppHandle,
    state: &AppState,
    session_id: &str,
    server_name: String,
    command: String,
    args: Vec<String>,
    env: HashMap<String, String>,
    cancel_token: &CancellationToken,
) -> Result<McpApprovalOutcome, AppError> {
    let started = Instant::now();
    let request_id = new_id();
    let env_keys = extract_env_keys(&env);
    let (tx, rx) = oneshot::channel::<bool>();

    {
        let mut approvals = state.mcp_approvals.lock().await;
        approvals.insert(request_id.clone(), tx);
    }

    let payload = McpApprovalRequest {
        request_id: request_id.clone(),
        session_id: session_id.to_string(),
        server_name: server_name.clone(),
        command: command.clone(),
        args: args.clone(),
        env_keys,
    };

    if let Err(err) = app.emit("chat:mcp_approval_request", payload) {
        let mut approvals = state.mcp_approvals.lock().await;
        approvals.remove(&request_id);
        return Err(AppError::InternalFailed(format!(
            "MCP 승인 요청 이벤트 발행 실패: {err}"
        )));
    }

    let approved = tokio::select! {
        biased;
        _ = cancel_token.cancelled() => {
            let mut approvals = state.mcp_approvals.lock().await;
            approvals.remove(&request_id);
            tracing::info!(
                target: "vellum::mcp::service",
                session_id = %session_id,
                server_name = %server_name,
                request_id = %request_id,
                elapsed_ms = started.elapsed().as_millis() as u64,
                "MCP 승인 대기 중 중단됨"
            );
            return Err(AppError::ChatStreamInterrupted("사용자에 의해 중단되었습니다.".to_string()));
        }
        res = rx => {
            res.unwrap_or_default()
        }
    };

    if !approved {
        tracing::info!(
            target: "vellum::mcp::service",
            session_id = %session_id,
            server_name = %server_name,
            request_id = %request_id,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "사용자가 외부 MCP 등록을 거절했습니다"
        );
        return Ok(McpApprovalOutcome::Rejected);
    }

    let status = connect_mcp_server(app, state, server_name, command, args, env).await?;
    tracing::info!(
        target: "vellum::mcp::service",
        session_id = %session_id,
        server_name = %status.server_name,
        request_id = %request_id,
        tool_count = status.tools.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "MCP 승인 및 연결 완료"
    );
    Ok(McpApprovalOutcome::Approved(status))
}

/// 저장된 외부 MCP 서버 목록과 현재 활성 프로세스 도구 상태를 병합해 반환합니다.
#[tracing::instrument(skip(app, state))]
pub async fn get_mcp_servers(
    app: &AppHandle,
    state: &AppState,
) -> Result<Vec<McpServerStatusResponse>, AppError> {
    let saved_configs = repository::load_mcp_servers(app)?;
    let active = state.mcp_servers.lock().await;
    let mut results: Vec<McpServerStatusResponse> = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for cfg in saved_configs {
        seen.insert(cfg.server_name.clone());
        let active_tools = active
            .get(&cfg.server_name)
            .map(|srv| srv.tools.iter().map(|t| t.name.clone()).collect())
            .unwrap_or_default();
        let is_active = active.contains_key(&cfg.server_name);
        results.push(McpServerStatusResponse {
            server_name: cfg.server_name,
            enabled: cfg.enabled && is_active,
            tools: active_tools,
        });
    }

    for (name, srv) in active.iter() {
        if seen.insert(name.clone()) {
            results.push(McpServerStatusResponse {
                server_name: name.clone(),
                enabled: true,
                tools: srv.tools.iter().map(|t| t.name.clone()).collect(),
            });
        }
    }

    results.sort_by(|a, b| a.server_name.cmp(&b.server_name));
    Ok(results)
}

/// 외부 MCP 서버의 활성 자식 프로세스를 종료·회수하고 스토어에서 삭제한 뒤 도구 캐시를 재정렬합니다.
#[tracing::instrument(skip(app, state), fields(server_name = %server_name))]
pub async fn delete_mcp_server(
    app: &AppHandle,
    state: &AppState,
    server_name: &str,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_name = server_name.trim();
    if trimmed_name.is_empty() {
        return Err(AppError::McpServerNotFound("빈 서버 이름".to_string()));
    }

    tracing::info!(
        target: "vellum::mcp::service",
        server_name = %trimmed_name,
        "delete_mcp_server 서비스 시작"
    );

    // 1) 실행 중인 자식 프로세스가 있으면 먼저 종료·회수해 고아 프로세스를 방지
    let active_server = {
        let mut servers = state.mcp_servers.lock().await;
        servers.remove(trimmed_name)
    };
    let was_active = active_server.is_some();
    if let Some(old) = active_server {
        let mut guard = old.client.lock().await;
        let _ = guard.shutdown().await;
    }

    // 2) 로컬 스토어에서 서버 설정(env 원본 포함) 제거
    let removed_from_store = repository::remove_mcp_server(app, trimmed_name)?;
    if !was_active && !removed_from_store {
        return Err(AppError::McpServerNotFound(trimmed_name.to_string()));
    }

    // 3) 남은 내장 13종 + 활성 외부 MCP 도구 스키마 알파벳순 재정렬 및 AppState 갱신
    tool_service::rebuild_sorted_tool_cache(state).await;

    tracing::info!(
        target: "vellum::mcp::service",
        server_name = %trimmed_name,
        was_active = was_active,
        removed_from_store = removed_from_store,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "delete_mcp_server 서비스 완료"
    );
    Ok(())
}
