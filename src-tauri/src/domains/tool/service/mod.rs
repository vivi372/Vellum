use std::path::Path;
use std::time::Instant;

use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use crate::clients::{fs as fs_client, http as http_client, mcp_stdio::McpRawTool};
use crate::domains::mcp::helper::format_namespaced_tool_name;
use crate::domains::session::service as session_service;
use crate::domains::skill::service as skill_service;
use crate::domains::tool::helper::{
    PREVIEW_CSV_MAX_BYTES, decode_csv_bytes, is_csv_ext, is_ignored_dir_name,
    is_inside_html_reference_dir, is_inside_skills_dir, is_previewable_doc_ext, is_xlsx_ext,
    resolve_html_reference_dir, resolve_path_within_root, resolve_read_only_reference_file,
    slice_lines, strip_windows_verbatim, xlsx_helper,
};
use crate::domains::tool::model::{
    PreviewHighlight, PreviewTriggerData, ReadPreviewFileResponse, ToolDefinition,
    ToolExecutionResult,
};
use crate::shared::error::AppError;
use crate::shared::state::AppState;

/// `list_files` 기본 최대 탐색 깊이
const DEFAULT_LIST_MAX_DEPTH: usize = 3;

/// `search_docs` 최대 반환 매치 수
const MAX_SEARCH_MATCHES: usize = 50;

fn collect_files_recursive(
    root: &Path,
    dir: &Path,
    depth: usize,
    max_depth: usize,
    entries_out: &mut Vec<serde_json::Value>,
) -> Result<(), AppError> {
    if depth > max_depth {
        return Ok(());
    }

    let mut raw_entries = fs_client::read_dir_entries(dir)?;
    raw_entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.cmp(&b.name)));

    for entry in raw_entries {
        if entry.is_dir && is_ignored_dir_name(&entry.name) {
            continue;
        }
        let entry_path = Path::new(&entry.path);
        let rel = entry_path
            .strip_prefix(root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| entry.name.clone());

        entries_out.push(json!({
            "name": entry.name,
            "path": rel,
            "isDir": entry.is_dir
        }));

        if entry.is_dir && depth < max_depth {
            collect_files_recursive(root, entry_path, depth + 1, max_depth, entries_out)?;
        }
    }

    Ok(())
}

/// 내장 도구 1: `list_files` (Path Guard 검증 및 `.git`/`node_modules` 제외)
#[tracing::instrument(skip(root), fields(root = %root.display(), sub_path = ?sub_path, max_depth = ?max_depth))]
pub fn list_files(
    root: &Path,
    sub_path: Option<&str>,
    max_depth: Option<usize>,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "list_files",
        sub_path = ?sub_path,
        max_depth = ?max_depth,
        "list_files 시작"
    );

    let result = (|| -> Result<ToolExecutionResult, AppError> {
        let canonical_root = strip_windows_verbatim(
            &root.canonicalize().map_err(|_| {
                AppError::ToolPathOutOfScope("활성 작업 폴더가 유효하지 않습니다.".to_string())
            })?,
        );
        let target_dir = match sub_path.map(str::trim).filter(|s| !s.is_empty()) {
            Some(p) => resolve_path_within_root(&canonical_root, p)?,
            None => canonical_root.clone(),
        };

        let depth_limit = max_depth.unwrap_or(DEFAULT_LIST_MAX_DEPTH).clamp(1, 6);
        let mut items = Vec::new();
        collect_files_recursive(&canonical_root, &target_dir, 1, depth_limit, &mut items)?;

        Ok(ToolExecutionResult {
            success: true,
            output: json!({ "entries": items }),
            preview: None,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            tool = "list_files",
            count = res.output["entries"].as_array().map(|a| a.len()).unwrap_or(0),
            elapsed_ms = elapsed_ms,
            "list_files 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "list_files",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "list_files 실행 실패: {err}"
        ),
    }
    result
}

/// 내장 도구 2: `read_file` (Path Guard 검증 및 `start_line`/`end_line` 지원)
#[tracing::instrument(skip(root), fields(root = %root.display(), path = %path, start_line = ?start_line, end_line = ?end_line))]
pub fn read_file(
    root: &Path,
    path: &str,
    start_line: Option<usize>,
    end_line: Option<usize>,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "read_file",
        path = %path,
        start_line = ?start_line,
        end_line = ?end_line,
        "read_file 시작"
    );

    let result = (|| -> Result<ToolExecutionResult, AppError> {
        let resolved = resolve_path_within_root(root, path)?;
        if is_inside_skills_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "전역 스킬 격리 폴더(references/skills/)에는 일반 파일 도구로 접근할 수 없습니다."
                    .to_string(),
            ));
        }
        let full_content = fs_client::read_text_file(&resolved)?;
        let sliced = slice_lines(&full_content, start_line, end_line);

        Ok(ToolExecutionResult {
            success: true,
            output: json!({
                "path": resolved.to_string_lossy().to_string(),
                "content": sliced
            }),
            preview: None,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            tool = "read_file",
            path = %path,
            content_len = res.output["content"].as_str().map(|s| s.len()).unwrap_or(0),
            elapsed_ms = elapsed_ms,
            "read_file 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "read_file",
            path = %path,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "read_file 실행 실패: {err}"
        ),
    }
    result
}

/// 내장 도구 3: `write_file` (Path Guard + 레퍼런스 쓰기 차단, `.md`/`.html` 저장 시 강조 없는 프리뷰 데이터 준비)
#[tracing::instrument(skip(root, content), fields(root = %root.display(), path = %path, content_len = content.len()))]
pub fn write_file(
    root: &Path,
    path: &str,
    content: &str,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "write_file",
        path = %path,
        content_len = content.len(),
        "write_file 시작"
    );

    let result = (|| -> Result<ToolExecutionResult, AppError> {
        let resolved = resolve_path_within_root(root, path)?;
        if is_inside_html_reference_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "읽기 전용 HTML 레퍼런스 폴더(references/html/)에는 파일을 작성할 수 없습니다."
                    .to_string(),
            ));
        }
        if is_inside_skills_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "전역 스킬 격리 폴더(references/skills/)에는 write_file로 직접 작성할 수 없습니다. save_skill 도구를 사용하세요."
                    .to_string(),
            ));
        }

        fs_client::write_text_file(&resolved, content)?;

        let preview = if is_previewable_doc_ext(&resolved) {
            Some(build_preview_trigger_from_content(&resolved, content))
        } else {
            None
        };

        Ok(ToolExecutionResult {
            success: true,
            output: json!({
                "path": resolved.to_string_lossy().to_string(),
                "writtenBytes": content.len()
            }),
            preview,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            tool = "write_file",
            path = %path,
            has_preview = res.preview.is_some(),
            elapsed_ms = elapsed_ms,
            "write_file 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "write_file",
            path = %path,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "write_file 실행 실패: {err}"
        ),
    }
    result
}

