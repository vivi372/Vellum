use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value;
use tauri::AppHandle;
use tauri_plugin_store::StoreExt;

use crate::clients::fs as fs_client;
use crate::domains::tool::helper::strip_windows_verbatim;
use crate::shared::error::AppError;
use crate::shared::store::{KEY_DISABLED_SKILLS, STORE_FILE_NAME};

/// 전역 스킬 저장소(`references/skills/`) 디렉토리 경로를 해석합니다.
/// 기존 디렉토리 또는 기존 `references/` 부모가 있는 프로젝트 루트를 우선 해석·생성합니다.
pub fn resolve_skills_dir(resource_dir: Option<&Path>) -> Result<PathBuf, AppError> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Some(manifest_parent) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
        candidates.push(manifest_parent.join("references").join("skills"));
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("references").join("skills"));
    }
    if let Some(res_dir) = resource_dir {
        candidates.push(res_dir.join("references").join("skills"));
    }

    for dir in &candidates {
        if dir.is_dir()
            && let Ok(canonical) = dir.canonicalize()
        {
            return Ok(strip_windows_verbatim(&canonical));
        }
    }

    // 기존 `references/` 폴더가 존재하는 위치(예: 프로젝트 루트)에 `skills/`를 우선 생성합니다.
    let target = candidates
        .iter()
        .find(|dir| dir.parent().is_some_and(|p| p.is_dir()))
        .cloned()
        .or_else(|| candidates.into_iter().next());

    if let Some(primary) = target {
        fs::create_dir_all(&primary).map_err(|e| {
            AppError::SkillIoFailed(format!("references/skills 디렉토리 생성 실패: {e}"))
        })?;
        let canonical = primary.canonicalize().unwrap_or(primary);
        return Ok(strip_windows_verbatim(&canonical));
    }

    Err(AppError::SkillIoFailed(
        "references/skills 디렉토리 경로를 결정할 수 없습니다.".to_string(),
    ))
}

/// `references/skills/` 내 모든 `*.md` 파일명(확장자 제외)과 원문 본문을 알파벳순으로 반환합니다.
/// 손상된 파일(비-UTF8 등)은 경고 로그만 남기고 건너뛰어 정상 스킬 목록 조회를 보호합니다.
pub fn list_skill_files(skills_dir: &Path) -> Result<Vec<(String, String)>, AppError> {
    if !skills_dir.is_dir() {
        return Ok(Vec::new());
    }
    let mut entries = fs_client::read_dir_entries(skills_dir)?;
    entries.sort_by(|a, b| a.name.cmp(&b.name));

    let mut items = Vec::new();
    for entry in entries {
        let entry_path = Path::new(&entry.name);
        let is_md = !entry.is_dir
            && entry_path
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|ext| ext.eq_ignore_ascii_case("md"));
        if !is_md {
            continue;
        }
        let Some(stem) = entry_path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let path = skills_dir.join(&entry.name);
        match fs_client::read_text_file(&path) {
            Ok(raw) => items.push((stem.to_string(), raw)),
            Err(err) => {
                tracing::warn!(
                    target: "vellum::skill::repository",
                    file = %entry.name,
                    "손상된 스킬 파일을 건너뜁니다: {err}"
                );
            }
        }
    }
    Ok(items)
}

/// 특정 스킬 마크다운 파일의 존재 여부를 확인합니다.
pub fn skill_file_exists(skills_dir: &Path, name: &str) -> bool {
    skills_dir.join(format!("{name}.md")).is_file()
}

/// 특정 스킬 마크다운 파일 원문을 읽습니다.
pub fn read_skill_file(skills_dir: &Path, name: &str) -> Result<String, AppError> {
    let target = skills_dir.join(format!("{name}.md"));
    if !target.is_file() {
        return Err(AppError::SkillNotFound(format!(
            "스킬 파일을 찾을 수 없습니다: {name}"
        )));
    }
    fs_client::read_text_file(&target)
}

/// 특정 스킬 마크다운 파일을 저장합니다.
pub fn write_skill_file(skills_dir: &Path, name: &str, markdown: &str) -> Result<(), AppError> {
    let target = skills_dir.join(format!("{name}.md"));
    fs_client::write_text_file(&target, markdown)
}

/// 특정 스킬 마크다운 파일을 삭제합니다.
pub fn delete_skill_file(skills_dir: &Path, name: &str) -> Result<(), AppError> {
    let target = skills_dir.join(format!("{name}.md"));
    if !target.is_file() {
        return Err(AppError::SkillNotFound(format!(
            "삭제할 스킬을 찾을 수 없습니다: {name}"
        )));
    }
    fs::remove_file(&target)
        .map_err(|e| AppError::SkillIoFailed(format!("스킬 파일 삭제 실패: {e}")))
}

/// `tauri-plugin-store`에서 비활성화된 스킬 이름 집합(`disabled_skills`)을 조회합니다.
pub fn load_disabled_skills(app: &AppHandle) -> Result<HashSet<String>, AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let mut set = HashSet::new();
    if let Some(Value::Array(items)) = store.get(KEY_DISABLED_SKILLS) {
        for item in items {
            if let Some(s) = item.as_str() {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    set.insert(trimmed.to_string());
                }
            }
        }
    }
    Ok(set)
}

/// `tauri-plugin-store`에 비활성화된 스킬 이름 집합(`disabled_skills`)을 저장합니다.
pub fn save_disabled_skills(app: &AppHandle, disabled: &HashSet<String>) -> Result<(), AppError> {
    let store = app
        .store(STORE_FILE_NAME)
        .map_err(|e| AppError::StoreReadFailed(e.to_string()))?;

    let mut sorted: Vec<String> = disabled.iter().cloned().collect();
    sorted.sort();
    store.set(KEY_DISABLED_SKILLS, serde_json::json!(sorted));
    store
        .save()
        .map_err(|e| AppError::StoreReadFailed(format!("스킬 비활성 목록 저장 실패: {e}")))?;
    Ok(())
}
