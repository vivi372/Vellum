// RFC-4180 CSV 파싱, 필터/정렬, 1,000행 단위 페이지네이션 및 하이라이트 매칭 헬퍼

import type { PreviewHighlight } from "../types/preview";

export const CSV_PAGE_SIZE = 1000;

export interface CsvSortConfig {
  colIndex: number | null;
  direction: "asc" | "desc";
}

export interface CsvRowEntry {
  row: string[];
  /** 1-based 데이터 행 번호 (# 인덱스) */
  rowNumber: number;
  /** 1-based 원본 파일 줄 번호 (헤더=1, 첫 데이터 행=2) */
  fileLineNumber: number;
}

/**
 * RFC-4180 규격에 맞춰 CSV 문자열을 헤더와 정규화된 행 배열로 파싱합니다.
 */
export function parseCsvContent(rawText: string): {
  headers: string[];
  rows: string[][];
} {
  if (!rawText || typeof rawText !== "string") {
    return { headers: [], rows: [] };
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < rawText.length; i += 1) {
    const char = rawText[i];
    const nextChar = rawText[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (char === "\r" && nextChar === "\n") {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i += 1;
    } else if (char === "\n" || char === "\r") {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += char;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell !== ""));
  if (nonEmptyRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmptyRows[0];
  const dataRows = nonEmptyRows.slice(1).map((r) => {
    const normalized = [...r];
    while (normalized.length < headers.length) {
      normalized.push("");
    }
    return normalized.slice(0, headers.length);
  });

  return { headers, rows: dataRows };
}

/**
 * 검색 필터 및 숫자/문자열 자동 판별 정렬을 적용한 CSV 행 엔트리 목록을 반환합니다.
 */
export function filterAndSortCsvRows(
  rows: string[][],
  filterQuery: string,
  sortConfig: CsvSortConfig
): CsvRowEntry[] {
  const indexed: CsvRowEntry[] = rows.map((row, idx) => ({
    row,
    rowNumber: idx + 1,
    fileLineNumber: idx + 2,
  }));

  const trimmed = filterQuery.trim().toLowerCase();
  const filtered = trimmed
    ? indexed.filter((entry) =>
        entry.row.some((cell) => cell.toLowerCase().includes(trimmed))
      )
    : indexed;

  if (sortConfig.colIndex === null) {
    return filtered;
  }

  const colIdx = sortConfig.colIndex;
  return [...filtered].sort((a, b) => {
    const valA = a.row[colIdx] ?? "";
    const valB = b.row[colIdx] ?? "";
    const numA = Number(valA.replace(/[,%$]/g, ""));
    const numB = Number(valB.replace(/[,%$]/g, ""));
    const bothNumeric =
      valA !== "" && valB !== "" && !Number.isNaN(numA) && !Number.isNaN(numB);

    const cmp = bothNumeric ? numA - numB : valA.localeCompare(valB, "ko");
    return sortConfig.direction === "asc" ? cmp : -cmp;
  });
}

/**
 * `open_preview` 하이라이트 대상 행 집합과 최초 매칭 페이지(0-based)를 계산합니다.
 */
export function computeCsvHighlightMatches(
  entries: CsvRowEntry[],
  highlight?: PreviewHighlight,
  pageSize: number = CSV_PAGE_SIZE
): {
  matchedRowNumbers: Set<number>;
  firstMatchRowNumber: number | null;
  targetPage: number | null;
} {
  const matchedRowNumbers = new Set<number>();
  if (!highlight) {
    return { matchedRowNumbers, firstMatchRowNumber: null, targetPage: null };
  }

  const hasLineRange =
    highlight.startLine !== undefined && highlight.startLine > 0;
  const startLine = highlight.startLine ?? 0;
  const endLine = highlight.endLine ?? startLine;
  const trimmedQuery = highlight.query?.trim().toLowerCase() ?? "";

  let firstMatchIndex = -1;
  let firstMatchRowNumber: number | null = null;

  entries.forEach((entry, idx) => {
    const inLineRange =
      hasLineRange &&
      entry.fileLineNumber >= startLine &&
      entry.fileLineNumber <= endLine;
    const matchesQuery =
      Boolean(trimmedQuery) &&
      entry.row.some((cell) => cell.toLowerCase().includes(trimmedQuery));

    if (inLineRange || matchesQuery) {
      matchedRowNumbers.add(entry.rowNumber);
      if (firstMatchIndex === -1) {
        firstMatchIndex = idx;
        firstMatchRowNumber = entry.rowNumber;
      }
    }
  });

  const targetPage =
    firstMatchIndex >= 0 ? Math.floor(firstMatchIndex / pageSize) : null;
  return { matchedRowNumbers, firstMatchRowNumber, targetPage };
}
