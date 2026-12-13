use std::time::Instant;

use rusqlite::{Connection, OptionalExtension, params};

use crate::domains::chat::model::ChatMessage;
use crate::shared::error::AppError;

/// 지정된 `session_id`가 `sessions` 테이블에 존재하는지 확인하고 `context_anchor_at`을 반환합니다.
pub fn get_session_anchor(
    conn: &Connection,
    session_id: &str,
) -> Result<Option<Option<i64>>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT context_anchor_at FROM sessions",
        session_id = %session_id,
        "세션 존재 및 앵커 조회 시작"
    );

    let result = conn
        .query_row(
            "SELECT context_anchor_at FROM sessions WHERE id = ?1",
            params![session_id],
            |row| row.get::<_, Option<i64>>(0),
        )
        .optional()
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(anchor) => tracing::info!(
            target: "vellum::repository",
            query = "SELECT context_anchor_at FROM sessions",
            session_id = %session_id,
            found = anchor.is_some(),
            elapsed_ms = elapsed_ms,
            "세션 존재 및 앵커 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "SELECT context_anchor_at FROM sessions",
            session_id = %session_id,
            elapsed_ms = elapsed_ms,
            "세션 존재 및 앵커 조회 실패: {err}"
        ),
    }

    result
}

/// `messages` 테이블에 새 메시지 레코드를 삽입합니다.
pub fn insert_message(conn: &Connection, msg: &ChatMessage) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "INSERT INTO messages",
        message_id = %msg.id,
        session_id = %msg.session_id,
        role = %msg.role,
        content_len = msg.content.len(),
        "SQLite 메시지 삽입 시작"
    );

    let result = conn.execute(
        "INSERT INTO messages (id, session_id, role, content, tool_meta, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            msg.id,
            msg.session_id,
            msg.role,
            msg.content,
            msg.tool_meta,
            msg.created_at,
        ],
    );

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "INSERT INTO messages",
                message_id = %msg.id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "SQLite 메시지 삽입 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "INSERT INTO messages",
                message_id = %msg.id,
                elapsed_ms = elapsed_ms,
                "SQLite 메시지 삽입 실패: {err}"
            );
            Err(AppError::from(err))
        }
    }
}

/// 지정된 메시지 ID와 세션 ID에 해당하는 메시지 레코드를 삭제합니다.
pub fn delete_message_by_id(
    conn: &Connection,
    session_id: &str,
    message_id: &str,
) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "DELETE FROM messages WHERE id AND session_id",
        session_id = %session_id,
        message_id = %message_id,
        "SQLite 메시지 삭제 시작"
    );

    let result = conn.execute(
        "DELETE FROM messages WHERE id = ?1 AND session_id = ?2",
        params![message_id, session_id],
    );
    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "DELETE FROM messages WHERE id AND session_id",
                session_id = %session_id,
                message_id = %message_id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "SQLite 메시지 삭제 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "DELETE FROM messages WHERE id AND session_id",
                session_id = %session_id,
                message_id = %message_id,
                elapsed_ms = elapsed_ms,
                "SQLite 메시지 삭제 실패: {err}"
            );
            Err(AppError::from(err))
        }
    }
}

/// 세션의 `updated_at` 타임스탬프를 갱신합니다.
pub fn touch_session_updated_at(
    conn: &Connection,
    session_id: &str,
    updated_at: i64,
) -> Result<(), AppError> {
    let started = Instant::now();
    let result = conn.execute(
        "UPDATE sessions SET updated_at = ?2 WHERE id = ?1",
        params![session_id, updated_at],
    );
    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "UPDATE sessions SET updated_at",
                session_id = %session_id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "세션 updated_at 갱신 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "UPDATE sessions SET updated_at",
                session_id = %session_id,
                elapsed_ms = elapsed_ms,
                "세션 updated_at 갱신 실패: {err}"
            );
            Err(AppError::from(err))
        }
    }
}

