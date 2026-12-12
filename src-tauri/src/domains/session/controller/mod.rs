use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::session::model::{Session, WorkspaceTreeNode};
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

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            "delete_session 진입"
        );

        let result = service::delete_session_with_state(&state, &session_id).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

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

/// 세션의 활성 작업 폴더를 즉시 전환하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn set_session_workspace(
    state: State<'_, AppState>,
    session_id: String,
    path: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_set_session_workspace",
        trace_id = %tid,
        session_id = %session_id,
        path = %path
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            path = %path,
            "set_session_workspace 진입"
        );

        let result = service::set_session_workspace(&state, &session_id, &path).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "set_session_workspace 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "set_session_workspace 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 새 대화 시작 전 임시 작업 폴더를 설정하거나 초기화하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn set_draft_workspace(
    state: State<'_, AppState>,
    path: Option<String>,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_set_draft_workspace",
        trace_id = %tid,
        path = ?path
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            path = ?path,
            "set_draft_workspace 진입"
        );

        let result = service::set_draft_workspace(&state, path).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(()) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                result = "()",
                elapsed_ms = elapsed_ms,
                "set_draft_workspace 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "set_draft_workspace 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 작업 폴더 내 `.md`/`.html` 문서 및 하위 폴더를 1뎁스 지연 로딩으로 조회하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn get_workspace_tree(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: String,
    sub_path: Option<String>,
    trace_id: Option<String>,
) -> Result<Vec<WorkspaceTreeNode>, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_get_workspace_tree",
        trace_id = %tid,
        session_id = %session_id,
        sub_path = ?sub_path
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            sub_path = ?sub_path,
            "get_workspace_tree 진입"
        );

        let result =
            service::get_workspace_tree_for_session(&app, &state, &session_id, sub_path).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(nodes) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                count = nodes.len(),
                elapsed_ms = elapsed_ms,
                "get_workspace_tree 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "get_workspace_tree 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 지정된 세션의 제목을 변경하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn rename_session(
    state: State<'_, AppState>,
    session_id: String,
    title: String,
    trace_id: Option<String>,
) -> Result<Session, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_rename_session",
        trace_id = %tid,
        session_id = %session_id,
        title = %title
    );
    let blocking_span = span.clone();

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            session_id = %session_id,
            title = %title,
            "rename_session 진입"
        );

        let db = state.db.clone();
        let join_result = tokio::task::spawn_blocking(move || {
            let _guard = blocking_span.enter();
            service::rename_session(&db, &session_id, &title)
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
                    "rename_session 스레드 실패: {err}"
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
                "rename_session 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "rename_session 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}

/// 작업 폴더 내 파일 또는 폴더를 삭제하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn delete_workspace_item(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: Option<String>,
    target_path: String,
    trace_id: Option<String>,
) -> Result<(), AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_delete_workspace_item",
        trace_id = %tid,
        session_id = ?session_id,
        target_path = %target_path
    );
    async move {
        let started = Instant::now();
        let result = service::delete_workspace_item(
            &app,
            &state,
            session_id.as_deref(),
            &target_path,
        )
        .await;
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "delete_workspace_item 완료"
        );
        result
    }
    .instrument(span)
    .await
}

/// 작업 폴더 내 파일 또는 폴더를 다른 폴더로 이동하는 Tauri IPC 커맨드
#[tauri::command]
pub async fn move_workspace_item(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: Option<String>,
    source_path: String,
    target_dir_path: Option<String>,
    trace_id: Option<String>,
) -> Result<String, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_move_workspace_item",
        trace_id = %tid,
        session_id = ?session_id,
        source_path = %source_path,
        target_dir_path = ?target_dir_path
    );
    async move {
        let started = Instant::now();
        let result = service::move_workspace_item(
            &app,
            &state,
            session_id.as_deref(),
            &source_path,
            target_dir_path.as_deref(),
        )
        .await;
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "move_workspace_item 완료"
        );
        result
    }
    .instrument(span)
    .await
}

/// 외부 파일 탐색기에서 드롭된 파일들을 작업 폴더로 복사해 가져오는 Tauri IPC 커맨드
#[tauri::command]
pub async fn import_workspace_files(
    app: AppHandle,
    state: State<'_, AppState>,
    session_id: Option<String>,
    source_paths: Vec<String>,
    target_dir_path: Option<String>,
    trace_id: Option<String>,
) -> Result<Vec<String>, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_import_workspace_files",
        trace_id = %tid,
        session_id = ?session_id,
        count = source_paths.len(),
        target_dir_path = ?target_dir_path
    );
    async move {
        let started = Instant::now();
        let result = service::import_workspace_files(
            &app,
            &state,
            session_id.as_deref(),
            source_paths,
            target_dir_path.as_deref(),
        )
        .await;
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "import_workspace_files 완료"
        );
        result
    }
    .instrument(span)
    .await
}
