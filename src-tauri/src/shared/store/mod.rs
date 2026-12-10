use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

use crate::shared::error::AppError;

/// 로컬 설정 스토어 파일명
pub const STORE_FILE_NAME: &str = "vellum_settings.json";

/// 기본 작업 폴더 경로 저장 키 (`snake_case`)
pub const KEY_DEFAULT_WORKSPACE_PATH: &str = "default_workspace_path";

/// `tauri-plugin-store`에서 기본 작업 폴더 경로(`default_workspace_path`)를 조회합니다.
pub fn get_default_workspace_path(app: &AppHandle) -> Result<Option<String>, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let path = store
        .get(KEY_DEFAULT_WORKSPACE_PATH)
        .and_then(|v| v.as_str().map(str::trim).map(str::to_string))
        .filter(|s| !s.is_empty());

    Ok(path)
}
