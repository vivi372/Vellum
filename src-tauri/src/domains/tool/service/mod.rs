use std::path::Path;
use std::time::Instant;

use serde_json::json;
use tauri::AppHandle;

use crate::clients::{fs as fs_client, http as http_client};
use crate::domains::session::service as session_service;
use crate::domains::tool::helper::{
    is_ignored_dir_name, is_inside_html_reference_dir, is_previewable_doc_ext,
    resolve_path_within_root, resolve_read_only_reference_file, slice_lines,
    strip_windows_verbatim,
};
use crate::domains::tool::model::{
    PreviewHighlight, PreviewTriggerData, ReadPreviewFileResponse, ToolExecutionResult,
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

        fs_client::write_text_file(&resolved, content)?;

        let preview = if is_previewable_doc_ext(&resolved) {
            let file_name = resolved
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("preview")
                .to_string();
            Some(PreviewTriggerData {
                path: resolved.to_string_lossy().to_string(),
                file_name,
                content: content.to_string(),
                highlight: None,
            })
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

        let existing = fs_client::read_text_file(&resolved)?;
        if !existing.contains(target) {
            return Err(AppError::ToolExecutionFailed(
                "수정할 대상 문자열(target)을 파일에서 찾을 수 없습니다.".to_string(),
            ));
        }

        let updated = existing.replacen(target, replacement, 1);
        fs_client::write_text_file(&resolved, &updated)?;

        let preview = if is_previewable_doc_ext(&resolved) {
            let file_name = resolved
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("preview")
                .to_string();
            Some(PreviewTriggerData {
                path: resolved.to_string_lossy().to_string(),
                file_name,
                content: updated,
                highlight: None,
            })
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
        if !is_previewable_doc_ext(&resolved) {
            return Err(AppError::ToolExecutionFailed(
                "프리뷰는 .md 또는 .html 파일만 지원합니다.".to_string(),
            ));
        }

        let content = fs_client::read_text_file(&resolved)?;
        let file_name = resolved
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("preview")
            .to_string();

        let preview = PreviewTriggerData {
            path: resolved.to_string_lossy().to_string(),
            file_name: file_name.clone(),
            content,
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
        let content = fs_client::read_text_file(&resolved)?;
        let file_name = resolved
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("preview")
            .to_string();

        Ok(ReadPreviewFileResponse {
            path: resolved.to_string_lossy().to_string(),
            file_name,
            content,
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
