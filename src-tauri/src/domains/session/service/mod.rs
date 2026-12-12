use std::path::{Path, PathBuf};
use std::time::Instant;

use tauri::AppHandle;

use crate::clients::fs as fs_client;
use crate::domains::session::helper::{normalize_session_title, normalize_workspace_path};
use crate::domains::session::model::{Session, WorkspaceTreeNode};
use crate::domains::session::repository;
use crate::domains::tool::helper::{
    is_ignored_dir_name, is_previewable_doc_ext, resolve_path_within_root,
};
use crate::shared::db::DbPool;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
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

/// 트랜잭션 경계 내에서 세션 제목을 변경하고 갱신된 `Session`을 반환합니다.
#[tracing::instrument(skip(db), fields(session_id = %session_id, title = %title))]
pub fn rename_session(db: &DbPool, session_id: &str, title: &str) -> Result<Session, AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim();
    let trimmed_title = title.trim();

    let result = (|| -> Result<Session, AppError> {
        if trimmed_id.is_empty() {
            return Err(AppError::SessionNotFound("빈 세션 ID".to_string()));
        }
        if trimmed_title.is_empty() {
            return Err(AppError::ChatInvalidInput(
                "세션 제목이 비어 있습니다.".to_string(),
            ));
        }

        let now = now_millis();
        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;
        let affected = repository::update_session_title(&tx, trimmed_id, trimmed_title, now)?;
        if affected == 0 {
            return Err(AppError::SessionNotFound(trimmed_id.to_string()));
        }
        let updated = repository::get_session_by_id(&tx, trimmed_id)?
            .ok_or_else(|| AppError::SessionNotFound(trimmed_id.to_string()))?;
        tx.commit()?;
        Ok(updated)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(session) => tracing::info!(
            target: "vellum::service",
            session = ?session,
            elapsed_ms = elapsed_ms,
            "세션 이름 변경 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %trimmed_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 이름 변경 서비스 실패: {err}"
        ),
    }

    result
}

/// DB 트랜잭션 내에서 세션을 삭제하고, `AppState`의 작업 폴더 캐시도 함께 정리합니다.
#[tracing::instrument(skip(state), fields(session_id = %session_id))]
pub async fn delete_session_with_state(state: &AppState, session_id: &str) -> Result<(), AppError> {
    let started = Instant::now();
    let db = state.db.clone();
    let sid = session_id.to_string();
    let span = tracing::Span::current();

    let result = tokio::task::spawn_blocking(move || {
        let _guard = span.enter();
        delete_session(&db, &sid)
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?;

    if result.is_ok() {
        let trimmed = session_id.trim();
        let active_stream = {
            let mut tokens = state.cancellation_tokens.lock().await;
            tokens.remove(trimmed)
        };
        if let Some(stream) = active_stream {
            stream.token.cancel();
        }

        let mut active = state.active_workspaces.lock().await;
        active.remove(trimmed);
        drop(active);

        let mut retry_map = state.retry_snapshots.lock().await;
        retry_map.remove(trimmed);
        drop(retry_map);

        let mut last_id = state.last_active_session_id.lock().await;
        if last_id.as_deref() == Some(trimmed) {
            *last_id = None;
        }
    }

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(()) => tracing::info!(
            target: "vellum::service",
            session_id = %session_id,
            elapsed_ms = elapsed_ms,
            "세션 삭제 및 캐시 정리 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 삭제 및 캐시 정리 실패: {err}"
        ),
    }
    result
}

/// DB 트랜잭션 내에서 세션의 `workspace_path`를 즉시 갱신합니다.
#[tracing::instrument(skip(db), fields(session_id = %session_id, path = %path))]
pub fn set_session_workspace_sync(
    db: &DbPool,
    session_id: &str,
    path: &str,
) -> Result<String, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        session_id = %session_id,
        path = %path,
        "set_session_workspace_sync 시작"
    );

    let trimmed_id = session_id.trim();
    let trimmed_path = path.trim();

    let result = (|| -> Result<String, AppError> {
        if trimmed_id.is_empty() {
            return Err(AppError::SessionNotFound("빈 세션 ID".to_string()));
        }
        let dir_path = Path::new(trimmed_path);
        if trimmed_path.is_empty() || !dir_path.is_dir() {
            return Err(AppError::ToolNotFound(format!(
                "유효한 디렉토리가 아닙니다: {trimmed_path}"
            )));
        }

        let canonical = dir_path
            .canonicalize()
            .map_err(|e| AppError::ToolExecutionFailed(format!("작업 폴더 경로 정규화 실패: {e}")))?;
        let resolved_str = canonical.to_string_lossy().to_string();

        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;
        let affected =
            repository::update_session_workspace(&tx, trimmed_id, &resolved_str, now_millis())?;
        if affected == 0 {
            return Err(AppError::SessionNotFound(trimmed_id.to_string()));
        }
        tx.commit()?;
        Ok(resolved_str)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(ws) => tracing::info!(
            target: "vellum::service",
            session_id = %trimmed_id,
            workspace_path = %ws,
            elapsed_ms = elapsed_ms,
            "세션 작업 폴더 DB 갱신 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %trimmed_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 작업 폴더 DB 갱신 실패: {err}"
        ),
    }
    result
}