/// 내장 도구 4: `edit_file` (Path Guard + 레퍼런스 쓰기 차단, 특정 구간 교체 및 `.md`/`.html` 프리뷰 데이터 준비)
#[tracing::instrument(skip(root, target, replacement), fields(root = %root.display(), path = %path, target_len = target.len(), replacement_len = replacement.len()))]
pub fn edit_file(
    root: &Path,
    path: &str,
    target: &str,
    replacement: &str,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "edit_file",
        path = %path,
        target_len = target.len(),
        "edit_file 시작"
    );

    let result = (|| -> Result<ToolExecutionResult, AppError> {
        if target.is_empty() {
            return Err(AppError::ToolExecutionFailed(
                "수정할 대상 문자열(target)이 비어 있습니다.".to_string(),
            ));
        }

        let resolved = resolve_path_within_root(root, path)?;
        if is_inside_html_reference_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "읽기 전용 HTML 레퍼런스 폴더(references/html/)의 파일은 수정할 수 없습니다."
                    .to_string(),
            ));
        }
        if is_inside_skills_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "전역 스킬 격리 폴더(references/skills/)는 edit_file로 직접 수정할 수 없습니다. save_skill 도구를 사용하세요."
                    .to_string(),
            ));
        }

        let existing = fs_client::read_text_file(&resolved)?;
        if !existing.contains(target) {
            return Err(AppError::ToolExecutionFailed(
                "수정할 대상 문자열(target)을 파일에서 찾을 수 없습니다.".to_string(),
            ));
        }

        let updated = existing.replacen(target, replacement, 1);
        fs_client::write_text_file(&resolved, &updated)?;

        let preview = if is_previewable_doc_ext(&resolved) {
            Some(build_preview_trigger_from_content(&resolved, &updated))
        } else {
            None
        };

        Ok(ToolExecutionResult {
            success: true,
            output: json!({
                "path": resolved.to_string_lossy().to_string(),
                "edited": true
            }),
            preview,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            tool = "edit_file",
            path = %path,
            has_preview = res.preview.is_some(),
            elapsed_ms = elapsed_ms,
            "edit_file 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "edit_file",
            path = %path,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "edit_file 실행 실패: {err}"
        ),
    }
    result
}

fn search_dir_recursive(
    root: &Path,
    dir: &Path,
    query_lower: &str,
    matches_out: &mut Vec<serde_json::Value>,
) -> Result<(), AppError> {
    if matches_out.len() >= MAX_SEARCH_MATCHES {
        return Ok(());
    }

    for entry in fs_client::read_dir_entries(dir)? {
        if matches_out.len() >= MAX_SEARCH_MATCHES {
            break;
        }
        if entry.is_dir {
            if !is_ignored_dir_name(&entry.name) {
                search_dir_recursive(root, Path::new(&entry.path), query_lower, matches_out)?;
            }
            continue;
        }

        let entry_path = Path::new(&entry.path);
        let rel = entry_path
            .strip_prefix(root)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| entry.name.clone());

        if entry.name.to_ascii_lowercase().contains(query_lower) {
            matches_out.push(json!({
                "path": rel,
                "line": serde_json::Value::Null,
                "snippet": format!("[파일명 일치] {}", entry.name)
            }));
        }

        if let Ok(content) = fs_client::read_text_file(entry_path) {
            for (idx, line) in content.lines().enumerate() {
                if matches_out.len() >= MAX_SEARCH_MATCHES {
                    break;
                }
                if line.to_ascii_lowercase().contains(query_lower) {
                    let snippet: String = line.trim().chars().take(200).collect();
                    matches_out.push(json!({
                        "path": rel,
                        "line": idx + 1,
                        "snippet": snippet
                    }));
                }
            }
        }
    }

    Ok(())
}

/// 내장 도구 5 동기 코어: `search_docs` (Path Guard 검증 후 파일명·본문 키워드 검색)
#[tracing::instrument(skip(root), fields(root = %root.display(), query = %query))]
pub fn search_docs_sync(root: &Path, query: &str) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "search_docs",
        query = %query,
        "search_docs 시작"
    );

    let result = (|| -> Result<ToolExecutionResult, AppError> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Err(AppError::ToolExecutionFailed("검색어가 비어 있습니다.".to_string()));
        }

        let canonical_root = strip_windows_verbatim(
            &root.canonicalize().map_err(|_| {
                AppError::ToolPathOutOfScope("활성 작업 폴더가 유효하지 않습니다.".to_string())
            })?,
        );
        let mut matches = Vec::new();
        search_dir_recursive(
            &canonical_root,
            &canonical_root,
            &trimmed.to_ascii_lowercase(),
            &mut matches,
        )?;

        Ok(ToolExecutionResult {
            success: true,
            output: json!({ "matches": matches }),
            preview: None,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            tool = "search_docs",
            match_count = res.output["matches"].as_array().map(|a| a.len()).unwrap_or(0),
            elapsed_ms = elapsed_ms,
            "search_docs 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "search_docs",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "search_docs 실행 실패: {err}"
        ),
    }
    result
}

/// 내장 도구 5 비동기 래퍼: CPU/디스크 집중 검색을 `tokio::task::spawn_blocking`으로 격리합니다.
#[tracing::instrument(skip(root), fields(root = %root.display(), query = %query))]
pub async fn search_docs(root: &Path, query: &str) -> Result<ToolExecutionResult, AppError> {
    let root_owned = root.to_path_buf();
    let query_owned = query.to_string();
    let current_span = tracing::Span::current();

    tokio::task::spawn_blocking(move || {
        let _guard = current_span.enter();
        search_docs_sync(&root_owned, &query_owned)
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("search_docs 스레드 오류: {e}")))?
}

/// 내장 도구 6: `web_search` (Tavily 키 미설정 시 루프 중단 없이 functionResponse 오류 반환)
#[tracing::instrument(skip(tavily_api_key), fields(query = %query, max_results = ?max_results))]
pub async fn web_search(
    tavily_api_key: Option<&str>,
    query: &str,
    max_results: Option<usize>,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "web_search",
        query = %query,
        max_results = ?max_results,
        "web_search 시작"
    );

    let key = tavily_api_key.map(str::trim).filter(|s| !s.is_empty());
    let Some(api_key) = key else {
        tracing::warn!(
            target: "vellum::tool::service",
            tool = "web_search",
            elapsed_ms = started.elapsed().as_millis() as u64,
            "Tavily API 키 미설정 — functionResponse 오류 반환"
        );
        return Ok(ToolExecutionResult {
            success: false,
            output: json!({ "error": "Tavily API 키가 설정되지 않았습니다" }),
            preview: None,
        });
    };

    let result = http_client::tavily_search(api_key, query, max_results.unwrap_or(5)).await;
    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(items) => {
            tracing::info!(
                target: "vellum::tool::service",
                tool = "web_search",
                count = items.len(),
                elapsed_ms = elapsed_ms,
                "web_search 실행 완료"
            );
            Ok(ToolExecutionResult {
                success: true,
                output: json!({ "results": items }),
                preview: None,
            })
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::tool::service",
                tool = "web_search",
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "web_search 실행 실패: {err}"
            );
            Err(err)
        }
    }
}

