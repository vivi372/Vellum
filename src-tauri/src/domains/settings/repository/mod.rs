// 설정 스토어(tauri-plugin-store) 및 관련 세션 조회 순수 I/O를 담당합니다.

use std::time::Instant;

use serde_json::Value;
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

use crate::domains::settings::model::RawSettingsRecord;
use crate::shared::db::DbPool;
use crate::shared::error::AppError;
use crate::shared::store::{
    KEY_CONTEXT_LIMIT_N, KEY_CONTEXT_TRIM_BLOCK_M, KEY_DEFAULT_WORKSPACE_PATH, KEY_GEMINI_API_KEY,
    KEY_MAX_TOOL_LOOP_COUNT, KEY_SELECTED_MODEL, KEY_SYSTEM_PROMPT, KEY_TAVILY_API_KEY,
    STORE_FILE_NAME, read_trimmed_string,
};

fn read_optional_u32(store: &tauri_plugin_store::Store<tauri::Wry>, key: &str) -> Option<u32> {
    store
        .get(key)
        .and_then(|v: Value| v.as_u64())
        .and_then(|n| u32::try_from(n).ok())
}

fn write_or_delete_string(
    store: &tauri_plugin_store::Store<tauri::Wry>,
    key: &str,
    value: Option<&str>,
) {
    match value {
        Some(v) => store.set(key, Value::String(v.to_string())),
        None => {
            let _ = store.delete(key);
        }
    }
}

fn write_or_delete_u32(
    store: &tauri_plugin_store::Store<tauri::Wry>,
    key: &str,
    value: Option<u32>,
) {
    match value {
        Some(v) => store.set(key, Value::Number(serde_json::Number::from(v))),
        None => {
            let _ = store.delete(key);
        }
    }
}

/// 스토어에서 원시 설정 레코드를 있는 그대로 조회합니다(비즈니스 분기 없음).
pub fn load_raw_settings(app: &AppHandle, trace_id: &str) -> Result<RawSettingsRecord, AppError> {
    let started_at = Instant::now();
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let record = RawSettingsRecord {
        gemini_api_key: read_trimmed_string(&store, KEY_GEMINI_API_KEY),
        tavily_api_key: read_trimmed_string(&store, KEY_TAVILY_API_KEY),
        selected_model: read_trimmed_string(&store, KEY_SELECTED_MODEL),
        system_prompt: read_trimmed_string(&store, KEY_SYSTEM_PROMPT),
        default_workspace_path: read_trimmed_string(&store, KEY_DEFAULT_WORKSPACE_PATH),
        max_tool_loop_count: read_optional_u32(&store, KEY_MAX_TOOL_LOOP_COUNT),
        context_limit_n: read_optional_u32(&store, KEY_CONTEXT_LIMIT_N),
        context_trim_block_m: read_optional_u32(&store, KEY_CONTEXT_TRIM_BLOCK_M),
    };

    tracing::debug!(
        trace_id = %trace_id,
        store_file = STORE_FILE_NAME,
        has_gemini_key = record.gemini_api_key.is_some(),
        has_tavily_key = record.tavily_api_key.is_some(),
        elapsed_ms = started_at.elapsed().as_millis() as u64,
        "원시 설정 스토어 조회 완료"
    );

    Ok(record)
}

/// 원시 설정 레코드를 스토어에 저장합니다(비즈니스 분기 없음).
pub fn save_raw_settings(
    app: &AppHandle,
    raw: &RawSettingsRecord,
    trace_id: &str,
) -> Result<(), AppError> {
    let started_at = Instant::now();
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    write_or_delete_string(&store, KEY_GEMINI_API_KEY, raw.gemini_api_key.as_deref());
    write_or_delete_string(&store, KEY_TAVILY_API_KEY, raw.tavily_api_key.as_deref());
    write_or_delete_string(&store, KEY_SELECTED_MODEL, raw.selected_model.as_deref());
    write_or_delete_string(&store, KEY_SYSTEM_PROMPT, raw.system_prompt.as_deref());
    write_or_delete_string(
        &store,
        KEY_DEFAULT_WORKSPACE_PATH,
        raw.default_workspace_path.as_deref(),
    );
    write_or_delete_u32(&store, KEY_MAX_TOOL_LOOP_COUNT, raw.max_tool_loop_count);
    write_or_delete_u32(&store, KEY_CONTEXT_LIMIT_N, raw.context_limit_n);
    write_or_delete_u32(&store, KEY_CONTEXT_TRIM_BLOCK_M, raw.context_trim_block_m);

    store
        .save()
        .map_err(|e| AppError::StoreReadFailed(format!("설정 스토어 저장 실패: {e}")))?;

    tracing::debug!(
        trace_id = %trace_id,
        store_file = STORE_FILE_NAME,
        has_gemini_key = raw.gemini_api_key.is_some(),
        has_tavily_key = raw.tavily_api_key.is_some(),
        elapsed_ms = started_at.elapsed().as_millis() as u64,
        "원시 설정 스토어 저장 완료"
    );

    Ok(())
}

/// `workspace_path`가 `NULL`로 설정된 세션 ID 목록을 조회합니다.
pub fn list_null_workspace_session_ids(
    pool: &DbPool,
    trace_id: &str,
) -> Result<Vec<String>, AppError> {
    let started_at = Instant::now();
    let sql = "SELECT id FROM sessions WHERE workspace_path IS NULL";
    let conn = pool.lock_conn()?;
    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| AppError::DbQueryFailed(e.to_string()))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| AppError::DbQueryFailed(e.to_string()))?;

    let mut ids = Vec::new();
    for row in rows {
        ids.push(row.map_err(|e| AppError::DbQueryFailed(e.to_string()))?);
    }

    let elapsed_ms = started_at.elapsed().as_millis();
    tracing::debug!(
        trace_id = %trace_id,
        sql = sql,
        row_count = ids.len(),
        elapsed_ms = elapsed_ms,
        "기본 작업 폴더 캐시 무효화 대상 세션 조회 완료"
    );

    Ok(ids)
}
