use std::collections::HashMap;
use std::sync::Arc;

use serde_json::Value;
use tokio::sync::{Mutex, oneshot};
use tokio_util::sync::CancellationToken;

use crate::clients::mcp_stdio::{McpRawTool, McpStdioClient};
use crate::domains::chat::model::{InterviewQuestion, ResolveInterviewRequest, RetrySnapshot};
use crate::shared::db::DbPool;

/// 활성 채팅 스트림의 실행 식별자 및 취소 토큰
#[derive(Clone)]
pub struct ActiveChatStream {
    pub run_id: String,
    pub token: CancellationToken,
}

/// 활성화된 외부 `stdio` MCP 서버 프로세스 및 수집된 도구 목록
pub struct ActiveMcpServer {
    pub server_name: String,
    pub client: Arc<Mutex<McpStdioClient>>,
    pub tools: Vec<McpRawTool>,
}

/// 사용자 인터뷰 응답 대기(`oneshot`) 항목
pub struct PendingInterview {
    pub session_id: String,
    pub questions: Vec<InterviewQuestion>,
    pub sender: oneshot::Sender<ResolveInterviewRequest>,
}

/// 애플리케이션 전역 공유 상태 (`AppState`)
#[derive(Clone)]
pub struct AppState {
    pub db: DbPool,
    pub cancellation_tokens: Arc<Mutex<HashMap<String, ActiveChatStream>>>,
    pub mcp_approvals: Arc<Mutex<HashMap<String, oneshot::Sender<bool>>>>,
    pub skill_approvals: Arc<Mutex<HashMap<String, oneshot::Sender<bool>>>>,
    pub interview_pending: Arc<Mutex<HashMap<String, PendingInterview>>>,
    pub retry_snapshots: Arc<Mutex<HashMap<String, RetrySnapshot>>>,
    pub active_workspaces: Arc<Mutex<HashMap<String, String>>>,
    pub draft_workspace: Arc<Mutex<Option<String>>>,
    pub last_active_session_id: Arc<Mutex<Option<String>>>,
    pub mcp_servers: Arc<Mutex<HashMap<String, ActiveMcpServer>>>,
    pub tool_cache: Arc<Mutex<Vec<Value>>>,
}

impl AppState {
    /// 초기화된 `DbPool`을 기반으로 `AppState`를 생성합니다.
    pub fn new(db: DbPool) -> Self {
        Self {
            db,
            cancellation_tokens: Arc::new(Mutex::new(HashMap::new())),
            mcp_approvals: Arc::new(Mutex::new(HashMap::new())),
            skill_approvals: Arc::new(Mutex::new(HashMap::new())),
            interview_pending: Arc::new(Mutex::new(HashMap::new())),
            retry_snapshots: Arc::new(Mutex::new(HashMap::new())),
            active_workspaces: Arc::new(Mutex::new(HashMap::new())),
            draft_workspace: Arc::new(Mutex::new(None)),
            last_active_session_id: Arc::new(Mutex::new(None)),
            mcp_servers: Arc::new(Mutex::new(HashMap::new())),
            tool_cache: Arc::new(Mutex::new(Vec::new())),
        }
    }
}
