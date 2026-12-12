use std::collections::{BTreeMap, HashMap};
use std::path::Path;

use calamine::{Data, Reader, Xlsx, open_workbook};
use serde_json::{Map, Value, json};
use umya_spreadsheet::structs::PaneStateValues;

use crate::shared::error::AppError;

/// 프리뷰 시트당 최대 허용 행 수 (렌더링 프리징 방지)
pub const PREVIEW_XLSX_MAX_ROWS: usize = 5000;

/// 프리뷰 시트당 최대 허용 열 수
pub const PREVIEW_XLSX_MAX_COLS: usize = 100;

/// `calamine::Data` 셀 값을 JSON `Value`로 변환합니다.
pub fn calamine_data_to_json(cell: &Data) -> Value {
    match cell {
        Data::Empty => Value::Null,
        Data::String(s) => Value::String(s.clone()),
        Data::Int(i) => json!(*i),
        Data::Float(f) => {
            if f.fract() == 0.0 && *f >= (i64::MIN as f64) && *f <= (i64::MAX as f64) {
                json!(*f as i64)
            } else {
                json!(*f)
            }
        }
        Data::Bool(b) => json!(*b),
        Data::DateTime(dt) => Value::String(dt.to_string()),
        Data::DateTimeIso(s) | Data::DurationIso(s) => Value::String(s.clone()),
        Data::Error(e) => Value::String(format!("#{e:?}")),
    }
}

/// `calamine::Data` 셀 값을 표시용 문자열로 변환합니다.
pub fn calamine_data_to_string(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(s) => s.clone(),
        Data::Int(i) => i.to_string(),
        Data::Float(f) => {
            if f.fract() == 0.0 && *f >= (i64::MIN as f64) && *f <= (i64::MAX as f64) {
                (*f as i64).to_string()
            } else {
                f.to_string()
            }
        }
        Data::Bool(b) => b.to_string(),
        Data::DateTime(dt) => dt.to_string(),
        Data::DateTimeIso(s) | Data::DurationIso(s) => s.clone(),
        Data::Error(e) => format!("#{e:?}"),
    }
}

/// 1-based 열 번호를 엑셀 열 문자(`1 -> A`, `27 -> AA`)로 변환합니다.
pub fn col_index_to_letter(mut col: u32) -> String {
    let mut out = String::new();
    while col > 0 {
        let rem = (col - 1) % 26;
        out.push((b'A' + rem as u8) as char);
        col = (col - 1) / 26;
    }
    out.chars().rev().collect()
}

/// 엑셀 단일 셀 좌표(`A1`, `BC12`)를 1-based `(col, row)`로 파싱합니다.
pub fn parse_cell_coord(coord: &str) -> Result<(u32, u32), AppError> {
    let trimmed = coord.trim().to_ascii_uppercase();
    if trimmed.is_empty() {
        return Err(AppError::ToolXlsxInvalidArg(
            "셀 좌표가 비어 있습니다.".to_string(),
        ));
    }

    let split_idx = trimmed
        .find(|c: char| c.is_ascii_digit())
        .ok_or_else(|| AppError::ToolXlsxInvalidArg(format!("잘못된 셀 좌표입니다: {coord}")))?;

    let (col_part, row_part) = trimmed.split_at(split_idx);
    if col_part.is_empty() || !col_part.chars().all(|c| c.is_ascii_uppercase()) {
        return Err(AppError::ToolXlsxInvalidArg(format!(
            "잘못된 열 좌표입니다: {coord}"
        )));
    }
    if row_part.is_empty() || !row_part.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::ToolXlsxInvalidArg(format!(
            "잘못된 행 좌표입니다: {coord}"
        )));
    }

    let mut col: u32 = 0;
    for ch in col_part.bytes() {
        col = col
            .checked_mul(26)
            .and_then(|v| v.checked_add((ch - b'A' + 1) as u32))
            .ok_or_else(|| {
                AppError::ToolXlsxInvalidArg(format!("열 좌표 범위 초과: {coord}"))
            })?;
    }
    let row: u32 = row_part
        .parse()
        .map_err(|_| AppError::ToolXlsxInvalidArg(format!("잘못된 행 번호입니다: {coord}")))?;
    if col == 0 || row == 0 {
        return Err(AppError::ToolXlsxInvalidArg(format!(
            "셀 좌표는 1 이상이어야 합니다: {coord}"
        )));
    }
    Ok((col, row))
}

/// 1-based 셀 좌표 `(col, row)`
pub type CellCoord = (u32, u32);

/// 1-based 셀 범위 `((start_col, start_row), (end_col, end_row))`
pub type CellRange = (CellCoord, CellCoord);

/// 엑셀 범위(`A1:D10` 또는 `B2`)를 1-based `((start_col, start_row), (end_col, end_row))`로 파싱합니다.
pub fn parse_range_coords(range_str: &str) -> Result<CellRange, AppError> {
    let trimmed = range_str.trim();
    if let Some((left, right)) = trimmed.split_once(':') {
        let (c1, r1) = parse_cell_coord(left)?;
        let (c2, r2) = parse_cell_coord(right)?;
        Ok(((c1.min(c2), r1.min(r2)), (c1.max(c2), r1.max(r2))))
    } else {
        let coord = parse_cell_coord(trimmed)?;
        Ok((coord, coord))
    }
}