/// 커서 기반 페이징으로 `before_created_at` 이전 메시지를 최신순으로 최대 `fetch_limit`건 조회합니다.
pub fn fetch_messages_page(
    conn: &Connection,
    session_id: &str,
    fetch_limit: usize,
    before_created_at: Option<i64>,
) -> Result<Vec<ChatMessage>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT messages (paged)",
        session_id = %session_id,
        fetch_limit = fetch_limit,
        before_created_at = ?before_created_at,
        "SQLite 메시지 페이징 조회 시작"
    );

    let result = (|| -> Result<Vec<ChatMessage>, AppError> {
        let mut stmt = conn.prepare(
            "SELECT id, session_id, role, content, tool_meta, created_at
             FROM messages
             WHERE session_id = ?1
               AND (?2 IS NULL OR created_at < ?2)
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?3",
        )?;

        let rows = stmt.query_map(
            params![session_id, before_created_at, fetch_limit as i64],
            |row| {
                Ok(ChatMessage {
                    id: row.get(0)?,
                    session_id: row.get(1)?,
                    role: row.get(2)?,
                    content: row.get(3)?,
                    tool_meta: row.get(4)?,
                    created_at: row.get(5)?,
                })
            },
        )?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item?);
        }
        Ok(list)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(list) => tracing::info!(
            target: "vellum::repository",
            query = "SELECT messages (paged)",
            session_id = %session_id,
            count = list.len(),
            elapsed_ms = elapsed_ms,
            "SQLite 메시지 페이징 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "SELECT messages (paged)",
            session_id = %session_id,
            elapsed_ms = elapsed_ms,
            "SQLite 메시지 페이징 조회 실패: {err}"
        ),
    }

    result
}

/// 동일 `created_at` 경계 그룹이 페이지 사이에서 잘리지 않도록 특정 타임스탬프의 나머지 메시지를 조회합니다.
pub fn fetch_messages_at_timestamp(
    conn: &Connection,
    session_id: &str,
    created_at: i64,
) -> Result<Vec<ChatMessage>, AppError> {
    let started = Instant::now();
    let result = (|| -> Result<Vec<ChatMessage>, AppError> {
        let mut stmt = conn.prepare(
            "SELECT id, session_id, role, content, tool_meta, created_at
             FROM messages
             WHERE session_id = ?1 AND created_at = ?2
             ORDER BY created_at DESC, rowid DESC",
        )?;

        let rows = stmt.query_map(params![session_id, created_at], |row| {
            Ok(ChatMessage {
                id: row.get(0)?,
                session_id: row.get(1)?,
                role: row.get(2)?,
                content: row.get(3)?,
                tool_meta: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item?);
        }
        Ok(list)
    })();

    tracing::info!(
        target: "vellum::repository",
        query = "SELECT messages (tie_group)",
        session_id = %session_id,
        created_at = created_at,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "동일 타임스탬프 경계 메시지 조회 완료"
    );
    result
}

/// 지정된 `created_at` 이전 메시지가 더 존재하는지 여부를 반환합니다.
pub fn has_messages_before(
    conn: &Connection,
    session_id: &str,
    created_at: i64,
) -> Result<bool, AppError> {
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM messages WHERE session_id = ?1 AND created_at < ?2)",
        params![session_id, created_at],
        |row| row.get(0),
    )?;
    Ok(exists)
}

