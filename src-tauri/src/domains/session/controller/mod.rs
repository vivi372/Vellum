use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::session::model::Session;
use crate::domains::session::service;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// 새 대화 세션을 생성하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn create_session(
    app: AppHandle,
    state: State<'_, AppState>,
    title: Option<String>,
    workspace_path: Option<String>,
    trace_id: Option<String>,
) -> Result<Session, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_create_session",
        trace_id = %tid,
        title = ?title,
        workspace_path = ?workspace_path
    );
    let blocking_span = span.clone();

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            title = ?title,
            workspace_path = ?workspace_path,
            "create_session 진입"
        );

        let db = state.db.clone();
        let join_result = tokio::task::spawn_blocking(move || {
            let _guard = blocking_span.enter();
            service::create_session_with_app(&app, &db, title, workspace_path)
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
                    "create_session 스레드 실패: {err}"
                );
                return Err(err);
            }
        };

        match &result {
            Ok(session) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                session = ?session,
                elapsed_ms = elapsed_ms,
                "create_session 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "create_session 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 전체 대화 세션 목록을 조회하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn get_sessions(
    state: State<'_, AppState>,
    trace_id: Option<String>,
) -> Result<Vec<Session>, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!("ipc_get_sessions", trace_id = %tid);
    let blocking_span = span.clone();

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            "get_sessions 진입"
        );

        let db = state.db.clone();
        let join_result = tokio::task::spawn_blocking(move || {
            let _guard = blocking_span.enter();
            service::get_sessions(&db)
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
                    "get_sessions 스레드 실패: {err}"
                );
                return Err(err);
            }
        };

        match &result {
            Ok(sessions) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                count = sessions.len(),
                sessions = ?sessions,
                elapsed_ms = elapsed_ms,
                "get_sessions 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "get_sessions 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 지정된 세션을 삭제하는 Tauri IPC 커맨드 (`ON DELETE CASCADE`)
#[tauri::command]
pub async fn delete_session(
    state: State<'_, AppState>,
    session_id: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_delete_session",
        trace_id = %tid,
        session_id = %session_id
    );
    let blocking_span = span.clone();

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            "delete_session 진입"
        );

        let db = state.db.clone();
        let join_result = tokio::task::spawn_blocking(move || {
            let _guard = blocking_span.enter();
            service::delete_session(&db, &session_id)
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
                    "delete_session 스레드 실패: {err}"
                );
                return Err(err);
            }
        };

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "delete_session 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "delete_session 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}
