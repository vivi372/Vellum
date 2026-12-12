import { describe, expect, it } from "vitest";
import { buildPreviewTab, resolvePreviewKind } from "./previewTabHelper";
import { findXlsxHighlightTarget } from "./xlsxHighlightHelper";

describe("xlsx preview & highlight helpers", () => {
  it(".xlsx 확장자를 xlsx 프리뷰 종류로 판별하고 workbookData를 탭에 유지한다", () => {
    expect(resolvePreviewKind("sales.xlsx")).toBe("xlsx");
    expect(resolvePreviewKind("C:/ws/REPORT.XLSX")).toBe("xlsx");

    const tab = buildPreviewTab({
      path: "C:/ws/sales.xlsx",
      fileName: "sales.xlsx",
      content: "",
      workbookData: { id: "wb-1", sheetOrder: ["sheet-0"] },
      truncated: true,
    });
    expect(tab.kind).toBe("xlsx");
    expect(tab.workbookData).toEqual({ id: "wb-1", sheetOrder: ["sheet-0"] });
    expect(tab.truncated).toBe(true);
  });

  it("findXlsxHighlightTarget이 시트명, 검색어, startLine 기준으로 대상 셀을 찾는다", () => {
    const wb = {
      sheetOrder: ["sheet-0", "sheet-1"],
      sheets: {
        "sheet-0": {
          id: "sheet-0",
          name: "요약",
          cellData: {
            "0": { "0": { v: "항목" }, "1": { v: "값" } },
            "1": { "0": { v: "매출" }, "1": { v: 100 } },
          },
        },
        "sheet-1": {
          id: "sheet-1",
          name: "상세",
          cellData: {
            "0": { "0": { v: "팀명" }, "1": { v: "매출" } },
            "2": { "0": { v: "개발팀" }, "1": { v: 500 } },
          },
        },
      },
    };

    expect(
      findXlsxHighlightTarget(wb, { sheet: "상세", query: "개발팀" })
    ).toEqual({ sheetId: "sheet-1", row: 2, col: 0 });

    expect(
      findXlsxHighlightTarget(wb, { sheet: "요약", startLine: 2 })
    ).toEqual({ sheetId: "sheet-0", row: 1, col: 0 });
  });
});
