// .xlsx Univer 워크북 데이터에서 하이라이트 대상 시트·셀 좌표를 찾는 보조 함수

import type { PreviewHighlight } from "../types/preview";

export interface XlsxHighlightTarget {
  sheetId: string;
  row: number;
  col: number;
}

interface RawSheetShape {
  id?: string;
  name?: string;
  cellData?: Record<string, Record<string, { v?: unknown }>>;
}

/**
 * `workbookData`와 `highlight` 정보를 바탕으로 활성화할 시트 ID 및 포커스 셀 좌표를 계산합니다.
 */
export function findXlsxHighlightTarget(
  workbookData: Record<string, unknown> | undefined,
  highlight?: PreviewHighlight
): XlsxHighlightTarget | null {
  if (!workbookData || !highlight) {
    return null;
  }

  const sheets = workbookData.sheets as Record<string, RawSheetShape> | undefined;
  const sheetOrder = Array.isArray(workbookData.sheetOrder)
    ? (workbookData.sheetOrder as string[])
    : [];
  if (!sheets || sheetOrder.length === 0) {
    return null;
  }

  let targetSheetId = sheetOrder[0];
  if (highlight.sheet?.trim()) {
    const requested = highlight.sheet.trim().toLowerCase();
    const matched = Object.entries(sheets).find(
      ([, sh]) => sh?.name?.toLowerCase() === requested
    );
    if (matched) {
      targetSheetId = matched[0];
    }
  }

  const query = highlight.query?.trim().toLowerCase();
  if (query) {
    const searchOrder = highlight.sheet?.trim()
      ? [targetSheetId]
      : [targetSheetId, ...sheetOrder.filter((id) => id !== targetSheetId)];

    for (const sid of searchOrder) {
      const cellData = sheets[sid]?.cellData;
      if (!cellData) {
        continue;
      }
      const rowKeys = Object.keys(cellData).sort((a, b) => Number(a) - Number(b));
      for (const rk of rowKeys) {
        const rowMap = cellData[rk];
        const colKeys = Object.keys(rowMap).sort((a, b) => Number(a) - Number(b));
        for (const ck of colKeys) {
          const val = rowMap[ck]?.v;
          if (val !== undefined && val !== null && String(val).toLowerCase().includes(query)) {
            return { sheetId: sid, row: Number(rk), col: Number(ck) };
          }
        }
      }
    }
  }

  if (typeof highlight.startLine === "number" && highlight.startLine > 0) {
    return {
      sheetId: targetSheetId,
      row: highlight.startLine - 1,
      col: 0,
    };
  }

  if (highlight.sheet?.trim()) {
    return { sheetId: targetSheetId, row: 0, col: 0 };
  }

  return null;
}