/// 내장 도구 7: `fetch` (웹 URL 본문 읽기 전용 추출)
#[tracing::instrument(fields(url = %url))]
pub async fn fetch(url: &str) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "fetch",
        url = %url,
        "fetch 시작"
    );

    let result = http_client::fetch_url_text(url).await;
    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok(text) => {
            tracing::info!(
                target: "vellum::tool::service",
                tool = "fetch",
                content_len = text.len(),
                elapsed_ms = elapsed_ms,
                "fetch 실행 완료"
            );
            Ok(ToolExecutionResult {
                success: true,
                output: json!({ "url": url, "content": text }),
                preview: None,
            })
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::tool::service",
                tool = "fetch",
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "fetch 실행 실패: {err}"
            );
            Err(err)
        }
    }
}

/// 내장 도구 8: `open_preview` (Path Guard + `.md`/`.html` 검증 후 파일 직접 읽기 및 Unit 5용 highlight 포함 프리뷰 데이터 반환)
#[tracing::instrument(skip(root), fields(root = %root.display(), path = %path))]
pub fn open_preview(
    root: &Path,
    path: &str,
    highlight: Option<PreviewHighlight>,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "open_preview",
        path = %path,
        "open_preview 시작"
    );

    let result = (|| -> Result<ToolExecutionResult, AppError> {
        let resolved = resolve_path_within_root(root, path)?;
        if is_inside_skills_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "전역 스킬 격리 폴더(references/skills/)는 프리뷰 대상에서 제외됩니다.".to_string(),
            ));
        }
        if !is_previewable_doc_ext(&resolved) {
            return Err(AppError::ToolExecutionFailed(
                "프리뷰는 .md, .html, .csv 또는 .xlsx 파일만 지원합니다.".to_string(),
            ));
        }

        let (content, workbook_data, truncated) = if is_xlsx_ext(&resolved) {
            let (wb, was_truncated) = xlsx_helper::build_univer_workbook_from_xlsx(&resolved)?;
            (
                String::new(),
                Some(wb),
                if was_truncated { Some(true) } else { None },
            )
        } else {
            let (text, trunc) = read_preview_content_and_truncated(&resolved)?;
            (text, None, trunc)
        };
        let file_name = resolved
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("preview")
            .to_string();

        let preview = PreviewTriggerData {
            path: resolved.to_string_lossy().to_string(),
            file_name: file_name.clone(),
            content,
            workbook_data,
            truncated,
            highlight,
        };

        Ok(ToolExecutionResult {
            success: true,
            output: json!({
                "opened": true,
                "path": preview.path,
                "fileName": file_name
            }),
            preview: Some(preview),
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            tool = "open_preview",
            path = %res.output["path"].as_str().unwrap_or(""),
            elapsed_ms = elapsed_ms,
            "open_preview 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "open_preview",
            path = %path,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "open_preview 실행 실패: {err}"
        ),
    }
    result
}

/// 읽기 전용 HTML 레퍼런스 도구: `read_html_reference` (`file_name` 생략 시 목록, 지정 시 본문 반환)
#[tracing::instrument(skip(ref_dir), fields(ref_dir = %ref_dir.display(), file_name = ?file_name))]
pub fn read_html_reference(
    ref_dir: &Path,
    file_name: Option<&str>,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        tool = "read_html_reference",
        file_name = ?file_name,
        "read_html_reference 시작"
    );

    let result = match file_name.map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => (|| -> Result<ToolExecutionResult, AppError> {
            let target = resolve_read_only_reference_file(ref_dir, name)?;
            let content = fs_client::read_text_file(&target)?;
            Ok(ToolExecutionResult {
                success: true,
                output: json!({
                    "fileName": name,
                    "content": content
                }),
                preview: None,
            })
        })(),
        None => (|| -> Result<ToolExecutionResult, AppError> {
            let mut entries = fs_client::read_dir_entries(ref_dir)?;
            entries.sort_by(|a, b| a.name.cmp(&b.name));
            let files: Vec<String> = entries
                .into_iter()
                .filter(|e| !e.is_dir && e.name.to_ascii_lowercase().ends_with(".html"))
                .map(|e| e.name)
                .collect();

            Ok(ToolExecutionResult {
                success: true,
                output: json!({ "files": files }),
                preview: None,
            })
        })(),
    };

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(_) => tracing::info!(
            target: "vellum::tool::service",
            tool = "read_html_reference",
            elapsed_ms = elapsed_ms,
            "read_html_reference 실행 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            tool = "read_html_reference",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "read_html_reference 실행 실패: {err}"
        ),
    }
    result
}

/// `write_file`/`edit_file` 저장 내용을 프리뷰 페이로드로 변환합니다 (`.csv` 2MB 상한 절단 포함).
fn build_preview_trigger_from_content(resolved: &Path, content: &str) -> PreviewTriggerData {
    let file_name = resolved
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("preview")
        .to_string();

    if is_csv_ext(resolved) && content.len() > PREVIEW_CSV_MAX_BYTES {
        let truncated_content = decode_csv_bytes(&content.as_bytes()[..PREVIEW_CSV_MAX_BYTES], true);
        return PreviewTriggerData {
            path: resolved.to_string_lossy().to_string(),
            file_name,
            content: truncated_content,
            workbook_data: None,
            truncated: Some(true),
            highlight: None,
        };
    }

    PreviewTriggerData {
        path: resolved.to_string_lossy().to_string(),
        file_name,
        content: content.to_string(),
        workbook_data: None,
        truncated: None,
        highlight: None,
    }
}

/// 쓰기 작업 전 HTML 레퍼런스 및 전역 스킬 격리 폴더에 대한 수정을 차단합니다.
fn ensure_writable_workspace_path(resolved: &Path) -> Result<(), AppError> {
    if is_inside_html_reference_dir(resolved, None) {
        return Err(AppError::ToolPathOutOfScope(
            "읽기 전용 HTML 레퍼런스 폴더에는 쓰기 작업을 할 수 없습니다.".to_string(),
        ));
    }
    if is_inside_skills_dir(resolved, None) {
        return Err(AppError::ToolPathOutOfScope(
            "전역 스킬 격리 폴더에는 일반/엑셀 도구의 쓰기 작업을 할 수 없습니다.".to_string(),
        ));
    }
    Ok(())
}

