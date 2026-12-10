// 설정 유효성 검증, 원시 레코드 변환/병합 및 프론트엔드 응답 마스킹 보조 함수를 제공합니다.

use crate::domains::settings::model::{AppSettings, RawSettingsRecord};
use crate::shared::error::AppError;
use crate::shared::store::{
    DEFAULT_CONTEXT_LIMIT_N, DEFAULT_CONTEXT_TRIM_BLOCK_M, DEFAULT_MAX_TOOL_LOOP_COUNT,
    DEFAULT_STATIC_SYSTEM_PROMPT, MODEL_DISPLAY_HYDROGEN, MODEL_DISPLAY_NEON, NEON_GEMINI_MODEL,
};

/// 설정 값의 도메인 제약 조건을 검증합니다.
/// - `model`: 'Gemini 4 Hydrogen' 또는 'Gemini 4 Neon'
/// - `maxToolLoopCount`: 5 이상 30 이하
/// - `contextLimitN`, `contextTrimBlockM`: 1 <= M < N
pub fn validate_settings(settings: &AppSettings) -> Result<(), AppError> {
    let model = settings.model.trim();
    if model != MODEL_DISPLAY_HYDROGEN && model != MODEL_DISPLAY_NEON {
        return Err(AppError::SettingsInvalidConfig(format!(
            "지원하지 않는 모델입니다: {model}"
        )));
    }

    if !(5..=30).contains(&settings.max_tool_loop_count) {
        return Err(AppError::SettingsInvalidConfig(format!(
            "최대 도구 호출 반복 횟수는 5에서 30 사이여야 합니다 (입력값: {})",
            settings.max_tool_loop_count
        )));
    }

    if settings.context_limit_n <= 1 {
        return Err(AppError::SettingsInvalidConfig(format!(
            "컨텍스트 상한 N은 2 이상이어야 합니다 (입력값: {})",
            settings.context_limit_n
        )));
    }

    if settings.context_trim_block_m < 1 || settings.context_trim_block_m >= settings.context_limit_n
    {
        return Err(AppError::SettingsInvalidConfig(format!(
            "트리밍 블록 M은 1 이상이고 컨텍스트 상한 N({})보다 작아야 합니다 (입력값: {})",
            settings.context_limit_n, settings.context_trim_block_m
        )));
    }

    Ok(())
}

/// 저장된 모델 문자열(표시명 또는 API ID)을 표시용 모델명으로 정규화합니다.
pub fn normalize_model_display_name(raw_model: &str) -> String {
    match raw_model.trim() {
        MODEL_DISPLAY_NEON | NEON_GEMINI_MODEL => MODEL_DISPLAY_NEON.to_string(),
        _ => MODEL_DISPLAY_HYDROGEN.to_string(),
    }
}

/// 원시 스토어 레코드를 기본값 폴백 및 모델 표시명 정규화를 적용한 `AppSettings`로 변환합니다.
pub fn resolve_settings_from_raw(raw: RawSettingsRecord) -> AppSettings {
    let model = raw
        .selected_model
        .as_deref()
        .map(normalize_model_display_name)
        .unwrap_or_else(|| MODEL_DISPLAY_HYDROGEN.to_string());

    let system_prompt = raw
        .system_prompt
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_STATIC_SYSTEM_PROMPT.to_string());

    let default_workspace_path = raw.default_workspace_path.unwrap_or_default();

    let max_tool_loop_count = raw
        .max_tool_loop_count
        .filter(|v| (5..=30).contains(v))
        .unwrap_or(DEFAULT_MAX_TOOL_LOOP_COUNT);

    let (context_limit_n, context_trim_block_m) = match (raw.context_limit_n, raw.context_trim_block_m)
    {
        (Some(n), Some(m)) if n > 1 && m >= 1 && m < n => (n, m),
        _ => (DEFAULT_CONTEXT_LIMIT_N, DEFAULT_CONTEXT_TRIM_BLOCK_M),
    };

    AppSettings {
        gemini_api_key: raw.gemini_api_key,
        tavily_api_key: raw.tavily_api_key,
        model,
        system_prompt,
        default_workspace_path,
        max_tool_loop_count,
        context_limit_n,
        context_trim_block_m,
    }
}

fn merge_secret_field(existing: Option<&String>, incoming: Option<&String>) -> Option<String> {
    match incoming {
        // 미전달(None) 또는 마스킹 문자열("***")이면 기존 저장 키를 유지합니다.
        None => existing.cloned(),
        Some(val) => {
            let trimmed = val.trim();
            if trimmed == "***" {
                existing.cloned()
            } else if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
    }
}

/// 기존 원시 스토어 레코드와 신규 `AppSettings` 입력을 병합해 저장할 원시 레코드를 생성합니다.
pub fn merge_settings_for_save(
    existing: &RawSettingsRecord,
    incoming: &AppSettings,
) -> RawSettingsRecord {
    let gemini_api_key = merge_secret_field(
        existing.gemini_api_key.as_ref(),
        incoming.gemini_api_key.as_ref(),
    );
    let tavily_api_key = merge_secret_field(
        existing.tavily_api_key.as_ref(),
        incoming.tavily_api_key.as_ref(),
    );

    let system_prompt = {
        let trimmed = incoming.system_prompt.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    };

    let default_workspace_path = {
        let trimmed = incoming.default_workspace_path.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    };

    RawSettingsRecord {
        gemini_api_key,
        tavily_api_key,
        selected_model: Some(incoming.model.trim().to_string()),
        system_prompt,
        default_workspace_path,
        max_tool_loop_count: Some(incoming.max_tool_loop_count),
        context_limit_n: Some(incoming.context_limit_n),
        context_trim_block_m: Some(incoming.context_trim_block_m),
    }
}

/// 프론트엔드로 반환하기 전 API 키 필드를 `Some("***")` 또는 `None`으로 마스킹합니다.
pub fn mask_settings_for_frontend(mut settings: AppSettings) -> AppSettings {
    settings.gemini_api_key = settings
        .gemini_api_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|_| "***".to_string());
    settings.tavily_api_key = settings
        .tavily_api_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|_| "***".to_string());
    settings
}
