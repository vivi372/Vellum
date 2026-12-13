use serde::Serialize;
use thiserror::Error;

/// 프론트엔드로 직렬화되는 공통 IPC 에러 구조체
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InvokeError {
    pub code: String,
    pub message: String,
}

/// 백엔드 전역 공통 에러 열거형 (`[도메인]_[UX태그]_[상세원인]` 규격 준수)
#[derive(Debug, Error)]
pub enum AppError {
    #[error("세션을 찾을 수 없습니다: {0}")]
    SessionNotFound(String),

    #[error("Gemini API 키가 설정되지 않았거나 유효하지 않습니다: {0}")]
    ChatApiKeyMissing(String),

    #[error("채팅 스트리밍이 중단되었습니다: {0}")]
    ChatStreamInterrupted(String),

    #[error("잘못된 채팅 요청입니다: {0}")]
    ChatInvalidInput(String),

    #[error("만료되었거나 존재하지 않는 인터뷰 요청입니다: {0}")]
    ChatInterviewNotFound(String),

    #[error("필수 인터뷰 질문 응답이 누락되었거나 올바르지 않습니다: {0}")]
    ChatInterviewInvalid(String),

    #[error("재시도 가능한 채팅 스냅샷이 없거나 만료되었습니다: {0}")]
    ChatRetryUnavailable(String),

    #[error("외부 MCP 서버 실행에 실패했습니다: {0}")]
    McpSpawnFailed(String),

    #[error("외부 MCP 통신 중 오류가 발생했습니다: {0}")]
    McpProtocolFailed(String),

    #[error("요청한 외부 MCP 서버를 찾을 수 없습니다: {0}")]
    McpServerNotFound(String),

    #[error("작업 폴더 외부 경로 접근이 차단되었습니다: {0}")]
    ToolPathOutOfScope(String),

    #[error("요청한 파일 또는 경로를 찾을 수 없습니다: {0}")]
    ToolNotFound(String),

    #[error("도구 실행 중 오류가 발생했습니다: {0}")]
    ToolExecutionFailed(String),

    #[error(".xlsx 파일을 파싱할 수 없습니다: {0}")]
    ToolXlsxParseFailed(String),

    #[error(".xlsx 도구 인자가 올바르지 않습니다: {0}")]
    ToolXlsxInvalidArg(String),

    #[error("작업 계획(update_plan) 인자가 올바르지 않습니다: {0}")]
    ToolInvalidPlanArgs(String),

    #[error("설정 값이 올바르지 않습니다: {0}")]
    SettingsInvalidConfig(String),

    #[error("데이터베이스 초기화에 실패했습니다: {0}")]
    DbInitFailed(String),

    #[error("데이터베이스 쿼리 실행에 실패했습니다: {0}")]
    DbQueryFailed(String),

    #[error("로컬 설정 스토어 읽기에 실패했습니다: {0}")]
    StoreReadFailed(String),

    #[error("스킬 형식이 올바르지 않습니다: {0}")]
    SkillInvalidFormat(String),

    #[error("요청한 스킬을 찾을 수 없습니다: {0}")]
    SkillNotFound(String),

    #[error("스킬 파일 처리에 실패했습니다: {0}")]
    SkillIoFailed(String),

    #[error("내부 처리 중 오류가 발생했습니다: {0}")]
    InternalFailed(String),
}

impl AppError {
    /// UX 태그 규칙에 따른 에러 코드를 반환합니다.
    pub fn code(&self) -> &'static str {
        match self {
            AppError::SessionNotFound(_) => "SESSION_TOAST_NOT_FOUND",
            AppError::ChatApiKeyMissing(_) => "CHAT_MODAL_API_KEY_MISSING",
            AppError::ChatStreamInterrupted(_) => "CHAT_TOAST_STREAM_INTERRUPTED",
            AppError::ChatInvalidInput(_) => "CHAT_TOAST_INVALID_INPUT",
            AppError::ChatInterviewNotFound(_) => "CHAT_TOAST_INTERVIEW_NOT_FOUND",
            AppError::ChatInterviewInvalid(_) => "CHAT_TOAST_INTERVIEW_INVALID",
            AppError::ChatRetryUnavailable(_) => "CHAT_TOAST_RETRY_UNAVAILABLE",
            AppError::McpSpawnFailed(_) => "MCP_MODAL_SPAWN_FAILED",
            AppError::McpProtocolFailed(_) => "MCP_TOAST_PROTOCOL_FAILED",
            AppError::McpServerNotFound(_) => "MCP_TOAST_SERVER_NOT_FOUND",
            AppError::ToolPathOutOfScope(_) => "TOOL_TOAST_PATH_OUT_OF_SCOPE",
            AppError::ToolNotFound(_) => "TOOL_TOAST_FILE_NOT_FOUND",
            AppError::ToolExecutionFailed(_) => "TOOL_TOAST_EXECUTION_FAILED",
            AppError::ToolXlsxParseFailed(_) => "TOOL_TOAST_XLSX_PARSE_FAILED",
            AppError::ToolXlsxInvalidArg(_) => "TOOL_TOAST_XLSX_INVALID_ARG",
            AppError::ToolInvalidPlanArgs(_) => "TOOL_TOAST_INVALID_PLAN_ARGS",
            AppError::SettingsInvalidConfig(_) => "SETTINGS_MODAL_INVALID_CONFIG",
            AppError::DbInitFailed(_) => "DB_MODAL_INIT_FAILED",
            AppError::DbQueryFailed(_) => "DB_MODAL_QUERY_FAILED",
            AppError::StoreReadFailed(_) => "SETTINGS_TOAST_STORE_READ_FAILED",
            AppError::SkillInvalidFormat(_) => "SKILL_TOAST_INVALID_FORMAT",
            AppError::SkillNotFound(_) => "SKILL_TOAST_NOT_FOUND",
            AppError::SkillIoFailed(_) => "SKILL_TOAST_IO_FAILED",
            AppError::InternalFailed(_) => "DB_MODAL_INTERNAL_ERROR",
        }
    }

    /// 프론트엔드에 전달할 `InvokeError`로 변환합니다.
    pub fn to_invoke_error(&self) -> InvokeError {
        InvokeError {
            code: self.code().to_string(),
            message: self.to_string(),
        }
    }
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        self.to_invoke_error().serialize(serializer)
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(err: rusqlite::Error) -> Self {
        AppError::DbQueryFailed(err.to_string())
    }
}
