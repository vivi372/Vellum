import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { SessionPlan } from "../types/plan";

const invokeMock = vi.fn();
const listeners = new Map<string, (payload: unknown) => void>();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (eventName: string, handler: (e: { payload: unknown }) => void) => {
    listeners.set(eventName, (payload) => handler({ payload }));
    return () => {
      listeners.delete(eventName);
    };
  }),
}));

import { useSessionPlan } from "./useSessionPlan";

const PLAN_A: SessionPlan = {
  sessionId: "s-a",
  title: "A 작업",
  updatedAt: 1000,
  steps: [{ id: "step_1", label: "A-1", status: "in_progress" }],
};

const PLAN_B_LIVE: SessionPlan = {
  sessionId: "s-b",
  title: "B 실시간 작업",
  updatedAt: 2000,
  steps: [{ id: "step_1", label: "B-1", status: "done" }],
};

describe("useSessionPlan", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    listeners.clear();
  });

  it("초기 get_session_plan 복원, chat:plan_updated 실시간 반영, 세션 전환 격리 및 clearPlan을 수행한다", async () => {
    invokeMock.mockResolvedValueOnce(PLAN_A);

    const { result, rerender } = renderHook(
      ({ sid }: { sid: string | null }) => useSessionPlan(sid),
      { initialProps: { sid: "s-a" as string | null } }
    );

    await waitFor(() => {
      expect(result.current.plan).toEqual(PLAN_A);
    });

    // 세션 전환 시 이전 세션 플랜 즉시 제거 및 B 초기 조회 중 도착한 실시간 이벤트 우선 유지 검증
    let resolveBGet: ((value: SessionPlan | null) => void) | undefined;
    invokeMock.mockImplementationOnce(
      () =>
        new Promise<SessionPlan | null>((resolve) => {
          resolveBGet = resolve;
        })
    );

    rerender({ sid: "s-b" });
    expect(result.current.plan).toBeNull();

    await act(async () => {
      listeners.get("chat:plan_updated")?.({
        sessionId: "s-b",
        plan: PLAN_B_LIVE,
      });
    });
    expect(result.current.plan).toEqual(PLAN_B_LIVE);

    // 지연된 초기 조회가 null로 응답해도 실시간 상태를 덮어쓰지 않아야 함
    await act(async () => {
      resolveBGet?.(null);
    });
    expect(result.current.plan).toEqual(PLAN_B_LIVE);

    // clearPlan 호출 시 clear_session_plan IPC 호출 및 상태 초기화
    invokeMock.mockResolvedValueOnce(null);
    await act(async () => {
      await result.current.clearPlan();
    });
    expect(invokeMock).toHaveBeenCalledWith(
      "clear_session_plan",
      expect.objectContaining({ sessionId: "s-b" })
    );
    expect(result.current.plan).toBeNull();
  });
});
