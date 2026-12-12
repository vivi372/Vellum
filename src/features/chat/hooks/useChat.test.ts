import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { registerErrorNotifier } from "../../../shared/api/tauriClient";
import { useChatStream } from "./useChatStream";
import {
  computeRestoredScrollTop,
  useMessagePagination,
} from "./useMessagePagination";
import { extractCodeBlocks, formatCacheHitSummary } from "../helpers/chatHelper";
import type { ChatMessage } from "../types/chat";

const mockInvoke = vi.fn();
const listeners = new Map<string, (event: { payload: unknown }) => void>();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, cb: (event: { payload: unknown }) => void) => {
    listeners.set(name, cb);
    return () => {
      listeners.delete(name);
    };
  },
}));

const makeMsg = (id: string, createdAt: number): ChatMessage => ({
  id,
  sessionId: "s-1",
  role: "user",
  content: `msg-${id}`,
  toolMeta: null,
  createdAt,
});

describe("useChatStream, useMessagePagination & chatHelper", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    listeners.clear();
    registerErrorNotifier(null);
  });

  it("chat:chunk 누적 및 chat:done 수신 시 스트리밍 상태와 캐시 지표를 갱신한다", async () => {
    mockInvoke.mockResolvedValue(undefined);
    const onDone = vi.fn();

    const { result } = renderHook(() =>
      useChatStream({ sessionId: "s-1", onStreamDone: onDone })
    );

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await result.current.sendMessage("안녕");
    });
    expect(result.current.isStreaming).toBe(true);

    act(() => {
      listeners.get("chat:chunk")?.({ payload: { sessionId: "s-1", text: "반갑" } });
      listeners.get("chat:chunk")?.({ payload: { sessionId: "s-1", text: "습니다" } });
      // 다른 세션의 청크는 무시
      listeners.get("chat:chunk")?.({ payload: { sessionId: "other", text: "무시" } });
    });
    expect(result.current.streamingText).toBe("반갑습니다");

    act(() => {
      listeners.get("chat:done")?.({
        payload: { sessionId: "s-1", cachedContentTokenCount: 2048 },
      });
    });

    expect(result.current.isStreaming).toBe(false);
    expect(result.current.streamingText).toBe("");
    expect(result.current.cachedContentTokenCount).toBe(2048);
    expect(onDone).toHaveBeenCalledWith("반갑습니다", 2048);

    // 다음 턴에서 cachedContentTokenCount가 생략되면 null로 초기화되어야 함
    act(() => {
      listeners.get("chat:done")?.({
        payload: { sessionId: "s-1" },
      });
    });
    expect(result.current.cachedContentTokenCount).toBeNull();
  });

  it("chat:error 수신 시 UX 태그에 맞춰 모달/토스트 알림 핸들러로 전파한다", async () => {
    const notifier = vi.fn();
    registerErrorNotifier(notifier);
    mockInvoke.mockResolvedValue(undefined);

    const { result } = renderHook(() => useChatStream({ sessionId: "s-1" }));
    await act(async () => {
      await Promise.resolve();
      await result.current.sendMessage("테스트");
    });

    act(() => {
      listeners.get("chat:error")?.({
        payload: {
          sessionId: "s-1",
          code: "CHAT_MODAL_API_KEY_MISSING",
          message: "API 키 오류",
        },
      });
    });

    expect(result.current.isStreaming).toBe(false);
    expect(notifier).toHaveBeenCalledWith("MODAL", {
      code: "CHAT_MODAL_API_KEY_MISSING",
      message: "API 키 오류",
    });
  });

  it("abortStream 호출 시 abort_chat IPC를 호출하고 스트리밍을 해제한다", async () => {
    mockInvoke.mockResolvedValue(undefined);

    const { result } = renderHook(() => useChatStream({ sessionId: "s-1" }));
    await act(async () => {
      await result.current.sendMessage("질문");
      await result.current.abortStream();
    });

    expect(mockInvoke).toHaveBeenLastCalledWith(
      "abort_chat",
      expect.objectContaining({ sessionId: "s-1" })
    );
    expect(result.current.isStreaming).toBe(false);
  });

  it("커서 기반 역방향 무한스크롤 시 중복 커서 호출을 막고 과거 메시지를 prepend한다", async () => {
    mockInvoke
      .mockResolvedValueOnce({
        messages: [makeMsg("m-2", 2000), makeMsg("m-3", 3000)],
        hasMore: true,
        nextCursor: 2000,
      })
      .mockResolvedValueOnce({
        messages: [makeMsg("m-1", 1000)],
        hasMore: false,
        nextCursor: null,
      });

    const { result } = renderHook(() => useMessagePagination("s-1", 2));
    await waitFor(() => expect(result.current.isLoadingInitial).toBe(false));
    expect(result.current.messages.map((m) => m.id)).toEqual(["m-2", "m-3"]);
    expect(result.current.hasMore).toBe(true);

    // 동시 중복 호출 시 1회만 get_messages 실행
    await act(async () => {
      await Promise.all([
        result.current.loadOlderMessages(),
        result.current.loadOlderMessages(),
      ]);
    });

    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(result.current.messages.map((m) => m.id)).toEqual(["m-1", "m-2", "m-3"]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.nextCursor).toBeNull();
  });

  it("스크롤 오프셋 보정 및 헬퍼 함수가 정상 동작한다", () => {
    expect(
      computeRestoredScrollTop(1200, {
        previousScrollHeight: 800,
        previousScrollTop: 50,
      })
    ).toBe(450);

    const blocks = extractCodeBlocks("설명\n```ts\nconst x = 1;\n```\n끝");
    expect(blocks).toEqual([{ language: "ts", code: "const x = 1;" }]);
    expect(formatCacheHitSummary(1000, 2000)).toBe("캐시 적중 1,000토큰 (50%)");
    expect(formatCacheHitSummary(0)).toBe("캐시 적중 0토큰");
  });

  it("chat:tool_status 상태 전이 및 다중 턴 totalCachedTokens 누적을 반영한다", async () => {
    mockInvoke.mockResolvedValue(undefined);
    const { result } = renderHook(() => useChatStream({ sessionId: "s-1" }));

    await act(async () => {
      await result.current.sendMessage("파일 확인해줘");
    });

    act(() => {
      listeners.get("chat:tool_status")?.({
        payload: {
          sessionId: "s-1",
          toolName: "read_file",
          status: "running",
        },
      });
    });
    expect(result.current.toolStatuses).toHaveLength(1);
    expect(result.current.toolStatuses[0]?.status).toBe("running");

    act(() => {
      listeners.get("chat:tool_status")?.({
        payload: {
          sessionId: "s-1",
          toolName: "read_file",
          status: "completed",
          summary: "읽기 완료",
        },
      });
    });
    expect(result.current.toolStatuses).toHaveLength(1);
    expect(result.current.toolStatuses[0]?.status).toBe("completed");

    act(() => {
      listeners.get("chat:done")?.({
        payload: {
          sessionId: "s-1",
          cachedContentTokenCount: 512,
        },
      });
    });
    expect(result.current.toolStatuses).toHaveLength(0);
    expect(result.current.totalCachedTokens).toBe(512);

    act(() => {
      listeners.get("chat:done")?.({
        payload: {
          sessionId: "s-1",
          cachedContentTokenCount: 256,
        },
      });
    });
    expect(result.current.totalCachedTokens).toBe(768);
  });

  it("chat:done retryAvailable 상태를 세션별로 분리 관리하고 retryChat/sendMessage 시 초기화한다", async () => {
    mockInvoke.mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      ({ sid }: { sid: string | null }) => useChatStream({ sessionId: sid }),
      { initialProps: { sid: "s-1" as string | null } }
    );

    act(() => {
      listeners.get("chat:done")?.({
        payload: {
          sessionId: "s-1",
          cachedContentTokenCount: null,
          retryAvailable: true,
        },
      });
    });
    expect(result.current.canRetry).toBe(true);

    // 다른 세션으로 전환 시 s-2는 재시도 불가
    rerender({ sid: "s-2" });
    expect(result.current.canRetry).toBe(false);

    // s-1으로 복귀 시 재시도 가능 상태 유지
    rerender({ sid: "s-1" });
    expect(result.current.canRetry).toBe(true);

    // retryChat 호출 시 retry_chat IPC를 호출하고 canRetry를 false로 초기화
    await act(async () => {
      await result.current.retryChat();
    });
    expect(mockInvoke).toHaveBeenCalledWith(
      "retry_chat",
      expect.objectContaining({ request: { sessionId: "s-1" } })
    );
    expect(result.current.canRetry).toBe(false);
    expect(result.current.isStreaming).toBe(true);

    // 다시 retryAvailable이 true가 된 후 새 메시지 전송 시에도 canRetry 초기화
    act(() => {
      listeners.get("chat:done")?.({
        payload: { sessionId: "s-1", retryAvailable: true },
      });
    });
    expect(result.current.canRetry).toBe(true);

    await act(async () => {
      await result.current.sendMessage("새 질문");
    });
    expect(result.current.canRetry).toBe(false);
  });
});
