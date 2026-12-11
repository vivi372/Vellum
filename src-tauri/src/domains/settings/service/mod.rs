// 설정 도메인의 비즈니스 로직, 기본값 폴백, 키 병합 및 캐시 무효화를 처리합니다.

use std::time::Instant;

use tauri::AppHandle;

use crate::domains::settings::helper::{
    mask_settings_for_frontend, merge_settings_for_save, resolve_settings_from_raw,
    validate_settings,
};
use crate::domains::settings::model::AppSettings;
use crate::domains::settings::repository;
use crate::shared::error::AppError;
use crate::shared::state::AppState;

/// 현재 설정을 조회하고 기본값 폴백·정규화·민감 API 키 마스킹을 적용해 반환합니다.
#[tracing::instrument(skip(app), fields(trace_id = %trace_id))]
pub async fn get_settings(app: &AppHandle, trace_id: &str) -> Result<AppSettings, AppError> {
    let started_at = Instant::now();
    let raw = repository::load_raw_settings(app, trace_id)?;
    let mut resolved = resolve_settings_from_raw(raw);
    if resolved.default_workspace_path.trim().is_empty()
        && let Some(fallback_dir) = crate::shared::store::resolve_documents_vellum_dir(app)
    {
        resolved.default_workspace_path = fallback_dir;
    }
    let masked = mask_settings_for_frontend(resolved);
    let elapsed_ms = started_at.elapsed().as_millis();

    tracing::info!(
        trace_id = %trace_id,
        model = %masked.model,
        default_workspace_path = %masked.default_workspace_path,
        max_tool_loop_count = masked.max_tool_loop_count,
        context_limit_n = masked.context_limit_n,
        context_trim_block_m = masked.context_trim_block_m,
        has_gemini_api_key = masked.gemini_api_key.is_some(),
        has_tavily_api_key = masked.tavily_api_key.is_some(),
        elapsed_ms = elapsed_ms,
        "설정 조회 서비스 완료"
    );

    Ok(masked)
}

/// 설정 값을 검증한 뒤 기존 키와 병합 저장하고, 기본 작업 폴더 변경 시 관련 세션 캐시를 무효화합니다.
#[tracing::instrument(skip(app, state, settings), fields(trace_id = %trace_id))]
pub async fn update_settings(
    app: &AppHandle,
    state: &AppState,
    settings: AppSettings,
    trace_id: &str,
) -> Result<(), AppError> {
    let started_at = Instant::now();
    validate_settings(&settings)?;

    let existing_raw = repository::load_raw_settings(app, trace_id)?;
    let prev_default_ws = existing_raw
        .default_workspace_path
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_string();

    let next_raw = merge_settings_for_save(&existing_raw, &settings);
    let next_default_ws = next_raw
        .default_workspace_path
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_string();

    repository::save_raw_settings(app, &next_raw, trace_id)?;

    // 기본 작업 폴더가 변경된 경우 `workspace_path IS NULL`인 세션의 인메모리 캐시를 무효화합니다.
    if prev_default_ws != next_default_ws {
        let null_ws_ids = repository::list_null_workspace_session_ids(&state.db, trace_id)?;
        let mut active_workspaces = state.active_workspaces.lock().await;
        for session_id in null_ws_ids {
            active_workspaces.remove(&session_id);
        }
    }

    let elapsed_ms = started_at.elapsed().as_millis();
    tracing::info!(
        trace_id = %trace_id,
        model = %settings.model,
        default_workspace_path = %next_default_ws,
        max_tool_loop_count = settings.max_tool_loop_count,
        context_limit_n = settings.context_limit_n,
        context_trim_block_m = settings.context_trim_block_m,
        elapsed_ms = elapsed_ms,
        "설정 저장 서비스 완료"
    );

    Ok(())
}
