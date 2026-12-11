// 설정 도메인의 Tauri IPC 커맨드 진입점입니다.

use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::settings::model::AppSettings;
use crate::domains::settings::service;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// 현재 저장된 애플리케이션 설정을 조회합니다(로컬 UI 확인용 원문 포함, 실행 로그는 `***` 마스킹).
#[tauri::command]
pub async fn get_settings(
    app: AppHandle,
    trace_id: Option<String>,
) -> Result<AppSettings, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_get_settings", trace_id = %tid);

    async move {
        let started_at = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            "get_settings 요청 수신"
        );

        let result = service::get_settings(&app, &tid).await;
        let elapsed_ms = started_at.elapsed().as_millis() as u64;

        match &result {
            Ok(res) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                model = %res.model,
                default_workspace_path = %res.default_workspace_path,
                max_tool_loop_count = res.max_tool_loop_count,
                context_limit_n = res.context_limit_n,
                context_trim_block_m = res.context_trim_block_m,
                gemini_api_key = if res.gemini_api_key.as_deref().is_some_and(|s| !s.trim().is_empty()) { "***" } else { "" },
                tavily_api_key = if res.tavily_api_key.as_deref().is_some_and(|s| !s.trim().is_empty()) { "***" } else { "" },
                elapsed_ms = elapsed_ms,
                "get_settings 응답 성공"
            ),
            Err(err) => tracing::warn!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = err.code(),
                elapsed_ms = elapsed_ms,
                "get_settings 응답 실패: {err}"
            ),
        }

        result
    }
    .instrument(span)
    .await
}

/// 애플리케이션 설정을 검증하고 저장합니다.
#[tauri::command]
pub async fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_update_settings",
        trace_id = %tid,
        model = %settings.model
    );

    async move {
        let started_at = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            model = %settings.model,
            default_workspace_path = %settings.default_workspace_path,
            system_prompt_len = settings.system_prompt.len(),
            max_tool_loop_count = settings.max_tool_loop_count,
            context_limit_n = settings.context_limit_n,
            context_trim_block_m = settings.context_trim_block_m,
            gemini_api_key = "***",
            tavily_api_key = "***",
            "update_settings 요청 수신"
        );

        let result = service::update_settings(&app, &state, settings, &tid).await;
        let elapsed_ms = started_at.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                elapsed_ms = elapsed_ms,
                "update_settings 응답 성공"
            ),
            Err(err) => tracing::warn!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = err.code(),
                elapsed_ms = elapsed_ms,
                "update_settings 응답 실패: {err}"
            ),
        }

        result
    }
    .instrument(span)
    .await
}
