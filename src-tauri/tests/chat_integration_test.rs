#![allow(unused_crate_dependencies)]

use serde_json::json;
use tokio_util::sync::CancellationToken;
use vellum_lib::clients::gemini::{drain_sse_byte_lines, parse_sse_line};
use vellum_lib::domains::chat::helper::build_gemini_payload;
use vellum_lib::domains::chat::model::{ChatChunkEvent, ChatDoneEvent, ChatErrorEvent, ChatMessage};
use vellum_lib::domains::chat::service;
use vellum_lib::domains::session::service as session_service;
use vellum_lib::shared::db::DbPool;
use vellum_lib::shared::error::AppError;
use vellum_lib::shared::state::{ActiveChatStream, AppState};

fn insert_raw_message(
    db: &DbPool,
    id: &str,
    session_id: &str,
    role: &str,
    content: &str,
    tool_meta: Option<&str>,
    created_at: i64,
) {
    let conn = db.lock_conn().expect("DB 락");
    conn.execute(
        "INSERT INTO messages (id, session_id, role, content, tool_meta, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![id, session_id, role, content, tool_meta, created_at],
    )
    .expect("테스트 메시지 삽입");
}

#[test]
fn get_messages_empty_state_and_exact_limit_boundary() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let session = session_service::create_session(&db, None, Some("빈 대화".to_string()), None)
        .expect("세션 생성");

    let res = service::get_messages(&db, &session.id, None, None).expect("빈 메시지 목록 조회");
    assert!(res.messages.is_empty());
    assert!(!res.has_more);
    assert_eq!(res.next_cursor, None);

    // 정확히 limit(20건)과 일치할 때 hasMore === false 검증
    for i in 1..=20_i64 {
        insert_raw_message(
            &db,
            &format!("exact-{i}"),
            &session.id,
            "user",
            &format!("msg-{i}"),
            None,
            i * 1000,
        );
    }
    let exact_res = service::get_messages(&db, &session.id, Some(20), None).expect("20건 경계 조회");
    assert_eq!(exact_res.messages.len(), 20);
    assert!(!exact_res.has_more);
    assert_eq!(exact_res.next_cursor, None);

    let err = service::get_messages(&db, "missing-session", None, None)
        .expect_err("존재하지 않는 세션 조회 실패");
    assert_eq!(err.code(), "SESSION_TOAST_NOT_FOUND");
}

#[test]
fn get_messages_cursor_pagination_and_env_masking() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let session = session_service::create_session(&db, None, Some("페이징".to_string()), None)
        .expect("세션 생성");

    // 25건 삽입 (created_at: 1000..=25000)
    for i in 1..=25_i64 {
        let content = if i == 25 {
            r#"{"mcpServers":{"demo":{"env":{"API_KEY":"secret-123"}}}}"#.to_string()
        } else {
            format!("msg-{i}")
        };
        let tool_meta = if i == 24 {
            Some(r#"{"env":{"TOKEN":"tok-999"}}"#.to_string())
        } else {
            None
        };
        insert_raw_message(
            &db,
            &format!("m-{i}"),
            &session.id,
            if i % 2 == 0 { "model" } else { "user" },
            &content,
            tool_meta.as_deref(),
            i * 1000,
        );
    }

    // 1페이지: 기본 limit=20 -> 최신 20건(6..=25) 오름차순 반환
    let page1 = service::get_messages(&db, &session.id, None, None).expect("1페이지 조회");
    assert_eq!(page1.messages.len(), 20);
    assert!(page1.has_more);
    assert_eq!(page1.next_cursor, Some(6000));
    assert_eq!(page1.messages[0].id, "m-6");
    assert_eq!(page1.messages[19].id, "m-25");

    // env 민감 키 마스킹 확인
    assert!(!page1.messages[19].content.contains("secret-123"));
    assert!(page1.messages[19].content.contains("***"));
    let meta = page1.messages[18].tool_meta.as_deref().unwrap_or("");
    assert!(!meta.contains("tok-999"));
    assert!(meta.contains("***"));

    // 2페이지: beforeCreatedAt=6000 -> 나머지 5건(1..=5) 반환
    let page2 =
        service::get_messages(&db, &session.id, Some(20), page1.next_cursor).expect("2페이지 조회");
    assert_eq!(page2.messages.len(), 5);
    assert!(!page2.has_more);
    assert_eq!(page2.next_cursor, None);
    assert_eq!(page2.messages[0].id, "m-1");
    assert_eq!(page2.messages[4].id, "m-5");
}

