use std::time::Instant;

use rusqlite::{Connection, OptionalExtension, params};

use crate::domains::session::model::Session;
use crate::shared::error::AppError;

/// `sessions` 테이블에 새 세션 레코드를 삽입합니다.
pub fn insert_session(conn: &Connection, session: &Session) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "INSERT INTO sessions",
        session = ?session,
        "SQLite 세션 삽입 시작"
    );

    let result = conn.execute(
        "INSERT INTO sessions (id, title, workspace_path, context_anchor_at, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            session.id,
            session.title,
            session.workspace_path,
            session.context_anchor_at,
            session.created_at,
            session.updated_at,
        ],
    );

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "INSERT INTO sessions",
                session_id = %session.id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "SQLite 세션 삽입 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "INSERT INTO sessions",
                session_id = %session.id,
                elapsed_ms = elapsed_ms,
                "SQLite 세션 삽입 실패: {err}"
            );
            Err(AppError::from(err))
        }
    }
}

/// `updated_at` 내림차순으로 전체 세션 목록을 조회합니다.
pub fn list_sessions(conn: &Connection) -> Result<Vec<Session>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT FROM sessions",
        "SQLite 세션 목록 조회 시작"
    );

    let result = (|| -> Result<Vec<Session>, AppError> {
        let mut stmt = conn.prepare(
            "SELECT id, title, workspace_path, context_anchor_at, created_at, updated_at
             FROM sessions
             ORDER BY updated_at DESC, created_at DESC",
        )?;

        let rows = stmt.query_map([], |row| {
            Ok(Session {
                id: row.get(0)?,
                title: row.get(1)?,
                workspace_path: row.get(2)?,
                context_anchor_at: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })?;

        let mut sessions = Vec::new();
        for item in rows {
            sessions.push(item?);
        }
        Ok(sessions)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(sessions) => tracing::info!(
            target: "vellum::repository",
            query = "SELECT FROM sessions",
            count = sessions.len(),
            sessions = ?sessions,
            elapsed_ms = elapsed_ms,
            "SQLite 세션 목록 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "SELECT FROM sessions",
            elapsed_ms = elapsed_ms,
            "SQLite 세션 목록 조회 실패: {err}"
        ),
    }

    result
}

/// 지정된 `session_id`에 해당하는 세션 레코드를 삭제하고 영향받은 행 수를 반환합니다.
pub fn delete_session_by_id(conn: &Connection, session_id: &str) -> Result<usize, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "DELETE FROM sessions",
        session_id = %session_id,
        "SQLite 세션 삭제 쿼리 시작"
    );

    let result = conn.execute("DELETE FROM sessions WHERE id = ?1", params![session_id]);
    let elapsed_ms = started.elapsed().as_millis() as u64;

    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "DELETE FROM sessions",
                session_id = %session_id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "SQLite 세션 삭제 쿼리 완료"
            );
            Ok(affected)
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "DELETE FROM sessions",
                session_id = %session_id,
                elapsed_ms = elapsed_ms,
                "SQLite 세션 삭제 쿼리 실패: {err}"
            );
            Err(AppError::from(err))
        }
    }
}

/// 세션의 `workspace_path`를 조회합니다 (`None`이면 세션 미존재).
pub fn get_session_workspace(
    conn: &Connection,
    session_id: &str,
) -> Result<Option<Option<String>>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT workspace_path FROM sessions",
        session_id = %session_id,
        "세션 작업 폴더 조회 시작"
    );

    let result = conn
        .query_row(
            "SELECT workspace_path FROM sessions WHERE id = ?1",
            params![session_id],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(ws) => tracing::info!(
            target: "vellum::repository",
            query = "SELECT workspace_path FROM sessions",
            session_id = %session_id,
            workspace_path = ?ws,
            elapsed_ms = elapsed_ms,
            "세션 작업 폴더 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "SELECT workspace_path FROM sessions",
            session_id = %session_id,
            elapsed_ms = elapsed_ms,
            "세션 작업 폴더 조회 실패: {err}"
        ),
    }
    result
}