/// 세션 작업 폴더를 DB와 메모리 활성 Path Guard 루트에 무지연 전환합니다.
#[tracing::instrument(skip(state), fields(session_id = %session_id, path = %path))]
pub async fn set_session_workspace(
    state: &AppState,
    session_id: &str,
    path: &str,
) -> Result<(), AppError> {
    let started = Instant::now();
    let db = state.db.clone();
    let sid = session_id.to_string();
    let p = path.to_string();
    let span = tracing::Span::current();

    let resolved_str = match tokio::task::spawn_blocking(move || {
        let _guard = span.enter();
        set_session_workspace_sync(&db, &sid, &p)
    })
    .await
    {
        Ok(Ok(ws)) => ws,
        Ok(Err(err)) => {
            tracing::error!(
                target: "vellum::service",
                session_id = %session_id,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "set_session_workspace 실패: {err}"
            );
            return Err(err);
        }
        Err(join_err) => {
            let err = AppError::InternalFailed(format!("작업 스레드 오류: {join_err}"));
            tracing::error!(
                target: "vellum::service",
                session_id = %session_id,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "set_session_workspace 스레드 오류: {err}"
            );
            return Err(err);
        }
    };

    let trimmed = session_id.trim().to_string();
    {
        let mut active = state.active_workspaces.lock().await;
        active.insert(trimmed.clone(), resolved_str.clone());
    }
    {
        let mut last_id = state.last_active_session_id.lock().await;
        *last_id = Some(trimmed);
    }

    tracing::info!(
        target: "vellum::service",
        session_id = %session_id,
        workspace_path = %resolved_str,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "set_session_workspace 완료"
    );
    Ok(())
}

/// 새 대화 시작 전 임시 작업 폴더(`draft_workspace`)를 설정하거나 초기화합니다.
#[tracing::instrument(skip(state), fields(path = ?path))]
pub async fn set_draft_workspace(
    state: &AppState,
    path: Option<String>,
) -> Result<(), AppError> {
    let started = Instant::now();
    let normalized = normalize_workspace_path(path);
    if let Some(ref target) = normalized {
        let target_clone = target.clone();
        let is_valid_dir = tokio::task::spawn_blocking(move || {
            let p = Path::new(&target_clone);
            p.exists() && p.is_dir()
        })
        .await
        .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?;
        if !is_valid_dir {
            return Err(AppError::ToolNotFound(target.clone()));
        }
    }
    let mut draft = state.draft_workspace.lock().await;
    *draft = normalized.clone();
    tracing::info!(
        target: "vellum::service",
        draft_workspace = ?normalized,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "임시 작업 폴더 설정 완료"
    );
    Ok(())
}