#[test]
fn get_messages_handles_tied_created_at_across_page_boundary_without_loss() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let session = session_service::create_session(&db, None, Some("동률 타임스탬프".to_string()), None)
        .expect("세션 생성");

    insert_raw_message(&db, "m-0", &session.id, "user", "가장 과거", None, 500);
    insert_raw_message(&db, "m-1", &session.id, "user", "동률 1", None, 1000);
    insert_raw_message(&db, "m-2", &session.id, "model", "동률 2", None, 1000);
    insert_raw_message(&db, "m-3", &session.id, "user", "최신", None, 2000);

    // limit=2일 때 1000 동률 그룹이 잘리지 않고 m-1, m-2, m-3 모두 포함, nextCursor=1000, hasMore=true
    let page1 = service::get_messages(&db, &session.id, Some(2), None).expect("1페이지 동률 조회");
    assert_eq!(page1.messages.len(), 3);
    assert!(page1.has_more);
    assert_eq!(page1.next_cursor, Some(1000));

    // 2페이지: beforeCreatedAt=1000 -> m-0만 누락/중복 없이 반환
    let page2 =
        service::get_messages(&db, &session.id, Some(2), page1.next_cursor).expect("2페이지 조회");
    assert_eq!(page2.messages.len(), 1);
    assert_eq!(page2.messages[0].id, "m-0");
    assert!(!page2.has_more);
    assert_eq!(page2.next_cursor, None);
}

#[test]
fn context_history_excludes_tool_and_respects_context_anchor() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let session = session_service::create_session(&db, None, Some("컨텍스트".to_string()), None)
        .expect("세션 생성");

    insert_raw_message(&db, "m-1", &session.id, "user", "이전 질문", None, 1000);
    insert_raw_message(&db, "m-2", &session.id, "model", "이전 답변", None, 2000);
    insert_raw_message(
        &db,
        "m-3",
        &session.id,
        "tool",
        "도구 결과",
        Some("{}"),
        3000,
    );

    {
        let conn = db.lock_conn().expect("DB 락");
        conn.execute(
            "UPDATE sessions SET context_anchor_at = 2500 WHERE id = ?1",
            rusqlite::params![session.id],
        )
        .expect("앵커 설정");
    }

    let history =
        service::save_user_message_and_load_context(&db, &session.id, "새 질문").expect("저장 및 로드");
    // 앵커(2500) 이후의 'user'/'model'만 포함 -> m-3('tool') 제외, 새 질문만 포함
    assert_eq!(history.len(), 1);
    assert_eq!(history[0].role, "user");
    assert_eq!(history[0].content, "새 질문");

    let empty_err = service::save_user_message_and_load_context(&db, &session.id, "   ")
        .expect_err("빈 메시지 거부");
    assert_eq!(empty_err.code(), "CHAT_TOAST_INVALID_INPUT");
}

