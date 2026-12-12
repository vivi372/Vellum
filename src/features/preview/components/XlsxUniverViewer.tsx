// dream-num/univer 기반 읽기 전용 .xlsx 스프레드시트 프리뷰 뷰어 컴포넌트

import type React from "react";
import { useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";
import { createUniver, LocaleType, mergeLocales } from "@univerjs/presets";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import UniverPresetSheetsCoreEnUS from "@univerjs/preset-sheets-core/locales/en-US";
import "@univerjs/preset-sheets-core/lib/index.css";
import { findXlsxHighlightTarget } from "../helpers/xlsxHighlightHelper";
import type { PreviewHighlight } from "../types/preview";

interface XlsxUniverViewerProps {
  fileName: string;
  workbookData?: Record<string, unknown>;
  truncated?: boolean;
  highlight?: PreviewHighlight;
  darkMode?: boolean;
}

/**
 * 백엔드가 직렬화한 `IWorkbookData` 호환 JSON을 받아 Univer 읽기 전용 시트로 렌더링합니다.
 */
export const XlsxUniverViewer: React.FC<XlsxUniverViewerProps> = ({
  fileName,
  workbookData,
  truncated,
  highlight,
  darkMode = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const univerApiRef = useRef<ReturnType<typeof createUniver>["univerAPI"] | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !workbookData) {
      return;
    }

    const { univer, univerAPI } = createUniver({
      locale: LocaleType.EN_US,
      locales: {
        [LocaleType.EN_US]: mergeLocales(UniverPresetSheetsCoreEnUS),
      },
      darkMode,
      presets: [
        UniverSheetsCorePreset({
          container,
          toolbar: false,
          formulaBar: false,
          contextMenu: false,
          footer: {
            sheetBar: true,
            statisticBar: true,
            menus: false,
            zoomSlider: true,
          },
        }),
      ],
    });

    univerApiRef.current = univerAPI;
    const workbook = univerAPI.createWorkbook(workbookData);

    // 읽기 전용 모드 잠금
    const wbAny = workbook as unknown as {
      setEditable?: (editable: boolean) => void;
    };
    wbAny.setEditable?.(false);

    return () => {
      univerApiRef.current = null;
      univer.dispose();
    };
  }, [workbookData, darkMode]);

  // open_preview 하이라이트 시 대상 시트 활성화 및 셀/행 스크롤 포커스 이동
  useEffect(() => {
    const univerAPI = univerApiRef.current;
    if (!univerAPI || !workbookData || !highlight) {
      return;
    }
    const target = findXlsxHighlightTarget(workbookData, highlight);
    if (!target) {
      return;
    }

    const activeWorkbook = univerAPI.getActiveWorkbook();
    if (!activeWorkbook) {
      return;
    }

    const targetSheet = activeWorkbook.getSheetBySheetId(target.sheetId);
    if (targetSheet) {
      activeWorkbook.setActiveSheet(targetSheet);
      const range = targetSheet.getRange(target.row, target.col, 1, 1);
      range.activate();
    }
  }, [workbookData, highlight]);

  return (
    <div className="h-full flex flex-col min-h-0 bg-[var(--v-canvas)]">
      {truncated && (
        <div className="px-3 py-2 border-b border-[var(--v-border)] bg-[var(--v-amber-bg)]/40 text-[var(--v-ink)] flex items-center gap-2 shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 text-[var(--v-amber)] shrink-0" />
          <span className="font-vellum-sans text-[12px]">
            <strong>{fileName}</strong>은(는) 시트당 최대 5,000행 상한으로 일부만 표시됩니다. 전체 데이터 조회는 AI 질의(xlsx_query)를 이용해 주세요.
          </span>
        </div>
      )}

      {!workbookData ? (
        <div className="flex-1 flex items-center justify-center p-6 text-[12.5px] text-[var(--v-muted)]">
          워크북 데이터를 불러오는 중입니다...
        </div>
      ) : (
        <div ref={containerRef} className="flex-1 min-h-0 w-full" />
      )}
    </div>
  );
};
