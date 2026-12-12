// 우측 라이브 프리뷰 다중 파일 탭 바 및 새로고침/강조 지우기 액션 컴포넌트

import type React from "react";
import { Eraser, FileCode, FileSpreadsheet, FileText, RefreshCw, Table, X } from "lucide-react";
import type { PreviewTab } from "../types/preview";

interface PreviewTabItemProps {
  tab: PreviewTab;
  isActive: boolean;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
}

const PreviewTabItem: React.FC<PreviewTabItemProps> = ({
  tab,
  isActive,
  onSelect,
  onClose,
}) => {
  const tabClass = isActive
    ? "bg-[var(--v-paper)] text-[var(--v-ink)] border-b-2 border-b-[var(--v-accent)]"
    : "bg-[var(--v-canvas)] text-[var(--v-muted)] hover:bg-[var(--v-subtle)]/70 hover:text-[var(--v-ink)]";

  const handleCloseClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onClose(tab.id);
  };

  return (
    <div
      onClick={() => onSelect(tab.id)}
      className={`group h-full flex items-center gap-2 px-3 border-r border-[var(--v-border)] rounded-none cursor-pointer shrink-0 transition-colors duration-150 ${tabClass}`}
    >
      {tab.kind === "html" && (
        <FileCode className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
      )}
      {tab.kind === "csv" && (
        <Table className="w-3.5 h-3.5 text-[var(--v-emerald)] shrink-0" />
      )}
      {tab.kind === "xlsx" && (
        <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--v-emerald)] shrink-0" />
      )}
      {tab.kind === "markdown" && (
        <FileText className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
      )}
      <span className="font-mono text-[11.5px] max-w-[160px] truncate">
        {tab.fileName}
      </span>
      <button
        type="button"
        onClick={handleCloseClick}
        className="p-0.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none"
        aria-label={`${tab.fileName} 탭 닫기`}
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};

interface PreviewTabBarProps {
  tabs: PreviewTab[];
  activeTabId: string | null;
  hasHighlight: boolean;
  loading: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onClearHighlight: () => void;
  onRefresh: () => void;
  onClosePanel: () => void;
}

/**
 * 다중 파일 탭 전환/닫기, 수동 새로고침, 강조 지우기, 패널 닫기 버튼을 제공합니다.
 */
export const PreviewTabBar: React.FC<PreviewTabBarProps> = ({
  tabs,
  activeTabId,
  hasHighlight,
  loading,
  onSelectTab,
  onCloseTab,
  onClearHighlight,
  onRefresh,
  onClosePanel,
}) => {
  return (
    <div className="h-10 bg-[var(--v-canvas)] border-b border-[var(--v-border)] flex items-stretch justify-between shrink-0">
      <div className="flex items-stretch h-full overflow-x-auto min-w-0">
        {tabs.length === 0 ? (
          <span className="self-center px-3 font-mono text-[11px] text-[var(--v-muted)]">
            NO OPEN ARTIFACTS
          </span>
        ) : (
          tabs.map((tab) => (
            <PreviewTabItem
              key={tab.id}
              tab={tab}
              isActive={tab.id === activeTabId}
              onSelect={onSelectTab}
              onClose={onCloseTab}
            />
          ))
        )}
      </div>

      <div className="flex items-center gap-1 px-2 border-l border-[var(--v-border)] h-full shrink-0 bg-[var(--v-canvas)]">
        {hasHighlight && (
          <button
            type="button"
            onClick={onClearHighlight}
            className="flex items-center gap-1 px-2 py-1 text-[11px] font-mono border border-[var(--v-border)] bg-[var(--v-paper)] text-[var(--v-ink)] hover:border-[var(--v-border-hover)] rounded-none"
            title="검색/라인 강조 지우기"
          >
            <Eraser className="w-3 h-3" />
            <span>강조 지우기</span>
          </button>
        )}
        <button
          type="button"
          disabled={loading || tabs.length === 0}
          onClick={onRefresh}
          className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] disabled:opacity-40 rounded-none"
          title="프리뷰 새로고침"
          aria-label="프리뷰 새로고침"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
        <button
          type="button"
          onClick={onClosePanel}
          className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none"
          title="프리뷰 패널 닫기"
          aria-label="프리뷰 패널 닫기"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