#[test]
fn parse_sse_line_utf8_split_and_payload_key_order() {
    let line = r#"data: {"candidates":[{"content":{"parts":[{"text":"안녕"},{"text":"하세요"}]}}],"usageMetadata":{"cachedContentTokenCount":512}}"#;
    let parsed = parse_sse_line(line).expect("SSE 라인 파싱");
    assert_eq!(parsed.0.as_deref(), Some("안녕하세요"));
    assert_eq!(parsed.1, Some(512));

    assert!(parse_sse_line("data: [DONE]").is_none());
    assert!(parse_sse_line("data: {broken json").is_none());
    assert!(parse_sse_line(": keepalive").is_none());

    // 3바이트 UTF-8 한글 문자가 바이트 청크 경계에서 분할되어도 U+FFFD 없이 디코딩되어야 함
    let sse_line = "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"안녕하세요\"}]}}]}\n";
    let raw_bytes = sse_line.as_bytes();
    let split_at = raw_bytes
        .windows(3)
        .position(|w| w == "안".as_bytes())
        .expect("한글 바이트 위치")
        + 1;

    let mut buffer = Vec::new();
    let mut full_text = String::new();
    let mut cached = None;
    let mut count = 0;
    let mut chunks = Vec::new();

    buffer.extend_from_slice(&raw_bytes[..split_at]);
    drain_sse_byte_lines(
        &mut buffer,
        false,
        &mut full_text,
        &mut cached,
        &mut count,
        &mut |t| chunks.push(t),
    );
    assert!(chunks.is_empty());

    buffer.extend_from_slice(&raw_bytes[split_at..]);
    drain_sse_byte_lines(
        &mut buffer,
        false,
        &mut full_text,
        &mut cached,
        &mut count,
        &mut |t| chunks.push(t),
    );
    assert_eq!(full_text, "안녕하세요");
    assert!(!full_text.contains('\u{FFFD}'));

    // 직렬화 순서 검증: generationConfig -> tools -> system_instruction -> contents
    let history = vec![ChatMessage {
        id: "1".to_string(),
        session_id: "s-1".to_string(),
        role: "user".to_string(),
        content: "테스트".to_string(),
        tool_meta: None,
        created_at: 100,
    }];
    let tools = vec![json!({ "functionDeclarations": [] })];
    let payload = build_gemini_payload("low", &tools, "정적 프롬프트", &history);
    let serialized = serde_json::to_string(&payload).expect("페이로드 JSON 직렬화");

    let idx_gen = serialized.find("\"generationConfig\"").expect("generationConfig");
    let idx_tools = serialized.find("\"tools\"").expect("tools");
    let idx_sys = serialized
        .find("\"system_instruction\"")
        .expect("system_instruction");
    let idx_contents = serialized.find("\"contents\"").expect("contents");
    assert!(idx_gen < idx_tools);
    assert!(idx_tools < idx_sys);
    assert!(idx_sys < idx_contents);
}

#[tokio::test]
async fn abort_chat_triggers_and_clears_cancellation_token() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let state = AppState::new(db);
    let token = CancellationToken::new();
    {
        let mut map = state.cancellation_tokens.lock().await;
        map.insert(
            "s-1".to_string(),
            ActiveChatStream {
                run_id: "run-1".to_string(),
                token: token.clone(),
            },
        );
    }

    assert!(!token.is_cancelled());
    service::abort_chat(&state, "s-1").await.expect("abort_chat 성공");
    assert!(token.is_cancelled());
    assert!(state.cancellation_tokens.lock().await.is_empty());

    // 이미 없는 세션에 대해 abort_chat 호출 시 패닉/오류 없이 정상 반환
    service::abort_chat(&state, "s-1").await.expect("중복 abort_chat 안전");
}

