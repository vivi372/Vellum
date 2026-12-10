use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};

use rusqlite::Connection;

use crate::shared::error::AppError;

/// SQLite 커넥션 풀 래퍼 (Unit 1에서는 단일 공유 커넥션 Mutex로 원자적 트랜잭션 지원)
#[derive(Clone)]
pub struct DbPool {
    conn: Arc<Mutex<Connection>>,
}

impl DbPool {
    /// 지정된 파일 경로에 SQLite 데이터베이스를 열고 스키마를 초기화합니다.
    pub fn new(db_path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| AppError::DbInitFailed(format!("DB 디렉토리 생성 실패: {e}")))?;
        }
        let conn = Connection::open(db_path)
            .map_err(|e| AppError::DbInitFailed(format!("SQLite 열기 실패: {e}")))?;
        init_schema(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    /// 테스트용 인메모리 SQLite 데이터베이스를 생성하고 스키마를 초기화합니다.
    pub fn new_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()
            .map_err(|e| AppError::DbInitFailed(format!("인메모리 SQLite 열기 실패: {e}")))?;
        init_schema(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    /// 내부 SQLite 커넥션 잠금을 획득합니다.
    pub fn lock_conn(&self) -> Result<MutexGuard<'_, Connection>, AppError> {
        self.conn
            .lock()
            .map_err(|e| AppError::InternalFailed(format!("DB 커넥션 락 획득 실패: {e}")))
    }
}

/// `sessions` 및 `messages` 테이블과 외래키 제약 조건을 초기화합니다.
pub fn init_schema(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            workspace_path TEXT,
            context_anchor_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('user', 'model', 'tool')),
            content TEXT NOT NULL,
            tool_meta TEXT,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_messages_session_created
            ON messages(session_id, created_at);
        ",
    )
    .map_err(|e| AppError::DbInitFailed(format!("스키마 초기화 실패: {e}")))?;

    Ok(())
}
