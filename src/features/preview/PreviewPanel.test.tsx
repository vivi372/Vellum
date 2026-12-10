// Unit 7 PreviewPanel, MarkdownViewer, HtmlSandboxFrame 단위 테스트

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PreviewPanel } from "./PreviewPanel";
import type { PreviewTab } from "./types/preview";

const MD_TAB: PreviewTab = {
  id: "C:/ws/notes.md",
  path: "C:/ws/notes.md",
  fileName: "notes.md",
  kind: "markdown",
  content: "# 제목\n두 번째 줄 키워드\n세 번째 줄",
  highlight: { query: "키워드", startLine: 2, endLine: 2 },
  updatedAt: 1000,
};

const HTML_TAB: PreviewTab = {
  id: "C:/ws/chart.html",
  path: "C:/ws/chart.html",
  fileName: "chart.html",
  kind: "html",
  content: "<html><head></head><body><h1>Chart</h1></body></html>",
  highlight: { query: "Chart" },
  updatedAt: 2000,
};

describe("PreviewPanel", () => {
  it("MarkdownViewer가 하이라이트 라인을 강조 표시하고 강조 지우기 클릭 시 onClearHighlight를 호출한다", async () => {
    const onClearHighlight = vi.fn();
    const onRefreshTab = vi.fn().mockResolvedValue(MD_TAB);

    render(
      <PreviewPanel
        tabs={[MD_TAB, HTML_TAB]}
        activeTabId={MD_TAB.id}
        activeTab={MD_TAB}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={onClearHighlight}
        onRefreshTab={onRefreshTab}
        onClosePanel={vi.fn()}
      />
    );

    expect(screen.getByText("MARKDOWN PREVIEW · notes.md")).toBeTruthy();
    const highlightedRows = document.querySelectorAll('[data-highlighted="true"]');
    expect(highlightedRows.length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("강조 지우기"));
    expect(onClearHighlight).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.click(screen.getByLabelText("프리뷰 새로고침"));
    });
    expect(onRefreshTab).toHaveBeenCalledTimes(1);
  });

  it("HtmlSandboxFrame이 allow-scripts 샌드박스 iframe에 하이라이트 스크립트를 주입해 렌더링한다", () => {
    render(
      <PreviewPanel
        tabs={[MD_TAB, HTML_TAB]}
        activeTabId={HTML_TAB.id}
        activeTab={HTML_TAB}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={vi.fn()}
        onRefreshTab={vi.fn()}
        onClosePanel={vi.fn()}
      />
    );

    const iframe = screen.getByTitle("chart.html") as HTMLIFrameElement;
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.getAttribute("srcdoc")).toContain('data-vellum-highlight="true"');

    // postMessage 하이라이트 적용 및 해제 검증
    const postMessageSpy = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: postMessageSpy },
      configurable: true,
    });
    fireEvent.load(iframe);
    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: "VELLUM_HIGHLIGHT", highlight: HTML_TAB.highlight },
      "*"
    );
  });

  it("MarkdownViewer가 정규식 메타문자·공백·미매칭 키워드를 안전하게 처리한다", () => {
    const regexTab: PreviewTab = {
      ...MD_TAB,
      content: "a.*+?()b\n두 번째 줄",
      highlight: { query: ".*+?()" },
    };

    const { rerender } = render(
      <PreviewPanel
        tabs={[regexTab]}
        activeTabId={regexTab.id}
        activeTab={regexTab}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={vi.fn()}
        onRefreshTab={vi.fn()}
        onClosePanel={vi.fn()}
      />
    );
    expect(document.querySelectorAll("mark").length).toBe(1);

    rerender(
      <PreviewPanel
        tabs={[
          {
            ...regexTab,
            highlight: { query: "   " },
          },
        ]}
        activeTabId={regexTab.id}
        activeTab={{ ...regexTab, highlight: { query: "   " } }}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={vi.fn()}
        onRefreshTab={vi.fn()}
        onClosePanel={vi.fn()}
      />
    );
    expect(document.querySelectorAll("mark").length).toBe(0);

    rerender(
      <PreviewPanel
        tabs={[
          {
            ...regexTab,
            highlight: { query: "없는키워드" },
          },
        ]}
        activeTabId={regexTab.id}
        activeTab={{ ...regexTab, highlight: { query: "없는키워드" } }}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={vi.fn()}
        onRefreshTab={vi.fn()}
        onClosePanel={vi.fn()}
      />
    );
    expect(document.querySelectorAll('[data-highlighted="true"]').length).toBe(0);
  });

  it("모든 탭이 닫힌 빈 상태 렌더링 및 새로고침 실패 시 미처리 Promise 거부가 발생하지 않는다", async () => {
    const onRefreshTab = vi.fn().mockRejectedValue(new Error("read failed"));

    const { rerender } = render(
      <PreviewPanel
        tabs={[MD_TAB]}
        activeTabId={MD_TAB.id}
        activeTab={MD_TAB}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={vi.fn()}
        onRefreshTab={onRefreshTab}
        onClosePanel={vi.fn()}
      />
    );

    await act(async () => {
      fireEvent.click(screen.getByLabelText("프리뷰 새로고침"));
    });
    expect(onRefreshTab).toHaveBeenCalledTimes(1);

    rerender(
      <PreviewPanel
        tabs={[]}
        activeTabId={null}
        activeTab={null}
        loading={false}
        onSelectTab={vi.fn()}
        onCloseTab={vi.fn()}
        onClearHighlight={vi.fn()}
        onRefreshTab={onRefreshTab}
        onClosePanel={vi.fn()}
      />
    );
    expect(screen.getByText("생성된 문서가 여기에 렌더링됩니다")).toBeTruthy();
  });
});