/// `#RRGGBB` 또는 `RRGGBB` 색상을 `(A, R, G, B)` 바이트 튜플로 파싱합니다.
fn parse_hex_argb(hex: &str) -> Result<(u8, u8, u8, u8), AppError> {
    let clean = hex.trim().trim_start_matches('#').to_ascii_uppercase();
    let (a, r, g, b) = if clean.len() == 6 && clean.chars().all(|c| c.is_ascii_hexdigit()) {
        (
            255u8,
            u8::from_str_radix(&clean[0..2], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
            u8::from_str_radix(&clean[2..4], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
            u8::from_str_radix(&clean[4..6], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
        )
    } else if clean.len() == 8 && clean.chars().all(|c| c.is_ascii_hexdigit()) {
        (
            u8::from_str_radix(&clean[0..2], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
            u8::from_str_radix(&clean[2..4], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
            u8::from_str_radix(&clean[4..6], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
            u8::from_str_radix(&clean[6..8], 16).map_err(|_| AppError::ToolXlsxInvalidArg(hex.to_string()))?,
        )
    } else {
        return Err(AppError::ToolXlsxInvalidArg(format!(
            "올바른 16진수 색상(#RRGGBB)이 아닙니다: {hex}"
        )));
    };
    Ok((a, r, g, b))
}

/// `umya_spreadsheet::Color`를 Univer용 `#RRGGBB` 문자열로 변환합니다.
fn color_to_css_hex(color: &umya_spreadsheet::Color) -> Option<String> {
    let argb = color.argb();
    if argb.a == 0 && argb.r == 0 && argb.g == 0 && argb.b == 0 {
        return None;
    }
    Some(format!("#{:02X}{:02X}{:02X}", argb.r, argb.g, argb.b))
}

fn open_calamine_xlsx(path: &Path) -> Result<Xlsx<std::io::BufReader<std::fs::File>>, AppError> {
    if !path.exists() {
        return Err(AppError::ToolNotFound(path.display().to_string()));
    }
    open_workbook::<Xlsx<_>, _>(path)
        .map_err(|e| AppError::ToolXlsxParseFailed(format!("워크북 열기 실패: {e}")))
}

fn resolve_target_sheet_name(
    sheet_names: &[String],
    requested: Option<&str>,
) -> Result<String, AppError> {
    match requested.map(str::trim).filter(|s| !s.is_empty()) {
        Some(name) => {
            if sheet_names.iter().any(|s| s == name) {
                Ok(name.to_string())
            } else {
                Err(AppError::ToolXlsxInvalidArg(format!(
                    "시트 '{name}'을(를) 찾을 수 없습니다. 사용 가능 시트: {}",
                    sheet_names.join(", ")
                )))
            }
        }
        None => sheet_names.first().cloned().ok_or_else(|| {
            AppError::ToolXlsxParseFailed("워크북에 시트가 하나도 없습니다.".to_string())
        }),
    }
}

/// `xlsx_inspect`: 시트 목록, 크기, 헤더, 샘플 N행을 반환합니다.
pub fn inspect_xlsx(path: &Path, sample_rows: usize) -> Result<Value, AppError> {
    let mut workbook = open_calamine_xlsx(path)?;
    let sheet_names = workbook.sheet_names().to_vec();
    let sample_limit = sample_rows.clamp(1, 50);
    let mut sheets_out = Vec::with_capacity(sheet_names.len());

    for name in &sheet_names {
        let range = workbook
            .worksheet_range(name)
            .map_err(|e| AppError::ToolXlsxParseFailed(format!("시트 '{name}' 읽기 실패: {e}")))?;
        let (row_count, col_count) = range.get_size();
        let headers: Vec<String> = range
            .rows()
            .next()
            .map(|r| {
                r.iter()
                    .enumerate()
                    .map(|(i, c)| {
                        let s = calamine_data_to_string(c).trim().to_string();
                        if s.is_empty() {
                            format!("Col{}", i + 1)
                        } else {
                            s
                        }
                    })
                    .collect()
            })
            .unwrap_or_default();

        let samples: Vec<Vec<Value>> = range
            .rows()
            .take(sample_limit + 1)
            .map(|r| r.iter().map(calamine_data_to_json).collect())
            .collect();

        sheets_out.push(json!({
            "name": name,
            "rowCount": row_count,
            "colCount": col_count,
            "headers": headers,
            "sampleRows": samples,
        }));
    }

    Ok(json!({
        "path": path.to_string_lossy(),
        "sheetCount": sheet_names.len(),
        "sheets": sheets_out,
    }))
}

/// `xlsx_read_range`: 특정 시트의 행 범위를 `offset`/`limit` 단위로 조회합니다.
pub fn read_xlsx_range(
    path: &Path,
    sheet: Option<&str>,
    offset: usize,
    limit: usize,
) -> Result<Value, AppError> {
    let mut workbook = open_calamine_xlsx(path)?;
    let sheet_names = workbook.sheet_names().to_vec();
    let target_sheet = resolve_target_sheet_name(&sheet_names, sheet)?;
    let range = workbook.worksheet_range(&target_sheet).map_err(|e| {
        AppError::ToolXlsxParseFailed(format!("시트 '{target_sheet}' 읽기 실패: {e}"))
    })?;

    let (total_rows, total_cols) = range.get_size();
    let safe_limit = limit.clamp(1, 500);
    let headers: Vec<String> = range
        .rows()
        .next()
        .map(|r| {
            r.iter()
                .enumerate()
                .map(|(i, c)| {
                    let s = calamine_data_to_string(c).trim().to_string();
                    if s.is_empty() {
                        format!("Col{}", i + 1)
                    } else {
                        s
                    }
                })
                .collect()
        })
        .unwrap_or_default();

    let rows: Vec<Value> = range
        .rows()
        .enumerate()
        .skip(offset)
        .take(safe_limit)
        .map(|(idx, row)| {
            let cells: Vec<Value> = row.iter().map(calamine_data_to_json).collect();
            json!({
                "rowNumber": idx + 1,
                "cells": cells,
            })
        })
        .collect();

    let has_more = offset.saturating_add(rows.len()) < total_rows;
    Ok(json!({
        "sheet": target_sheet,
        "totalRows": total_rows,
        "totalCols": total_cols,
        "offset": offset,
        "limit": safe_limit,
        "hasMore": has_more,
        "headers": headers,
        "rows": rows,
    }))
}

#[derive(Debug, Clone)]
struct QueryCondition {
    col: String,
    op: String,
    value: Value,
}

fn parse_query_filters(filter: Option<&Value>) -> Result<Vec<QueryCondition>, AppError> {
    let Some(raw) = filter else {
        return Ok(Vec::new());
    };
    if raw.is_null() {
        return Ok(Vec::new());
    }
    if let Some(arr) = raw.as_array() {
        let mut out = Vec::with_capacity(arr.len());
        for item in arr {
            let col = item
                .get("col")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::ToolXlsxInvalidArg("filter 항목에 col 문자열이 필요합니다.".to_string())
                })?
                .to_string();
            let op = item
                .get("op")
                .and_then(|v| v.as_str())
                .unwrap_or("eq")
                .trim()
                .to_ascii_lowercase();
            if !matches!(
                op.as_str(),
                "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains"
            ) {
                return Err(AppError::ToolXlsxInvalidArg(format!(
                    "지원하지 않는 필터 연산자입니다: {op}"
                )));
            }
            let value = item.get("value").cloned().unwrap_or(Value::Null);
            out.push(QueryCondition { col, op, value });
        }
        return Ok(out);
    }
    if let Some(obj) = raw.as_object() {
        return Ok(obj
            .iter()
            .map(|(k, v)| QueryCondition {
                col: k.clone(),
                op: "eq".to_string(),
                value: v.clone(),
            })
            .collect());
    }
    Err(AppError::ToolXlsxInvalidArg(
        "filter는 조건 배열 또는 키-값 객체여야 합니다.".to_string(),
    ))
}

fn value_as_f64(v: &Value) -> Option<f64> {
    if let Some(n) = v.as_f64() {
        return Some(n);
    }
    v.as_str()
        .map(|s| s.trim().replace(',', ""))
        .and_then(|s| s.parse::<f64>().ok())
}

fn value_as_string(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        other => other.to_string(),
    }
}

fn matches_condition(cell: &Value, cond: &QueryCondition) -> bool {
    match cond.op.as_str() {
        "eq" => match (value_as_f64(cell), value_as_f64(&cond.value)) {
            (Some(a), Some(b)) => (a - b).abs() < 1e-9,
            _ => value_as_string(cell).eq_ignore_ascii_case(&value_as_string(&cond.value)),
        },
        "neq" => match (value_as_f64(cell), value_as_f64(&cond.value)) {
            (Some(a), Some(b)) => (a - b).abs() >= 1e-9,
            _ => !value_as_string(cell).eq_ignore_ascii_case(&value_as_string(&cond.value)),
        },
        "contains" => value_as_string(cell)
            .to_lowercase()
            .contains(&value_as_string(&cond.value).to_lowercase()),
        "gt" | "gte" | "lt" | "lte" => match (value_as_f64(cell), value_as_f64(&cond.value)) {
            (Some(a), Some(b)) => match cond.op.as_str() {
                "gt" => a > b,
                "gte" => a >= b,
                "lt" => a < b,
                _ => a <= b,
            },
            _ => {
                let a = value_as_string(cell);
                let b = value_as_string(&cond.value);
                match cond.op.as_str() {
                    "gt" => a > b,
                    "gte" => a >= b,
                    "lt" => a < b,
                    _ => a <= b,
                }
            }
        },
        _ => false,
    }
}

/// `xlsx_query`: 조건 필터링, 컬럼 선택, 정렬, 상한 적용을 수행합니다.
pub fn query_xlsx(
    path: &Path,
    sheet: Option<&str>,
    filter: Option<&Value>,
    select_cols: Option<&[String]>,
    sort_by: Option<&str>,
    sort_order: Option<&str>,
    limit: usize,
) -> Result<Value, AppError> {
    let mut workbook = open_calamine_xlsx(path)?;
    let sheet_names = workbook.sheet_names().to_vec();
    let target_sheet = resolve_target_sheet_name(&sheet_names, sheet)?;
    let range = workbook.worksheet_range(&target_sheet).map_err(|e| {
        AppError::ToolXlsxParseFailed(format!("시트 '{target_sheet}' 읽기 실패: {e}"))
    })?;

    let conditions = parse_query_filters(filter)?;
    let mut rows_iter = range.rows();
    let Some(header_row) = rows_iter.next() else {
        return Ok(json!({
            "sheet": target_sheet,
            "matchedCount": 0,
            "rows": [],
        }));
    };

    let headers: Vec<String> = header_row
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let s = calamine_data_to_string(c).trim().to_string();
            if s.is_empty() {
                format!("Col{}", i + 1)
            } else {
                s
            }
        })
        .collect();

    let header_idx: HashMap<String, usize> = headers
        .iter()
        .enumerate()
        .map(|(i, h)| (h.clone(), i))
        .collect();

    for cond in &conditions {
        if !header_idx.contains_key(&cond.col) {
            return Err(AppError::ToolXlsxInvalidArg(format!(
                "필터 컬럼 '{}'을(를) 시트 '{}'에서 찾을 수 없습니다.",
                cond.col, target_sheet
            )));
        }
    }

    let mut matched: Vec<(usize, Vec<Value>)> = Vec::new();
    for (idx, row) in rows_iter.enumerate() {
        let cells: Vec<Value> = (0..headers.len())
            .map(|c| row.get(c).map(calamine_data_to_json).unwrap_or(Value::Null))
            .collect();
        let ok = conditions.iter().all(|cond| {
            let ci = header_idx[&cond.col];
            matches_condition(&cells[ci], cond)
        });
        if ok {
            matched.push((idx + 2, cells));
        }
    }

    if let Some(sort_col) = sort_by.map(str::trim).filter(|s| !s.is_empty()) {
        let &ci = header_idx.get(sort_col).ok_or_else(|| {
            AppError::ToolXlsxInvalidArg(format!("정렬 컬럼 '{sort_col}'을(를) 찾을 수 없습니다."))
        })?;
        let desc = sort_order
            .map(|s| s.eq_ignore_ascii_case("desc"))
            .unwrap_or(false);
        matched.sort_by(|a, b| {
            let ord = match (value_as_f64(&a.1[ci]), value_as_f64(&b.1[ci])) {
                (Some(na), Some(nb)) => na.partial_cmp(&nb).unwrap_or(std::cmp::Ordering::Equal),
                _ => value_as_string(&a.1[ci]).cmp(&value_as_string(&b.1[ci])),
            };
            if desc { ord.reverse() } else { ord }
        });
    }

    let selected_indices: Vec<(String, usize)> = match select_cols {
        Some(cols) if !cols.is_empty() => {
            let mut list = Vec::with_capacity(cols.len());
            for c in cols {
                let &ci = header_idx.get(c).ok_or_else(|| {
                    AppError::ToolXlsxInvalidArg(format!("선택 컬럼 '{c}'을(를) 찾을 수 없습니다."))
                })?;
                list.push((c.clone(), ci));
            }
            list
        }
        _ => headers.iter().enumerate().map(|(i, h)| (h.clone(), i)).collect(),
    };

    let safe_limit = limit.clamp(1, 1000);
    let total_matched = matched.len();
    let result_rows: Vec<Value> = matched
        .into_iter()
        .take(safe_limit)
        .map(|(row_num, cells)| {
            let mut obj = Map::new();
            obj.insert("_rowNumber".to_string(), json!(row_num));
            for (name, ci) in &selected_indices {
                obj.insert(name.clone(), cells[*ci].clone());
            }
            Value::Object(obj)
        })
        .collect();

    Ok(json!({
        "sheet": target_sheet,
        "totalMatched": total_matched,
        "returnedCount": result_rows.len(),
        "rows": result_rows,
    }))
}

#[derive(Debug, Clone)]
pub struct CellUpdateItem {
    pub cell: String,
    pub value: Value,
}

/// `xlsx_update_cells`: 기존 또는 신규 `.xlsx` 파일의 셀 값/수식을 수정합니다.
pub fn update_xlsx_cells(
    path: &Path,
    sheet: &str,
    updates: &[CellUpdateItem],
) -> Result<Value, AppError> {
    let trimmed_sheet = sheet.trim();
    if trimmed_sheet.is_empty() {
        return Err(AppError::ToolXlsxInvalidArg(
            "시트명(sheet)이 비어 있습니다.".to_string(),
        ));
    }
    if updates.is_empty() {
        return Err(AppError::ToolXlsxInvalidArg(
            "수정할 셀 목록(updates)이 비어 있습니다.".to_string(),
        ));
    }

    if let Some(parent) = path.parent()
        && !parent.exists()
    {
        std::fs::create_dir_all(parent)
            .map_err(|e| AppError::ToolExecutionFailed(format!("상위 디렉토리 생성 실패: {e}")))?;
    }

    let is_new_file = !path.exists();
    let mut book = if is_new_file {
        let mut new_book = umya_spreadsheet::new_file();
        if let Ok(first_ws) = new_book.sheet_mut(0) {
            first_ws.set_name(trimmed_sheet);
        }
        new_book
    } else {
        umya_spreadsheet::reader::xlsx::read(path)
            .map_err(|e| AppError::ToolXlsxParseFailed(format!("워크북 읽기 실패: {e}")))?
    };

    if book.sheet_by_name(trimmed_sheet).is_err() {
        book.new_sheet(trimmed_sheet)
            .map_err(|e| AppError::ToolXlsxInvalidArg(format!("시트 추가 실패: {e}")))?;
    }

    let ws = book.sheet_by_name_mut(trimmed_sheet).map_err(|_| {
        AppError::ToolXlsxInvalidArg(format!("시트 '{trimmed_sheet}'을(를) 열 수 없습니다."))
    })?;

    for item in updates {
        let (col, row) = parse_cell_coord(&item.cell)?;
        let cell_mut = ws.cell_mut((col, row));
        match &item.value {
            Value::Null => {
                cell_mut.set_value("");
            }
            Value::Bool(b) => {
                cell_mut.set_value_bool(*b);
            }
            Value::Number(n) => {
                if let Some(f) = n.as_f64() {
                    cell_mut.set_value_number(f);
                } else {
                    cell_mut.set_value(n.to_string());
                }
            }
            Value::String(s) => {
                if let Some(formula) = s.strip_prefix('=') {
                    cell_mut.set_formula(formula);
                } else {
                    cell_mut.set_value(s);
                }
            }
            other => {
                cell_mut.set_value(other.to_string());
            }
        }
    }

    umya_spreadsheet::writer::xlsx::write(&book, path)
        .map_err(|e| AppError::ToolExecutionFailed(format!(".xlsx 저장 실패: {e}")))?;

    Ok(json!({
        "path": path.to_string_lossy(),
        "sheet": trimmed_sheet,
        "updatedCount": updates.len(),
        "createdNewFile": is_new_file,
    }))
}

#[derive(Debug, Clone, Default)]
pub struct XlsxFormatStyle {
    pub bg_color: Option<String>,
    pub font_color: Option<String>,
    pub bold: Option<bool>,
    pub number_format: Option<String>,
    pub auto_fit_cols: Option<bool>,
    pub freeze_header: Option<bool>,
}

/// `xlsx_format`: 셀 범위 서식, 열 너비 자동 맞춤, 첫 행 틀 고정을 적용합니다.
pub fn format_xlsx(
    path: &Path,
    sheet: Option<&str>,
    range_str: Option<&str>,
    style: &XlsxFormatStyle,
) -> Result<Value, AppError> {
    if !path.exists() {
        return Err(AppError::ToolNotFound(path.display().to_string()));
    }

    let mut book = umya_spreadsheet::reader::xlsx::read(path)
        .map_err(|e| AppError::ToolXlsxParseFailed(format!("워크북 읽기 실패: {e}")))?;

    let sheet_names: Vec<String> = book
        .sheet_collection()
        .iter()
        .map(|s| s.name().to_string())
        .collect();
    let target_sheet = resolve_target_sheet_name(&sheet_names, sheet)?;

    let ws = book.sheet_by_name_mut(&target_sheet).map_err(|_| {
        AppError::ToolXlsxInvalidArg(format!("시트 '{target_sheet}'을(를) 찾을 수 없습니다."))
    })?;

    let bg_argb = style
        .bg_color
        .as_deref()
        .map(parse_hex_argb)
        .transpose()?;
    let font_argb = style
        .font_color
        .as_deref()
        .map(parse_hex_argb)
        .transpose()?;

    let (max_col, max_row) = ws.highest_column_and_row();
    let ((c1, r1), (c2, r2)) = match range_str.map(str::trim).filter(|s| !s.is_empty()) {
        Some(r) => parse_range_coords(r)?,
        None => ((1, 1), (max_col.max(1), max_row.max(1))),
    };

    let has_cell_style = bg_argb.is_some()
        || font_argb.is_some()
        || style.bold.is_some()
        || style.number_format.is_some();

    let mut styled_cells = 0usize;
    if has_cell_style {
        for r in r1..=r2 {
            for c in c1..=c2 {
                let st = ws.style_mut((c, r));
                if let Some(bg) = bg_argb {
                    st.set_background_color(format!("{:02X}{:02X}{:02X}{:02X}", bg.0, bg.1, bg.2, bg.3));
                }
                if let Some(fc) = font_argb {
                    st.font_mut().color_mut().set_argb(fc);
                }
                if let Some(bold) = style.bold {
                    st.font_mut().set_bold(bold);
                }
                if let Some(ref fmt) = style.number_format {
                    st.number_format_mut().set_format_code(fmt);
                }
                styled_cells += 1;
            }
        }
    }

    if style.auto_fit_cols.unwrap_or(false) && max_col > 0 {
        for c in 1..=max_col {
            let mut max_width: usize = 8;
            for r in 1..=max_row {
                if let Some(cell) = ws.cell((c, r)) {
                    let val_str = cell.value();
                    let display_len = val_str.chars().count();
                    let weighted = display_len + val_str.chars().filter(|ch| !ch.is_ascii()).count();
                    if weighted > max_width {
                        max_width = weighted;
                    }
                }
            }
            let width = ((max_width as f64) * 1.15 + 3.0).clamp(10.0, 52.0);
            let col_letter = col_index_to_letter(c);
            ws.column_dimension_mut(&col_letter).set_width(width);
        }
    }

    if let Some(freeze) = style.freeze_header {
        let views = ws.sheet_views_mut();
        if views.sheet_view_list().is_empty() {
            views.add_sheet_view_list_mut(umya_spreadsheet::structs::SheetView::default());
        }
        if let Some(view) = views.sheet_view_list_mut().first_mut() {
            if freeze {
                let mut pane = umya_spreadsheet::structs::Pane::default();
                pane.set_vertical_split(0.0);
                pane.set_horizontal_split(1.0);
                pane.set_top_left_cell(umya_spreadsheet::structs::Coordinate::default());
                pane.top_left_cell_mut().set_coordinate("A2");
                pane.set_state(PaneStateValues::Frozen);
                view.set_pane(pane);
            } else {
                *view = umya_spreadsheet::structs::SheetView::default();
            }
        }
    }

    umya_spreadsheet::writer::xlsx::write(&book, path)
        .map_err(|e| AppError::ToolExecutionFailed(format!(".xlsx 서식 저장 실패: {e}")))?;

    Ok(json!({
        "path": path.to_string_lossy(),
        "sheet": target_sheet,
        "styledCells": styled_cells,
        "autoFitCols": style.auto_fit_cols.unwrap_or(false),
        "freezeHeader": style.freeze_header,
    }))
}

fn format_sql_literal(v: &Value) -> String {
    match v {
        Value::Null => "NULL".to_string(),
        Value::Bool(b) => {
            if *b {
                "TRUE".to_string()
            } else {
                "FALSE".to_string()
            }
        }
        Value::Number(n) => n.to_string(),
        Value::String(s) => {
            if s.is_empty() {
                "NULL".to_string()
            } else {
                format!("'{}'", s.replace('\'', "''"))
            }
        }
        other => format!("'{}'", other.to_string().replace('\'', "''")),
    }
}

fn sanitize_sql_ident(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::ToolXlsxInvalidArg(
            "SQL 식별자(테이블/컬럼명)가 비어 있습니다.".to_string(),
        ));
    }
    if trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        Ok(trimmed.to_string())
    } else {
        Ok(format!("\"{}\"", trimmed.replace('"', "\"\"")))
    }
}