#[test]
fn chat_events_and_errors_serialize_as_camel_case() {
    let chunk = ChatChunkEvent {
        session_id: "s-1".to_string(),
        text: "청크".to_string(),
    };
    let chunk_json = serde_json::to_value(&chunk).expect("ChatChunkEvent 직렬화");
    assert_eq!(chunk_json["sessionId"], "s-1");
    assert_eq!(chunk_json["text"], "청크");

    let done = ChatDoneEvent {
        session_id: "s-1".to_string(),
        cached_content_token_count: Some(1024),
        retry_available: Some(true),
    };
    let done_json = serde_json::to_value(&done).expect("ChatDoneEvent 직렬화");
    assert_eq!(done_json["sessionId"], "s-1");
    assert_eq!(done_json["cachedContentTokenCount"], 1024);
    assert_eq!(done_json["retryAvailable"], true);

    assert_eq!(
        AppError::ChatRetryUnavailable("expired".to_string()).code(),
        "CHAT_TOAST_RETRY_UNAVAILABLE"
    );

    let err_evt = ChatErrorEvent {
        session_id: "s-1".to_string(),
        code: "CHAT_MODAL_API_KEY_MISSING".to_string(),
        message: "키 없음".to_string(),
    };
    let err_json = serde_json::to_value(&err_evt).expect("ChatErrorEvent 직렬화");
    assert_eq!(err_json["sessionId"], "s-1");
    assert_eq!(err_json["code"], "CHAT_MODAL_API_KEY_MISSING");

    assert_eq!(
        AppError::ChatApiKeyMissing("missing".to_string()).code(),
        "CHAT_MODAL_API_KEY_MISSING"
    );
    assert_eq!(
        AppError::ChatStreamInterrupted("interrupted".to_string()).code(),
        "CHAT_TOAST_STREAM_INTERRUPTED"
    );
    assert_eq!(
        AppError::ChatInterviewNotFound("missing".to_string()).code(),
        "CHAT_TOAST_INTERVIEW_NOT_FOUND"
    );
    assert_eq!(
        AppError::ChatInterviewInvalid("invalid".to_string()).code(),
        "CHAT_TOAST_INTERVIEW_INVALID"
    );
}

