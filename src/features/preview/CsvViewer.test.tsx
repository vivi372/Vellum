// Unit 8 CsvViewer(RFC-4180 파싱, 1,000행 페이지네이션, 정렬/필터/RAW, truncated, highlight 자동 페이지 이동) 단위 테스트

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CsvViewer } from "./components/CsvViewer";
import { parseCsvContent } from "./helpers/csvPreviewHelper";

describe("CsvViewer & csvPreviewHelper", () => {
  it("parseCsvContent가 RFC-4180 따옴표·이중 따옴표·컬럼 정규화를 처리한다", () => {
    const raw = `name,note,score\n"Kim, Min","He said ""OK""",95\nLee,plain`;
    const parsed = parseCsvContent(raw);
    expect(parsed.headers).toEqual(["name", "note", "score"]);
    expect(parsed.rows).toEqual([
      ["Kim, Min", 'He said "OK"', "95"],
      ["Lee", "plain", ""],
    ]);
  });

  it("정렬·실시간 필터·TABLE/RAW 전환 및 truncated 안내 배너를 렌더링한다", () => {
    const csv = `name,score,status\nAlpha,10,COLD_START\nBeta,30,CACHE_HIT`;
    render(
      <CsvViewer
        fileName="metrics.csv"
        content={csv}
        truncated={true}
      />
    );

    expect(
      screen.getByText("대용량 CSV 파일(2MB 안전 상한)의 앞부분만 표시 중입니다.")
    ).toBeTruthy();

    // 컬럼 헤더 클릭 정렬 (score 오름차순 → 내림차순)
    fireEvent.click(screen.getByText("score"));
    expect(screen.getByText("↑")).toBeTruthy();
    fireEvent.click(screen.getByText("score"));
    expect(screen.getByText("↓")).toBeTruthy();

    // 실시간 필터링
    const filterInput = screen.getByPlaceholderText("행 필터링...");
    fireEvent.change(filterInput, { target: { value: "Beta" } });
    expect(screen.getByText("1 / 2 ROWS · 3 COLS")).toBeTruthy();
    expect(screen.queryByText("Alpha")).toBeNull();

    // RAW 전환
    fireEvent.click(screen.getByText("RAW"));
    expect(screen.getByText(/Alpha,10,COLD_START/)).toBeTruthy();
  });

  it("1,000행 단위 페이지네이션 및 open_preview highlight 시 매칭 페이지로 자동 이동하고 강조한다", () => {
    const lines = ["id,label"];
    for (let i = 1; i <= 1050; i += 1) {
      lines.push(`${i},row-${i}`);
    }
    const largeCsv = lines.join("\n");

    render(
      <CsvViewer
        fileName="large.csv"
        content={largeCsv}
        highlight={{ query: "row-1025" }}
      />
    );

    // 1025번째 데이터 행은 2페이지(PAGE 2 / 2)에 속해야 함
    expect(screen.getByText(/PAGE 2 \/ 2/)).toBeTruthy();
    const highlightedRows = document.querySelectorAll('[data-highlighted="true"]');
    expect(highlightedRows.length).toBe(1);
    expect(document.querySelectorAll("mark").length).toBe(1);
  });
});