/// `xlsx_export_sql`: 시트 데이터를 이스케이프된 `INSERT`/`UPSERT` SQL 문으로 변환합니다.
#[allow(clippy::too_many_arguments)]
pub fn export_xlsx_sql(
    path: &Path,
    sheet: Option<&str>,
    table: &str,
    mapping: Option<&Value>,
    mode: Option<&str>,
    dialect: Option<&str>,
    conflict_cols: Option<&[String]>,
) -> Result<(String, usize, String), AppError> {
    let safe_table = sanitize_sql_ident(table)?;
    let mut workbook = open_calamine_xlsx(path)?;
    let sheet_names = workbook.sheet_names().to_vec();
    let target_sheet = resolve_target_sheet_name(&sheet_names, sheet)?;
    let range = workbook.worksheet_range(&target_sheet).map_err(|e| {
        AppError::ToolXlsxParseFailed(format!("시트 '{target_sheet}' 읽기 실패: {e}"))
    })?;

    let mut rows_iter = range.rows();
    let Some(header_row) = rows_iter.next() else {
        return Err(AppError::ToolXlsxInvalidArg(format!(
            "시트 '{target_sheet}'에 헤더 행이 없습니다."
        )));
    };

    let headers: Vec<String> = header_row
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let s = calamine_data_to_string(c).trim().to_string();
            if s.is_empty() {
                format!("Col{}", i + 1)
            } else {
                s
            }
        })
        .collect();
    let header_idx: HashMap<String, usize> = headers
        .iter()
        .enumerate()
        .map(|(i, h)| (h.clone(), i))
        .collect();

    let col_pairs: Vec<(usize, String)> = match mapping {
        Some(Value::Object(obj)) if !obj.is_empty() => {
            let mut pairs = Vec::with_capacity(obj.len());
            for (xlsx_col, sql_val) in obj {
                let &idx = header_idx.get(xlsx_col).ok_or_else(|| {
                    AppError::ToolXlsxInvalidArg(format!(
                        "매핑의 원본 컬럼 '{xlsx_col}'을(를) 찾을 수 없습니다."
                    ))
                })?;
                let sql_col = sql_val
                    .as_str()
                    .map(sanitize_sql_ident)
                    .transpose()?
                    .ok_or_else(|| {
                        AppError::ToolXlsxInvalidArg(format!(
                            "매핑 대상 컬럼명이 문자열이 아닙니다: {xlsx_col}"
                        ))
                    })?;
                pairs.push((idx, sql_col));
            }
            pairs
        }
        _ => {
            let mut pairs = Vec::with_capacity(headers.len());
            for (i, h) in headers.iter().enumerate() {
                pairs.push((i, sanitize_sql_ident(h)?));
            }
            pairs
        }
    };

    let is_upsert = mode
        .map(|m| m.eq_ignore_ascii_case("upsert"))
        .unwrap_or(false);
    let is_mysql = dialect
        .map(|d| d.eq_ignore_ascii_case("mysql"))
        .unwrap_or(false);

    let sql_cols: Vec<String> = col_pairs.iter().map(|(_, s)| s.clone()).collect();
    let cols_joined = sql_cols.join(", ");

    let conflict_list: Vec<String> = if is_upsert && !is_mysql {
        match conflict_cols {
            Some(cols) if !cols.is_empty() => cols
                .iter()
                .map(|c| sanitize_sql_ident(c))
                .collect::<Result<Vec<_>, _>>()?,
            _ => vec![sql_cols[0].clone()],
        }
    } else {
        Vec::new()
    };

    let mut statements = Vec::new();
    for row in rows_iter {
        if row.iter().all(|c| matches!(c, Data::Empty)) {
            continue;
        }
        let values_joined = col_pairs
            .iter()
            .map(|(idx, _)| {
                let val = row.get(*idx).map(calamine_data_to_json).unwrap_or(Value::Null);
                format_sql_literal(&val)
            })
            .collect::<Vec<_>>()
            .join(", ");

        if !is_upsert {
            statements.push(format!(
                "INSERT INTO {safe_table} ({cols_joined}) VALUES ({values_joined});"
            ));
        } else if is_mysql {
            let updates = sql_cols
                .iter()
                .map(|c| format!("{c} = VALUES({c})"))
                .collect::<Vec<_>>()
                .join(", ");
            statements.push(format!(
                "INSERT INTO {safe_table} ({cols_joined}) VALUES ({values_joined}) ON DUPLICATE KEY UPDATE {updates};"
            ));
        } else {
            let update_cols: Vec<String> = sql_cols
                .iter()
                .filter(|c| !conflict_list.contains(c))
                .map(|c| format!("{c} = EXCLUDED.{c}"))
                .collect();
            let conflict_joined = conflict_list.join(", ");
            if update_cols.is_empty() {
                statements.push(format!(
                    "INSERT INTO {safe_table} ({cols_joined}) VALUES ({values_joined}) ON CONFLICT ({conflict_joined}) DO NOTHING;"
                ));
            } else {
                statements.push(format!(
                    "INSERT INTO {safe_table} ({cols_joined}) VALUES ({values_joined}) ON CONFLICT ({conflict_joined}) DO UPDATE SET {};",
                    update_cols.join(", ")
                ));
            }
        }
    }

    let row_count = statements.len();
    Ok((statements.join("\n"), row_count, target_sheet))
}

