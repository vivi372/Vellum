import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { useInterview } from "./useInterview";

const listeners = new Map<string, (event: { payload: unknown }) => void>();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(
    async (eventName: string, handler: (event: { payload: unknown }) => void) => {
      listeners.set(eventName, handler);
      return () => {
        listeners.delete(eventName);
      };
    }
  ),
}));

describe("useInterview", () => {
  beforeEach(() => {
    listeners.clear();
    vi.mocked(invoke).mockReset();
  });

  it("chat:interview_request 세션 필터링, 제출/건너뛰기 잠금 및 chat:done 정리를 수행한다", async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    const { result } = renderHook(() => useInterview("s-1"));

    // 다른 세션 이벤트 무시
    act(() => {
      listeners.get("chat:interview_request")?.({
        payload: {
          requestId: "req-other",
          sessionId: "s-2",
          title: "다른 방",
          questions: [],
        },
      });
    });
    expect(result.current.pendingInterviews).toHaveLength(0);

    // 현재 세션 이벤트 수신
    act(() => {
      listeners.get("chat:interview_request")?.({
        payload: {
          requestId: "req-1",
          sessionId: "s-1",
          title: "방향 확인",
          questions: [
            { id: "q1", question: "대상", type: "text", required: true },
          ],
        },
      });
    });
    expect(result.current.pendingInterviews).toHaveLength(1);
    expect(result.current.pendingInterviews[0]?.status).toBe("pending");

    await act(async () => {
      await result.current.submitInterview("req-1", [
        { questionId: "q1", question: "대상", textAnswer: "개발팀" },
      ]);
    });
    expect(result.current.pendingInterviews[0]?.status).toBe("submitted");

    // chat:done 시 정리
    act(() => {
      listeners.get("chat:done")?.({
        payload: { sessionId: "s-1", cachedContentTokenCount: null },
      });
    });
    expect(result.current.pendingInterviews).toHaveLength(0);
  });

  it("CHAT_TOAST_INTERVIEW_INVALID 오류 시 카드를 유지하고, CHAT_TOAST_INTERVIEW_NOT_FOUND 시 제거한다", async () => {
    const { result } = renderHook(() => useInterview("s-1"));

    act(() => {
      listeners.get("chat:interview_request")?.({
        payload: {
          requestId: "req-val",
          sessionId: "s-1",
          title: "유효성 테스트",
          questions: [{ id: "q1", question: "필수", type: "text", required: true }],
        },
      });
    });

    vi.mocked(invoke).mockRejectedValueOnce({
      code: "CHAT_TOAST_INTERVIEW_INVALID",
      message: "필수 응답 누락",
    });
    await act(async () => {
      await result.current.submitInterview("req-val", []);
    });
    expect(result.current.pendingInterviews).toHaveLength(1);
    expect(result.current.pendingInterviews[0]?.status).toBe("pending");

    vi.mocked(invoke).mockRejectedValueOnce({
      code: "CHAT_TOAST_INTERVIEW_NOT_FOUND",
      message: "만료됨",
    });
    await act(async () => {
      await result.current.skipInterview("req-val");
    });
    expect(result.current.pendingInterviews).toHaveLength(0);
  });
});