/// `.xlsx` 파일 변경 후 우측 프리뷰 자동 갱신용 `PreviewTriggerData`를 생성합니다.
fn build_xlsx_preview_trigger(resolved: &Path) -> Result<PreviewTriggerData, AppError> {
    let (wb, was_truncated) = xlsx_helper::build_univer_workbook_from_xlsx(resolved)?;
    let file_name = resolved
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("workbook.xlsx")
        .to_string();
    Ok(PreviewTriggerData {
        path: resolved.to_string_lossy().to_string(),
        file_name,
        content: String::new(),
        workbook_data: Some(wb),
        truncated: if was_truncated { Some(true) } else { None },
        highlight: None,
    })
}

/// 프리뷰 파일(`.md`/`.html`/`.csv`) 내용을 읽습니다 (`.csv`는 UTF-8→EUC-KR 폴백 및 용량 상한 적용).
fn read_preview_content_and_truncated(resolved: &Path) -> Result<(String, Option<bool>), AppError> {
    if is_csv_ext(resolved) {
        let (bytes, was_truncated) =
            fs_client::read_bytes_with_limit(resolved, PREVIEW_CSV_MAX_BYTES)?;
        let text = decode_csv_bytes(&bytes, was_truncated);
        Ok((text, if was_truncated { Some(true) } else { None }))
    } else {
        let text = fs_client::read_text_file(resolved)?;
        Ok((text, None))
    }
}

