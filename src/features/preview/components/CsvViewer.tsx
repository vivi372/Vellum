// .csv 프리뷰 뷰어 (제공된 CsvPreviewView 디자인 기반 + 1,000행 페이지네이션·truncated 배너·highlight 연동)

import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUpDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import {
  CSV_PAGE_SIZE,
  computeCsvHighlightMatches,
  filterAndSortCsvRows,
  parseCsvContent,
  type CsvRowEntry,
  type CsvSortConfig,
} from "../helpers/csvPreviewHelper";
import type { PreviewHighlight } from "../types/preview";

interface CsvViewerProps {
  fileName: string;
  relativePath?: string;
  content: string;
  truncated?: boolean;
  highlight?: PreviewHighlight;
}

interface CsvHeaderCellProps {
  header: string;
  colIndex: number;
  sortConfig: CsvSortConfig;
  onToggleSort: (colIndex: number) => void;
}

const CsvHeaderCell: React.FC<CsvHeaderCellProps> = ({
  header,
  colIndex,
  sortConfig,
  onToggleSort,
}) => {
  const isSorted = sortConfig.colIndex === colIndex;
  const sortLabelClass = isSorted
    ? "text-[var(--v-accent,#4F46E5)] font-semibold"
    : "text-[var(--v-faint,#64748B)]";
  const sortArrow = sortConfig.direction === "asc" ? "↑" : "↓";

  return (
    <th
      onClick={() => onToggleSort(colIndex)}
      className="px-3.5 py-2.5 border-r last:border-r-0 border-b border-[var(--v-border,#E4E4E0)] text-[11px] font-medium text-[var(--v-ink,#0F172A)] whitespace-nowrap cursor-pointer hover:bg-[var(--v-subtle,#F3F3F0)] transition-colors duration-150 select-none"
    >
      <div className="flex items-center justify-between gap-2">
        <span>{header}</span>
        <span className={`text-[10px] ${sortLabelClass}`}>
          {isSorted ? sortArrow : <ArrowUpDown className="w-3 h-3" />}
        </span>
      </div>
    </th>
  );
};

function renderCsvCellContent(cell: string, query: string): React.ReactNode {
  const trimmedQuery = query.trim();
  if (trimmedQuery) {
    const idx = cell.toLowerCase().indexOf(trimmedQuery.toLowerCase());
    if (idx !== -1) {
      return (
        <>
          {cell.slice(0, idx)}
          <mark className="bg-yellow-300 text-slate-950 px-0.5 rounded-none">
            {cell.slice(idx, idx + trimmedQuery.length)}
          </mark>
          {cell.slice(idx + trimmedQuery.length)}
        </>
      );
    }
  }

  if (cell === "CACHE_HIT" || cell === "Enabled" || cell === "READY") {
    return (
      <span className="text-[var(--v-emerald,#047857)] font-medium">{cell}</span>
    );
  }
  if (
    cell === "COLD_START" ||
    cell === "CHECKPOINT_TRIM" ||
    cell === "IN_PROGRESS"
  ) {
    return (
      <span className="text-[var(--v-accent,#4F46E5)] font-medium">{cell}</span>
    );
  }
  return cell || <span className="text-[var(--v-faint,#64748B)]">—</span>;
}

interface CsvDataRowProps {
  entry: CsvRowEntry;
  isHighlighted: boolean;
  isFirstMatch: boolean;
  highlightQuery: string;
  firstMatchRef: React.RefObject<HTMLTableRowElement | null>;
}

const CsvDataRow: React.FC<CsvDataRowProps> = ({
  entry,
  isHighlighted,
  isFirstMatch,
  highlightQuery,
  firstMatchRef,
}) => {
  const rowClass = isHighlighted
    ? "bg-yellow-200/35"
    : "hover:bg-[var(--v-subtle,#F3F3F0)]/60";

  return (
    <tr
      ref={isFirstMatch ? firstMatchRef : undefined}
      data-highlighted={isHighlighted ? "true" : "false"}
      className={`transition-colors duration-100 ${rowClass}`}
    >
      <td className="px-3 py-2 border-r border-b border-[var(--v-border,#E4E4E0)] text-[11px] text-[var(--v-muted,#475569)] text-right select-none bg-[var(--v-canvas,#FAFAF9)]/40">
        {entry.rowNumber}
      </td>
      {entry.row.map((cell, cIdx) => (
        <td
          key={cIdx}
          className="px-3.5 py-2 border-r last:border-r-0 border-b border-[var(--v-border,#E4E4E0)] text-[var(--v-ink,#0F172A)] whitespace-nowrap"
        >
          {renderCsvCellContent(cell, isHighlighted ? highlightQuery : "")}
        </td>
      ))}
    </tr>
  );
};

/**
 * `.csv` 데이터를 1,000행 단위 페이지네이션 테이블 또는 RAW 텍스트로 렌더링하며
 * 정렬, 실시간 필터, `truncated` 안내 및 `open_preview` 하이라이트 자동 이동을 지원합니다.
 */
