#![allow(unused_crate_dependencies)]

use std::fs;
use std::path::{Path, PathBuf};

use vellum_lib::clients::http::{extract_clean_text_from_html, truncate_chars};
use vellum_lib::domains::session::service as session_service;
use vellum_lib::domains::tool::helper::{
    resolve_html_reference_dir, resolve_path_within_root,
};
use vellum_lib::domains::tool::model::{PreviewHighlight, PreviewTriggerData};
use vellum_lib::domains::tool::service as tool_service;
use vellum_lib::shared::db::DbPool;
use vellum_lib::shared::state::AppState;
use vellum_lib::shared::utils::new_id;

struct TempWorkspace {
    path: PathBuf,
}

impl TempWorkspace {
    fn new(prefix: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("vellum_test_{prefix}_{}", new_id()));
        fs::create_dir_all(&dir).expect("임시 작업 폴더 생성");
        Self { path: dir }
    }
}

impl Drop for TempWorkspace {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[test]
fn path_guard_allows_internal_absolute_paths_and_blocks_escapes() {
    let ws = TempWorkspace::new("pg");
    let nested = ws.path.join("docs");
    fs::create_dir_all(&nested).expect("하위 폴더 생성");
    let hello_file = nested.join("hello.md");
    fs::write(&hello_file, "# Hello").expect("테스트 파일 생성");

    // 상대 경로, 중첩 신규 파일 생성, 작업 폴더 내부 일반 절대 경로 허용 (Windows \\?\ 접두사 불일치 방지)
    assert!(resolve_path_within_root(&ws.path, "docs/hello.md").is_ok());
    assert!(resolve_path_within_root(&ws.path, "docs/sub/../hello.md").is_ok());
    assert!(resolve_path_within_root(&ws.path, "new_dir/report.md").is_ok());
    assert!(resolve_path_within_root(&ws.path, &hello_file.to_string_lossy()).is_ok());
    assert!(
        resolve_path_within_root(&ws.path, &nested.join("brand_new.md").to_string_lossy()).is_ok()
    );

    // ../ 이탈, 빈 경로, 루트 외부 절대 경로 차단
    for bad in ["../outside.txt", "docs/../../outside.txt", "", "   "] {
        let err = resolve_path_within_root(&ws.path, bad).expect_err("경로 이탈 차단");
        assert_eq!(err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");
    }

    let outside = std::env::temp_dir().join("outside_secret.txt");
    let abs_err = resolve_path_within_root(&ws.path, &outside.to_string_lossy())
        .expect_err("외부 절대 경로 차단");
    assert_eq!(abs_err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");
}

#[test]
fn write_and_edit_block_references_html_even_when_project_root_is_workspace() {
    let project_root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("프로젝트 루트");

    let write_err = tool_service::write_file(
        project_root,
        "references/html/malicious.html",
        "<h1>blocked</h1>",
    )
    .expect_err("references/html 쓰기 차단");
    assert_eq!(write_err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");

    let edit_err = tool_service::edit_file(
        project_root,
        "references/html/executive_dashboard.html",
        "<html",
        "<html data-hack",
    )
    .expect_err("references/html 수정 차단");
    assert_eq!(edit_err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");
}

#[tokio::test]
async fn builtin_file_and_preview_tools_work_and_validate_boundaries() {
    let ws = TempWorkspace::new("tools");
    fs::create_dir_all(ws.path.join(".git")).expect(".git 생성");
    fs::create_dir_all(ws.path.join("node_modules")).expect("node_modules 생성");
    fs::write(ws.path.join(".git/config"), "ignored").expect(".git 파일 생성");

    // write_file (.md -> preview 포함, highlight 없음)
    let write_md = tool_service::write_file(&ws.path, "notes/plan.md", "line1\nline2\nline3")
        .expect("md 쓰기");
    assert!(write_md.success);
    let md_preview = write_md.preview.expect(".md 프리뷰 데이터");
    assert_eq!(md_preview.file_name, "plan.md");
    assert_eq!(md_preview.highlight, None);

    // PreviewTriggerData / PreviewHighlight skip_serializing_if 검증 (null 미포함)
    let preview_json = serde_json::to_value(&md_preview).expect("PreviewTriggerData 직렬화");
    assert!(preview_json.get("highlight").is_none());

    // write_file (.txt -> preview 미포함)
    let write_txt =
        tool_service::write_file(&ws.path, "raw.txt", "plain text").expect("txt 쓰기");
    assert!(write_txt.preview.is_none());

    // read_file (start_line ~ end_line, 초과/역전 경계값)
    let read_res =
        tool_service::read_file(&ws.path, "notes/plan.md", Some(2), Some(3)).expect("범위 읽기");
    assert_eq!(read_res.output["content"], "line2\nline3");

    let read_over =
        tool_service::read_file(&ws.path, "notes/plan.md", Some(2), Some(999)).expect("상한 초과 읽기");
    assert_eq!(read_over.output["content"], "line2\nline3");

    let read_inverted =
        tool_service::read_file(&ws.path, "notes/plan.md", Some(5), Some(2)).expect("역전 범위 읽기");
    assert_eq!(read_inverted.output["content"], "");

    // edit_file 빈 target 거부 및 정상 수정
    let empty_edit = tool_service::edit_file(&ws.path, "notes/plan.md", "", "prefix")
        .expect_err("빈 target 거부");
    assert_eq!(empty_edit.code(), "TOOL_TOAST_EXECUTION_FAILED");

    let edit_res =
        tool_service::edit_file(&ws.path, "notes/plan.md", "line2", "line2-edited")
            .expect("파일 수정");
    assert!(edit_res.preview.is_some());

    // list_files (.git, node_modules 제외)
    let list_res = tool_service::list_files(&ws.path, None, Some(3)).expect("목록 조회");
    let entries = list_res.output["entries"].as_array().expect("entries 배열");
    assert!(!entries.iter().any(|e| e["name"] == ".git"));
    assert!(!entries.iter().any(|e| e["name"] == "node_modules"));
    assert!(entries.iter().any(|e| e["name"] == "notes"));

    // search_docs (spawn_blocking 비동기 실행)
    let search_res = tool_service::search_docs(&ws.path, "line2-edited")
        .await
        .expect("문서 검색");
    let matches = search_res.output["matches"].as_array().expect("matches 배열");
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0]["line"], 2);

    // open_preview (.txt 거부, .md 허용 및 highlight 포함)
    let bad_open = tool_service::open_preview(&ws.path, "raw.txt", None)
        .expect_err("비문서 확장자 프리뷰 거부");
    assert_eq!(bad_open.code(), "TOOL_TOAST_EXECUTION_FAILED");

    let open_res = tool_service::open_preview(
        &ws.path,
        "notes/plan.md",
        Some(PreviewHighlight {
            query: Some("line2-edited".to_string()),
            start_line: Some(2),
            end_line: None,
            sheet: None,
        }),
    )
    .expect("open_preview");
    let open_preview: PreviewTriggerData = open_res.preview.expect("프리뷰 데이터");
    let open_json = serde_json::to_value(&open_preview).expect("PreviewTriggerData 직렬화");
    assert!(open_json["highlight"].get("endLine").is_none());

    let direct_res =
        tool_service::read_preview_file(&ws.path, "notes/plan.md").expect("read_preview_file");
    assert_eq!(direct_res.file_name, "plan.md");
    assert!(direct_res.content.contains("line2-edited"));
}

#[tokio::test]
async fn web_search_missing_key_and_html_extractor_behave_safely() {
    // Tavily 키 미설정 시 Err가 아니라 Ok(success: false, error: "Tavily API 키가 설정되지 않았습니다") 반환
    let res = tool_service::web_search(None, "rust tauri", None)
        .await
        .expect("키 미설정 시 루프 중단 없이 functionResponse 반환");
    assert!(!res.success);
    assert_eq!(res.output["error"], "Tavily API 키가 설정되지 않았습니다");

    let cleaned = extract_clean_text_from_html(
        "<html><head><style>body{}</style><script>alert(1)</script></head><body><h1>Hello &amp; World</h1><p>Test</p></body></html>",
    );
    assert_eq!(cleaned, "Hello & World Test");
    assert_eq!(truncate_chars("abcdef", 3), "abc...");

    let bad_fetch = tool_service::fetch("ftp://example.com/file")
        .await
        .expect_err("허용되지 않은 스킴 차단");
    assert_eq!(bad_fetch.code(), "TOOL_TOAST_EXECUTION_FAILED");
}

#[test]
fn html_reference_is_read_only_isolated_and_handles_missing_dir() {
    let ref_dir = resolve_html_reference_dir(None).expect("references/html 디렉토리 탐색");

    let list_res = tool_service::read_html_reference(&ref_dir, None).expect("레퍼런스 목록");
    let files = list_res.output["files"].as_array().expect("files 배열");
    assert!(files.iter().any(|f| f == "executive_dashboard.html"));
    assert!(files.iter().any(|f| f == "research_brief.html"));
    assert!(files.iter().any(|f| f == "project_roadmap.html"));
    assert!(files.iter().any(|f| f == "spec_reference.html"));

    let doc_res = tool_service::read_html_reference(&ref_dir, Some("executive_dashboard.html"))
        .expect("레퍼런스 파일 읽기");
    assert!(!doc_res.output["content"].as_str().unwrap_or("").is_empty());

    // 상위 경로 이탈 및 경로 구분자 차단
    for bad in ["../Cargo.toml", "sub/file.html", "..\\secret"] {
        let err = tool_service::read_html_reference(&ref_dir, Some(bad))
            .expect_err("레퍼런스 경로 이탈 차단");
        assert_eq!(err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");
    }

    // 빈 레퍼런스 폴더 및 미존재 파일 처리
    let empty_ws = TempWorkspace::new("empty_ref");
    let empty_list = tool_service::read_html_reference(&empty_ws.path, None)
        .expect("빈 레퍼런스 폴더 목록 조회");
    assert_eq!(empty_list.output["files"].as_array().expect("배열").len(), 0);

    let missing_file = tool_service::read_html_reference(&empty_ws.path, Some("none.html"))
        .expect_err("미존재 레퍼런스 파일 오류");
    assert_eq!(missing_file.code(), "TOOL_TOAST_FILE_NOT_FOUND");
}

#[tokio::test]
async fn workspace_switch_cache_cleanup_and_lazy_tree_work_correctly() {
    let ws = TempWorkspace::new("tree");
    let empty_ws = TempWorkspace::new("empty_ws");
    fs::create_dir_all(ws.path.join(".git")).expect(".git 생성");
    fs::create_dir_all(ws.path.join("node_modules")).expect("node_modules 생성");
    fs::create_dir_all(ws.path.join("reports")).expect("reports 생성");
    fs::write(ws.path.join("readme.md"), "# Root").expect("readme.md 생성");
    fs::write(ws.path.join("index.html"), "<html></html>").expect("index.html 생성");
    fs::write(ws.path.join("ignore.txt"), "ignored").expect("ignore.txt 생성");
    fs::write(ws.path.join("reports/q1.html"), "<h1>Q1</h1>").expect("q1.html 생성");

    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let state = AppState::new(db.clone());
    let session = session_service::create_session(&db, None, Some("워크스페이스".to_string()), None)
        .expect("세션 생성");

    // 미존재 세션 ID로 작업 폴더 전환 시 SESSION_TOAST_NOT_FOUND 반환
    let missing_err = session_service::set_session_workspace(
        &state,
        "missing-session",
        &ws.path.to_string_lossy(),
    )
    .await
    .expect_err("미존재 세션 작업 폴더 전환 거부");
    assert_eq!(missing_err.code(), "SESSION_TOAST_NOT_FOUND");

    session_service::set_session_workspace(&state, &session.id, &ws.path.to_string_lossy())
        .await
        .expect("세션 작업 폴더 전환");
    assert!(state.active_workspaces.lock().await.contains_key(&session.id));

    // 세션 삭제 시 active_workspaces 메모리 캐시도 정리되는지 검증
    session_service::delete_session_with_state(&state, &session.id)
        .await
        .expect("세션 삭제 및 캐시 정리");
    assert!(!state.active_workspaces.lock().await.contains_key(&session.id));

    // 빈 작업 폴더 트리 조회 시 빈 배열 반환
    let empty_nodes =
        session_service::get_workspace_tree(&empty_ws.path, None).expect("빈 작업 폴더 조회");
    assert!(empty_nodes.is_empty());

    // 1뎁스 조회: reports(dir), index.html, readme.md만 포함 (.git, node_modules, ignore.txt 제외)
    let root_nodes = session_service::get_workspace_tree(&ws.path, None).expect("루트 1뎁스 조회");
    let names: Vec<&str> = root_nodes.iter().map(|n| n.name.as_str()).collect();
    assert_eq!(names, vec!["reports", "index.html", "readme.md"]);

    // 하위 폴더 클릭 시 1뎁스 지연 로딩
    let sub_nodes =
        session_service::get_workspace_tree(&ws.path, Some("reports")).expect("하위 1뎁스 조회");
    assert_eq!(sub_nodes.len(), 1);
    assert_eq!(sub_nodes[0].name, "q1.html");
    assert_eq!(sub_nodes[0].extension.as_deref(), Some("html"));

    // 상위 경로 이탈 차단
    let escape_err = session_service::get_workspace_tree(&ws.path, Some("../"))
        .expect_err("탐색기 상위 경로 이탈 차단");
    assert_eq!(escape_err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");
}
