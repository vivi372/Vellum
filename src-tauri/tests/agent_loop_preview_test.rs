// Unit 5 에이전트 루프 SSE 파싱, oneshot 승인 분기, N/M 블록 트리밍, env 마스킹 및 프리뷰 트리거 통합 테스트

use std::fs;

use serde_json::json;
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;
use vellum_lib::clients::gemini::{GeminiFunctionCall, drain_sse_byte_lines_full, parse_sse_line_parts};
use vellum_lib::domains::chat::helper::{
    build_gemini_payload_with_contents, compute_next_context_anchor, mask_secrets_with_values,
};
use vellum_lib::domains::chat::model::ToolMetaEntry;
use vellum_lib::domains::chat::repository as chat_repo;
use vellum_lib::domains::chat::service::{
    save_turn_completion, save_user_message_and_load_context_with_limits,
};
use vellum_lib::domains::mcp::service::resolve_mcp_approval;
use vellum_lib::domains::session::model::Session;
use vellum_lib::domains::session::repository as session_repo;
use vellum_lib::domains::tool::model::PreviewHighlight;
use vellum_lib::domains::tool::service::{edit_file, open_preview, write_file};
use vellum_lib::shared::db::DbPool;
use vellum_lib::shared::state::AppState;

fn setup_session(db: &DbPool, session_id: &str) {
    let conn = db.lock_conn().expect("DB 락 실패");
    session_repo::insert_session(
        &conn,
        &Session {
            id: session_id.to_string(),
            title: "Unit 5 테스트 세션".to_string(),
            workspace_path: None,
            context_anchor_at: None,
            created_at: 1000,
            updated_at: 1000,
        },
    )
    .expect("세션 생성 실패");
}

#[test]
fn test_sse_function_call_parsing_and_prefix_order() {
    let line = r#"data: {"candidates":[{"content":{"parts":[{"text":"도구를 호출합니다."},{"functionCall":{"name":"read_file","args":{"path":"notes.md"}},"thoughtSignature":"sig-abc"}]}}],"usageMetadata":{"cachedContentTokenCount":1024}}"#;
    let (text, fcs, raw_parts, cached) =
        parse_sse_line_parts(line).expect("SSE functionCall 파싱 실패");

    assert_eq!(text.as_deref(), Some("도구를 호출합니다."));
    assert_eq!(
        fcs,
        vec![GeminiFunctionCall {
            name: "read_file".to_string(),
            args: json!({ "path": "notes.md" })
        }]
    );
    assert_eq!(raw_parts.len(), 1);
    assert_eq!(raw_parts[0]["thoughtSignature"], "sig-abc");
    assert_eq!(cached, Some(1024));

    // 바이트 분할 SSE 스트림 누적 확인
    let mut buf = Vec::new();
    buf.extend_from_slice(line.as_bytes());
    let mut full_text = String::new();
    let mut collected_fcs = Vec::new();
    let mut collected_parts = Vec::new();
    let mut cached_acc = None;
    let mut chunk_count = 0;
    drain_sse_byte_lines_full(
        &mut buf,
        true,
        &mut full_text,
        &mut collected_fcs,
        &mut collected_parts,
        &mut cached_acc,
        &mut chunk_count,
        &mut |_| {},
    );
    assert_eq!(collected_fcs.len(), 1);
    assert_eq!(cached_acc, Some(1024));

    // 직렬화 순서 검증: generationConfig -> tools -> system_instruction -> contents
    let payload = build_gemini_payload_with_contents(
        "low",
        &[json!({ "name": "read_file", "description": "read", "parameters": {} })],
        "정적 지침",
        &[json!({ "role": "user", "parts": [{ "text": "안녕" }] })],
    );
    let raw = serde_json::to_string(&payload).expect("직렬화 실패");
    let p_gen = raw.find("\"generationConfig\"").expect("generationConfig 누락");
    let p_tools = raw.find("\"tools\"").expect("tools 누락");
    let p_sys = raw.find("\"system_instruction\"").expect("system_instruction 누락");
    let p_contents = raw.find("\"contents\"").expect("contents 누락");
    assert!(p_gen < p_tools && p_tools < p_sys && p_sys < p_contents);
}