/// 프리뷰 패널 수동 새로고침 및 탐색기 클릭용 직접 읽기 (`read_preview_file`, Path Guard 검증, 강조 없음)
#[tracing::instrument(skip(root), fields(root = %root.display(), path = %path))]
pub fn read_preview_file(root: &Path, path: &str) -> Result<ReadPreviewFileResponse, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        path = %path,
        "read_preview_file 시작"
    );

    let result = (|| -> Result<ReadPreviewFileResponse, AppError> {
        let resolved = resolve_path_within_root(root, path)?;
        if is_inside_skills_dir(&resolved, None) {
            return Err(AppError::ToolPathOutOfScope(
                "전역 스킬 격리 폴더(references/skills/)는 프리뷰로 열 수 없습니다.".to_string(),
            ));
        }
        let (content, workbook_data, truncated) = if is_xlsx_ext(&resolved) {
            let (wb, was_truncated) = xlsx_helper::build_univer_workbook_from_xlsx(&resolved)?;
            (
                String::new(),
                Some(wb),
                if was_truncated { Some(true) } else { None },
            )
        } else {
            let (text, trunc) = read_preview_content_and_truncated(&resolved)?;
            (text, None, trunc)
        };
        let file_name = resolved
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("preview")
            .to_string();

        Ok(ReadPreviewFileResponse {
            path: resolved.to_string_lossy().to_string(),
            file_name,
            content,
            workbook_data,
            truncated,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            path = %res.path,
            content_len = res.content.len(),
            elapsed_ms = elapsed_ms,
            "read_preview_file 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            path = %path,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "read_preview_file 실패: {err}"
        ),
    }
    result
}

/// `AppHandle`/`AppState` 기반 프리뷰 파일 읽기 서비스 (컨트롤러에서 호출, 결정적 워크스페이스 해석)
#[tracing::instrument(skip(app, state), fields(path = %path, session_id = ?session_id))]
pub async fn read_preview_file_with_app(
    app: &AppHandle,
    state: &AppState,
    session_id: Option<String>,
    path: String,
) -> Result<ReadPreviewFileResponse, AppError> {
    let started = Instant::now();
    let root = session_service::resolve_preview_workspace_root(app, state, session_id.as_deref())
        .await?;

    let blocking_span = tracing::Span::current();
    let result = tokio::task::spawn_blocking(move || {
        let _guard = blocking_span.enter();
        read_preview_file(&root, &path)
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::tool::service",
            file_name = %res.file_name,
            elapsed_ms = elapsed_ms,
            "read_preview_file_with_app 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::tool::service",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "read_preview_file_with_app 실패: {err}"
        ),
    }
    result
}

/// 앱 내장 기본 도구 14종 스키마를 반환합니다 (`web_search`는 Tavily 키 유무와 무관하게 고정 포함).
pub fn builtin_tool_definitions() -> Vec<ToolDefinition> {
    vec![
        ToolDefinition {
            name: "ask_user_interview".to_string(),
            description: "모호한 요구사항이나 작업 방향(형식, 대상, 범위 등)을 확정하기 위해 사용자에게 구조화된 질문 카드를 제시하고 응답을 기다립니다.".to_string(),
            parameters: json!({
                "type": "OBJECT",
                "properties": {
                    "title": {
                        "type": "STRING",
                        "description": "인터뷰 카드 상단에 표시할 짧은 제목 (예: 보고서 작성 방향 확인)"
                    },
                    "questions": {
                        "type": "ARRAY",
                        "description": "사용자에게 제시할 질문 목록 (필요한 핵심 질문을 빠짐없이 포함)",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "id": { "type": "STRING" },
                                "question": { "type": "STRING" },
                                "type": {
                                    "type": "STRING",
                                    "enum": ["single_choice", "multi_choice", "text"]
                                },
                                "options": {
                                    "type": "ARRAY",
                                    "items": { "type": "STRING" }
                                },
                                "required": { "type": "BOOLEAN" }
                            },
                            "required": ["id", "question", "type"]
                        }
                    }
                },
                "required": ["title", "questions"]
            }),
        },
        ToolDefinition {
            name: "edit_file".to_string(),
            description: "기존 파일의 특정 문자열 구간을 부분 수정합니다. .md/.html 수정 시 프리뷰를 갱신합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "작업 폴더 내 파일 경로" },
                    "target": { "type": "string", "description": "교체할 기존 문자열" },
                    "replacement": { "type": "string", "description": "새로 대체할 문자열" }
                },
                "required": ["path", "target", "replacement"]
            }),
        },
        ToolDefinition {
            name: "fetch".to_string(),
            description: "웹 URL 본문을 정제된 텍스트로 추출하는 읽기 전용 도구입니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "url": { "type": "string", "description": "조회할 http/https URL" }
                },
                "required": ["url"]
            }),
        },
        ToolDefinition {
            name: "list_files".to_string(),
            description: "활성 작업 폴더 내 파일·디렉토리 목록을 조회합니다 (.git, node_modules 제외).".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "subPath": { "type": "string", "description": "하위 폴더 경로 (선택)" },
                    "maxDepth": { "type": "integer", "description": "최대 탐색 깊이 (기본 3)" }
                }
            }),
        },
        ToolDefinition {
            name: "list_skills".to_string(),
            description: "활성화된 전역 @스킬 목록과 한 줄 설명을 조회합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {}
            }),
        },
        ToolDefinition {
            name: "open_preview".to_string(),
            description: "작업 폴더 내 .md/.html/.csv/.xlsx 파일을 우측 라이브 프리뷰 패널로 열고 선택적 하이라이트를 표시합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "열어볼 .md, .html, .csv 또는 .xlsx 파일 경로" },
                    "query": { "type": "string", "description": "강조할 검색 키워드 (선택)" },
                    "startLine": { "type": "integer", "description": "강조 시작 줄 번호 (선택)" },
                    "endLine": { "type": "integer", "description": "강조 종료 줄 번호 (선택)" },
                    "sheet": { "type": "string", "description": ".xlsx 파일에서 활성화할 시트명 (선택)" }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "read_file".to_string(),
            description: "활성 작업 폴더 내 특정 파일 내용을 읽습니다 (start_line/end_line 범위 지정 지원).".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "읽을 파일 경로" },
                    "startLine": { "type": "integer", "description": "시작 줄 번호 (1-based, 선택)" },
                    "endLine": { "type": "integer", "description": "종료 줄 번호 (1-based, 선택)" }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "read_html_reference".to_string(),
            description: "HTML 보고서 작성 전 references/html/ 읽기 전용 템플릿을 조회합니다. 기본 카탈로그: executive_dashboard.html(의사결정/KPI/비교 매트릭스), research_brief.html(2단 에디토리얼/리서치 브리핑), project_roadmap.html(단계별 플로우/마일스톤 로드맵), spec_reference.html(좌측 목차/아키텍처/기술 명세).".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "fileName": { "type": "string", "description": "조회할 레퍼런스 파일명 (생략 시 목록 반환)" }
                }
            }),
        },
        ToolDefinition {
            name: "read_skill".to_string(),
            description: "지정된 활성 전역 @스킬의 전체 마크다운 지침 본문을 조회합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "skillName": { "type": "string", "description": "조회할 스킬 ID (예: csv-report)" }
                },
                "required": ["skillName"]
            }),
        },
        ToolDefinition {
            name: "register_mcp_server".to_string(),
            description: "사용자의 연결 승인을 거쳐 외부 stdio MCP 서버를 등록·스폰합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "serverName": { "type": "string", "description": "MCP 서버 식별 이름" },
                    "command": { "type": "string", "description": "실행 명령어 (npx, uvx 등)" },
                    "args": { "type": "array", "items": { "type": "string" }, "description": "명령행 인자 목록" },
                    "env": { "type": "object", "description": "환경변수 키-값 맵 (선택)" }
                },
                "required": ["serverName", "command", "args"]
            }),
        },
        ToolDefinition {
            name: "save_skill".to_string(),
            description: "사용자의 저장 승인을 거쳐 전역 @스킬(.md)을 생성하거나 덮어씁니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "스킬 ID (영문 소문자·숫자·하이픈)" },
                    "description": { "type": "string", "description": "한 줄 설명" },
                    "content": { "type": "string", "description": "마크다운 지침 본문" }
                },
                "required": ["name", "description", "content"]
            }),
        },
        ToolDefinition {
            name: "search_docs".to_string(),
            description: "작업 폴더 내 문서 파일명 및 본문 키워드를 검색해 줄 번호와 스니펫을 반환합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "검색할 키워드" }
                },
                "required": ["query"]
            }),
        },
        ToolDefinition {
            name: "web_search".to_string(),
            description: "Tavily API를 통해 웹 검색을 수행합니다 (무료 티어 한도를 고려해 필요한 경우에만 호출).".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "웹 검색 쿼리" },
                    "maxResults": { "type": "integer", "description": "최대 결과 건수 (기본 5, 최대 10)" }
                },
                "required": ["query"]
            }),
        },
        ToolDefinition {
            name: "write_file".to_string(),
            description: "작업 폴더 내 새 파일을 생성하거나 전체 덮어쓰기합니다. .md/.html/.csv 저장 시 프리뷰를 갱신합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "생성·저장할 파일 경로" },
                    "content": { "type": "string", "description": "저장할 전체 내용" }
                },
                "required": ["path", "content"]
            }),
        },
        ToolDefinition {
            name: "update_plan".to_string(),
            description: "복잡하거나 다단계인 파이프라인 작업의 단계 목록을 등록하고 각 단계의 진행 상태(pending, in_progress, done)를 갱신합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "작업 계획 제목 (선택)" },
                    "steps": {
                        "type": "array",
                        "description": "작업 단계 목록 (1~20개)",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": { "type": "string", "description": "단계 식별자 (예: step_1)" },
                                "label": { "type": "string", "description": "단계 설명" },
                                "status": {
                                    "type": "string",
                                    "enum": ["pending", "in_progress", "done"]
                                }
                            },
                            "required": ["id", "label", "status"]
                        }
                    }
                },
                "required": ["steps"]
            }),
        },
        ToolDefinition {
            name: "xlsx_export_sql".to_string(),
            description: ".xlsx 시트 데이터를 이스케이프된 INSERT 또는 UPSERT SQL 문으로 변환합니다. out_path(.md 등)를 지정하면 파일 저장 후 프리뷰를 갱신합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "원본 .xlsx 파일 경로" },
                    "sheet": { "type": "string", "description": "대상 시트명 (생략 시 첫 번째 시트)" },
                    "table": { "type": "string", "description": "대상 SQL 테이블명" },
                    "mapping": {
                        "type": "object",
                        "description": "엑셀 헤더명 → SQL 컬럼명 매핑 객체 (생략 시 1:1 매핑)"
                    },
                    "mode": { "type": "string", "enum": ["insert", "upsert"], "description": "SQL 생성 모드 (기본 insert)" },
                    "dialect": { "type": "string", "enum": ["sqlite", "postgres", "mysql"], "description": "UPSERT 방언 (기본 sqlite/postgres ON CONFLICT)" },
                    "conflict_cols": {
                        "type": "array",
                        "items": { "type": "string" },
                        "description": "ON CONFLICT 대상 컬럼 목록"
                    },
                    "out_path": { "type": "string", "description": "저장할 파일 경로 (.md 지정 시 코드블록 저장 및 프리뷰 갱신, 생략 시 텍스트 반환)" }
                },
                "required": ["path", "table"]
            }),
        },
        ToolDefinition {
            name: "xlsx_format".to_string(),
            description: ".xlsx 시트 범위에 배경색, 글자색, 굵게, 표시 형식, 열 너비 자동 맞춤, 첫 행 틀 고정을 적용하고 프리뷰를 갱신합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "대상 .xlsx 파일 경로" },
                    "sheet": { "type": "string", "description": "대상 시트명 (생략 시 첫 번째 시트)" },
                    "range": { "type": "string", "description": "적용할 셀/범위 (예: A1:D1, 생략 시 사용된 전체 범위)" },
                    "style": {
                        "type": "object",
                        "properties": {
                            "bg_color": { "type": "string", "description": "배경색 #RRGGBB" },
                            "font_color": { "type": "string", "description": "글자색 #RRGGBB" },
                            "bold": { "type": "boolean" },
                            "number_format": { "type": "string", "description": "표시 형식 (예: #,##0, yyyy-mm-dd, @)" },
                            "auto_fit_cols": { "type": "boolean" },
                            "freeze_header": { "type": "boolean" }
                        }
                    }
                },
                "required": ["path", "style"]
            }),
        },
        ToolDefinition {
            name: "xlsx_inspect".to_string(),
            description: ".xlsx 파일의 시트 목록, 행·열 크기, 컬럼 헤더, 샘플 N행을 빠르게 파악합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "조회할 .xlsx 파일 경로" },
                    "sample_rows": { "type": "integer", "description": "샘플 행 수 (기본 5, 최대 50)" }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "xlsx_query".to_string(),
            description: ".xlsx 시트 데이터를 조건 필터링, 특정 열 추출, 정렬하여 조회합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "조회할 .xlsx 파일 경로" },
                    "sheet": { "type": "string", "description": "대상 시트명 (생략 시 첫 번째 시트)" },
                    "filter": {
                        "type": "array",
                        "description": "필터 조건 배열 [{ col, op: eq|neq|gt|gte|lt|lte|contains, value }]",
                        "items": {
                            "type": "object",
                            "properties": {
                                "col": { "type": "string" },
                                "op": { "type": "string", "enum": ["eq", "neq", "gt", "gte", "lt", "lte", "contains"] },
                                "value": { "type": "string" }
                            },
                            "required": ["col", "op", "value"]
                        }
                    },
                    "select_cols": { "type": "array", "items": { "type": "string" } },
                    "sort_by": { "type": "string" },
                    "sort_order": { "type": "string", "enum": ["asc", "desc"] },
                    "limit": { "type": "integer", "description": "최대 반환 행 수 (기본 100)" }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "xlsx_read_range".to_string(),
            description: ".xlsx 특정 시트의 데이터를 offset·limit 페이지네이션 단위로 읽습니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "조회할 .xlsx 파일 경로" },
                    "sheet": { "type": "string", "description": "대상 시트명 (생략 시 첫 번째 시트)" },
                    "offset": { "type": "integer", "description": "건너뛸 행 수 (0부터 시작, 기본 0)" },
                    "limit": { "type": "integer", "description": "조회할 행 수 (기본 100, 최대 500)" }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "xlsx_update_cells".to_string(),
            description: ".xlsx 파일의 셀 값 또는 수식(=...)을 수정하거나 새 시트·신규 .xlsx 파일을 생성하고 프리뷰를 갱신합니다.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "대상 .xlsx 파일 경로 (없으면 신규 생성)" },
                    "sheet": { "type": "string", "description": "대상 시트명 (없으면 새 시트 추가)" },
                    "updates": {
                        "type": "array",
                        "description": "수정할 셀 목록 [{ cell: 'A1', value: '...' }]",
                        "items": {
                            "type": "object",
                            "properties": {
                                "cell": { "type": "string" },
                                "value": { "type": "string" }
                            },
                            "required": ["cell", "value"]
                        }
                    }
                },
                "required": ["path", "sheet", "updates"]
            }),
        },
    ]
}