/// 세션의 활성 작업 폴더 루트를 조회합니다 (메모리 캐시 → DB `workspace_path` → `default_workspace_path` 폴백).
#[tracing::instrument(skip(app, state), fields(session_id = %session_id))]
pub async fn resolve_session_workspace_root(
    app: &AppHandle,
    state: &AppState,
    session_id: &str,
) -> Result<Option<PathBuf>, AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim().to_string();
    if trimmed_id.is_empty() {
        let draft = state.draft_workspace.lock().await.clone();
        let resolved = match draft {
            Some(ws) => Some(ws),
            None => store::get_default_workspace_path(app)?,
        };
        tracing::info!(
            target: "vellum::service",
            has_workspace = resolved.is_some(),
            elapsed_ms = started.elapsed().as_millis() as u64,
            "새 대화(draft) 작업 폴더 루트 해석 완료"
        );
        return Ok(resolved.map(PathBuf::from));
    }

    {
        let active = state.active_workspaces.lock().await;
        if let Some(cached) = active.get(&trimmed_id) {
            let mut last_id = state.last_active_session_id.lock().await;
            *last_id = Some(trimmed_id.clone());
            tracing::info!(
                target: "vellum::service",
                session_id = %trimmed_id,
                source = "memory_cache",
                elapsed_ms = started.elapsed().as_millis() as u64,
                "세션 작업 폴더 루트 해석 완료"
            );
            return Ok(Some(PathBuf::from(cached)));
        }
    }

    let db = state.db.clone();
    let sid_clone = trimmed_id.clone();
    let span = tracing::Span::current();
    let db_ws = tokio::task::spawn_blocking(move || -> Result<Option<String>, AppError> {
        let _guard = span.enter();
        let conn = db.lock_conn()?;
        let found = repository::get_session_workspace(&conn, &sid_clone)?
            .ok_or_else(|| AppError::SessionNotFound(sid_clone.clone()))?;
        Ok(found.and_then(|s| normalize_workspace_path(Some(s))))
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))??;

    let resolved = match db_ws {
        Some(ws) => Some(ws),
        None => store::get_default_workspace_path(app)?,
    };

    if let Some(ref ws_str) = resolved {
        let mut active = state.active_workspaces.lock().await;
        active.insert(trimmed_id.clone(), ws_str.clone());
    }
    {
        let mut last_id = state.last_active_session_id.lock().await;
        *last_id = Some(trimmed_id.clone());
    }

    tracing::info!(
        target: "vellum::service",
        session_id = %trimmed_id,
        has_workspace = resolved.is_some(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "세션 작업 폴더 루트 해석 완료"
    );
    Ok(resolved.map(PathBuf::from))
}

/// 프리뷰 파일 직접 읽기 시 결정적 워크스페이스 루트를 해석합니다 (`session_id` → 최근 활성 세션 → `default_workspace_path`).
#[tracing::instrument(skip(app, state), fields(session_id = ?session_id))]
pub async fn resolve_preview_workspace_root(
    app: &AppHandle,
    state: &AppState,
    session_id: Option<&str>,
) -> Result<PathBuf, AppError> {
    let started = Instant::now();
    let root_opt = if let Some(sid) = session_id.map(str::trim).filter(|s| !s.is_empty()) {
        resolve_session_workspace_root(app, state, sid).await?
    } else if let Some(draft) = state.draft_workspace.lock().await.clone() {
        Some(PathBuf::from(draft))
    } else if let Some(last_sid) = state.last_active_session_id.lock().await.clone() {
        resolve_session_workspace_root(app, state, &last_sid).await?
    } else {
        store::get_default_workspace_path(app)?.map(PathBuf::from)
    };

    match root_opt {
        Some(root) => {
            tracing::info!(
                target: "vellum::service",
                root = %root.display(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "프리뷰 워크스페이스 루트 해석 완료"
            );
            Ok(root)
        }
        None => {
            let err = AppError::ToolPathOutOfScope("활성 작업 폴더가 설정되지 않았습니다.".to_string());
            tracing::error!(
                target: "vellum::service",
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "프리뷰 워크스페이스 루트 해석 실패"
            );
            Err(err)
        }
    }
}

/// 세션 ID 기준으로 작업 폴더 트리를 1뎁스 지연 로딩 조회합니다 (폴더 미설정 시 빈 목록 반환).
#[tracing::instrument(skip(app, state), fields(session_id = %session_id, sub_path = ?sub_path))]
pub async fn get_workspace_tree_for_session(
    app: &AppHandle,
    state: &AppState,
    session_id: &str,
    sub_path: Option<String>,
) -> Result<Vec<WorkspaceTreeNode>, AppError> {
    let started = Instant::now();
    let Some(root) = resolve_session_workspace_root(app, state, session_id).await? else {
        tracing::info!(
            target: "vellum::service",
            session_id = %session_id,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "작업 폴더 미설정으로 빈 탐색기 목록 반환"
        );
        return Ok(Vec::new());
    };

    let blocking_span = tracing::Span::current();
    tokio::task::spawn_blocking(move || {
        let _guard = blocking_span.enter();
        get_workspace_tree(&root, sub_path.as_deref())
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
}

/// 작업 폴더 내 `.md`/`.html` 문서 및 일반 하위 폴더를 1뎁스 지연 로딩으로 조회합니다.
#[tracing::instrument(skip(root), fields(root = %root.display(), sub_path = ?sub_path))]
pub fn get_workspace_tree(
    root: &Path,
    sub_path: Option<&str>,
) -> Result<Vec<WorkspaceTreeNode>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        root = %root.display(),
        sub_path = ?sub_path,
        "get_workspace_tree 시작"
    );

    let result = (|| -> Result<Vec<WorkspaceTreeNode>, AppError> {
        let target_dir = match sub_path.map(str::trim).filter(|s| !s.is_empty()) {
            Some(sub) => resolve_path_within_root(root, sub)?,
            None => root
                .canonicalize()
                .map_err(|_| AppError::ToolPathOutOfScope("활성 작업 폴더가 유효하지 않습니다.".to_string()))?,
        };

        let entries = fs_client::read_dir_entries(&target_dir)?;
        let mut nodes: Vec<WorkspaceTreeNode> = entries
            .into_iter()
            .filter_map(|entry| {
                let entry_path = Path::new(&entry.path);
                if entry.is_dir {
                    if is_ignored_dir_name(&entry.name) {
                        return None;
                    }
                    return Some(WorkspaceTreeNode {
                        name: entry.name,
                        path: entry.path,
                        is_dir: true,
                        extension: None,
                    });
                }

                if !is_previewable_doc_ext(entry_path) {
                    return None;
                }
                let ext = entry_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_ascii_lowercase());
                Some(WorkspaceTreeNode {
                    name: entry.name,
                    path: entry.path,
                    is_dir: false,
                    extension: ext,
                })
            })
            .collect();

        nodes.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
        });

        Ok(nodes)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(nodes) => tracing::info!(
            target: "vellum::service",
            count = nodes.len(),
            elapsed_ms = elapsed_ms,
            "작업 폴더 1뎁스 트리 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "작업 폴더 1뎁스 트리 조회 실패: {err}"
        ),
    }
    result
}