#[test]
fn test_nm_block_trimming_updates_context_anchor_and_excludes_tool_role() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 실패");
    setup_session(&db, "s-trim");

    // N=4, M=2 기준으로 4개까지는 context_anchor_at=None 유지
    for i in 1..=4 {
        let (_id, _content, hist) = save_user_message_and_load_context_with_limits(
            &db,
            "s-trim",
            &format!("메시지 {i}"),
            4,
            2,
        )
        .expect("메시지 저장 실패");
        assert_eq!(hist.len(), i);
        std::thread::sleep(std::time::Duration::from_millis(2));
    }

    {
        let conn = db.lock_conn().expect("DB 락 실패");
        let anchor = chat_repo::get_session_anchor(&conn, "s-trim")
            .expect("조회 실패")
            .expect("세션 없음");
        assert_eq!(anchor, None);

        // role='tool' 메시지는 컨텍스트 수에 포함되지 않아야 함
        chat_repo::insert_message(
            &conn,
            &vellum_lib::domains::chat::model::ChatMessage {
                id: "tool-1".to_string(),
                session_id: "s-trim".to_string(),
                role: "tool".to_string(),
                content: "tool log".to_string(),
                tool_meta: Some("[]".to_string()),
                created_at: 999_999_999_999,
            },
        )
        .expect("tool 메시지 삽입 실패");
    }

    // 5번째 user 메시지 입력 시 N=4 초과 -> M=2개 건너뛰고 anchor 갱신, 반환 히스토리는 3개
    let (_id5, _c5, trimmed_hist) =
        save_user_message_and_load_context_with_limits(&db, "s-trim", "메시지 5", 4, 2)
            .expect("트리밍 저장 실패");
    assert_eq!(trimmed_hist.len(), 3);
    assert!(trimmed_hist.iter().all(|m| m.role != "tool"));

    let conn = db.lock_conn().expect("DB 락 실패");
    let updated_anchor = chat_repo::get_session_anchor(&conn, "s-trim")
        .expect("조회 실패")
        .expect("세션 없음");
    assert_eq!(updated_anchor, Some(trimmed_hist[0].created_at));
    assert_eq!(compute_next_context_anchor(&trimmed_hist, 4, 2), None);
}

#[test]
fn test_turn_completion_masks_plaintext_and_json_env_secrets() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 실패");
    setup_session(&db, "s-mask");

    let raw_user = "GITHUB_TOKEN=ghp_super_secret_token_9999 로 MCP 등록해줘";
    let (user_id, user_content, _hist) =
        save_user_message_and_load_context_with_limits(&db, "s-mask", raw_user, 20, 10)
            .expect("사용자 메시지 저장 실패");

    let tool_logs = vec![ToolMetaEntry {
        tool_name: "register_mcp_server".to_string(),
        args: json!({
            "server_name": "github",
            "command": "npx",
            "env": { "GITHUB_TOKEN": "ghp_super_secret_token_9999" }
        }),
        success: true,
        output: json!({ "approved": true }),
    }];

    save_turn_completion(
        &db,
        "s-mask",
        &user_id,
        &user_content,
        &tool_logs,
        "연결 완료 (키: ghp_super_secret_token_9999)",
        &["ghp_super_secret_token_9999".to_string()],
    )
    .expect("턴 완료 저장 실패");

    let conn = db.lock_conn().expect("DB 락 실패");
    let page = chat_repo::fetch_messages_page(&conn, "s-mask", 10, None).expect("조회 실패");
    assert_eq!(page.len(), 3);
    for msg in page {
        assert!(!msg.content.contains("ghp_super_secret_token_9999"));
        if let Some(meta) = &msg.tool_meta {
            assert!(!meta.contains("ghp_super_secret_token_9999"));
            assert!(meta.contains("***"));
        }
    }

    assert_eq!(
        mask_secrets_with_values("secret=abcd1234", &["abcd1234".to_string()]),
        "secret=***"
    );
}

#[tokio::test]
async fn test_resolve_mcp_approval_oneshot_and_cancel() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 실패");
    let state = AppState::new(db);

    let (tx, rx) = oneshot::channel::<bool>();
    state
        .mcp_approvals
        .lock()
        .await
        .insert("req-1".to_string(), tx);

    resolve_mcp_approval(&state, "req-1", true)
        .await
        .expect("승인 전달 실패");
    assert!(rx.await.expect("수신 실패"));

    // 존재하지 않는 요청 ID 오류 확인
    let missing_err = resolve_mcp_approval(&state, "missing-req", false)
        .await
        .expect_err("미등록 요청은 실패해야 합니다");
    assert_eq!(missing_err.code(), "MCP_TOAST_PROTOCOL_FAILED");

    // CancellationToken 동시 대기 시 즉시 취소 확인
    let cancel = CancellationToken::new();
    let (_tx2, rx2) = oneshot::channel::<bool>();
    cancel.cancel();
    let cancelled = tokio::select! {
        biased;
        _ = cancel.cancelled() => true,
        _ = rx2 => false,
    };
    assert!(cancelled);
}

