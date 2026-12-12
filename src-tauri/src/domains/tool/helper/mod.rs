pub mod xlsx_helper;

use std::path::{Component, Path, PathBuf};

use crate::shared::error::AppError;

/// 탐색기 및 `list_files`에서 기본적으로 숨기는 시스템/빌드 디렉토리 목록
const IGNORED_DIRS: &[&str] = &[".git", "node_modules", "target", ".next", "dist"];

/// 프리뷰 CSV 안전 용량 상한 (2MB)
pub const PREVIEW_CSV_MAX_BYTES: usize = 2 * 1024 * 1024;

/// 탐색기/프리뷰 대상 문서 확장자(`.md`, `.html`, `.csv`, `.xlsx`)인지 판별합니다.
pub fn is_previewable_doc_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "html" | "csv" | "xlsx"
            )
        })
        .unwrap_or(false)
}

/// `.csv` 확장자 여부를 판별합니다.
pub fn is_csv_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("csv"))
        .unwrap_or(false)
}

/// `.xlsx` 확장자 여부를 판별합니다.
pub fn is_xlsx_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("xlsx"))
        .unwrap_or(false)
}

/// CSV 바이트를 UTF-8 우선 디코딩하고 실패 시 EUC-KR(CP949)로 폴백 디코딩합니다.
/// 용량 상한으로 절단된 경우 디코딩 전 바이트 단계에서 마지막 줄 경계(또는 유효 UTF-8 경계)까지 잘라 행·문자 깨짐을 방지합니다.
pub fn decode_csv_bytes(bytes: &[u8], was_truncated: bool) -> String {
    let slice = if was_truncated {
        if let Some(last_nl) = bytes.iter().rposition(|&b| b == b'\n') {
            &bytes[..last_nl]
        } else {
            match std::str::from_utf8(bytes) {
                Ok(_) => bytes,
                Err(err) if err.error_len().is_none() => &bytes[..err.valid_up_to()],
                Err(_) => bytes,
            }
        }
    } else {
        bytes
    };

    match std::str::from_utf8(slice) {
        Ok(valid) => valid.to_string(),
        Err(_) => {
            let (decoded, _, _) = encoding_rs::EUC_KR.decode(slice);
            decoded.into_owned()
        }
    }
}

/// 파일/폴더명이 기본 제외 디렉토리에 해당하는지 판별합니다.
pub fn is_ignored_dir_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    IGNORED_DIRS.iter().any(|&ignored| ignored == lower)
}

/// Windows `canonicalize()`가 반환하는 `\\?\` verbatim 접두사를 제거해 일반 경로와 비교 가능하게 통일합니다.
pub fn strip_windows_verbatim(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{unc}"));
    }
    if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        return PathBuf::from(stripped);
    }
    path.to_path_buf()
}

/// 경로의 `.` 및 `..` 컴포넌트를 어휘적으로 정규화합니다.
fn lexical_normalize(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(p) => normalized.push(p.as_os_str()),
            Component::RootDir => normalized.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                if !normalized.pop() {
                    normalized.push(comp.as_os_str());
                }
            }
            Component::Normal(c) => normalized.push(c),
        }
    }
    normalized
}

/// 경로가 심볼릭 링크인지(`symlink_metadata`) 확인해 깨진 심볼릭 링크를 통한 외부 탈출을 차단합니다.
fn ensure_no_broken_symlink_escape(path: &Path, canonical_root: &Path) -> Result<(), AppError> {
    let mut cur = PathBuf::new();
    for comp in path.components() {
        cur.push(comp.as_os_str());
        if let Ok(meta) = std::fs::symlink_metadata(&cur)
            && meta.file_type().is_symlink()
        {
            let target = cur
                .canonicalize()
                .map_err(|_| AppError::ToolPathOutOfScope("깨진 심볼릭 링크 접근이 차단되었습니다.".to_string()))?;
            let normalized_target = strip_windows_verbatim(&target);
            if !normalized_target.starts_with(canonical_root) {
                return Err(AppError::ToolPathOutOfScope(
                    "작업 폴더 외부를 가리키는 심볼릭 링크 접근이 차단되었습니다.".to_string(),
                ));
            }
        }
    }
    Ok(())
}

