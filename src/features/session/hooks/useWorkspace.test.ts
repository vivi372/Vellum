import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { useWorkspacePicker } from "./useWorkspacePicker";
import { useWorkspaceExplorer } from "./useWorkspaceExplorer";

const mockInvoke = vi.fn();
const mockDialogOpen = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => mockDialogOpen(...args),
}));

describe("useWorkspacePicker & useWorkspaceExplorer", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockDialogOpen.mockReset();
  });

  it("폴더 선택 시 set_session_workspace를 호출하고 콜백을 실행한다", async () => {
    mockDialogOpen.mockResolvedValueOnce("C:/Projects/Vellum");
    mockInvoke.mockResolvedValueOnce(undefined);
    const onChanged = vi.fn();

    const { result } = renderHook(() =>
      useWorkspacePicker({ sessionId: "s-1", onWorkspaceChanged: onChanged })
    );

    let picked: string | null = null;
    await act(async () => {
      picked = await result.current.pickWorkspaceFolder();
    });

    expect(picked).toBe("C:/Projects/Vellum");
    expect(mockInvoke).toHaveBeenCalledWith(
      "set_session_workspace",
      expect.objectContaining({
        sessionId: "s-1",
        path: "C:/Projects/Vellum",
      })
    );
    expect(onChanged).toHaveBeenCalledWith("C:/Projects/Vellum");
  });

  it("세션 생성 전(sessionId: null) 폴더 선택 시 set_draft_workspace를 호출한다", async () => {
    mockDialogOpen.mockResolvedValueOnce("C:/Projects/Draft");
    mockInvoke.mockResolvedValueOnce(undefined);
    const onChanged = vi.fn();

    const { result } = renderHook(() =>
      useWorkspacePicker({ sessionId: null, onWorkspaceChanged: onChanged })
    );

    let picked: string | null = null;
    await act(async () => {
      picked = await result.current.pickWorkspaceFolder();
    });

    expect(picked).toBe("C:/Projects/Draft");
    expect(mockInvoke).toHaveBeenCalledWith(
      "set_draft_workspace",
      expect.objectContaining({
        path: "C:/Projects/Draft",
      })
    );
    expect(onChanged).toHaveBeenCalledWith("C:/Projects/Draft");
  });

  it("다이얼로그 취소 시 set_session_workspace를 호출하지 않는다", async () => {
    mockDialogOpen.mockResolvedValueOnce(null);

    const { result } = renderHook(() =>
      useWorkspacePicker({ sessionId: "s-1" })
    );

    let picked: string | null = "initial";
    await act(async () => {
      picked = await result.current.pickWorkspaceFolder();
    });

    expect(picked).toBeNull();
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it("루트 1뎁스 로드 후 폴더 펼침 시 하위 1뎁스를 지연 로딩한다", async () => {
    mockInvoke
      .mockResolvedValueOnce([
        { name: "docs", path: "C:/ws/docs", isDir: true, extension: null },
        { name: "readme.md", path: "C:/ws/readme.md", isDir: false, extension: "md" },
      ])
      .mockResolvedValueOnce([
        { name: "spec.html", path: "C:/ws/docs/spec.html", isDir: false, extension: "html" },
      ]);

    const { result } = renderHook(() =>
      useWorkspaceExplorer("s-1", "C:/ws")
    );

    await waitFor(() => expect(result.current.isLoadingRoot).toBe(false));
    expect(result.current.rootNodes).toHaveLength(2);

    await act(async () => {
      await result.current.toggleFolder("C:/ws/docs");
    });

    expect(result.current.expandedPaths["C:/ws/docs"]).toBe(true);
    expect(result.current.childrenByPath["C:/ws/docs"]).toHaveLength(1);
    expect(mockInvoke).toHaveBeenCalledTimes(2);

    // 접었다가 다시 펼칠 때는 캐시된 하위 노드를 재사용해 추가 IPC 호출 없음
    await act(async () => {
      await result.current.toggleFolder("C:/ws/docs");
      await result.current.toggleFolder("C:/ws/docs");
    });
    expect(mockInvoke).toHaveBeenCalledTimes(2);
  });

  it("workspacePath가 null이어도 기본 폴더 폴백을 위해 트리를 조회하고, 폴더 로드 실패 시 펼침 상태를 원복한다", async () => {
    mockInvoke
      .mockResolvedValueOnce([
        { name: "broken", path: "C:/default/broken", isDir: true, extension: null },
      ])
      .mockRejectedValueOnce({ code: "TOOL_TOAST_PATH_OUT_OF_SCOPE", message: "차단" });

    const { result } = renderHook(() => useWorkspaceExplorer("s-1", null));

    await waitFor(() => expect(result.current.isLoadingRoot).toBe(false));
    expect(result.current.rootNodes).toHaveLength(1);

    await act(async () => {
      await expect(result.current.toggleFolder("C:/default/broken")).rejects.toEqual({
        code: "TOOL_TOAST_PATH_OUT_OF_SCOPE",
        message: "차단",
      });
    });

    expect(result.current.expandedPaths["C:/default/broken"]).toBe(false);
    expect(result.current.loadingPaths["C:/default/broken"]).toBe(false);
  });
});