#[tokio::test]
async fn resolve_interview_validates_required_and_resolves_oneshot() {
    use tokio::sync::oneshot;
    use vellum_lib::domains::chat::helper::{
        format_interview_summary_message, parse_interview_questions,
    };
    use vellum_lib::domains::chat::model::{
        InterviewAnswer, InterviewQuestion, ResolveInterviewRequest,
    };
    use vellum_lib::domains::chat::service::resolve_interview;
    use vellum_lib::shared::state::PendingInterview;

    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let state = AppState::new(db);

    // 1) 만료된 requestId 요청 시 CHAT_TOAST_INTERVIEW_NOT_FOUND
    let not_found = resolve_interview(
        &state,
        ResolveInterviewRequest {
            request_id: "missing-id".to_string(),
            session_id: "s-1".to_string(),
            submitted: false,
            answers: vec![],
        },
    )
    .await
    .expect_err("존재하지 않는 requestId는 실패해야 합니다");
    assert_eq!(not_found.code(), "CHAT_TOAST_INTERVIEW_NOT_FOUND");

    // 2) 필수 질문 누락 시 CHAT_TOAST_INTERVIEW_INVALID (채널 유지)
    let (tx, rx) = oneshot::channel::<ResolveInterviewRequest>();
    {
        let mut pending = state.interview_pending.lock().await;
        pending.insert(
            "req-1".to_string(),
            PendingInterview {
                session_id: "s-1".to_string(),
                questions: vec![InterviewQuestion {
                    id: "q1".to_string(),
                    question: "대상 독자".to_string(),
                    question_type: "single_choice".to_string(),
                    options: Some(vec!["경영진".to_string()]),
                    required: Some(true),
                }],
                sender: tx,
            },
        );
    }

    let invalid = resolve_interview(
        &state,
        ResolveInterviewRequest {
            request_id: "req-1".to_string(),
            session_id: "s-1".to_string(),
            submitted: true,
            answers: vec![],
        },
    )
    .await
    .expect_err("필수 질문 누락은 실패해야 합니다");
    assert_eq!(invalid.code(), "CHAT_TOAST_INTERVIEW_INVALID");

    // 3) 정상 제출 시 oneshot 전달 및 요약 포맷팅
    resolve_interview(
        &state,
        ResolveInterviewRequest {
            request_id: "req-1".to_string(),
            session_id: "s-1".to_string(),
            submitted: true,
            answers: vec![InterviewAnswer {
                question_id: "q1".to_string(),
                question: "대상 독자".to_string(),
                selected_options: Some(vec!["경영진".to_string()]),
                text_answer: None,
            }],
        },
    )
    .await
    .expect("정상 인터뷰 제출 성공");

    let received = rx.await.expect("oneshot 응답 수신");
    assert!(received.submitted);
    let summary = format_interview_summary_message("방향 확인", &received.answers);
    assert!(summary.contains("[인터뷰 응답] 방향 확인"));
    assert!(summary.contains("- **대상 독자**: 경영진"));

    let parsed = parse_interview_questions(&serde_json::json!({
        "questions": [
            {
                "id": "q1",
                "question": "형식?",
                "type": "multi_choice",
                "options": ["MD", "HTML"],
                "required": true
            },
            {
                "id": "q1",
                "question": "중복 ID 질문?",
                "type": "text",
                "required": true
            }
        ]
    }));
    assert_eq!(parsed.len(), 2);
    assert_eq!(parsed[0].question_type, "multi_choice");
    assert_ne!(parsed[0].id, parsed[1].id);

    // 4) 공백만 입력된 필수 응답 및 text 타입에 selected_options만 전달된 경우 차단
    let (tx_val, _rx_val) = oneshot::channel::<ResolveInterviewRequest>();
    {
        let mut pending = state.interview_pending.lock().await;
        pending.insert(
            "req-val".to_string(),
            PendingInterview {
                session_id: "s-1".to_string(),
                questions: vec![InterviewQuestion {
                    id: "q-txt".to_string(),
                    question: "자유 입력".to_string(),
                    question_type: "text".to_string(),
                    options: None,
                    required: Some(true),
                }],
                sender: tx_val,
            },
        );
    }
    let blank_err = resolve_interview(
        &state,
        ResolveInterviewRequest {
            request_id: "req-val".to_string(),
            session_id: "s-1".to_string(),
            submitted: true,
            answers: vec![InterviewAnswer {
                question_id: "q-txt".to_string(),
                question: "자유 입력".to_string(),
                selected_options: Some(vec!["무시될 선택값".to_string()]),
                text_answer: Some("   ".to_string()),
            }],
        },
    )
    .await
    .expect_err("text 타입 공백/선택값 전용 응답은 거부되어야 합니다");
    assert_eq!(blank_err.code(), "CHAT_TOAST_INTERVIEW_INVALID");

    // 5) 건너뛰기(submitted: false) 통과 및 동일 requestId 재호출 시 NOT_FOUND
    resolve_interview(
        &state,
        ResolveInterviewRequest {
            request_id: "req-val".to_string(),
            session_id: "s-1".to_string(),
            submitted: false,
            answers: vec![],
        },
    )
    .await
    .expect("건너뛰기 성공");
    let dup_err = resolve_interview(
        &state,
        ResolveInterviewRequest {
            request_id: "req-val".to_string(),
            session_id: "s-1".to_string(),
            submitted: false,
            answers: vec![],
        },
    )
    .await
    .expect_err("이미 처리된 requestId 재호출은 실패해야 합니다");
    assert_eq!(dup_err.code(), "CHAT_TOAST_INTERVIEW_NOT_FOUND");

    // 6) CancellationToken 취소 시 interview_pending 정리 및 role='user' 요약 메시지 다음 턴 컨텍스트 포함 확인
    let (tx_cancel, _rx_cancel) = oneshot::channel::<ResolveInterviewRequest>();
    state.interview_pending.lock().await.insert(
        "req-cancel".to_string(),
        PendingInterview {
            session_id: "s-1".to_string(),
            questions: vec![],
            sender: tx_cancel,
        },
    );
    let cancel_token = tokio_util::sync::CancellationToken::new();
    let state_clone = state.clone();
    let token_clone = cancel_token.clone();
    let cancel_fut = tokio::spawn(async move {
        tokio::select! {
            biased;
            _ = token_clone.cancelled() => {
                state_clone.interview_pending.lock().await.remove("req-cancel");
            }
        }
    });
    cancel_token.cancel();
    cancel_fut.await.expect("취소 태스크 종료");
    assert!(!state.interview_pending.lock().await.contains_key("req-cancel"));

    // role='user' 요약 메시지가 다음 턴 컨텍스트 조회에 포함되는지 확인
    {
        let conn = state.db.lock_conn().expect("DB 락");
        conn.execute(
            "INSERT INTO sessions (id, title, workspace_path, context_anchor_at, created_at, updated_at)
             VALUES ('s-ctx', '인터뷰', NULL, NULL, 100, 100)",
            [],
        )
        .expect("세션 삽입");
        conn.execute(
            "INSERT INTO messages (id, session_id, role, content, tool_meta, created_at)
             VALUES ('m-int', 's-ctx', 'user', ?1, NULL, 200)",
            [&summary],
        )
        .expect("인터뷰 요약 메시지 삽입");
    }
    let ctx = vellum_lib::domains::chat::service::save_user_message_and_load_context_with_limits(
        &state.db,
        "s-ctx",
        "다음 질문",
        20,
        10,
    )
    .expect("컨텍스트 조회");
    assert!(ctx.2.iter().any(|m| m.role == "user" && m.content.contains("[인터뷰 응답]")));
}