/// Path Guard: 요청 경로를 정규화하고 활성 작업 폴더(`root`) 외부 이탈(`../`, 심볼릭 링크 등)을 차단합니다.
pub fn resolve_path_within_root(root: &Path, requested: &str) -> Result<PathBuf, AppError> {
    let trimmed = requested.trim();
    if trimmed.is_empty() {
        return Err(AppError::ToolPathOutOfScope("빈 경로는 허용되지 않습니다.".to_string()));
    }

    let raw_canonical_root = root
        .canonicalize()
        .map_err(|_| AppError::ToolPathOutOfScope("유효한 활성 작업 폴더가 설정되지 않았습니다.".to_string()))?;
    let canonical_root = strip_windows_verbatim(&raw_canonical_root);

    let req_path = strip_windows_verbatim(Path::new(trimmed));
    let candidate = if req_path.is_absolute() {
        lexical_normalize(&req_path)
    } else {
        lexical_normalize(&canonical_root.join(req_path))
    };

    // 1차 어휘적 경계 검사 (Windows 대소문자 무관 비교 포함)
    if !candidate.starts_with(&canonical_root) {
        return Err(AppError::ToolPathOutOfScope(trimmed.to_string()));
    }

    // 깨진 심볼릭 링크 포함 심볼릭 링크 탈출 사전 차단
    ensure_no_broken_symlink_escape(&candidate, &canonical_root)?;

    // 존재하는 경우 실제 canonicalize로 심볼릭 링크 이탈 차단
    if candidate.exists() {
        let canonical_target = strip_windows_verbatim(
            &candidate
                .canonicalize()
                .map_err(|e| AppError::ToolExecutionFailed(format!("경로 정규화 실패: {e}")))?,
        );
        if !canonical_target.starts_with(&canonical_root) {
            return Err(AppError::ToolPathOutOfScope(trimmed.to_string()));
        }
        return Ok(canonical_target);
    }

    // 신규 파일 생성(`write_file`) 등 아직 존재하지 않는 경로는 가장 가까운 기존 상위 디렉토리 검증
    let mut ancestor = candidate.as_path();
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    while !ancestor.exists() {
        if let Some(name) = ancestor.file_name() {
            tail.push(name.to_os_string());
        }
        ancestor = match ancestor.parent() {
            Some(p) => p,
            None => return Err(AppError::ToolPathOutOfScope(trimmed.to_string())),
        };
    }

    let mut resolved = strip_windows_verbatim(
        &ancestor
            .canonicalize()
            .map_err(|e| AppError::ToolExecutionFailed(format!("상위 경로 정규화 실패: {e}")))?,
    );
    if !resolved.starts_with(&canonical_root) {
        return Err(AppError::ToolPathOutOfScope(trimmed.to_string()));
    }

    for seg in tail.into_iter().rev() {
        resolved.push(seg);
    }

    Ok(resolved)
}

/// 대상 경로가 읽기 전용 격리 폴더(`references/html/`) 내부에 속하는지 확인합니다.
pub fn is_inside_html_reference_dir(target: &Path, resource_dir: Option<&Path>) -> bool {
    let Ok(ref_dir) = resolve_html_reference_dir(resource_dir) else {
        return false;
    };
    let normalized_target = strip_windows_verbatim(&lexical_normalize(target));
    normalized_target.starts_with(&ref_dir)
}

/// 대상 경로가 전역 스킬 격리 폴더(`references/skills/`) 내부에 속하는지 확인합니다.
pub fn is_inside_skills_dir(target: &Path, resource_dir: Option<&Path>) -> bool {
    let normalized_target = strip_windows_verbatim(&lexical_normalize(target));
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
    candidates.into_iter().any(|dir| {
        let base = dir
            .canonicalize()
            .map(|p| strip_windows_verbatim(&p))
            .unwrap_or_else(|_| strip_windows_verbatim(&lexical_normalize(&dir)));
        normalized_target.starts_with(&base)
    })
}

/// HTML 레퍼런스 폴더(`references/html/`) 경로를 탐색합니다 (`current_dir`/프로젝트 루트 우선 → `resource_dir` 폴백).
pub fn resolve_html_reference_dir(resource_dir: Option<&Path>) -> Result<PathBuf, AppError> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("references").join("html"));
    }
    if let Some(manifest_parent) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
        candidates.push(manifest_parent.join("references").join("html"));
    }
    if let Some(res_dir) = resource_dir {
        candidates.push(res_dir.join("references").join("html"));
    }

    for dir in candidates {
        if dir.is_dir()
            && let Ok(canonical) = dir.canonicalize()
        {
            return Ok(strip_windows_verbatim(&canonical));
        }
    }

    Err(AppError::ToolNotFound(
        "references/html 디렉토리를 찾을 수 없습니다.".to_string(),
    ))
}

