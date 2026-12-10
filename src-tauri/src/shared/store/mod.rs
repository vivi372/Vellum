use serde_json::Value;
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

use crate::shared::error::AppError;

/// 로컬 설정 스토어 파일명
pub const STORE_FILE_NAME: &str = "vellum_settings.json";

/// 기본 작업 폴더 경로 저장 키 (`snake_case`)
pub const KEY_DEFAULT_WORKSPACE_PATH: &str = "default_workspace_path";

/// Gemini API 키 저장 키 (`snake_case`)
pub const KEY_GEMINI_API_KEY: &str = "gemini_api_key";

/// 선택 모델 저장 키 (`snake_case`)
pub const KEY_SELECTED_MODEL: &str = "selected_model";

/// 정적 시스템 프롬프트 저장 키 (`snake_case`)
pub const KEY_SYSTEM_PROMPT: &str = "system_prompt";

/// Tavily 웹 검색 API 키 저장 키 (`snake_case`)
pub const KEY_TAVILY_API_KEY: &str = "tavily_api_key";

/// 기본 Gemini 모델 ID (`Gemini 4 Hydrogen`)
pub const DEFAULT_GEMINI_MODEL: &str = "gemini-4-hydrogen";

/// 기본 정적 시스템 프롬프트 (동적 `workspace_path` 변수 미포함)
pub const DEFAULT_STATIC_SYSTEM_PROMPT: &str =
    "당신은 사용자의 로컬 문서 작업, 라이브 프리뷰 및 외부 도구 연동을 돕는 초경량 데스크톱 에이전트 Vellum(밸럼)입니다. 정확하고 간결하게 응답하세요.";

/// Gemini 호출 시 스토어에서 로드하는 런타임 설정
#[derive(Debug, Clone)]
pub struct GeminiStoreConfig {
    pub api_key: Option<String>,
    pub model: String,
    pub system_prompt: String,
}

fn read_trimmed_string(store: &tauri_plugin_store::Store<tauri::Wry>, key: &str) -> Option<String> {
    store
        .get(key)
        .and_then(|v: Value| v.as_str().map(str::trim).map(str::to_string))
        .filter(|s| !s.is_empty())
}

/// `tauri-plugin-store`에서 기본 작업 폴더 경로(`default_workspace_path`)를 조회합니다.
pub fn get_default_workspace_path(app: &AppHandle) -> Result<Option<String>, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    Ok(read_trimmed_string(&store, KEY_DEFAULT_WORKSPACE_PATH))
}

/// `tauri-plugin-store`에서 Tavily API 키(`tavily_api_key`)를 조회합니다.
pub fn get_tavily_api_key(app: &AppHandle) -> Result<Option<String>, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    Ok(read_trimmed_string(&store, KEY_TAVILY_API_KEY))
}
pub fn get_gemini_store_config(app: &AppHandle) -> Result<GeminiStoreConfig, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let api_key = read_trimmed_string(&store, KEY_GEMINI_API_KEY);
    let model = read_trimmed_string(&store, KEY_SELECTED_MODEL)
        .unwrap_or_else(|| DEFAULT_GEMINI_MODEL.to_string());
    let system_prompt = read_trimmed_string(&store, KEY_SYSTEM_PROMPT)
        .unwrap_or_else(|| DEFAULT_STATIC_SYSTEM_PROMPT.to_string());

    Ok(GeminiStoreConfig {
        api_key,
        model,
        system_prompt,
    })
}
