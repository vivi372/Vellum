use std::time::Instant;

use tauri::AppHandle;

use crate::domains::session::helper::{normalize_session_title, normalize_workspace_path};
use crate::domains::session::model::Session;
use crate::domains::session::repository;
use crate::shared::db::DbPool;
use crate::shared::error::AppError;
use crate::shared::store;
use crate::shared::utils::{new_id, now_millis};

/// `AppHandle`의 로컬 스토어에서 기본 작업 폴더를 조회한 뒤 새 세션을 생성합니다.
#[tracing::instrument(skip(app, db), fields(title = ?title, workspace_path = ?workspace_path))]
pub fn create_session_with_app(
    app: &AppHandle,
    db: &DbPool,
    title: Option<String>,
    workspace_path: Option<String>,
) -> Result<Session, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        title = ?title,
        workspace_path = ?workspace_path,
        "create_session_with_app 서비스 시작"
    );

    let normalized_ws = normalize_workspace_path(workspace_path);
    let result = (|| -> Result<Session, AppError> {
        let default_workspace = if normalized_ws.is_none() {
            store::get_default_workspace_path(app)?
        } else {
            None
        };
        create_session(db, default_workspace, title, normalized_ws)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(session) => tracing::info!(
            target: "vellum::service",
            session = ?session,
            elapsed_ms = elapsed_ms,
            "create_session_with_app 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "create_session_with_app 서비스 실패: {err}"
        ),
    }

    result
}

/// 트랜잭션 경계 내에서 새 세션을 생성합니다 (`workspace_path` 미지정 시 `default_workspace` 폴백).
#[tracing::instrument(skip(db), fields(default_workspace = ?default_workspace, title = ?title, workspace_path = ?workspace_path))]
pub fn create_session(
    db: &DbPool,
    default_workspace: Option<String>,
    title: Option<String>,
    workspace_path: Option<String>,
) -> Result<Session, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        default_workspace = ?default_workspace,
        title = ?title,
        workspace_path = ?workspace_path,
        "세션 생성 서비스 시작"
    );

    let resolved_title = normalize_session_title(title);
    let resolved_workspace =
        normalize_workspace_path(workspace_path).or_else(|| normalize_workspace_path(default_workspace));
    let now = now_millis();

    let session = Session {
        id: new_id(),
        title: resolved_title,
        workspace_path: resolved_workspace,
        context_anchor_at: None,
        created_at: now,
        updated_at: now,
    };

    let result = (|| -> Result<Session, AppError> {
        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;
        repository::insert_session(&tx, &session)?;
        tx.commit()?;
        Ok(session)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(created) => tracing::info!(
            target: "vellum::service",
            session = ?created,
            elapsed_ms = elapsed_ms,
            "세션 생성 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 생성 서비스 실패: {err}"
        ),
    }

    result
}

/// 전체 세션 목록을 `updated_at` 내림차순으로 조회합니다.
#[tracing::instrument(skip(db))]
pub fn get_sessions(db: &DbPool) -> Result<Vec<Session>, AppError> {
    let started = Instant::now();
    tracing::info!(target: "vellum::service", "세션 목록 조회 서비스 시작");

    let result = (|| -> Result<Vec<Session>, AppError> {
        let conn = db.lock_conn()?;
        repository::list_sessions(&conn)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(sessions) => tracing::info!(
            target: "vellum::service",
            count = sessions.len(),
            sessions = ?sessions,
            elapsed_ms = elapsed_ms,
            "세션 목록 조회 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 목록 조회 서비스 실패: {err}"
        ),
    }

    result
}

/// 트랜잭션 경계 내에서 세션을 삭제합니다. 대상이 없으면 `SESSION_TOAST_NOT_FOUND`를 반환합니다.
#[tracing::instrument(skip(db), fields(session_id = %session_id))]
pub fn delete_session(db: &DbPool, session_id: &str) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        session_id = %session_id,
        "세션 삭제 서비스 시작"
    );

    let trimmed_id = session_id.trim();
    let result = (|| -> Result<(), AppError> {
        if trimmed_id.is_empty() {
            return Err(AppError::SessionNotFound("빈 세션 ID".to_string()));
        }

        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;
        let affected = repository::delete_session_by_id(&tx, trimmed_id)?;
        if affected == 0 {
            return Err(AppError::SessionNotFound(trimmed_id.to_string()));
        }
        tx.commit()?;
        Ok(())
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(()) => tracing::info!(
            target: "vellum::service",
            session_id = %trimmed_id,
            result = "()",
            elapsed_ms = elapsed_ms,
            "세션 삭제 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %trimmed_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 삭제 서비스 실패: {err}"
        ),
    }

    result
}
