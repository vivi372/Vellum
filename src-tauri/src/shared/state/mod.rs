use std::collections::HashMap;
use std::sync::Arc;

use serde_json::Value;
use tokio::sync::{Mutex, oneshot};
use tokio_util::sync::CancellationToken;

use crate::shared::db::DbPool;

/// 애플리케이션 전역 공유 상태 (`AppState`)
pub struct AppState {
    pub db: DbPool,
    pub cancellation_tokens: Arc<Mutex<HashMap<String, CancellationToken>>>,
    pub mcp_approvals: Arc<Mutex<HashMap<String, oneshot::Sender<bool>>>>,
    pub active_workspaces: Arc<Mutex<HashMap<String, String>>>,
    pub tool_cache: Arc<Mutex<Vec<Value>>>,
}

impl AppState {
    /// 초기화된 `DbPool`을 기반으로 `AppState`를 생성합니다.
    pub fn new(db: DbPool) -> Self {
        Self {
            db,
            cancellation_tokens: Arc::new(Mutex::new(HashMap::new())),
            mcp_approvals: Arc::new(Mutex::new(HashMap::new())),
            active_workspaces: Arc::new(Mutex::new(HashMap::new())),
            tool_cache: Arc::new(Mutex::new(Vec::new())),
        }
    }
}
