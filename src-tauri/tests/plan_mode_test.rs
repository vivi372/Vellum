use rusqlite::Connection;
use serde_json::json;
use vellum_lib::domains::chat::helper::parse_update_plan_args;
use vellum_lib::domains::chat::repository::{
    clear_session_plan_json, get_session_plan_json, update_session_plan_json,
};
use vellum_lib::domains::chat::service::get_session_plan;
use vellum_lib::domains::session::model::Session;
use vellum_lib::domains::session::repository::{delete_session_by_id, insert_session};
use vellum_lib::shared::db::{DbPool, init_schema};

#[test]
fn test_sessions_plan_json_migration_idempotency_and_crud() {
    // 1) plan_json 컬럼이 없는 구형 sessions 테이블 생성 후 init_schema 마이그레이션 및 재실행 멱등성 검증
    let conn = Connection::open_in_memory().expect("인메모리 DB 열기 실패");
    conn.execute_batch(
        "
        PRAGMA foreign_keys = ON;
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            workspace_path TEXT,
            context_anchor_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            tool_meta TEXT,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
        );
        ",
    )
    .expect("구형 DDL 생성 실패");

    init_schema(&conn).expect("1차 마이그레이션 실패");
    init_schema(&conn).expect("2차 멱등 마이그레이션 실패");

    let tx = conn.unchecked_transaction().expect("트랜잭션 시작 실패");
    insert_session(
        &tx,
        &Session {
            id: "s-plan-1".to_string(),
            title: "플랜 테스트".to_string(),
            workspace_path: None,
            context_anchor_at: None,
            created_at: 1000,
            updated_at: 1000,
        },
    )
    .expect("세션 생성 실패");
    tx.commit().expect("커밋 실패");

    assert_eq!(
        get_session_plan_json(&conn, "s-plan-1").expect("초기 플랜 조회 실패"),
        None
    );

    // 2) 저장 -> 덮어쓰기 -> 초기화 -> 세션 삭제 시 정리 검증
    update_session_plan_json(&conn, "s-plan-1", "{\"steps\":[1]}").expect("플랜 저장 실패");
    assert_eq!(
        get_session_plan_json(&conn, "s-plan-1").expect("저장 후 조회 실패"),
        Some("{\"steps\":[1]}".to_string())
    );

    update_session_plan_json(&conn, "s-plan-1", "{\"steps\":[2]}").expect("플랜 덮어쓰기 실패");
    assert_eq!(
        get_session_plan_json(&conn, "s-plan-1").expect("덮어쓰기 후 조회 실패"),
        Some("{\"steps\":[2]}".to_string())
    );

    clear_session_plan_json(&conn, "s-plan-1").expect("플랜 초기화 실패");
    assert_eq!(
        get_session_plan_json(&conn, "s-plan-1").expect("초기화 후 조회 실패"),
        None
    );

    update_session_plan_json(&conn, "s-plan-1", "{\"steps\":[3]}").expect("플랜 재저장 실패");
    let del_tx = conn.unchecked_transaction().expect("삭제 트랜잭션 실패");
    delete_session_by_id(&del_tx, "s-plan-1").expect("세션 삭제 실패");
    del_tx.commit().expect("삭제 커밋 실패");
    assert_eq!(
        get_session_plan_json(&conn, "s-plan-1").expect("삭제 후 조회 실패"),
        None
    );
}

#[tokio::test]
async fn test_corrupted_plan_json_returns_db_modal_error_without_panic() {
    let db = DbPool::new_in_memory().expect("인메모리 DB 생성 실패");
    {
        let mut conn = db.lock_conn().expect("커넥션 락 실패");
        let tx = conn.transaction().expect("트랜잭션 시작 실패");
        insert_session(
            &tx,
            &Session {
                id: "s-bad-plan".to_string(),
                title: "손상 플랜".to_string(),
                workspace_path: None,
                context_anchor_at: None,
                created_at: 1000,
                updated_at: 1000,
            },
        )
        .expect("세션 생성 실패");
        update_session_plan_json(&tx, "s-bad-plan", "{corrupted_json").expect("저장 실패");
        tx.commit().expect("커밋 실패");
    }

    let err = get_session_plan(&db, "s-bad-plan")
        .await
        .expect_err("손상된 plan_json은 DB 오류여야 합니다");
    assert_eq!(err.code(), "DB_MODAL_QUERY_FAILED");
}

#[test]
fn test_parse_update_plan_args_rejects_empty_id_empty_label_and_over_20_steps() {
    let empty_id = parse_update_plan_args(
        "s-1",
        &json!({ "steps": [{ "id": "  ", "label": "단계", "status": "pending" }] }),
        1,
    )
    .expect_err("빈 id는 실패해야 합니다");
    assert_eq!(empty_id.code(), "TOOL_TOAST_INVALID_PLAN_ARGS");

    let empty_label = parse_update_plan_args(
        "s-1",
        &json!({ "steps": [{ "id": "step_1", "label": "  ", "status": "pending" }] }),
        1,
    )
    .expect_err("빈 label은 실패해야 합니다");
    assert_eq!(empty_label.code(), "TOOL_TOAST_INVALID_PLAN_ARGS");

    let over_20: Vec<_> = (1..=21)
        .map(|i| json!({ "id": format!("s_{i}"), "label": format!("단계 {i}"), "status": "pending" }))
        .collect();
    let too_many = parse_update_plan_args("s-1", &json!({ "steps": over_20 }), 1)
        .expect_err("20개 초과는 실패해야 합니다");
    assert_eq!(too_many.code(), "TOOL_TOAST_INVALID_PLAN_ARGS");
}
