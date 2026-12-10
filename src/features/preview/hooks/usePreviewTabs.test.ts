// Unit 5 usePreviewTabs, previewTabHelper 및 htmlHighlightHelper 단위 테스트

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import {
  injectHtmlHighlightScript,
  postHighlightToIframe,
  VELLUM_HIGHLIGHT_MSG_TYPE,
} from "../helpers/htmlHighlightHelper";
import { usePreviewTabs } from "./usePreviewTabs";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

describe("usePreviewTabs & htmlHighlightHelper", () => {
  const listeners = new Map<string, (event: { payload: unknown }) => void>();

  beforeEach(() => {
    vi.clearAllMocks();
    listeners.clear();
    vi.mocked(listen).mockImplementation(async (eventName, cb) => {
      listeners.set(eventName, cb as (event: { payload: unknown }) => void);
      return () => {
        listeners.delete(eventName);
      };
    });
  });

  it("chat:preview_trigger 수신 시 자동 열림·다중 탭·하이라이트 적용 및 해제를 처리한다", async () => {
    const { result } = renderHook(() => usePreviewTabs("s-1"));
    expect(result.current.isOpen).toBe(false);

    // 1) open_preview 트리거(highlight 포함)
    act(() => {
      listeners.get(TAURI_EVENTS.CHAT_PREVIEW_TRIGGER)?.({
        payload: {
          sessionId: "s-1",
          path: "C:/ws/report.md",
          fileName: "report.md",
          content: "# 보고서\n핵심 내용",
          highlight: { query: "핵심", startLine: 2, endLine: 2 },
        },
      });
    });

    expect(result.current.isOpen).toBe(true);
    expect(result.current.tabs).toHaveLength(1);
    expect(result.current.activeTab?.highlight?.query).toBe("핵심");

    // 2) 강조 지우기 액션
    act(() => {
      result.current.clearHighlight();
    });
    expect(result.current.activeTab?.highlight).toBeUndefined();

    // 3) 다른 파일(.html) write_file 트리거(highlight 없음)
    act(() => {
      listeners.get(TAURI_EVENTS.CHAT_PREVIEW_TRIGGER)?.({
        payload: {
          sessionId: "s-1",
          path: "C:/ws/brief.html",
          fileName: "brief.html",
          content: "<html><body><h1>Brief</h1></body></html>",
        },
      });
    });

    expect(result.current.tabs).toHaveLength(2);
    expect(result.current.activeTab?.kind).toBe("html");
    expect(result.current.activeTab?.highlight).toBeUndefined();

    // 3-1) 동일 파일(report.md)을 write_file로 다시 트리거하면 탭 중복 없이 본문이 갱신되고 highlight는 해제됨
    act(() => {
      listeners.get(TAURI_EVENTS.CHAT_PREVIEW_TRIGGER)?.({
        payload: {
          sessionId: "s-1",
          path: "C:/ws/report.md",
          fileName: "report.md",
          content: "# 보고서\n갱신된 본문",
        },
      });
    });
    expect(result.current.tabs).toHaveLength(2);
    expect(result.current.activeTabId).toBe("C:/ws/report.md");
    expect(result.current.activeTab?.content).toBe("# 보고서\n갱신된 본문");
    expect(result.current.activeTab?.highlight).toBeUndefined();

    // 4) 탭 닫기 후 마지막 탭까지 닫히면 패널 닫힘
    act(() => {
      result.current.closeTab("C:/ws/brief.html");
    });
    expect(result.current.tabs).toHaveLength(1);
    expect(result.current.activeTabId).toBe("C:/ws/report.md");

    act(() => {
      result.current.closeTab("C:/ws/report.md");
    });
    expect(result.current.tabs).toHaveLength(0);
    expect(result.current.isOpen).toBe(false);
  });

  it("openFromFile과 refreshTab이 read_preview_file을 호출하고 강조 없이 본문을 갱신한다", async () => {
    vi.mocked(invoke).mockResolvedValueOnce({
      path: "C:/ws/doc.md",
      fileName: "doc.md",
      content: "초기 본문",
    });

    const { result } = renderHook(() => usePreviewTabs("s-1"));
    await act(async () => {
      await result.current.openFromFile("C:/ws/doc.md");
    });

    expect(result.current.isOpen).toBe(true);
    expect(result.current.activeTab?.content).toBe("초기 본문");

    vi.mocked(invoke).mockResolvedValueOnce({
      path: "C:/ws/doc.md",
      fileName: "doc.md",
      content: "새로고침 본문",
    });

    await act(async () => {
      await result.current.refreshTab();
    });
    expect(result.current.activeTab?.content).toBe("새로고침 본문");
    expect(result.current.activeTab?.highlight).toBeUndefined();
  });

  it("injectHtmlHighlightScript와 postHighlightToIframe이 </body> 앞에 안전하게 스크립트를 주입하고 메시지를 전송한다", () => {
    const raw = "<html><body><p>Vellum</p></body></html>";
    const injected = injectHtmlHighlightScript(raw);
    expect(injected).toContain('data-vellum-highlight="true"');
    expect(injected.indexOf("data-vellum-highlight")).toBeLessThan(
      injected.indexOf("</body>")
    );
    // 중복 주입 방지 확인
    expect(injectHtmlHighlightScript(injected)).toBe(injected);

    const postMessageMock = vi.fn();
    const fakeIframe = {
      contentWindow: { postMessage: postMessageMock },
    } as unknown as HTMLIFrameElement;

    postHighlightToIframe(fakeIframe, { query: "Vellum" });
    expect(postMessageMock).toHaveBeenCalledWith(
      {
        type: VELLUM_HIGHLIGHT_MSG_TYPE,
        highlight: { query: "Vellum" },
      },
      "*"
    );
  });
});