/// 세션의 `workspace_path` 및 `updated_at`을 갱신합니다.
pub fn update_session_workspace(
    conn: &Connection,
    session_id: &str,
    workspace_path: &str,
    updated_at: i64,
) -> Result<usize, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE sessions SET workspace_path",
        session_id = %session_id,
        workspace_path = %workspace_path,
        "세션 작업 폴더 갱신 시작"
    );

    let result = conn
        .execute(
            "UPDATE sessions SET workspace_path = ?2, updated_at = ?3 WHERE id = ?1",
            params![session_id, workspace_path, updated_at],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(affected) => tracing::info!(
            target: "vellum::repository",
            query = "UPDATE sessions SET workspace_path",
            session_id = %session_id,
            workspace_path = %workspace_path,
            affected = affected,
            elapsed_ms = elapsed_ms,
            "세션 작업 폴더 갱신 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "UPDATE sessions SET workspace_path",
            session_id = %session_id,
            workspace_path = %workspace_path,
            elapsed_ms = elapsed_ms,
            "세션 작업 폴더 갱신 실패: {err}"
        ),
    }
    result
}

/// 세션의 `context_anchor_at` 체크포인트 타임스탬프를 갱신합니다.
pub fn update_session_context_anchor(
    conn: &Connection,
    session_id: &str,
    anchor_at: i64,
) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE sessions SET context_anchor_at",
        session_id = %session_id,
        anchor_at = anchor_at,
        "세션 컨텍스트 앵커 갱신 시작"
    );

    let result = conn
        .execute(
            "UPDATE sessions SET context_anchor_at = ?1 WHERE id = ?2",
            params![anchor_at, session_id],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "UPDATE sessions SET context_anchor_at",
                session_id = %session_id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "세션 컨텍스트 앵커 갱신 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "UPDATE sessions SET context_anchor_at",
                session_id = %session_id,
                elapsed_ms = elapsed_ms,
                "세션 컨텍스트 앵커 갱신 실패: {err}"
            );
            Err(err)
        }
    }
}

/// 세션 ID로 단일 세션을 조회합니다.
pub fn get_session_by_id(conn: &Connection, session_id: &str) -> Result<Option<Session>, AppError> {
    let started = Instant::now();
    let result = conn
        .query_row(
            "SELECT id, title, workspace_path, context_anchor_at, created_at, updated_at
             FROM sessions WHERE id = ?1",
            params![session_id],
            |row| {
                Ok(Session {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    workspace_path: row.get(2)?,
                    context_anchor_at: row.get(3)?,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                })
            },
        )
        .optional()
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT SESSION BY ID",
        session_id = %session_id,
        elapsed_ms = elapsed_ms,
        "단일 세션 조회 완료"
    );
    result
}

/// 세션의 제목과 `updated_at`을 갱신합니다.
pub fn update_session_title(
    conn: &Connection,
    session_id: &str,
    title: &str,
    updated_at: i64,
) -> Result<usize, AppError> {
    let started = Instant::now();
    let result = conn
        .execute(
            "UPDATE sessions SET title = ?2, updated_at = ?3 WHERE id = ?1",
            params![session_id, title, updated_at],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(affected) => tracing::info!(
            target: "vellum::repository",
            query = "UPDATE sessions SET title",
            session_id = %session_id,
            title = %title,
            affected = affected,
            elapsed_ms = elapsed_ms,
            "세션 제목 갱신 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "UPDATE sessions SET title",
            session_id = %session_id,
            elapsed_ms = elapsed_ms,
            "세션 제목 갱신 실패: {err}"
        ),
    }
    result
}

/// 세션 제목이 기본값(`새 대화`)인 경우에만 첫 질문 기반 자동 제목으로 갱신합니다.
pub fn update_session_title_if_default(
    conn: &Connection,
    session_id: &str,
    title: &str,
) -> Result<usize, AppError> {
    let started = Instant::now();
    let result = conn
        .execute(
            "UPDATE sessions SET title = ?2 WHERE id = ?1 AND title = '새 대화'",
            params![session_id, title],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE sessions SET title IF DEFAULT",
        session_id = %session_id,
        title = %title,
        elapsed_ms = elapsed_ms,
        "기본 세션 제목 자동 갱신 완료"
    );
    result
}

/// 세션 제목이 기대하는 임시 제목(`expected_title`)과 일치할 때만 AI 요약 제목으로 갱신합니다.
pub fn update_session_title_if_matches(
    conn: &Connection,
    session_id: &str,
    expected_title: &str,
    new_title: &str,
) -> Result<usize, AppError> {
    let started = Instant::now();
    let result = conn
        .execute(
            "UPDATE sessions SET title = ?3 WHERE id = ?1 AND title = ?2",
            params![session_id, expected_title, new_title],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE sessions SET title IF MATCHES",
        session_id = %session_id,
        new_title = %new_title,
        elapsed_ms = elapsed_ms,
        "AI 요약 세션 제목 갱신 완료"
    );
    result
}
