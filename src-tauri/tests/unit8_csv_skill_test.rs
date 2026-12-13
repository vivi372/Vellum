use std::fs;
use std::path::PathBuf;

use vellum_lib::domains::skill::helper::{
    extract_skill_mentions, parse_skill_markdown, serialize_skill_markdown, validate_skill_name,
};
use vellum_lib::domains::skill::repository as skill_repo;
use vellum_lib::domains::skill::service::resolve_skill_approval;
use vellum_lib::domains::tool::helper::{
    PREVIEW_CSV_MAX_BYTES, decode_csv_bytes, is_csv_ext, is_inside_skills_dir,
    is_previewable_doc_ext,
};
use vellum_lib::domains::tool::service::{
    builtin_tool_definitions, edit_file, merge_and_sort_tool_schemas, open_preview, read_file,
    read_preview_file, write_file,
};
use vellum_lib::shared::db::DbPool;
use vellum_lib::shared::error::AppError;
use vellum_lib::shared::state::AppState;

fn make_temp_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vellum_u8_{label}_{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&dir).expect("temp dir creation");
    dir
}

#[test]
fn csv_extension_and_euckr_fallback_decoding_work() {
    assert!(is_previewable_doc_ext(PathBuf::from("metrics.CSV").as_path()));
    assert!(is_csv_ext(PathBuf::from("data/metrics.csv").as_path()));

    // UTF-8 디코딩
    let utf8_bytes = "이름,점수\n홍길동,100\n".as_bytes();
    assert_eq!(decode_csv_bytes(utf8_bytes, false), "이름,점수\n홍길동,100\n");

    // EUC-KR 폴백 디코딩
    let (euckr_cow, _, _) = encoding_rs::EUC_KR.encode("이름,상태\n테스트,정상\n");
    assert_eq!(decode_csv_bytes(&euckr_cow, false), "이름,상태\n테스트,정상\n");

    // 절단(truncated) 시 마지막 줄 경계 유지
    let partial = "a,b\n1,2\n3,broken".as_bytes();
    assert_eq!(decode_csv_bytes(partial, true), "a,b\n1,2");
}

#[test]
fn open_preview_and_read_preview_file_support_csv() {
    let root = make_temp_dir("csv_preview");
    let csv_path = root.join("report.csv");
    let (euckr_cow, _, _) = encoding_rs::EUC_KR.encode("항목,값\n캐시,87%\n");
    fs::write(&csv_path, &*euckr_cow).expect("write euckr csv");

    let read_res = read_preview_file(&root, "report.csv").expect("read_preview_file csv");
    assert_eq!(read_res.file_name, "report.csv");
    assert_eq!(read_res.content, "항목,값\n캐시,87%\n");
    assert_eq!(read_res.truncated, None);

    let open_res = open_preview(&root, "report.csv", None).expect("open_preview csv");
    let preview = open_res.preview.expect("preview payload");
    assert_eq!(preview.file_name, "report.csv");
    assert_eq!(preview.content, "항목,값\n캐시,87%\n");

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn builtin_tools_include_20_sorted_with_xlsx_interview_and_skills() {
    let tools = builtin_tool_definitions();
    assert_eq!(tools.len(), 21);

    let sorted = merge_and_sort_tool_schemas(&tools, &[]);
    let names: Vec<&str> = sorted
        .iter()
        .filter_map(|v| v.get("name").and_then(|n| n.as_str()))
        .collect();
    assert_eq!(names.len(), 21);
    assert_eq!(names[0], "ask_user_interview");
    assert!(names.contains(&"list_skills"));
    assert!(names.contains(&"read_skill"));
    assert!(names.contains(&"save_skill"));
    assert!(names.contains(&"update_plan"));
    assert!(names.contains(&"xlsx_inspect"));
    assert!(names.contains(&"xlsx_update_cells"));

    let mut expected = names.clone();
    expected.sort_by_key(|s| s.to_ascii_lowercase());
    assert_eq!(names, expected);
}

#[test]
fn skill_markdown_and_mentions_roundtrip() {
    assert_eq!(validate_skill_name("csv-report").unwrap(), "csv-report");
    assert!(validate_skill_name("../bad").is_err());
    assert!(validate_skill_name("Bad_Name").is_err());

    let serialized = serialize_skill_markdown("csv-report", "CSV 요약", "# 지침\n- 표 작성");
    let (name, desc, body) = parse_skill_markdown(&serialized, "fallback").unwrap();
    assert_eq!(name, "csv-report");
    assert_eq!(desc, "CSV 요약");
    assert_eq!(body, "# 지침\n- 표 작성");

    let mentions = extract_skill_mentions("안녕 @csv-report 그리고 @editorial-brief @csv-report");
    assert_eq!(mentions, vec!["csv-report", "editorial-brief"]);

    let skills_dir = make_temp_dir("skills_repo");
    skill_repo::write_skill_file(&skills_dir, "csv-report", &serialized).unwrap();
    assert!(skill_repo::skill_file_exists(&skills_dir, "csv-report"));
    let listed = skill_repo::list_skill_files(&skills_dir).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].0, "csv-report");
    skill_repo::delete_skill_file(&skills_dir, "csv-report").unwrap();
    assert!(!skill_repo::skill_file_exists(&skills_dir, "csv-report"));

    let _ = fs::remove_dir_all(&skills_dir);
}