/// Gemini API 컨텍스트 조립용으로 `context_anchor_at` 이후의 텍스트(`user`, `model`) 대화만 오름차순 조회합니다.
pub fn fetch_context_history(
    conn: &Connection,
    session_id: &str,
    context_anchor_at: Option<i64>,
) -> Result<Vec<ChatMessage>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT messages (context)",
        session_id = %session_id,
        context_anchor_at = ?context_anchor_at,
        "API 컨텍스트 히스토리 조회 시작"
    );

    let result = (|| -> Result<Vec<ChatMessage>, AppError> {
        let mut stmt = conn.prepare(
            "SELECT id, session_id, role, content, tool_meta, created_at
             FROM messages
             WHERE session_id = ?1
               AND role IN ('user', 'model')
               AND (?2 IS NULL OR created_at >= ?2)
             ORDER BY created_at ASC, rowid ASC",
        )?;

        let rows = stmt.query_map(params![session_id, context_anchor_at], |row| {
            Ok(ChatMessage {
                id: row.get(0)?,
                session_id: row.get(1)?,
                role: row.get(2)?,
                content: row.get(3)?,
                tool_meta: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;

        let mut list = Vec::new();
        for item in rows {
            list.push(item?);
        }
        Ok(list)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(list) => tracing::info!(
            target: "vellum::repository",
            query = "SELECT messages (context)",
            session_id = %session_id,
            count = list.len(),
            elapsed_ms = elapsed_ms,
            "API 컨텍스트 히스토리 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "SELECT messages (context)",
            session_id = %session_id,
            elapsed_ms = elapsed_ms,
            "API 컨텍스트 히스토리 조회 실패: {err}"
        ),
    }

    result
}


/// 기존 메시지의 `content`를 마스킹된 본문으로 갱신합니다 (`register_mcp_server` 성공 후 민감 값 치환용).
pub fn update_message_content(
    conn: &Connection,
    message_id: &str,
    content: &str,
) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE messages SET content",
        message_id = %message_id,
        content_len = content.len(),
        "SQLite 메시지 본문 마스킹 갱신 시작"
    );

    let result = conn
        .execute(
            "UPDATE messages SET content = ?1 WHERE id = ?2",
            params![content, message_id],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(affected) => {
            tracing::info!(
                target: "vellum::repository",
                query = "UPDATE messages SET content",
                message_id = %message_id,
                affected = affected,
                elapsed_ms = elapsed_ms,
                "SQLite 메시지 본문 마스킹 갱신 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::repository",
                query = "UPDATE messages SET content",
                message_id = %message_id,
                elapsed_ms = elapsed_ms,
                "SQLite 메시지 본문 마스킹 갱신 실패: {err}"
            );
            Err(err)
        }
    }
}

/// 세션에 저장된 `plan_json` 문자열을 조회합니다.
pub fn get_session_plan_json(
    conn: &Connection,
    session_id: &str,
) -> Result<Option<String>, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "SELECT plan_json FROM sessions",
        session_id = %session_id,
        "세션 플랜 JSON 조회 시작"
    );

    let result = conn
        .query_row(
            "SELECT plan_json FROM sessions WHERE id = ?1",
            params![session_id],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()
        .map_err(AppError::from)
        .map(|opt| opt.flatten());

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(found) => tracing::info!(
            target: "vellum::repository",
            query = "SELECT plan_json FROM sessions",
            session_id = %session_id,
            found = found.is_some(),
            elapsed_ms = elapsed_ms,
            "세션 플랜 JSON 조회 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "SELECT plan_json FROM sessions",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 플랜 JSON 조회 실패: {err}"
        ),
    }
    result
}

/// 세션의 `plan_json`을 새 플랜 JSON으로 갱신(덮어쓰기)합니다.
pub fn update_session_plan_json(
    conn: &Connection,
    session_id: &str,
    plan_json: &str,
) -> Result<usize, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE sessions SET plan_json",
        session_id = %session_id,
        json_len = plan_json.len(),
        "세션 플랜 JSON 갱신 시작"
    );

    let result = conn
        .execute(
            "UPDATE sessions SET plan_json = ?2 WHERE id = ?1",
            params![session_id, plan_json],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(affected) => tracing::info!(
            target: "vellum::repository",
            query = "UPDATE sessions SET plan_json",
            session_id = %session_id,
            affected = affected,
            elapsed_ms = elapsed_ms,
            "세션 플랜 JSON 갱신 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "UPDATE sessions SET plan_json",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 플랜 JSON 갱신 실패: {err}"
        ),
    }
    result
}

/// 세션의 `plan_json`을 `NULL`로 초기화합니다.
pub fn clear_session_plan_json(conn: &Connection, session_id: &str) -> Result<usize, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::repository",
        query = "UPDATE sessions SET plan_json = NULL",
        session_id = %session_id,
        "세션 플랜 JSON 초기화 시작"
    );

    let result = conn
        .execute(
            "UPDATE sessions SET plan_json = NULL WHERE id = ?1",
            params![session_id],
        )
        .map_err(AppError::from);

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(affected) => tracing::info!(
            target: "vellum::repository",
            query = "UPDATE sessions SET plan_json = NULL",
            session_id = %session_id,
            affected = affected,
            elapsed_ms = elapsed_ms,
            "세션 플랜 JSON 초기화 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::repository",
            query = "UPDATE sessions SET plan_json = NULL",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "세션 플랜 JSON 초기화 실패: {err}"
        ),
    }
    result
}