/// 내장 도구 10종과 활성 외부 MCP 도구를 `(서버명, 도구명)` 기준 알파벳순으로 결정론적 통합 정렬합니다.
pub fn merge_and_sort_tool_schemas(
    builtin: &[ToolDefinition],
    external: &[(String, McpRawTool)],
) -> Vec<Value> {
    struct SortItem {
        server_key: String,
        tool_key: String,
        raw_server: String,
        raw_tool: String,
        schema: Value,
    }

    let mut items: Vec<SortItem> = Vec::with_capacity(builtin.len() + external.len());

    for tool in builtin {
        items.push(SortItem {
            server_key: String::new(),
            tool_key: tool.name.to_ascii_lowercase(),
            raw_server: String::new(),
            raw_tool: tool.name.clone(),
            schema: json!({
                "name": tool.name,
                "description": tool.description,
                "parameters": tool.parameters
            }),
        });
    }

    for (server_name, ext_tool) in external {
        let namespaced = format_namespaced_tool_name(server_name, &ext_tool.name);
        let sanitized_params = crate::domains::tool::helper::sanitize_gemini_schema(
            ext_tool.input_schema.clone(),
        );
        items.push(SortItem {
            server_key: server_name.to_ascii_lowercase(),
            tool_key: ext_tool.name.to_ascii_lowercase(),
            raw_server: server_name.clone(),
            raw_tool: ext_tool.name.clone(),
            schema: json!({
                "name": namespaced,
                "description": ext_tool.description.clone().unwrap_or_default(),
                "parameters": sanitized_params
            }),
        });
    }

    items.sort_by(|a, b| {
        a.server_key
            .cmp(&b.server_key)
            .then_with(|| a.tool_key.cmp(&b.tool_key))
            .then_with(|| a.raw_server.cmp(&b.raw_server))
            .then_with(|| a.raw_tool.cmp(&b.raw_tool))
    });

    items.into_iter().map(|i| i.schema).collect()
}

/// `AppState`의 활성 외부 MCP 도구를 수집해 내장 10종과 함께 정렬한 뒤 `tool_cache`를 갱신합니다.
#[tracing::instrument(skip(state))]
pub async fn rebuild_sorted_tool_cache(state: &AppState) -> Vec<Value> {
    let started = Instant::now();
    let external_pairs: Vec<(String, McpRawTool)> = {
        let servers = state.mcp_servers.lock().await;
        servers
            .values()
            .flat_map(|srv| {
                srv.tools
                    .iter()
                    .map(|t| (srv.server_name.clone(), t.clone()))
                    .collect::<Vec<_>>()
            })
            .collect()
    };

    let builtin = builtin_tool_definitions();
    let sorted = merge_and_sort_tool_schemas(&builtin, &external_pairs);
    let total_count = sorted.len();

    {
        let mut cache = state.tool_cache.lock().await;
        *cache = sorted.clone();
    }

    tracing::info!(
        target: "vellum::tool::service",
        total_tools = total_count,
        external_tools = external_pairs.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "결정론적 도구 스키마 캐시 재정렬 완료"
    );
    sorted
}

fn arg_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(|v| v.as_str())
}

fn arg_usize(args: &Value, key: &str) -> Option<usize> {
    args.get(key)
        .and_then(|v| v.as_u64())
        .and_then(|n| usize::try_from(n).ok())
}

