#![allow(unused_crate_dependencies)]

use std::fs;
use std::path::PathBuf;

use serde_json::json;
use vellum_lib::domains::tool::helper::xlsx_helper::{
    CellUpdateItem, XlsxFormatStyle, build_univer_workbook_from_xlsx, export_xlsx_sql,
    format_xlsx, inspect_xlsx, query_xlsx, read_xlsx_range, update_xlsx_cells,
};
use vellum_lib::domains::tool::helper::{is_previewable_doc_ext, resolve_path_within_root};
use vellum_lib::domains::tool::model::PreviewHighlight;
use vellum_lib::domains::tool::service::{open_preview, read_preview_file};

fn temp_dir_for(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vellum_xlsx_{name}_{}", uuid::Uuid::new_v4()));
    fs::create_dir_all(&dir).expect("임시 디렉토리 생성");
    dir
}

#[test]
fn xlsx_tools_roundtrip_inspect_read_query_format_sql_and_univer() {
    let dir = temp_dir_for("roundtrip");
    let xlsx_path = dir.join("sales.xlsx");

    // 1. xlsx_update_cells: 신규 파일 생성 및 수식 포함 데이터 입력
    let updates = vec![
        CellUpdateItem { cell: "A1".to_string(), value: json!("팀명") },
        CellUpdateItem { cell: "B1".to_string(), value: json!("매출") },
        CellUpdateItem { cell: "A2".to_string(), value: json!("개발팀") },
        CellUpdateItem { cell: "B2".to_string(), value: json!(1200) },
        CellUpdateItem { cell: "A3".to_string(), value: json!("기획팀") },
        CellUpdateItem { cell: "B3".to_string(), value: json!(800) },
        CellUpdateItem { cell: "A4".to_string(), value: json!("합계") },
        CellUpdateItem { cell: "B4".to_string(), value: json!("=SUM(B2:B3)") },
    ];
    let upd_res = update_xlsx_cells(&xlsx_path, "실적", &updates).expect("xlsx 생성");
    assert_eq!(upd_res["createdNewFile"], true);
    assert_eq!(upd_res["updatedCount"], 8);

    // 2. xlsx_format: 헤더 서식, 숫자 포맷, 틀 고정, 열 너비 자동 맞춤
    let fmt_res = format_xlsx(
        &xlsx_path,
        Some("실적"),
        Some("A1:B1"),
        &XlsxFormatStyle {
            bg_color: Some("#F3F4F6".to_string()),
            font_color: Some("#111827".to_string()),
            bold: Some(true),
            number_format: None,
            auto_fit_cols: Some(true),
            freeze_header: Some(true),
        },
    )
    .expect("xlsx 서식");
    assert_eq!(fmt_res["styledCells"], 2);
    assert_eq!(fmt_res["freezeHeader"], true);

    // 3. xlsx_inspect & xlsx_read_range
    let insp = inspect_xlsx(&xlsx_path, 5).expect("xlsx_inspect");
    assert_eq!(insp["sheetCount"], 1);
    assert_eq!(insp["sheets"][0]["name"], "실적");
    assert_eq!(insp["sheets"][0]["rowCount"], 4);

    let paged = read_xlsx_range(&xlsx_path, Some("실적"), 1, 2).expect("xlsx_read_range");
    assert_eq!(paged["rows"].as_array().expect("rows").len(), 2);
    assert_eq!(paged["hasMore"], true);

    // 4. xlsx_query: gt 필터 + desc 정렬
    let q = query_xlsx(
        &xlsx_path,
        Some("실적"),
        Some(&json!([{ "col": "매출", "op": "gte", "value": 800 }])),
        Some(&["팀명".to_string(), "매출".to_string()]),
        Some("매출"),
        Some("desc"),
        10,
    )
    .expect("xlsx_query");
    assert_eq!(q["totalMatched"], 2);
    assert_eq!(q["rows"][0]["팀명"], "개발팀");

    // 5. xlsx_export_sql: UPSERT SQL 생성 및 이스케이프
    let (sql, cnt, used_sheet) = export_xlsx_sql(
        &xlsx_path,
        Some("실적"),
        "team_sales",
        Some(&json!({ "팀명": "team_name", "매출": "amount" })),
        Some("upsert"),
        Some("sqlite"),
        Some(&["team_name".to_string()]),
    )
    .expect("xlsx_export_sql");
    assert_eq!(used_sheet, "실적");
    assert_eq!(cnt, 3);
    assert!(sql.contains("INSERT INTO team_sales"));
    assert!(sql.contains("ON CONFLICT (team_name) DO UPDATE SET"));

    // 6. Univer JSON 변환 + read_preview_file / open_preview
    let (wb, truncated) = build_univer_workbook_from_xlsx(&xlsx_path).expect("Univer 변환");
    assert!(!truncated);
    assert_eq!(wb["sheets"]["sheet-0"]["name"], "실적");
    assert_eq!(wb["sheets"]["sheet-0"]["freeze"]["ySplit"], 1);
    assert_eq!(wb["sheets"]["sheet-0"]["cellData"]["0"]["0"]["v"], "팀명");
    assert_eq!(wb["sheets"]["sheet-0"]["cellData"]["3"]["1"]["f"], "=SUM(B2:B3)");
    let a1_style_id = wb["sheets"]["sheet-0"]["cellData"]["0"]["0"]["s"]
        .as_str()
        .expect("A1 스타일 ID");
    assert_eq!(wb["styles"][a1_style_id]["bg"]["rgb"], "#F3F4F6");
    assert_eq!(wb["styles"][a1_style_id]["cl"]["rgb"], "#111827");
    assert_eq!(wb["styles"][a1_style_id]["bl"], 1);

    // 6-1. A1이 아닌 C3에서 시작하는 시트 오프셋 매핑 검증
    let offset_path = dir.join("offset.xlsx");
    update_xlsx_cells(
        &offset_path,
        "오프셋",
        &[
            CellUpdateItem { cell: "C3".to_string(), value: json!("시작") },
            CellUpdateItem { cell: "D4".to_string(), value: json!("=1+2") },
        ],
    )
    .expect("오프셋 xlsx 생성");
    let (offset_wb, _) = build_univer_workbook_from_xlsx(&offset_path).expect("오프셋 Univer 변환");
    assert_eq!(offset_wb["sheets"]["sheet-0"]["cellData"]["2"]["2"]["v"], "시작");
    assert_eq!(offset_wb["sheets"]["sheet-0"]["cellData"]["3"]["3"]["f"], "=1+2");
    assert!(offset_wb["sheets"]["sheet-0"]["cellData"].get("0").is_none());

    let preview_resp = read_preview_file(&dir, "sales.xlsx").expect("read_preview_file");
    assert!(preview_resp.workbook_data.is_some());
    assert_eq!(preview_resp.content, "");

    let open_res = open_preview(
        &dir,
        "sales.xlsx",
        Some(PreviewHighlight {
            query: Some("개발팀".to_string()),
            start_line: Some(2),
            end_line: None,
            sheet: Some("실적".to_string()),
        }),
    )
    .expect("open_preview");
    let preview = open_res.preview.expect("프리뷰 데이터");
    assert!(preview.workbook_data.is_some());
    assert_eq!(preview.highlight.as_ref().and_then(|h| h.sheet.as_deref()), Some("실적"));

    // 7. 탐색기/프리뷰 필터(.xlsx 허용, .sql 비허용) 및 Path Guard 확인
    assert!(is_previewable_doc_ext(&xlsx_path));
    assert!(!is_previewable_doc_ext(&dir.join("export.sql")));
    let err = resolve_path_within_root(&dir, "../outside.xlsx").expect_err("경로 이탈 차단");
    assert_eq!(err.code(), "TOOL_TOAST_PATH_OUT_OF_SCOPE");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn xlsx_preview_truncates_over_5000_rows_and_handles_invalid_args() {
    let dir = temp_dir_for("limit");
    let big_path = dir.join("big.xlsx");

    let updates = vec![
        CellUpdateItem { cell: "A1".to_string(), value: json!("id") },
        CellUpdateItem { cell: "A5005".to_string(), value: json!(5005) },
    ];
    update_xlsx_cells(&big_path, "Data", &updates).expect("대용량 xlsx 생성");

    let (wb, truncated) = build_univer_workbook_from_xlsx(&big_path).expect("대용량 Univer 변환");
    assert!(truncated);
    assert_eq!(wb["sheets"]["sheet-0"]["rowCount"], 5000);

    // 잘못된 좌표/시트명 에러 코드 검증
    let bad_coord = update_xlsx_cells(
        &big_path,
        "Data",
        &[CellUpdateItem { cell: "INVALID".to_string(), value: json!("x") }],
    )
    .expect_err("잘못된 셀 좌표");
    assert_eq!(bad_coord.code(), "TOOL_TOAST_XLSX_INVALID_ARG");

    let bad_sheet = read_xlsx_range(&big_path, Some("없는시트"), 0, 10)
        .expect_err("존재하지 않는 시트");
    assert_eq!(bad_sheet.code(), "TOOL_TOAST_XLSX_INVALID_ARG");

    let _ = fs::remove_dir_all(&dir);
}
