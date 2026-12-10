import { renderHook, act } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { useTauriEvent } from "./useTauriEvent";

const mockListen = vi.fn();

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => mockListen(...args),
}));

describe("useTauriEvent", () => {
  beforeEach(() => {
    mockListen.mockReset();
  });

  it("마운트 시 이벤트를 구독하고 언마운트 시 안전하게 해제한다", async () => {
    const unlisten = vi.fn();
    let capturedCallback: ((event: { payload: string }) => void) | null = null;

    mockListen.mockImplementationOnce(
      async (_name: string, cb: (event: { payload: string }) => void) => {
        capturedCallback = cb;
        return unlisten;
      }
    );

    const handler = vi.fn();
    const { unmount } = renderHook(() => useTauriEvent("chat:chunk", handler));

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockListen).toHaveBeenCalledTimes(1);
    act(() => {
      capturedCallback?.({ payload: "hello" });
    });
    expect(handler).toHaveBeenCalledWith("hello");

    unmount();
    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it("listen 완료 전에 언마운트되어도 resolve 시 즉시 unlisten을 호출한다", async () => {
    const unlisten = vi.fn();
    let resolveListen!: (fn: () => void) => void;

    mockListen.mockImplementationOnce(
      () =>
        new Promise<() => void>((resolve) => {
          resolveListen = resolve;
        })
    );

    const { unmount } = renderHook(() => useTauriEvent("chat:done", vi.fn()));
    unmount();

    await act(async () => {
      resolveListen(unlisten);
      await Promise.resolve();
    });

    expect(unlisten).toHaveBeenCalledTimes(1);
  });
});
