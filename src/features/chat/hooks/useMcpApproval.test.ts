// Unit 5 useMcpApproval 훅 단위 테스트

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useMcpApproval } from "./useMcpApproval";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

describe("useMcpApproval", () => {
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

  it("현재 세션의 승인 요청을 수신하고 승인/거절 시 resolve_mcp_approval을 호출한다", async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    const { result } = renderHook(() => useMcpApproval("s-1"));

    act(() => {
      // 다른 세션 요청은 무시되어야 함
      listeners.get(TAURI_EVENTS.CHAT_MCP_APPROVAL_REQUEST)?.({
        payload: {
          requestId: "req-other",
          sessionId: "s-other",
          serverName: "other",
          command: "npx",
          args: [],
          envKeys: [],
        },
      });
      listeners.get(TAURI_EVENTS.CHAT_MCP_APPROVAL_REQUEST)?.({
        payload: {
          requestId: "req-1",
          sessionId: "s-1",
          serverName: "github",
          command: "npx",
          args: ["-y", "server-github"],
          envKeys: ["GITHUB_TOKEN"],
        },
      });
    });

    expect(result.current.pendingApprovals).toHaveLength(1);
    expect(result.current.pendingApprovals[0]?.serverName).toBe("github");

    await act(async () => {
      await result.current.approve("req-1");
    });

    expect(invoke).toHaveBeenCalledWith(
      "resolve_mcp_approval",
      expect.objectContaining({
        requestId: "req-1",
        approved: true,
        traceId: expect.any(String),
      })
    );
    expect(result.current.pendingApprovals).toHaveLength(0);
  });

  it("chat:done 또는 chat:error 수신 시 대기 중인 만료 승인 카드를 정리하고, 만료된 요청 응답 실패 시에도 카드를 제거한다", async () => {
    const { result } = renderHook(() => useMcpApproval("s-1"));

    act(() => {
      listeners.get(TAURI_EVENTS.CHAT_MCP_APPROVAL_REQUEST)?.({
        payload: {
          requestId: "req-stale",
          sessionId: "s-1",
          serverName: "github",
          command: "npx",
          args: [],
          envKeys: [],
        },
      });
    });
    expect(result.current.pendingApprovals).toHaveLength(1);

    act(() => {
      listeners.get(TAURI_EVENTS.CHAT_DONE)?.({
        payload: { sessionId: "s-1", cachedContentTokenCount: 100 },
      });
    });
    expect(result.current.pendingApprovals).toHaveLength(0);

    act(() => {
      listeners.get(TAURI_EVENTS.CHAT_MCP_APPROVAL_REQUEST)?.({
        payload: {
          requestId: "req-expired",
          sessionId: "s-1",
          serverName: "fs",
          command: "npx",
          args: [],
          envKeys: [],
        },
      });
    });
    vi.mocked(invoke).mockRejectedValueOnce({
      code: "MCP_TOAST_PROTOCOL_FAILED",
      message: "만료된 요청",
    });

    await act(async () => {
      await expect(result.current.reject("req-expired")).rejects.toBeDefined();
    });
    expect(result.current.pendingApprovals).toHaveLength(0);
  });
});