export const CsvViewer: React.FC<CsvViewerProps> = ({
  fileName,
  relativePath,
  content,
  truncated = false,
  highlight,
}) => {
  const [viewMode, setViewMode] = useState<"table" | "raw">("table");
  const [filterQuery, setFilterQuery] = useState("");
  const [sortConfig, setSortConfig] = useState<CsvSortConfig>({
    colIndex: null,
    direction: "asc",
  });
  const [currentPage, setCurrentPage] = useState(0);
  const firstMatchRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    setFilterQuery("");
    setSortConfig({ colIndex: null, direction: "asc" });
    setCurrentPage(0);
  }, [fileName, relativePath, content]);

  const { headers, rows } = useMemo(() => parseCsvContent(content), [content]);

  const sortedEntries = useMemo(
    () => filterAndSortCsvRows(rows, filterQuery, sortConfig),
    [rows, filterQuery, sortConfig]
  );

  const totalPages = Math.max(1, Math.ceil(sortedEntries.length / CSV_PAGE_SIZE));

  useEffect(() => {
    if (currentPage >= totalPages) {
      setCurrentPage(Math.max(0, totalPages - 1));
    }
  }, [currentPage, totalPages]);

  const { matchedRowNumbers, firstMatchRowNumber, targetPage } = useMemo(
    () => computeCsvHighlightMatches(sortedEntries, highlight, CSV_PAGE_SIZE),
    [sortedEntries, highlight]
  );

  useEffect(() => {
    if (targetPage !== null) {
      setViewMode("table");
      setCurrentPage(targetPage);
    }
  }, [targetPage, highlight]);

  useEffect(() => {
    if (highlight && firstMatchRef.current) {
      firstMatchRef.current.scrollIntoView?.({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [highlight, currentPage, sortedEntries]);

  const pagedEntries = useMemo(() => {
    const start = currentPage * CSV_PAGE_SIZE;
    return sortedEntries.slice(start, start + CSV_PAGE_SIZE);
  }, [sortedEntries, currentPage]);

  const handleToggleSort = (colIndex: number) => {
    setSortConfig((prev) => {
      if (prev.colIndex !== colIndex) return { colIndex, direction: "asc" };
      if (prev.direction === "asc") return { colIndex, direction: "desc" };
      return { colIndex: null, direction: "asc" };
    });
    setCurrentPage(0);
  };

  const handleFilterChange = (value: string) => {
    setFilterQuery(value);
    setCurrentPage(0);
  };

  const highlightQuery = highlight?.query?.trim() ?? "";
  const isRawMode = viewMode === "raw";
  const isEmptyTable = !isRawMode && headers.length === 0;
  const isTableMode = !isRawMode && headers.length > 0;

  return (
    <div className="h-full w-full flex flex-col bg-[var(--v-paper,#FFFFFF)] text-[var(--v-ink,#0F172A)] overflow-hidden">
      {/* 상단 문서 경로 및 출처 헤더 */}
      <div className="px-6 pt-5 pb-3 border-b border-[var(--v-border,#E4E4E0)] bg-[var(--v-paper,#FFFFFF)] shrink-0">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--v-muted,#475569)] flex items-center justify-between gap-2">
          <span className="truncate">
            CSV TABLE PREVIEW · {relativePath || fileName}
          </span>
          <span className="text-[var(--v-emerald,#047857)] shrink-0">
            DIRECT RUST READ · NO AI
          </span>
        </div>
      </div>

      {/* 대용량 상한 절단 안내 배너 */}
      {truncated && (
        <div
          role="status"
          className="px-6 py-2 bg-amber-500/10 border-b border-amber-500/30 flex items-center gap-2 font-mono text-[11px] text-amber-700 dark:text-amber-300 shrink-0"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            대용량 CSV 파일(2MB 안전 상한)의 앞부분만 표시 중입니다.
          </span>
        </div>
      )}

      {/* 행/열 카운터, 검색 필터, TABLE/RAW 전환 툴바 */}
      <div className="px-6 py-2.5 border-b border-[var(--v-border,#E4E4E0)] bg-[var(--v-canvas,#FAFAF9)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-[11px] text-[var(--v-ink,#0F172A)] shrink-0">
            {sortedEntries.length}
            {filterQuery ? ` / ${rows.length}` : ""} ROWS · {headers.length} COLS
          </span>

          {viewMode === "table" && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[var(--v-paper,#FFFFFF)] border border-[var(--v-border,#E4E4E0)] focus-within:border-[var(--v-border-hover,#B8B8B2)] rounded-none">
              <Search className="w-3 h-3 text-[var(--v-muted,#475569)] shrink-0" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => handleFilterChange(e.target.value)}
                placeholder="행 필터링..."
                className="w-32 sm:w-44 bg-transparent font-mono text-[11.5px] text-[var(--v-ink,#0F172A)] placeholder:text-[var(--v-faint,#64748B)] outline-none"
              />
              {filterQuery && (
                <button
                  type="button"
                  onClick={() => handleFilterChange("")}
                  className="text-[var(--v-muted,#475569)] hover:text-[var(--v-ink,#0F172A)]"
                  aria-label="필터 초기화"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* TABLE / RAW 모드 전환 버튼 */}
        <div className="flex items-center border border-[var(--v-border,#E4E4E0)] bg-[var(--v-paper,#FFFFFF)] rounded-none shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.04em] transition-colors duration-150 ${
              viewMode === "table"
                ? "bg-[var(--v-btn-primary-bg,#0F172A)] text-[var(--v-btn-primary-text,#FFFFFF)]"
                : "text-[var(--v-muted,#475569)] hover:text-[var(--v-ink,#0F172A)]"
            }`}
          >
            TABLE
          </button>
          <button
            type="button"
            onClick={() => setViewMode("raw")}
            className={`px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.04em] border-l border-[var(--v-border,#E4E4E0)] transition-colors duration-150 ${
              viewMode === "raw"
                ? "bg-[var(--v-btn-primary-bg,#0F172A)] text-[var(--v-btn-primary-text,#FFFFFF)]"
                : "text-[var(--v-muted,#475569)] hover:text-[var(--v-ink,#0F172A)]"
            }`}
          >
            RAW
          </button>
        </div>
      </div>

      {/* 본문 영역: RAW 코드 뷰 또는 정렬/필터/페이지네이션 그리드 테이블 */}
      {isRawMode && (
        <div className="flex-1 overflow-auto p-6 bg-[var(--v-paper,#FFFFFF)]">
          <pre className="p-4 bg-[var(--v-canvas,#FAFAF9)] border border-[var(--v-border,#E4E4E0)] rounded-none font-mono text-[12.5px] leading-relaxed text-[var(--v-ink,#0F172A)] overflow-x-auto">
            <code>{content}</code>
          </pre>
        </div>
      )}

      {isEmptyTable && (
        <div className="flex-1 flex items-center justify-center p-8 font-mono text-[12px] text-[var(--v-muted,#475569)]">
          EMPTY CSV DATASET
        </div>
      )}

      {isTableMode && (
        <>
          <div className="flex-1 overflow-auto bg-[var(--v-paper,#FFFFFF)]">
            <table className="w-full border-collapse text-left font-mono text-[12px] tabular-nums">
              <thead className="sticky top-0 z-10 bg-[var(--v-canvas,#FAFAF9)]">
                <tr>
                  <th className="w-11 px-3 py-2.5 border-r border-b border-[var(--v-border,#E4E4E0)] text-[10.5px] font-medium text-[var(--v-muted,#475569)] text-right select-none">
                    #
                  </th>
                  {headers.map((header, idx) => (
                    <CsvHeaderCell
                      key={idx}
                      header={header}
                      colIndex={idx}
                      sortConfig={sortConfig}
                      onToggleSort={handleToggleSort}
                    />
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagedEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={headers.length + 1}
                      className="px-4 py-8 text-center text-[12px] text-[var(--v-muted,#475569)] border-b border-[var(--v-border,#E4E4E0)]"
                    >
                      일치하는 행이 없습니다.
                    </td>
                  </tr>
                ) : (
                  pagedEntries.map((entry) => (
                    <CsvDataRow
                      key={entry.rowNumber}
                      entry={entry}
                      isHighlighted={matchedRowNumbers.has(entry.rowNumber)}
                      isFirstMatch={entry.rowNumber === firstMatchRowNumber}
                      highlightQuery={highlightQuery}
                      firstMatchRef={firstMatchRef}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* 1,000행 단위 페이지네이션 바 */}
          {totalPages > 1 && (
            <div className="px-6 py-2 border-t border-[var(--v-border,#E4E4E0)] bg-[var(--v-canvas,#FAFAF9)] flex items-center justify-between font-mono text-[11px] text-[var(--v-muted,#475569)] shrink-0">
              <span>
                PAGE {currentPage + 1} / {totalPages} · {CSV_PAGE_SIZE} ROWS PER PAGE
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage === 0}
                  onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                  className="px-2 py-1 border border-[var(--v-border,#E4E4E0)] bg-[var(--v-paper,#FFFFFF)] hover:border-[var(--v-border-hover,#B8B8B2)] disabled:opacity-40 rounded-none flex items-center gap-1"
                >
                  <ChevronLeft className="w-3 h-3" />
                  <span>이전</span>
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages - 1}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages - 1, p + 1))
                  }
                  className="px-2 py-1 border border-[var(--v-border,#E4E4E0)] bg-[var(--v-paper,#FFFFFF)] hover:border-[var(--v-border-hover,#B8B8B2)] disabled:opacity-40 rounded-none flex items-center gap-1"
                >
                  <span>다음</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