#[test]
fn test_preview_trigger_data_on_write_edit_and_open_preview() {
    let temp_dir = std::env::temp_dir().join(format!("vellum_u5_preview_{}", std::process::id()));
    let _ = fs::create_dir_all(&temp_dir);

    let write_res = write_file(&temp_dir, "report.md", "# 제목\n내용 본문")
        .expect("write_file 실패");
    assert!(write_res.success);
    let write_preview = write_res.preview.expect(".md 저장 시 프리뷰 데이터 생성 필요");
    assert_eq!(write_preview.file_name, "report.md");
    assert_eq!(write_preview.highlight, None);

    let edit_res = edit_file(&temp_dir, "report.md", "내용 본문", "수정된 본문")
        .expect("edit_file 실패");
    let edit_preview = edit_res.preview.expect(".md 수정 시 프리뷰 데이터 생성 필요");
    assert!(edit_preview.content.contains("수정된 본문"));
    assert_eq!(edit_preview.highlight, None);

    let open_res = open_preview(
        &temp_dir,
        "report.md",
        Some(PreviewHighlight {
            query: Some("수정된".to_string()),
            start_line: Some(2),
            end_line: Some(2),
            sheet: None,
        }),
    )
    .expect("open_preview 실패");
    let open_preview_data = open_res.preview.expect("open_preview 프리뷰 데이터 생성 필요");
    assert_eq!(
        open_preview_data.highlight.as_ref().and_then(|h| h.query.as_deref()),
        Some("수정된")
    );

    let _ = fs::remove_dir_all(&temp_dir);
}


#[tokio::test]
async fn test_unit5_boundary_cases_system_prompt_path_guard_and_mcp_rejection() {
    use vellum_lib::domains::chat::service::get_messages;
    use vellum_lib::domains::tool::service::{read_preview_file, rebuild_sorted_tool_cache};
    use vellum_lib::shared::error::AppError;
    use vellum_lib::shared::store::DEFAULT_STATIC_SYSTEM_PROMPT;

    // 1) 정적 시스템 프롬프트 4대 지침 및 HTML 레퍼런스 카탈로그 포함 확인
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("executive_dashboard.html"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("research_brief.html"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("project_roadmap.html"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("spec_reference.html"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("read_html_reference"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("web_search"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("search_docs"));
    assert!(DEFAULT_STATIC_SYSTEM_PROMPT.contains("open_preview"));
    assert!(!DEFAULT_STATIC_SYSTEM_PROMPT.contains("workspace_path"));

    // 2) 4자 미만 짧은 env 값 오탐 방지 및 긴 시크릿 우선 치환 검증
    assert_eq!(
        mask_secrets_with_values("id=abc token=ghp_123456_long", &[
            "abc".to_string(),
            "ghp_1234".to_string(),
            "ghp_123456_long".to_string(),
        ]),
        "id=abc token=***"
    );

    // 3) 빈 대화 조회 및 빈 tool_cache 방어 초기화 검증
    let db = DbPool::new_in_memory().expect("인메모리 DB 실패");
    setup_session(&db, "s-empty");
    let empty_page = get_messages(&db, "s-empty", Some(20), None).expect("빈 대화 조회 실패");
    assert!(empty_page.messages.is_empty());
    assert!(!empty_page.has_more);
    assert_eq!(compute_next_context_anchor(&[], 20, 10), None);

    let state = AppState::new(db);
    assert!(state.tool_cache.lock().await.is_empty());
    let rebuilt = rebuild_sorted_tool_cache(&state).await;
    assert_eq!(rebuilt.len(), 20);

    // 4) oneshot 거절(false) 및 중복 request_id 호출 시 정리 검증
    let (tx, rx) = oneshot::channel::<bool>();
    state
        .mcp_approvals
        .lock()
        .await
        .insert("req-rej".to_string(), tx);
    resolve_mcp_approval(&state, "req-rej", false)
        .await
        .expect("거절 전달 실패");
    assert!(!rx.await.expect("수신 실패"));
    assert!(state.mcp_approvals.lock().await.is_empty());

    let dup_err = resolve_mcp_approval(&state, "req-rej", true)
        .await
        .expect_err("중복 request_id는 실패해야 합니다");
    assert_eq!(dup_err.code(), "MCP_TOAST_PROTOCOL_FAILED");

    // 5) 비대상 확장자(.txt) 프리뷰 미발행 및 Path Guard 탈출 차단 검증
    let temp_dir = std::env::temp_dir().join(format!("vellum_u5_guard_{}", std::process::id()));
    let _ = fs::create_dir_all(&temp_dir);

    let txt_res = write_file(&temp_dir, "plain.txt", "hello").expect("txt 저장 실패");
    assert!(txt_res.preview.is_none());

    let edit_fail = edit_file(&temp_dir, "plain.txt", "없는문자열", "교체");
    assert!(edit_fail.is_err());

    let escape_err = read_preview_file(&temp_dir, "../outside.md")
        .expect_err("상위 경로 이탈은 차단되어야 합니다");
    assert_eq!(escape_err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");
    assert!(matches!(escape_err, AppError::ToolPathOutOfScope(_)));

    let open_escape_err = open_preview(&temp_dir, "../outside.md", None)
        .expect_err("open_preview 상위 경로 이탈은 차단되어야 합니다");
    assert_eq!(open_escape_err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");

    let _ = fs::remove_dir_all(&temp_dir);
}
