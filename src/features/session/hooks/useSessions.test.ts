import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { useSessions } from "./useSessions";
import { shortenWorkspacePath } from "../helpers/pathHelper";
import type { Session } from "../types/session";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

const sampleSession = (id: string, title = "새 대화"): Session => ({
  id,
  title,
  workspacePath: "C:/Dev/Vellum",
  contextAnchorAt: null,
  createdAt: 1000,
  updatedAt: 1000,
});

describe("useSessions & pathHelper", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it("빈 상태(세션 0개)를 정상 조회하고 새 세션 생성 및 삭제를 반영한다", async () => {
    mockInvoke
      .mockResolvedValueOnce([]) // 초기 get_sessions
      .mockResolvedValueOnce(sampleSession("s-1", "첫 대화")) // create_session
      .mockResolvedValueOnce(undefined); // delete_session

    const { result } = renderHook(() => useSessions(true));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.sessions).toEqual([]);

    await act(async () => {
      await result.current.createNewSession({ title: "첫 대화" });
    });
    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.activeSessionId).toBe("s-1");

    await act(async () => {
      await result.current.removeSession("s-1");
    });
    expect(result.current.sessions).toEqual([]);
    expect(result.current.activeSessionId).toBeNull();
  });

  it("긴 작업 폴더 경로를 축약 표시하고 maxLength 경계값을 지킨다", () => {
    expect(shortenWorkspacePath(null)).toBe("폴더 미지정");
    expect(shortenWorkspacePath("C:/Dev/Vellum")).toBe("C:/Dev/Vellum");
    expect(shortenWorkspacePath("C:\\Users\\developer\\Documents\\Projects\\Vellum", 25)).toBe(
      ".../Projects/Vellum"
    );
    expect(shortenWorkspacePath("C:/very-long-single-folder-name", 10).length).toBeLessThanOrEqual(10);
    expect(shortenWorkspacePath("C:/a/b/very-long-segment-name", 10).length).toBeLessThanOrEqual(10);
    expect(shortenWorkspacePath("C:/a/b", 3)).toBe("C:/");
    expect(shortenWorkspacePath("C:/a/b", 0)).toBe("");
  });
});