/// 내장 도구 9종 및 활성 외부 MCP 도구를 통합 실행합니다(`register_mcp_server`는 `chat::service` 승인 분기에서 처리).
#[tracing::instrument(skip(app, state, args), fields(session_id = %session_id, tool_name = %tool_name))]
pub async fn execute_tool_call(
    app: &AppHandle,
    state: &AppState,
    session_id: &str,
    tool_name: &str,
    args: &Value,
) -> Result<ToolExecutionResult, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::tool::service",
        session_id = %session_id,
        tool_name = %tool_name,
        "도구 통합 디스패치 시작"
    );

    let result = match tool_name {
        "list_files" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let sub_path = arg_str(args, "subPath")
                .or_else(|| arg_str(args, "sub_path"))
                .map(str::to_string);
            let max_depth = arg_usize(args, "maxDepth").or_else(|| arg_usize(args, "max_depth"));
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                list_files(&root, sub_path.as_deref(), max_depth)
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "read_file" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolExecutionFailed("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let start_line = arg_usize(args, "startLine").or_else(|| arg_usize(args, "start_line"));
            let end_line = arg_usize(args, "endLine").or_else(|| arg_usize(args, "end_line"));
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                read_file(&root, &path, start_line, end_line)
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "write_file" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolExecutionFailed("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let content = arg_str(args, "content")
                .ok_or_else(|| {
                    AppError::ToolExecutionFailed("content 인자가 필요합니다.".to_string())
                })?
                .to_string();
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                write_file(&root, &path, &content)
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "edit_file" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolExecutionFailed("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let target = arg_str(args, "target")
                .ok_or_else(|| {
                    AppError::ToolExecutionFailed("target 인자가 필요합니다.".to_string())
                })?
                .to_string();
            let replacement = arg_str(args, "replacement")
                .ok_or_else(|| {
                    AppError::ToolExecutionFailed("replacement 인자가 필요합니다.".to_string())
                })?
                .to_string();
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                edit_file(&root, &path, &target, &replacement)
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "search_docs" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let query = arg_str(args, "query")
                .ok_or_else(|| {
                    AppError::ToolExecutionFailed("query 인자가 필요합니다.".to_string())
                })?
                .to_string();
            Ok(search_docs(&root, &query).await?)
        }
        "web_search" => {
            let query = arg_str(args, "query").unwrap_or_default().trim();
            if query.is_empty() {
                return Err(AppError::ToolExecutionFailed(
                    "query 인자가 필요합니다.".to_string(),
                ));
            }
            let max_results = arg_usize(args, "maxResults").or_else(|| arg_usize(args, "max_results"));
            match crate::shared::store::get_tavily_api_key(app)? {
                Some(api_key) => Ok(web_search(Some(&api_key), query, max_results).await?),
                None => Ok(ToolExecutionResult {
                    success: false,
                    output: json!({
                        "error": "Tavily API 키가 설정되지 않았습니다."
                    }),
                    preview: None,
                }),
            }
        }
        "fetch" => {
            let url = arg_str(args, "url").ok_or_else(|| {
                AppError::ToolExecutionFailed("url 인자가 필요합니다.".to_string())
            })?;
            Ok(fetch(url).await?)
        }
        "read_html_reference" => {
            let file_name = arg_str(args, "fileName")
                .or_else(|| arg_str(args, "file_name"));
            let res_dir = app.path().resource_dir().ok();
            let ref_dir = resolve_html_reference_dir(res_dir.as_deref())?;
            Ok(read_html_reference(&ref_dir, file_name)?)
        }
        "open_preview" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolExecutionFailed("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let query = arg_str(args, "query").map(str::to_string);
            let start_line = arg_usize(args, "startLine").or_else(|| arg_usize(args, "start_line"));
            let end_line = arg_usize(args, "endLine").or_else(|| arg_usize(args, "end_line"));
            let sheet = arg_str(args, "sheet").map(str::to_string);
            let highlight =
                if query.is_some() || start_line.is_some() || end_line.is_some() || sheet.is_some() {
                    Some(PreviewHighlight {
                        query,
                        start_line,
                        end_line,
                        sheet,
                    })
                } else {
                    None
                };
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                open_preview(&root, &path, highlight)
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "list_skills" => {
            let skills = skill_service::list_active_skills(app)?;
            let summary: Vec<Value> = skills
                .into_iter()
                .map(|s| json!({ "name": s.name, "description": s.description }))
                .collect();
            Ok(ToolExecutionResult {
                success: true,
                output: json!({ "skills": summary }),
                preview: None,
            })
        }
        "read_skill" => {
            let skill_name = arg_str(args, "skillName")
                .or_else(|| arg_str(args, "skill_name"))
                .or_else(|| arg_str(args, "name"))
                .ok_or_else(|| {
                    AppError::ToolExecutionFailed("skillName 인자가 필요합니다.".to_string())
                })?;
            let skill = skill_service::read_active_skill(app, skill_name)?;
            Ok(ToolExecutionResult {
                success: true,
                output: json!({
                    "name": skill.name,
                    "description": skill.description,
                    "content": skill.content
                }),
                preview: None,
            })
        }
        "xlsx_inspect" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let sample_rows = arg_usize(args, "sample_rows")
                .or_else(|| arg_usize(args, "sampleRows"))
                .unwrap_or(5);
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                let resolved = resolve_path_within_root(&root, &path)?;
                let output = xlsx_helper::inspect_xlsx(&resolved, sample_rows)?;
                Ok(ToolExecutionResult {
                    success: true,
                    output,
                    preview: None,
                })
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "xlsx_read_range" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let sheet = arg_str(args, "sheet").map(str::to_string);
            let offset = arg_usize(args, "offset").unwrap_or(0);
            let limit = arg_usize(args, "limit").unwrap_or(100);
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                let resolved = resolve_path_within_root(&root, &path)?;
                let output = xlsx_helper::read_xlsx_range(&resolved, sheet.as_deref(), offset, limit)?;
                Ok(ToolExecutionResult {
                    success: true,
                    output,
                    preview: None,
                })
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "xlsx_query" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let sheet = arg_str(args, "sheet").map(str::to_string);
            let filter = args.get("filter").cloned();
            let select_cols: Option<Vec<String>> = args
                .get("select_cols")
                .or_else(|| args.get("selectCols"))
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| item.as_str().map(str::to_string))
                        .collect()
                });
            let sort_by = arg_str(args, "sort_by")
                .or_else(|| arg_str(args, "sortBy"))
                .map(str::to_string);
            let sort_order = arg_str(args, "sort_order")
                .or_else(|| arg_str(args, "sortOrder"))
                .map(str::to_string);
            let limit = arg_usize(args, "limit").unwrap_or(100);
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                let resolved = resolve_path_within_root(&root, &path)?;
                let output = xlsx_helper::query_xlsx(
                    &resolved,
                    sheet.as_deref(),
                    filter.as_ref(),
                    select_cols.as_deref(),
                    sort_by.as_deref(),
                    sort_order.as_deref(),
                    limit,
                )?;
                Ok(ToolExecutionResult {
                    success: true,
                    output,
                    preview: None,
                })
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "xlsx_update_cells" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let sheet = arg_str(args, "sheet")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("sheet 인자가 필요합니다.".to_string()))?
                .to_string();
            let raw_updates = args
                .get("updates")
                .and_then(|v| v.as_array())
                .ok_or_else(|| {
                    AppError::ToolXlsxInvalidArg("updates 배열이 필요합니다.".to_string())
                })?;
            let mut updates = Vec::with_capacity(raw_updates.len());
            for item in raw_updates {
                let cell = item
                    .get("cell")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| {
                        AppError::ToolXlsxInvalidArg("updates 항목에 cell이 필요합니다.".to_string())
                    })?
                    .to_string();
                let value = item.get("value").cloned().unwrap_or(Value::Null);
                updates.push(xlsx_helper::CellUpdateItem { cell, value });
            }
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                let resolved = resolve_path_within_root(&root, &path)?;
                ensure_writable_workspace_path(&resolved)?;
                let output = xlsx_helper::update_xlsx_cells(&resolved, &sheet, &updates)?;
                let preview = build_xlsx_preview_trigger(&resolved)?;
                Ok(ToolExecutionResult {
                    success: true,
                    output,
                    preview: Some(preview),
                })
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "xlsx_format" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let sheet = arg_str(args, "sheet").map(str::to_string);
            let range = arg_str(args, "range").map(str::to_string);
            let style_val = args.get("style").cloned().unwrap_or_else(|| json!({}));
            let style = xlsx_helper::XlsxFormatStyle {
                bg_color: style_val
                    .get("bg_color")
                    .or_else(|| style_val.get("bgColor"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                font_color: style_val
                    .get("font_color")
                    .or_else(|| style_val.get("fontColor"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                bold: style_val.get("bold").and_then(|v| v.as_bool()),
                number_format: style_val
                    .get("number_format")
                    .or_else(|| style_val.get("numberFormat"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                auto_fit_cols: style_val
                    .get("auto_fit_cols")
                    .or_else(|| style_val.get("autoFitCols"))
                    .and_then(|v| v.as_bool()),
                freeze_header: style_val
                    .get("freeze_header")
                    .or_else(|| style_val.get("freezeHeader"))
                    .and_then(|v| v.as_bool()),
            };
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                let resolved = resolve_path_within_root(&root, &path)?;
                ensure_writable_workspace_path(&resolved)?;
                let output = xlsx_helper::format_xlsx(
                    &resolved,
                    sheet.as_deref(),
                    range.as_deref(),
                    &style,
                )?;
                let preview = build_xlsx_preview_trigger(&resolved)?;
                Ok(ToolExecutionResult {
                    success: true,
                    output,
                    preview: Some(preview),
                })
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        "xlsx_export_sql" => {
            let root =
                session_service::resolve_preview_workspace_root(app, state, Some(session_id))
                    .await?;
            let path = arg_str(args, "path")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("path 인자가 필요합니다.".to_string()))?
                .to_string();
            let sheet = arg_str(args, "sheet").map(str::to_string);
            let table = arg_str(args, "table")
                .ok_or_else(|| AppError::ToolXlsxInvalidArg("table 인자가 필요합니다.".to_string()))?
                .to_string();
            let mapping = args.get("mapping").cloned();
            let mode = arg_str(args, "mode").map(str::to_string);
            let dialect = arg_str(args, "dialect").map(str::to_string);
            let conflict_cols: Option<Vec<String>> = args
                .get("conflict_cols")
                .or_else(|| args.get("conflictCols"))
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| item.as_str().map(str::to_string))
                        .collect()
                });
            let out_path = arg_str(args, "out_path")
                .or_else(|| arg_str(args, "outPath"))
                .map(str::to_string);
            let blocking_span = tracing::Span::current();
            tokio::task::spawn_blocking(move || {
                let _guard = blocking_span.enter();
                let resolved = resolve_path_within_root(&root, &path)?;
                let (sql_text, row_count, used_sheet) = xlsx_helper::export_xlsx_sql(
                    &resolved,
                    sheet.as_deref(),
                    &table,
                    mapping.as_ref(),
                    mode.as_deref(),
                    dialect.as_deref(),
                    conflict_cols.as_deref(),
                )?;

                if let Some(target_out) = out_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                    let out_resolved = resolve_path_within_root(&root, target_out)?;
                    ensure_writable_workspace_path(&out_resolved)?;
                    let is_md = out_resolved
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|ext| ext.eq_ignore_ascii_case("md"))
                        .unwrap_or(false);
                    let file_content = if is_md {
                        format!("# `{table}` SQL 내보내기 ({used_sheet})\n\n```sql\n{sql_text}\n```\n")
                    } else {
                        sql_text
                    };
                    fs_client::write_text_file(&out_resolved, &file_content)?;
                    let preview = if is_md {
                        Some(build_preview_trigger_from_content(&out_resolved, &file_content))
                    } else {
                        None
                    };
                    Ok(ToolExecutionResult {
                        success: true,
                        output: json!({
                            "saved": true,
                            "outPath": out_resolved.to_string_lossy(),
                            "sheet": used_sheet,
                            "rowCount": row_count
                        }),
                        preview,
                    })
                } else {
                    Ok(ToolExecutionResult {
                        success: true,
                        output: json!({
                            "saved": false,
                            "sheet": used_sheet,
                            "rowCount": row_count,
                            "sql": sql_text
                        }),
                        preview: None,
                    })
                }
            })
            .await
            .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?
        }
        _ => {
            if let Some((server_key, raw_tool_key)) =
                crate::domains::mcp::helper::parse_namespaced_tool_name(tool_name)
            {
                let (client_arc, resolved_tool_name) = {
                    let servers = state.mcp_servers.lock().await;
                    let found = servers.values().find(|srv| {
                        crate::domains::mcp::helper::format_namespaced_tool_name(
                            &srv.server_name,
                            "",
                        )
                        .trim_end_matches("__")
                            == format!("mcp__{server_key}")
                    });
                    let Some(srv) = found else {
                        return Err(AppError::ToolNotFound(format!(
                            "활성 외부 MCP 서버를 찾을 수 없습니다: {server_key}"
                        )));
                    };
                    let tool_match = srv
                        .tools
                        .iter()
                        .find(|t| {
                            crate::domains::mcp::helper::format_namespaced_tool_name(
                                &srv.server_name,
                                &t.name,
                            ) == tool_name
                        })
                        .map(|t| t.name.clone())
                        .unwrap_or(raw_tool_key);
                    (srv.client.clone(), tool_match)
                };

                let mut client = client_arc.lock().await;
                let call_output = client.call_tool(&resolved_tool_name, args.clone()).await?;
                Ok(ToolExecutionResult {
                    success: true,
                    output: call_output,
                    preview: None,
                })
            } else {
                return Err(AppError::ToolNotFound(format!(
                    "지원하지 않는 도구입니다: {tool_name}"
                )));
            }
        }
    }?;

    tracing::info!(
        target: "vellum::tool::service",
        session_id = %session_id,
        tool_name = %tool_name,
        success = result.success,
        has_preview = result.preview.is_some(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "도구 통합 디스패치 완료"
    );
    Ok(result)
}
