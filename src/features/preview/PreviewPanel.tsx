// 우측 다중 탭 라이브 프리뷰 패널 컨테이너 컴포넌트

import type React from "react";
import { useState } from "react";
import { CsvViewer } from "./components/CsvViewer";
import { HtmlSandboxFrame } from "./components/HtmlSandboxFrame";
import { MarkdownViewer } from "./components/MarkdownViewer";
import { PreviewTabBar } from "./components/PreviewTabBar";
import { XlsxUniverViewer } from "./components/XlsxUniverViewer";
import type { PreviewTab } from "./types/preview";

interface PreviewPanelProps {
  tabs: PreviewTab[];
  activeTabId: string | null;
  activeTab: PreviewTab | null;
  loading: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onClearHighlight: (tabId?: string) => void;
  onRefreshTab: (tabId?: string) => Promise<PreviewTab | null>;
  onClosePanel: () => void;
}

/**
 * 다중 파일 탭 바, 수동 새로고침, 강조 지우기 및 `.md`/`.html` 렌더러를 통합한 우측 프리뷰 패널입니다.
 */
export const PreviewPanel: React.FC<PreviewPanelProps> = ({
  tabs,
  activeTabId,
  activeTab,
  loading,
  onSelectTab,
  onCloseTab,
  onClearHighlight,
  onRefreshTab,
  onClosePanel,
}) => {
  const [refreshVersion, setRefreshVersion] = useState(0);

  const handleRefreshClick = async () => {
    try {
      const refreshed = await onRefreshTab();
      if (refreshed) {
        setRefreshVersion((v) => v + 1);
      }
    } catch {
      // tauriClient에서 에러 알림(MODAL/TOAST)을 이미 처리하므로 미처리 Promise 거부를 방지합니다.
    }
  };

  return (
    <section className="flex flex-col min-w-0 min-h-0 bg-[var(--v-paper)] border-t lg:border-t-0 lg:border-l border-[var(--v-border)]">
      <PreviewTabBar
        tabs={tabs}
        activeTabId={activeTabId}
        hasHighlight={Boolean(activeTab?.highlight)}
        loading={loading}
        onSelectTab={onSelectTab}
        onCloseTab={onCloseTab}
        onClearHighlight={() => onClearHighlight()}
        onRefresh={() => void handleRefreshClick()}
        onClosePanel={onClosePanel}
      />

      <div className="flex-1 min-h-0 overflow-hidden bg-[var(--v-canvas)]">
        {!activeTab && (
          <div className="h-full flex flex-col items-center justify-center p-8 text-center">
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-2">
              LIVE PREVIEW CANVAS
            </div>
            <p className="font-vellum-serif text-lg text-[var(--v-ink)] mb-1">
              생성된 문서가 여기에 렌더링됩니다
            </p>
            <p className="text-[12.5px] text-[var(--v-muted)] max-w-xs">
              에이전트가{" "}
              <code className="font-mono text-[var(--v-ink)]">.md</code>,{" "}
              <code className="font-mono text-[var(--v-ink)]">.html</code>,{" "}
              <code className="font-mono text-[var(--v-ink)]">.csv</code> 또는{" "}
              <code className="font-mono text-[var(--v-ink)]">.xlsx</code>{" "}
              파일을 저장하면 자동으로 탭이 열립니다.
            </p>
          </div>
        )}

        {activeTab && activeTab.kind === "html" && (
          <HtmlSandboxFrame
            tabId={activeTab.id}
            fileName={activeTab.fileName}
            content={activeTab.content}
            highlight={activeTab.highlight}
            refreshVersion={refreshVersion}
          />
        )}

        {activeTab && activeTab.kind === "csv" && (
          <CsvViewer
            fileName={activeTab.fileName}
            content={activeTab.content}
            truncated={activeTab.truncated}
            highlight={activeTab.highlight}
          />
        )}

        {activeTab && activeTab.kind === "xlsx" && (
          <XlsxUniverViewer
            fileName={activeTab.fileName}
            workbookData={activeTab.workbookData}
            truncated={activeTab.truncated}
            highlight={activeTab.highlight}
          />
        )}

        {activeTab && activeTab.kind === "markdown" && (
          <MarkdownViewer
            fileName={activeTab.fileName}
            content={activeTab.content}
            highlight={activeTab.highlight}
          />
        )}
      </div>
    </section>
  );
};
