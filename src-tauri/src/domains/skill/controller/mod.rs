use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::skill::model::SkillConfig;
use crate::domains::skill::service;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// 전역 스킬 목록 조회 Tauri IPC 커맨드
#[tauri::command]
pub async fn get_skills(app: AppHandle, trace_id: Option<String>) -> Result<Vec<SkillConfig>, AppError> {
    let tid = trace_id.filter(|s| !s.trim().is_empty()).unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_get_skills", trace_id = %tid);

    async move {
        let started = Instant::now();
        tracing::info!(target: "vellum::controller", trace_id = %tid, "get_skills 진입");
        let result = service::get_skills(&app);
        let elapsed_ms = started.elapsed().as_millis() as u64;
        match &result {
            Ok(list) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                skill_count = list.len(),
                elapsed_ms = elapsed_ms,
                "get_skills 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "get_skills 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 설정 모달에서 전역 스킬 생성/수정 저장 Tauri IPC 커맨드
#[tauri::command]
pub async fn save_skill_config(
    app: AppHandle,
    name: String,
    description: String,
    content: String,
    original_name: Option<String>,
    trace_id: Option<String>,
) -> Result<SkillConfig, AppError> {
    let tid = trace_id.filter(|s| !s.trim().is_empty()).unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_save_skill_config", trace_id = %tid, name = %name);

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            name = %name,
            original_name = ?original_name,
            content_len = content.len(),
            "save_skill_config 진입"
        );
        let result =
            service::save_skill_config(&app, &name, &description, &content, original_name.as_deref());
        let elapsed_ms = started.elapsed().as_millis() as u64;
        match &result {
            Ok(saved) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                name = %saved.name,
                enabled = saved.enabled,
                elapsed_ms = elapsed_ms,
                "save_skill_config 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "save_skill_config 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 전역 스킬 파일 삭제 Tauri IPC 커맨드
#[tauri::command]
pub async fn delete_skill(
    app: AppHandle,
    name: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id.filter(|s| !s.trim().is_empty()).unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_delete_skill", trace_id = %tid, name = %name);

    async move {
        let started = Instant::now();
        tracing::info!(target: "vellum::controller", trace_id = %tid, name = %name, "delete_skill 진입");
        let result = service::delete_skill(&app, &name);
        let elapsed_ms = started.elapsed().as_millis() as u64;
        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                name = %name,
                elapsed_ms = elapsed_ms,
                "delete_skill 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "delete_skill 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 전역 스킬 활성/비활성 토글 Tauri IPC 커맨드
#[tauri::command]
pub async fn toggle_skill(
    app: AppHandle,
    name: String,
    enabled: bool,
    trace_id: Option<String>,
) -> Result<SkillConfig, AppError> {
    let tid = trace_id.filter(|s| !s.trim().is_empty()).unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_toggle_skill", trace_id = %tid, name = %name, enabled = enabled);

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            name = %name,
            enabled = enabled,
            "toggle_skill 진입"
        );
        let result = service::toggle_skill(&app, &name, enabled);
        let elapsed_ms = started.elapsed().as_millis() as u64;
        match &result {
            Ok(skill) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                name = %skill.name,
                enabled = skill.enabled,
                elapsed_ms = elapsed_ms,
                "toggle_skill 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "toggle_skill 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 채팅 `SkillApprovalCard` 승인/취소 응답 전달 Tauri IPC 커맨드
#[tauri::command]
pub async fn resolve_skill_approval(
    state: State<'_, AppState>,
    request_id: String,
    approved: bool,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id.filter(|s| !s.trim().is_empty()).unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_resolve_skill_approval",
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
            "resolve_skill_approval 진입"
        );
        let result = service::resolve_skill_approval(&state, &request_id, approved).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;
        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                request_id = %request_id,
                elapsed_ms = elapsed_ms,
                "resolve_skill_approval 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "resolve_skill_approval 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}