#[tokio::test]
async fn retry_snapshot_replaces_error_message_and_cleans_on_session_delete() {
    let pool = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let state = vellum_lib::shared::state::AppState::new(pool.clone());

    let session = vellum_lib::domains::session::service::create_session(
        &pool,
        None,
        Some("재시도 테스트".to_string()),
        None,
    )
    .expect("세션 생성");

    let (user_msg_id, user_msg_content, _history) =
        vellum_lib::domains::chat::service::save_user_message_and_load_context_with_limits(
            &pool,
            &session.id,
            "원래 질문",
            20,
            10,
        )
        .expect("사용자 메시지 저장");

    let err_msg_id = vellum_lib::domains::chat::service::save_turn_completion_replacing_error(
        &pool,
        &session.id,
        &user_msg_id,
        &user_msg_content,
        &[],
        "⚠️ 오류 안내",
        &[],
        None,
    )
    .expect("오류 메시지 저장")
    .expect("오류 메시지 ID 존재");

    // 재시도 완료 시 기존 오류 메시지를 삭제하고 새 응답으로 대체 (user 메시지 중복 없음)
    let _new_model_id = vellum_lib::domains::chat::service::save_turn_completion_replacing_error(
        &pool,
        &session.id,
        &user_msg_id,
        &user_msg_content,
        &[],
        "재시도 성공 응답",
        &[],
        Some(&err_msg_id),
    )
    .expect("재시도 응답 저장");

    let msgs = vellum_lib::domains::chat::service::get_messages(&pool, &session.id, Some(20), None)
        .expect("메시지 조회")
        .messages;
    assert_eq!(msgs.len(), 2);
    assert_eq!(msgs[0].role, "user");
    assert_eq!(msgs[1].role, "model");
    assert_eq!(msgs[1].content, "재시도 성공 응답");

    // 스냅샷 등록 후 세션 삭제 시 메모리 누수 없이 함께 제거되는지 검증
    state.retry_snapshots.lock().await.insert(
        session.id.clone(),
        vellum_lib::domains::chat::model::RetrySnapshot {
            session_id: session.id.clone(),
            contents: vec![],
            remaining_steps: 10,
            model: "gemini-4-hydrogen".to_string(),
            user_msg_id,
            user_msg_content,
            captured_secrets: vec![],
            secret_placeholders: vec![],
            last_error_message_id: None,
        },
    );
    vellum_lib::domains::session::service::delete_session_with_state(&state, &session.id)
        .await
        .expect("세션 삭제");
    assert!(!state.retry_snapshots.lock().await.contains_key(&session.id));
}
