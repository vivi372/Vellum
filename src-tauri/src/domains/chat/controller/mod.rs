use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::chat::model::{
    GetMessagesResponse, ResolveInterviewRequest, RetryChatRequest, SessionPlan,
};
use crate::domains::chat::service;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// Gemini SSE 스트리밍 및 에이전트 루프를 비동기로 시작하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn send_chat_message(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: String,
    message: String,
    plan_mode: Option<bool>,
    skills: Option<Vec<String>>,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_send_chat_message",
        trace_id = %tid,
        session_id = %session_id,
        message_len = message.len(),
        plan_mode = ?plan_mode
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            message_len = message.len(),
            plan_mode = ?plan_mode,
            skills = ?skills,
            "send_chat_message 진입"
        );

        let result = service::send_chat_message(
            app,
            &state,
            session_id,
            message,
            plan_mode,
            skills,
            tid.clone(),
        )
        .await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "send_chat_message 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "send_chat_message 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 진행 중인 스트리밍을 즉시 중단하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn abort_chat(
    state: State<'_, AppState>,
    session_id: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_abort_chat",
        trace_id = %tid,
        session_id = %session_id
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            "abort_chat 진입"
        );

        let result = service::abort_chat(&state, &session_id).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "abort_chat 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "abort_chat 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 커서 기반 페이징으로 세션의 메시지 목록을 조회하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn get_messages(
    state: State<'_, AppState>,
    session_id: String,
    limit: Option<usize>,
    before_created_at: Option<i64>,
    trace_id: Option<String>,
) -> Result<GetMessagesResponse, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_get_messages",
        trace_id = %tid,
        session_id = %session_id,
        limit = ?limit,
        before_created_at = ?before_created_at
    );
    let blocking_span = span.clone();

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            limit = ?limit,
            before_created_at = ?before_created_at,
            "get_messages 진입"
        );

        let db = state.db.clone();
        let join_result = tokio::task::spawn_blocking(move || {
            let _guard = blocking_span.enter();
            service::get_messages(&db, &session_id, limit, before_created_at)
        })
        .await;

        let elapsed_ms = started.elapsed().as_millis() as u64;
        let result = match join_result {
            Ok(inner) => inner,
            Err(join_err) => {
                let err = AppError::InternalFailed(format!("작업 스레드 오류: {join_err}"));
                tracing::error!(
                    target: "vellum::controller",
                    trace_id = %tid,
                    error_code = %err.code(),
                    elapsed_ms = elapsed_ms,
                    "get_messages 스레드 실패: {err}"
                );
                return Err(err);
            }
        };

        match &result {
            Ok(res) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                count = res.messages.len(),
                has_more = res.has_more,
                next_cursor = ?res.next_cursor,
                elapsed_ms = elapsed_ms,
                "get_messages 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "get_messages 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 사용자 인터뷰 카드 응답(제출/건너뛰기)을 백엔드 대기 채널에 전달하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn resolve_interview(
    state: State<'_, AppState>,
    request: ResolveInterviewRequest,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_resolve_interview",
        trace_id = %tid,
        request_id = %request.request_id,
        session_id = %request.session_id,
        submitted = request.submitted
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            request_id = %request.request_id,
            session_id = %request.session_id,
            submitted = request.submitted,
            "resolve_interview 진입"
        );

        let result = service::resolve_interview(&state, request).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "resolve_interview 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "resolve_interview 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 보관된 인메모리 스냅샷을 기반으로 중단/오류 지점부터 채팅 에이전트 루프를 재개하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn retry_chat(
    app: AppHandle,
    state: State<'_, AppState>,
    request: RetryChatRequest,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_retry_chat",
        trace_id = %tid,
        session_id = %request.session_id
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %request.session_id,
            "retry_chat 진입"
        );

        let result = service::retry_chat(app, &state, request.session_id, tid.clone()).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "retry_chat 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "retry_chat 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 세션에 저장된 작업 계획(`sessions.plan_json`)을 조회하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn get_session_plan(
    state: State<'_, AppState>,
    session_id: String,
    trace_id: Option<String>,
) -> Result<Option<SessionPlan>, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_get_session_plan",
        trace_id = %tid,
        session_id = %session_id
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            "get_session_plan 진입"
        );

        let result = service::get_session_plan(&state.db, &session_id).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(plan) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                has_plan = plan.is_some(),
                elapsed_ms = elapsed_ms,
                "get_session_plan 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "get_session_plan 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 세션에 저장된 작업 계획(`sessions.plan_json`)을 초기화하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn clear_session_plan(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_clear_session_plan",
        trace_id = %tid,
        session_id = %session_id
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            "clear_session_plan 진입"
        );

        let result = service::clear_session_plan(&app, &state.db, &session_id).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "clear_session_plan 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "clear_session_plan 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}
