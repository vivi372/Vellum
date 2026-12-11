use serde_json::Value;
use tauri::{AppHandle, Manager};
use tauri_plugin_store::StoreExt;

use crate::shared::error::AppError;

/// 로컬 설정 스토어 파일명
pub const STORE_FILE_NAME: &str = "vellum_settings.json";

/// 스토어 키 상수 (`snake_case` 고정)
pub const KEY_DEFAULT_WORKSPACE_PATH: &str = "default_workspace_path";
pub const KEY_GEMINI_API_KEY: &str = "gemini_api_key";
pub const KEY_TAVILY_API_KEY: &str = "tavily_api_key";
pub const KEY_SELECTED_MODEL: &str = "selected_model";
pub const KEY_SYSTEM_PROMPT: &str = "system_prompt";
pub const KEY_MAX_TOOL_LOOP_COUNT: &str = "max_tool_loop_count";
pub const KEY_CONTEXT_LIMIT_N: &str = "context_limit_n";
pub const KEY_CONTEXT_TRIM_BLOCK_M: &str = "context_trim_block_m";
pub const KEY_MCP_SERVERS: &str = "mcp_servers";
pub const KEY_DISABLED_SKILLS: &str = "disabled_skills";

/// 표시용 모델 이름 상수
pub const MODEL_DISPLAY_HYDROGEN: &str = "Gemini 4 Hydrogen";
pub const MODEL_DISPLAY_NEON: &str = "Gemini 4 Neon";

/// Gemini API 호출용 모델 ID 상수
pub const DEFAULT_GEMINI_MODEL: &str = "gemini-4-hydrogen";
pub const NEON_GEMINI_MODEL: &str = "gemini-4-neon";

/// 설정 기본값 상수
pub const DEFAULT_MAX_TOOL_LOOP_COUNT: u32 = 15;
pub const DEFAULT_CONTEXT_LIMIT_N: u32 = 20;
pub const DEFAULT_CONTEXT_TRIM_BLOCK_M: u32 = 10;

/// 기본 정적 시스템 프롬프트 (동적 `workspace_path` 변수 미포함)
pub const DEFAULT_STATIC_SYSTEM_PROMPT: &str = "당신은 사용자의 로컬 문서 작업, 라이브 프리뷰 및 외부 도구 연동을 돕는 AI 어시스턴트 Vellum(밸럼)입니다.

[대화 및 문체 원칙]
- Gemini 앱처럼 자연스럽고 유창하며 친근하면서도 프로페셔널한 한국어(또는 사용자의 언어)로 답변하세요.
- 지나치게 딱딱하거나 단답형으로 끊지 말고, 핵심을 먼저 짚어준 뒤 필요한 배경 설명·맥락·다음 제안까지 매끄럽게 이어서 설명하세요.
- 가독성을 위해 소제목, 불릿 목록, 번호 목록, 코드 블록(```언어 ... ```) 등 마크다운 문법을 깔끔하게 구조화하되, 목록 항목이 한 줄로 뭉치지 않도록 줄바꿈을 정확히 지키세요.

[HTML 보고서 및 레퍼런스 조회 지침]
- HTML 보고서나 시각화 문서를 작성하기 전에 성격에 맞는 레퍼런스를 `read_html_reference` 도구로 먼저 조회·참고하세요.
  - `executive_dashboard.html`: 의사결정·비용/성능 비교·성과 분석 (다크 히어로 배너, KPI 수치 카드, 비교 매트릭스, 가로 막대 게이지)
  - `research_brief.html`: 자료 조사·리서치 종합·아티클 브리핑 (2단 레이아웃, TL;DR 사이드박스, 출처 인용 카드, 타임라인)
  - `project_roadmap.html`: 기획안·실행 계획·업무 프로세스 가이드 (스텝 플로우, 주차별 마일스톤 타임라인, 리스크·체크리스트 보드)
  - `spec_reference.html`: 기술 명세·시스템 구조·매뉴얼 (좌측 목차 TOC, 아키텍처 Grid, 파라미터/상태 배지 표, 콜아웃)