/// `.xlsx` 파일을 Univer `IWorkbookData` 호환 JSON과 상한 절단 여부(`truncated`)로 변환합니다.
pub fn build_univer_workbook_from_xlsx(path: &Path) -> Result<(Value, bool), AppError> {
    let mut cal_book = open_calamine_xlsx(path)?;
    let umya_book = umya_spreadsheet::reader::xlsx::read(path).ok();
    let sheet_names = cal_book.sheet_names().to_vec();

    let mut styles_map: BTreeMap<String, Value> = BTreeMap::new();
    let mut style_lookup: HashMap<String, String> = HashMap::new();
    let mut sheet_order = Vec::with_capacity(sheet_names.len());
    let mut sheets_obj = Map::new();
    let mut any_truncated = false;

    for (idx, sheet_name) in sheet_names.iter().enumerate() {
        let sheet_id = format!("sheet-{idx}");
        sheet_order.push(Value::String(sheet_id.clone()));

        let cal_range = cal_book.worksheet_range(sheet_name).map_err(|e| {
            AppError::ToolXlsxParseFailed(format!("시트 '{sheet_name}' 읽기 실패: {e}"))
        })?;
        let (cal_start_r, cal_start_c) = cal_range.start().unwrap_or((0, 0));
        let (cal_end_r, cal_end_c) = cal_range.end().unwrap_or((0, 0));
        let umya_ws = umya_book
            .as_ref()
            .and_then(|b| b.sheet_by_name(sheet_name).ok());

        let (umya_cols, umya_rows) = umya_ws
            .map(|ws| ws.highest_column_and_row())
            .unwrap_or((0, 0));
        let cal_abs_rows = if cal_range.is_empty() {
            0
        } else {
            cal_end_r as usize + 1
        };
        let cal_abs_cols = if cal_range.is_empty() {
            0
        } else {
            cal_end_c as usize + 1
        };
        let total_rows = cal_abs_rows.max(umya_rows as usize);
        let total_cols = cal_abs_cols.max(umya_cols as usize);
        let capped_rows = total_rows.min(PREVIEW_XLSX_MAX_ROWS);
        let capped_cols = total_cols.min(PREVIEW_XLSX_MAX_COLS);
        if total_rows > PREVIEW_XLSX_MAX_ROWS || total_cols > PREVIEW_XLSX_MAX_COLS {
            any_truncated = true;
        }

        let mut cal_cells: BTreeMap<(usize, usize), &Data> = BTreeMap::new();
        for (rel_r, rel_c, cell) in cal_range.used_cells() {
            let abs_r = cal_start_r as usize + rel_r;
            let abs_c = cal_start_c as usize + rel_c;
            if abs_r < capped_rows && abs_c < capped_cols {
                cal_cells.insert((abs_r, abs_c), cell);
            }
        }

        let mut umya_cells: BTreeMap<(usize, usize), &umya_spreadsheet::Cell> = BTreeMap::new();
        if let Some(ws) = umya_ws {
            for cell in ws.cells_sorted() {
                let r_num = cell.coordinate().row_num() as usize;
                let c_num = cell.coordinate().col_num() as usize;
                if r_num > 0 && c_num > 0 {
                    let abs_r = r_num - 1;
                    let abs_c = c_num - 1;
                    if abs_r < capped_rows && abs_c < capped_cols {
                        umya_cells.insert((abs_r, abs_c), cell);
                    }
                }
            }
        }

        let mut all_coords: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
        for &(r, c) in cal_cells.keys().chain(umya_cells.keys()) {
            all_coords.entry(r).or_default().push(c);
        }

        let mut cell_data = Map::new();
        for (abs_r, mut cols) in all_coords {
            cols.sort_unstable();
            cols.dedup();
            let mut row_map = Map::new();

            for abs_c in cols {
                let (v_opt, t_opt) = match cal_cells.get(&(abs_r, abs_c)).copied() {
                    Some(Data::String(s)) => (Some(Value::String(s.clone())), Some(1)),
                    Some(Data::Int(i)) => (Some(json!(*i)), Some(2)),
                    Some(Data::Float(f)) => (Some(json!(*f)), Some(2)),
                    Some(Data::Bool(b)) => (Some(json!(*b)), Some(3)),
                    Some(Data::DateTime(dt)) => (Some(Value::String(dt.to_string())), Some(1)),
                    Some(Data::DateTimeIso(s) | Data::DurationIso(s)) => {
                        (Some(Value::String(s.clone())), Some(1))
                    }
                    Some(Data::Error(e)) => (Some(Value::String(format!("#{e:?}"))), Some(1)),
                    Some(Data::Empty) | None => (None, None),
                };

                let umya_cell = umya_cells.get(&(abs_r, abs_c)).copied();
                let formula_opt = umya_cell.and_then(|cell_ref| {
                    if !cell_ref.is_formula() {
                        return None;
                    }
                    let raw_f = cell_ref.formula().trim();
                    if raw_f.is_empty() {
                        None
                    } else if raw_f.starts_with('=') {
                        Some(raw_f.to_string())
                    } else {
                        Some(format!("={raw_f}"))
                    }
                });

                let style_id = umya_cell.and_then(|cell_ref| {
                    let st = cell_ref.style();
                    let mut st_obj = Map::new();

                    if let Some(fill) = st.fill()
                        && let Some(pattern) = fill.pattern_fill()
                        && let Some(fg) = pattern.foreground_color()
                        && let Some(rgb) = color_to_css_hex(fg)
                        && rgb != "#000000"
                    {
                        st_obj.insert("bg".to_string(), json!({ "rgb": rgb }));
                    }
                    if let Some(font) = st.font() {
                        if font.bold() {
                            st_obj.insert("bl".to_string(), json!(1));
                        }
                        if let Some(rgb) = color_to_css_hex(font.color())
                            && rgb != "#000000"
                        {
                            st_obj.insert("cl".to_string(), json!({ "rgb": rgb }));
                        }
                    }
                    if let Some(nf) = st.number_format() {
                        let code = nf.format_code();
                        if !code.is_empty() && code != "General" {
                            st_obj.insert("n".to_string(), json!({ "pattern": code }));
                        }
                    }

                    if st_obj.is_empty() {
                        return None;
                    }
                    let key = Value::Object(st_obj.clone()).to_string();
                    if let Some(existing) = style_lookup.get(&key) {
                        return Some(existing.clone());
                    }
                    let new_sid = format!("s{}", style_lookup.len() + 1);
                    style_lookup.insert(key, new_sid.clone());
                    styles_map.insert(new_sid.clone(), Value::Object(st_obj));
                    Some(new_sid)
                });

                if v_opt.is_none() && formula_opt.is_none() && style_id.is_none() {
                    continue;
                }

                let mut cell_obj = Map::new();
                if let Some(v) = v_opt {
                    cell_obj.insert("v".to_string(), v);
                }
                if let Some(t) = t_opt {
                    cell_obj.insert("t".to_string(), json!(t));
                }
                if let Some(f) = formula_opt {
                    cell_obj.insert("f".to_string(), Value::String(f));
                }
                if let Some(sid) = style_id {
                    cell_obj.insert("s".to_string(), Value::String(sid));
                }
                row_map.insert(abs_c.to_string(), Value::Object(cell_obj));
            }
            if !row_map.is_empty() {
                cell_data.insert(abs_r.to_string(), Value::Object(row_map));
            }
        }

        let mut col_data = Map::new();
        let mut freeze_obj = json!({
            "xSplit": 0,
            "ySplit": 0,
            "startRow": 0,
            "startColumn": 0,
        });

        if let Some(ws) = umya_ws {
            for c_idx in 0..capped_cols {
                let letter = col_index_to_letter((c_idx + 1) as u32);
                if let Some(dim) = ws.column_dimension(&letter) {
                    let w = dim.width();
                    if w > 0.0 {
                        let px = (w * 7.5).clamp(48.0, 420.0).round();
                        col_data.insert(c_idx.to_string(), json!({ "w": px }));
                    }
                }
            }
            if let Some(view) = ws.sheets_views().sheet_view_list().first()
                && let Some(pane) = view.pane()
            {
                let x_split = (pane.vertical_split() as i64).max(0);
                let y_split = (pane.horizontal_split() as i64).max(0);
                if x_split > 0 || y_split > 0 {
                    freeze_obj = json!({
                        "xSplit": x_split,
                        "ySplit": y_split,
                        "startRow": y_split,
                        "startColumn": x_split,
                    });
                }
            }
        }

        sheets_obj.insert(
            sheet_id.clone(),
            json!({
                "id": sheet_id,
                "name": sheet_name,
                "rowCount": capped_rows.max(30),
                "columnCount": capped_cols.max(12),
                "freeze": freeze_obj,
                "columnData": col_data,
                "cellData": cell_data,
            }),
        );
    }

    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "workbook.xlsx".to_string());

    let workbook_data = json!({
        "id": format!("vellum-wb-{}", file_name),
        "name": file_name,
        "appVersion": "3.0.0",
        "locale": "enUS",
        "styles": styles_map,
        "sheetOrder": sheet_order,
        "sheets": sheets_obj,
    });

    Ok((workbook_data, any_truncated))
}