#[test]
fn large_utf8_korean_csv_truncates_at_line_boundary_without_corrupting_multibyte() {
    let root = make_temp_dir("large_csv");
    let mut big = String::from("id,한글컬럼\n");
    let row = "1,가나다라마바사아자차카타파하\n";
    while big.len() <= PREVIEW_CSV_MAX_BYTES + 2048 {
        big.push_str(row);
    }
    let csv_path = root.join("big_korean.csv");
    fs::write(&csv_path, big.as_bytes()).expect("write large utf8 csv");

    let read_res = read_preview_file(&root, "big_korean.csv").expect("read_preview_file big");
    assert_eq!(read_res.truncated, Some(true));
    assert!(read_res.content.contains("가나다라마바사아자차카타파하"));
    assert!(!read_res.content.contains('\u{FFFD}'));
    assert!(read_res.content.len() <= PREVIEW_CSV_MAX_BYTES);

    let open_res = open_preview(&root, "big_korean.csv", None).expect("open_preview big");
    let preview = open_res.preview.expect("preview");
    assert_eq!(preview.truncated, Some(true));
    assert!(!preview.content.contains('\u{FFFD}'));

    // write_file / edit_file 2MB 상한 및 truncated 플래그 일관성 검증
    let write_res = write_file(&root, "written_big.csv", &big).expect("write_file big csv");
    let write_preview = write_res.preview.expect("write preview");
    assert_eq!(write_preview.truncated, Some(true));
    assert!(!write_preview.content.contains('\u{FFFD}'));

    let edit_res = edit_file(&root, "written_big.csv", "1,가나다", "2,가나다").expect("edit_file");
    let edit_preview = edit_res.preview.expect("edit preview");
    assert_eq!(edit_preview.truncated, Some(true));

    let _ = fs::remove_dir_all(&root);
}

#[test]
fn corrupted_non_utf8_skill_file_does_not_break_list_and_skills_dir_is_guarded() {
    let skills_dir = make_temp_dir("skills_fault");
    let good_md = serialize_skill_markdown("good-skill", "정상 스킬", "# OK");
    skill_repo::write_skill_file(&skills_dir, "good-skill", &good_md).unwrap();
    fs::write(skills_dir.join("broken.MD"), [0xFF, 0xFE, 0xFD]).unwrap();

    let listed = skill_repo::list_skill_files(&skills_dir).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].0, "good-skill");

    let _ = fs::remove_dir_all(&skills_dir);

    // 프로젝트 루트 기준 references/skills/ 일반 파일 도구 접근 차단 검증
    let project_root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("project root");
    let skill_target = project_root
        .join("references")
        .join("skills")
        .join("secret-skill.md");
    assert!(is_inside_skills_dir(&skill_target, None));

    let read_err = read_file(project_root, "references/skills/secret-skill.md", None, None)
        .expect_err("read_file must block skills dir");
    assert!(matches!(read_err, AppError::ToolPathOutOfScope(_)));

    let write_err = write_file(project_root, "references/skills/secret-skill.md", "bad")
        .expect_err("write_file must block skills dir");
    assert!(matches!(write_err, AppError::ToolPathOutOfScope(_)));

    let preview_err = open_preview(project_root, "references/skills/secret-skill.md", None)
        .expect_err("open_preview must block skills dir");
    assert!(matches!(preview_err, AppError::ToolPathOutOfScope(_)));
}

#[tokio::test]
async fn resolve_skill_approval_oneshot_approve_reject_and_missing() {
    let db_path = std::env::temp_dir().join(format!("vellum_u8_{}.db", uuid::Uuid::new_v4()));
    let db = DbPool::new(&db_path).expect("db init");
    let state = AppState::new(db);

    let (tx_ok, rx_ok) = tokio::sync::oneshot::channel::<bool>();
    state
        .skill_approvals
        .lock()
        .await
        .insert("req-ok".to_string(), tx_ok);
    resolve_skill_approval(&state, "req-ok", true)
        .await
        .expect("approve");
    assert!(rx_ok.await.unwrap());

    let (tx_rej, rx_rej) = tokio::sync::oneshot::channel::<bool>();
    state
        .skill_approvals
        .lock()
        .await
        .insert("req-rej".to_string(), tx_rej);
    resolve_skill_approval(&state, "req-rej", false)
        .await
        .expect("reject");
    assert!(!rx_rej.await.unwrap());

    let missing_err = resolve_skill_approval(&state, "req-missing", true)
        .await
        .expect_err("missing request must fail");
    assert!(matches!(missing_err, AppError::SkillNotFound(_)));

    let _ = fs::remove_file(&db_path);
}