/// 디렉토리를 재귀적으로 복사하는 내부 보조 함수입니다.
fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let dst_path = dst.join(entry.file_name());
        if file_type.is_dir() {
            copy_dir_recursive(&entry.path(), &dst_path)?;
        } else {
            std::fs::copy(entry.path(), dst_path)?;
        }
    }
    Ok(())
}

/// 충돌 없는 대상 경로(`name (1).ext`)를 계산합니다.
fn resolve_non_conflicting_dest(dest_dir: &Path, file_name: &std::ffi::OsStr) -> PathBuf {
    let candidate = dest_dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let name_path = Path::new(file_name);
    let stem = name_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("file");
    let ext = name_path.extension().and_then(|s| s.to_str());
    for idx in 1..1000 {
        let next_name = match ext {
            Some(e) => format!("{stem} ({idx}).{e}"),
            None => format!("{stem} ({idx})"),
        };
        let next_path = dest_dir.join(next_name);
        if !next_path.exists() {
            return next_path;
        }
    }
    dest_dir.join(format!("{stem}_{}", now_millis()))
}

/// 활성 작업 폴더 내 파일 또는 폴더를 Path Guard 검증 후 삭제합니다.
#[tracing::instrument(skip(app, state), fields(session_id = ?session_id, target_path = %target_path))]
pub async fn delete_workspace_item(
    app: &AppHandle,
    state: &AppState,
    session_id: Option<&str>,
    target_path: &str,
) -> Result<(), AppError> {
    let root = resolve_preview_workspace_root(app, state, session_id).await?;
    let target_owned = target_path.to_string();

    tokio::task::spawn_blocking(move || {
        let canonical_root = crate::domains::tool::helper::strip_windows_verbatim(
            &root
                .canonicalize()
                .map_err(|_| AppError::ToolPathOutOfScope("활성 작업 폴더가 유효하지 않습니다.".to_string()))?,
        );
        let target = resolve_path_within_root(&root, &target_owned)?;
        if target == canonical_root {
            return Err(AppError::ToolPathOutOfScope(
                "작업 폴더 루트 자체는 삭제할 수 없습니다.".to_string(),
            ));
        }
        if !target.exists() {
            return Err(AppError::ToolNotFound(target_owned));
        }
        if target.is_dir() {
            std::fs::remove_dir_all(&target).map_err(|e| {
                AppError::ToolExecutionFailed(format!("폴더 삭제 실패: {e}"))
            })?;
        } else {
            std::fs::remove_file(&target).map_err(|e| {
                AppError::ToolExecutionFailed(format!("파일 삭제 실패: {e}"))
            })?;
        }
        Ok(())
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
}

/// 활성 작업 폴더 내 파일 또는 폴더를 다른 폴더(또는 루트)로 이동합니다.
#[tracing::instrument(skip(app, state), fields(session_id = ?session_id, source_path = %source_path, target_dir_path = ?target_dir_path))]
pub async fn move_workspace_item(
    app: &AppHandle,
    state: &AppState,
    session_id: Option<&str>,
    source_path: &str,
    target_dir_path: Option<&str>,
) -> Result<String, AppError> {
    let root = resolve_preview_workspace_root(app, state, session_id).await?;
    let source_owned = source_path.to_string();
    let target_dir_owned = target_dir_path.map(|s| s.to_string());

    tokio::task::spawn_blocking(move || {
        let canonical_root = crate::domains::tool::helper::strip_windows_verbatim(
            &root
                .canonicalize()
                .map_err(|_| AppError::ToolPathOutOfScope("활성 작업 폴더가 유효하지 않습니다.".to_string()))?,
        );
        let source = resolve_path_within_root(&root, &source_owned)?;
        if source == canonical_root {
            return Err(AppError::ToolPathOutOfScope(
                "작업 폴더 루트 자체는 이동할 수 없습니다.".to_string(),
            ));
        }
        if !source.exists() {
            return Err(AppError::ToolNotFound(source_owned));
        }

        let dest_dir = match target_dir_owned.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(dir) => resolve_path_within_root(&root, dir)?,
            None => canonical_root,
        };
        if !dest_dir.is_dir() {
            return Err(AppError::ToolExecutionFailed(
                "이동 대상이 폴더가 아닙니다.".to_string(),
            ));
        }
        if source.is_dir() && dest_dir.starts_with(&source) {
            return Err(AppError::ToolExecutionFailed(
                "폴더를 자기 자신이나 하위 폴더로 이동할 수 없습니다.".to_string(),
            ));
        }

        let file_name = source
            .file_name()
            .ok_or_else(|| AppError::ToolExecutionFailed("파일 이름을 확인할 수 없습니다.".to_string()))?;
        let dest_path = dest_dir.join(file_name);
        if dest_path == source {
            return Ok(dest_path.to_string_lossy().to_string());
        }
        if dest_path.exists() {
            return Err(AppError::ToolExecutionFailed(
                "대상 폴더에 같은 이름의 항목이 이미 존재합니다.".to_string(),
            ));
        }

        std::fs::rename(&source, &dest_path).map_err(|e| {
            AppError::ToolExecutionFailed(format!("항목 이동 실패: {e}"))
        })?;
        Ok(dest_path.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
}

/// 외부 파일 탐색기에서 드롭한 파일/폴더를 활성 작업 폴더로 복사해 가져옵니다.
#[tracing::instrument(skip(app, state), fields(session_id = ?session_id, count = source_paths.len(), target_dir_path = ?target_dir_path))]
pub async fn import_workspace_files(
    app: &AppHandle,
    state: &AppState,
    session_id: Option<&str>,
    source_paths: Vec<String>,
    target_dir_path: Option<&str>,
) -> Result<Vec<String>, AppError> {
    let root = resolve_preview_workspace_root(app, state, session_id).await?;
    let target_dir_owned = target_dir_path.map(|s| s.to_string());

    tokio::task::spawn_blocking(move || {
        let canonical_root = crate::domains::tool::helper::strip_windows_verbatim(
            &root
                .canonicalize()
                .map_err(|_| AppError::ToolPathOutOfScope("활성 작업 폴더가 유효하지 않습니다.".to_string()))?,
        );
        let dest_dir = match target_dir_owned.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(dir) => resolve_path_within_root(&root, dir)?,
            None => canonical_root,
        };
        if !dest_dir.is_dir() {
            return Err(AppError::ToolExecutionFailed(
                "가져오기 대상이 폴더가 아닙니다.".to_string(),
            ));
        }

        let mut imported = Vec::new();
        for raw_src in source_paths {
            let trimmed = raw_src.trim();
            if trimmed.is_empty() {
                continue;
            }
            let src = PathBuf::from(trimmed);
            if !src.exists() {
                continue;
            }
            let Some(file_name) = src.file_name() else {
                continue;
            };
            let dest_path = resolve_non_conflicting_dest(&dest_dir, file_name);
            if src.is_dir() {
                copy_dir_recursive(&src, &dest_path).map_err(|e| {
                    AppError::ToolExecutionFailed(format!("폴더 복사 실패: {e}"))
                })?;
            } else {
                std::fs::copy(&src, &dest_path).map_err(|e| {
                    AppError::ToolExecutionFailed(format!("파일 복사 실패: {e}"))
                })?;
            }
            imported.push(dest_path.to_string_lossy().to_string());
        }
        Ok(imported)
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
}
