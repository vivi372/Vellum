// 프리뷰 확장자 판별 및 다중 탭 병합/닫기 보조 함수

import type {
  PreviewHighlight,
  PreviewKind,
  PreviewTab,
} from "../types/preview";

/** 파일명 또는 경로의 확장자를 기준으로 `markdown`, `html`, `csv` 또는 `xlsx`를 판별합니다. */
export function resolvePreviewKind(filePathOrName: string): PreviewKind {
  const lower = filePathOrName.trim().toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) {
    return "html";
  }
  if (lower.endsWith(".csv")) {
    return "csv";
  }
  if (lower.endsWith(".xlsx")) {
    return "xlsx";
  }
  return "markdown";
}

/** 프리뷰 탭 객체를 생성합니다. */
export function buildPreviewTab(params: {
  path: string;
  fileName: string;
  content: string;
  workbookData?: Record<string, unknown>;
  truncated?: boolean;
  highlight?: PreviewHighlight;
}): PreviewTab {
  return {
    id: params.path,
    path: params.path,
    fileName: params.fileName,
    kind: resolvePreviewKind(params.fileName || params.path),
    content: params.content,
    workbookData: params.workbookData,
    truncated: params.truncated,
    highlight: params.highlight,
    updatedAt: Date.now(),
  };
}

/** 동일 `path` 탭이 있으면 본문/강조를 갱신하고, 없으면 새 탭을 추가합니다. */
export function upsertPreviewTab(
  tabs: PreviewTab[],
  nextTab: PreviewTab
): PreviewTab[] {
  const idx = tabs.findIndex((t) => t.path === nextTab.path);
  if (idx === -1) {
    return [...tabs, nextTab];
  }
  const updated = [...tabs];
  updated[idx] = nextTab;
  return updated;
}

/** 지정 탭을 닫고 다음 활성화할 탭 ID를 계산합니다. */
export function closePreviewTab(
  tabs: PreviewTab[],
  activeTabId: string | null,
  targetTabId: string
): { tabs: PreviewTab[]; nextActiveTabId: string | null } {
  const idx = tabs.findIndex((t) => t.id === targetTabId);
  if (idx === -1) {
    return { tabs, nextActiveTabId: activeTabId };
  }
  const nextTabs = tabs.filter((t) => t.id !== targetTabId);
  if (activeTabId !== targetTabId) {
    return { tabs: nextTabs, nextActiveTabId: activeTabId };
  }
  if (nextTabs.length === 0) {
    return { tabs: [], nextActiveTabId: null };
  }
  const fallbackIdx = Math.min(idx, nextTabs.length - 1);
  return { tabs: nextTabs, nextActiveTabId: nextTabs[fallbackIdx].id };
}