/// 읽기 전용 `references/html/` 내부의 단일 파일 경로를 검증합니다 (`../` 및 경로 구분자 차단).
pub fn resolve_read_only_reference_file(ref_dir: &Path, file_name: &str) -> Result<PathBuf, AppError> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err(AppError::ToolPathOutOfScope(format!(
            "레퍼런스 폴더 외부 또는 잘못된 파일명입니다: {file_name}"
        )));
    }

    let canonical_ref = strip_windows_verbatim(
        &ref_dir
            .canonicalize()
            .map_err(|e| AppError::ToolNotFound(format!("레퍼런스 폴더 접근 실패: {e}")))?,
    );
    let target = canonical_ref.join(trimmed);
    if !target.is_file() {
        return Err(AppError::ToolNotFound(format!(
            "레퍼런스 파일을 찾을 수 없습니다: {trimmed}"
        )));
    }

    let canonical_target = strip_windows_verbatim(
        &target
            .canonicalize()
            .map_err(|e| AppError::ToolExecutionFailed(format!("레퍼런스 경로 정규화 실패: {e}")))?,
    );
    if !canonical_target.starts_with(&canonical_ref) {
        return Err(AppError::ToolPathOutOfScope(trimmed.to_string()));
    }

    Ok(canonical_target)
}

/// 대용량 파일 읽기 시 `start_line`~`end_line`(1-based inclusive) 구간만 추출합니다.
pub fn slice_lines(
    content: &str,
    start_line: Option<usize>,
    end_line: Option<usize>,
) -> String {
    if start_line.is_none() && end_line.is_none() {
        return content.to_string();
    }
    let lines: Vec<&str> = content.lines().collect();
    let total = lines.len();
    if total == 0 {
        return String::new();
    }

    let start_idx = start_line.unwrap_or(1).max(1).saturating_sub(1).min(total);
    let end_idx = end_line.unwrap_or(total).min(total);
    if start_idx >= end_idx {
        return String::new();
    }

    lines[start_idx..end_idx].join("\n")
}

/// Gemini `functionDeclarations.parameters`에서 지원하지 않는 JSON Schema 키를 재귀적으로 제거·정규화합니다.
pub fn sanitize_gemini_schema(value: serde_json::Value) -> serde_json::Value {
    const UNSUPPORTED_KEYS: &[&str] = &[
        "additionalProperties",
        "$schema",
        "$id",
        "$defs",
        "definitions",
        "default",
        "examples",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "readOnly",
        "writeOnly",
        "$comment",
        "const",
    ];

    match value {
        serde_json::Value::Object(mut map) => {
            for key in UNSUPPORTED_KEYS {
                map.remove(*key);
            }

            // `"type": ["string", "null"]` 형태를 Gemini 호환 `"type": "string", "nullable": true`로 변환
            if let Some(serde_json::Value::Array(type_arr)) = map.get("type").cloned() {
                let non_null_types: Vec<String> = type_arr
                    .iter()
                    .filter_map(|v| v.as_str())
                    .filter(|s| *s != "null")
                    .map(|s| s.to_string())
                    .collect();
                let has_null = type_arr.iter().any(|v| v.as_str() == Some("null"));
                if let Some(first_type) = non_null_types.first() {
                    map.insert(
                        "type".to_string(),
                        serde_json::Value::String(first_type.clone()),
                    );
                    if has_null {
                        map.insert("nullable".to_string(), serde_json::Value::Bool(true));
                    }
                }
            }

            let sanitized_entries: Vec<(String, serde_json::Value)> = map
                .into_iter()
                .map(|(k, v)| (k, sanitize_gemini_schema(v)))
                .collect();
            serde_json::Value::Object(sanitized_entries.into_iter().collect())
        }
        serde_json::Value::Array(arr) => {
            serde_json::Value::Array(arr.into_iter().map(sanitize_gemini_schema).collect())
        }
        other => other,
    }
}

#[cfg(test)]
mod schema_tests {
    use super::sanitize_gemini_schema;
    use serde_json::json;

    #[test]
    fn sanitize_gemini_schema_removes_unsupported_keys_recursively() {
        let raw = json!({
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "type": "object",
            "additionalProperties": false,
            "properties": {
                "title": {
                    "type": ["string", "null"],
                    "default": "untitled"
                },
                "nested": {
                    "type": "object",
                    "additionalProperties": true,
                    "properties": {
                        "count": { "type": "integer", "exclusiveMinimum": 0 }
                    }
                }
            }
        });

        let cleaned = sanitize_gemini_schema(raw);
        assert!(cleaned.get("$schema").is_none());
        assert!(cleaned.get("additionalProperties").is_none());
        assert_eq!(cleaned["properties"]["title"]["type"], "string");
        assert_eq!(cleaned["properties"]["title"]["nullable"], true);
        assert!(cleaned["properties"]["title"].get("default").is_none());
        assert!(cleaned["properties"]["nested"].get("additionalProperties").is_none());
        assert!(
            cleaned["properties"]["nested"]["properties"]["count"]
                .get("exclusiveMinimum")
                .is_none()
        );
    }
}