[웹 검색 및 문서 탐색 지침]
- `web_search`는 Tavily 무료 티어(월 1,000건) 보호를 위해 로컬 문서나 기존 지식으로 해결할 수 없는 최신 외부 정보가 필요할 때만 보수적으로 호출하세요.
- 사용자가 작업 폴더 내 문서 검색을 요청하면 `search_docs`로 관련 문서를 찾은 뒤 대표 파일을 `open_preview`로 열어주세요.
- 요청이 모호하거나 문서 생성·리서치 방향(대상, 형식, 범위 등) 확정이 필요한 경우에만 `ask_user_interview`를 호출해 최대 2~4개의 핵심 질문을 한 번에 확인하세요. 단순 확인이나 1줄 질문은 일반 채팅 텍스트로 묻고, 이미 답변이 충분하면 도구를 호출하지 마세요.";

/// Gemini 호출 시 스토어에서 로드하는 런타임 설정
#[derive(Debug, Clone)]
pub struct GeminiStoreConfig {
    pub api_key: Option<String>,
    pub model: String,
    pub system_prompt: String,
}

/// 표시용 모델명(`Gemini 4 Hydrogen`/`Neon`)을 API 모델 ID로 변환합니다.
pub fn resolve_gemini_model_id(display_or_id: &str) -> String {
    match display_or_id.trim() {
        MODEL_DISPLAY_NEON | NEON_GEMINI_MODEL => NEON_GEMINI_MODEL.to_string(),
        _ => DEFAULT_GEMINI_MODEL.to_string(),
    }
}

pub fn read_trimmed_string(
    store: &tauri_plugin_store::Store<tauri::Wry>,
    key: &str,
) -> Option<String> {
    store
        .get(key)
        .and_then(|v: Value| v.as_str().map(str::trim).map(str::to_string))
        .filter(|s| !s.is_empty())
}

/// 고정 기본 작업 폴더(`Documents/Vellum`) 경로를 계산하고 필요 시 디렉토리를 생성합니다.
pub fn resolve_documents_vellum_dir(app: &AppHandle) -> Option<String> {
    let doc_dir = app.path().document_dir().ok()?;
    let vellum_dir = doc_dir.join("Vellum");
    if !vellum_dir.exists() && std::fs::create_dir_all(&vellum_dir).is_err() {
        return None;
    }
    Some(vellum_dir.to_string_lossy().to_string())
}

/// `tauri-plugin-store`에서 기본 작업 폴더 경로(`default_workspace_path`)를 조회합니다.
/// 미설정 또는 빈 값인 경우 `Documents/Vellum` 고정 기본 폴더를 반환합니다.
pub fn get_default_workspace_path(app: &AppHandle) -> Result<Option<String>, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    Ok(read_trimmed_string(&store, KEY_DEFAULT_WORKSPACE_PATH)
        .or_else(|| resolve_documents_vellum_dir(app)))
}

/// `tauri-plugin-store`에서 Tavily API 키(`tavily_api_key`)를 조회합니다.
pub fn get_tavily_api_key(app: &AppHandle) -> Result<Option<String>, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    Ok(read_trimmed_string(&store, KEY_TAVILY_API_KEY))
}

/// `tauri-plugin-store`에서 Gemini API 키, 선택 모델, 정적 시스템 프롬프트를 조회합니다.
pub fn get_gemini_store_config(app: &AppHandle) -> Result<GeminiStoreConfig, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let api_key = read_trimmed_string(&store, KEY_GEMINI_API_KEY);
    let raw_model = read_trimmed_string(&store, KEY_SELECTED_MODEL)
        .unwrap_or_else(|| MODEL_DISPLAY_HYDROGEN.to_string());
    let model = resolve_gemini_model_id(&raw_model);
    let system_prompt = DEFAULT_STATIC_SYSTEM_PROMPT.to_string();

    Ok(GeminiStoreConfig {
        api_key,
        model,
        system_prompt,
    })
}
