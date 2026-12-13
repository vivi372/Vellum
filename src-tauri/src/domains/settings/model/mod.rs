// 설정 도메인 엔티티, 원시 스토어 레코드 및 IPC 요청/응답 DTO를 정의합니다.

use serde::{Deserialize, Serialize};

/// 프론트엔드와 백엔드 간 설정 조회/저장에 사용하는 통합 설정 DTO입니다.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// Gemini API 키 (선택 필드: 조회 시 "***" 또는 미설정 시 생략/None, 저장 시 None/"***"면 기존 값 유지)
    #[serde(default)]
    pub gemini_api_key: Option<String>,
    /// 웹 검색용 Tavily API 키 (선택 필드: 조회 시 "***" 또는 미설정 시 생략/None, 저장 시 None/"***"면 기존 값 유지)
    #[serde(default)]
    pub tavily_api_key: Option<String>,
    /// 선택된 모델 표시명 ('Gemini 4 Hydrogen' | 'Gemini 4 Neon')
    pub model: String,
    /// 사용자 정의 시스템 프롬프트
    pub system_prompt: String,
    /// 기본 작업 폴더 경로
    pub default_workspace_path: String,
    /// 에이전트 연속 Tool Calling 최대 반복 횟수 (5..=100)
    pub max_tool_loop_count: u32,
    /// 컨텍스트 트리밍 상한 N (2 이상)
    pub context_limit_n: u32,
    /// 오래된 대화 블록 트리밍 단위 M (1 <= M < N)
    pub context_trim_block_m: u32,
}

/// 스토어(`tauri-plugin-store`)에서 직렬화/역직렬화 없이 읽어온 원시 설정 레코드입니다.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RawSettingsRecord {
    pub gemini_api_key: Option<String>,
    pub tavily_api_key: Option<String>,
    pub selected_model: Option<String>,
    pub system_prompt: Option<String>,
    pub default_workspace_path: Option<String>,
    pub max_tool_loop_count: Option<u32>,
    pub context_limit_n: Option<u32>,
    pub context_trim_block_m: Option<u32>,
}
