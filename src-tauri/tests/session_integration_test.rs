#![allow(unused_crate_dependencies)]

use vellum_lib::domains::session::model::Session;
use vellum_lib::domains::session::service;
use vellum_lib::shared::db::DbPool;
use vellum_lib::shared::error::AppError;
use vellum_lib::shared::utils::mask_sensitive;

#[test]
fn empty_sessions_returns_empty_vec() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let list = service::get_sessions(&db).expect("빈 세션 목록 조회");
    assert!(list.is_empty());
}

#[test]
fn create_session_defaults_and_workspace_fallback() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");

    // title 및 workspacePath 모두 미지정, default_workspace 폴백 적용
    let s1 = service::create_session(&db, Some("C:/workspace/default".to_string()), None, None)
        .expect("기본 세션 생성");
    assert_eq!(s1.title, "새 대화");
    assert_eq!(s1.workspace_path.as_deref(), Some("C:/workspace/default"));
    assert_eq!(s1.context_anchor_at, None);

    // 명시적 title 및 workspacePath 지정 시 기본 폴백보다 우선
    let s2 = service::create_session(
        &db,
        Some("C:/workspace/default".to_string()),
        Some("  프로젝트 분석  ".to_string()),
        Some("  C:/workspace/custom  ".to_string()),
    )
    .expect("커스텀 세션 생성");
    assert_eq!(s2.title, "프로젝트 분석");
    assert_eq!(s2.workspace_path.as_deref(), Some("C:/workspace/custom"));

    // default_workspace도 None/빈 값일 때 패닉 없이 None으로 생성
    let s3 = service::create_session(&db, Some("   ".to_string()), None, None)
        .expect("폴백 미설정 세션 생성");
    assert_eq!(s3.workspace_path, None);

    let sessions = service::get_sessions(&db).expect("세션 목록 조회");
    assert_eq!(sessions.len(), 3);
}

#[test]
fn get_sessions_orders_by_updated_at_descending() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let s1 = service::create_session(&db, None, Some("오래된 세션".to_string()), None)
        .expect("세션 1 생성");
    let s2 = service::create_session(&db, None, Some("최신 세션".to_string()), None)
        .expect("세션 2 생성");

    {
        let conn = db.lock_conn().expect("DB 락");
        conn.execute(
            "UPDATE sessions SET updated_at = 1000 WHERE id = ?1",
            rusqlite::params![s1.id],
        )
        .expect("s1 updated_at 갱신");
        conn.execute(
            "UPDATE sessions SET updated_at = 5000 WHERE id = ?1",
            rusqlite::params![s2.id],
        )
        .expect("s2 updated_at 갱신");
    }

    let sessions = service::get_sessions(&db).expect("정렬된 세션 목록 조회");
    assert_eq!(sessions.len(), 2);
    assert_eq!(sessions[0].id, s2.id);
    assert_eq!(sessions[1].id, s1.id);
}

#[test]
fn delete_session_cascades_messages_and_handles_missing_or_blank_id() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    let session = service::create_session(&db, None, Some("삭제 테스트".to_string()), None)
        .expect("세션 생성");

    {
        let conn = db.lock_conn().expect("DB 락");
        conn.execute(
            "INSERT INTO messages (id, session_id, role, content, tool_meta, created_at)
             VALUES (?1, ?2, 'user', '안녕', NULL, 1000)",
            rusqlite::params!["msg-1", session.id],
        )
        .expect("테스트 메시지 삽입");
    }

    service::delete_session(&db, &session.id).expect("세션 삭제");

    // ON DELETE CASCADE로 messages 레코드도 자동 삭제되었는지 검증
    let remaining_msgs: i64 = {
        let conn = db.lock_conn().expect("DB 락");
        conn.query_row(
            "SELECT COUNT(*) FROM messages WHERE session_id = ?1",
            rusqlite::params![session.id],
            |row| row.get(0),
        )
        .expect("메시지 수 조회")
    };
    assert_eq!(remaining_msgs, 0);

    // 존재하지 않는 세션 삭제 시 SESSION_TOAST_NOT_FOUND 반환
    let err = service::delete_session(&db, "non-existent-id")
        .expect_err("존재하지 않는 세션 삭제는 실패해야 함");
    assert_eq!(err.code(), "SESSION_TOAST_NOT_FOUND");

    // 공백/빈 세션 ID 삭제 시 SESSION_TOAST_NOT_FOUND 반환
    let blank_err = service::delete_session(&db, "   ")
        .expect_err("공백 세션 ID 삭제는 실패해야 함");
    assert_eq!(blank_err.code(), "SESSION_TOAST_NOT_FOUND");
}

#[test]
fn db_query_failure_returns_db_modal_query_failed_without_panic() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 초기화");
    {
        let conn = db.lock_conn().expect("DB 락");
        conn.execute_batch("DROP TABLE messages; DROP TABLE sessions;")
            .expect("테스트용 테이블 삭제");
    }

    let err = service::get_sessions(&db).expect_err("테이블 부재 시 쿼리 실패 에러 반환");
    assert_eq!(err.code(), "DB_MODAL_QUERY_FAILED");
    let invoke_err = err.to_invoke_error();
    assert_eq!(invoke_err.code, "DB_MODAL_QUERY_FAILED");
    assert!(!invoke_err.message.is_empty());
}

#[test]
fn camel_case_serialization_for_session_and_invoke_error() {
    let session = Session {
        id: "s-1".to_string(),
        title: "테스트".to_string(),
        workspace_path: Some("C:/dev".to_string()),
        context_anchor_at: Some(12345),
        created_at: 100,
        updated_at: 200,
    };
    let json = serde_json::to_value(&session).expect("Session 직렬화");
    assert_eq!(json["workspacePath"], "C:/dev");
    assert_eq!(json["contextAnchorAt"], 12345);
    assert_eq!(json["createdAt"], 100);
    assert_eq!(json["updatedAt"], 200);

    let err = AppError::DbQueryFailed("syntax error".to_string());
    let err_json = serde_json::to_value(&err).expect("AppError 직렬화");
    assert_eq!(err_json["code"], "DB_MODAL_QUERY_FAILED");
    assert!(err_json["message"].as_str().is_some());
    assert_eq!(mask_sensitive("AIzaSecretKey"), "***");
}
