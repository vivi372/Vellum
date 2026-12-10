import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  invokeCommand,
  normalizeInvokeError,
  parseUxTag,
  registerErrorNotifier,
} from "./tauriClient";
import { maskSensitiveFields } from "../utils/format";

const mockInvoke = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

describe("tauriClient & traceLogger", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    registerErrorNotifier(null);
  });

  it("UX 태그를 두 번째 세그먼트 기준으로 정확히 파싱한다", () => {
    expect(parseUxTag("SESSION_TOAST_NOT_FOUND")).toBe("TOAST");
    expect(parseUxTag("DB_MODAL_QUERY_FAILED")).toBe("MODAL");
    expect(parseUxTag("SESSION_TOAST_MODAL_BUSY")).toBe("TOAST");
    expect(parseUxTag("UNKNOWN_ERROR")).toBe("TOAST");
  });

  it("invokeCommand 호출 시 traceId를 자동 주입하고 결과를 반환한다", async () => {
    mockInvoke.mockResolvedValueOnce([{ id: "s-1" }]);

    const res = await invokeCommand<Array<{ id: string }>>("get_sessions");
    expect(res).toEqual([{ id: "s-1" }]);
    expect(mockInvoke).toHaveBeenCalledTimes(1);

    const [cmd, payload] = mockInvoke.mock.calls[0];
    expect(cmd).toBe("get_sessions");
    expect(typeof (payload as Record<string, unknown>).traceId).toBe("string");
  });

  it("InvokeError 발생 시 UX 태그에 따라 MODAL/TOAST 알림 핸들러를 자동 분기한다", async () => {
    const notifier = vi.fn();
    registerErrorNotifier(notifier);

    mockInvoke.mockRejectedValueOnce({
      code: "DB_MODAL_QUERY_FAILED",
      message: "DB 오류",
    });

    await expect(invokeCommand("get_sessions")).rejects.toEqual({
      code: "DB_MODAL_QUERY_FAILED",
      message: "DB 오류",
    });
    expect(notifier).toHaveBeenCalledWith("MODAL", {
      code: "DB_MODAL_QUERY_FAILED",
      message: "DB 오류",
    });

    mockInvoke.mockRejectedValueOnce({
      code: "SESSION_TOAST_NOT_FOUND",
      message: "세션 없음",
    });

    await expect(invokeCommand("delete_session", { sessionId: "bad" })).rejects.toEqual({
      code: "SESSION_TOAST_NOT_FOUND",
      message: "세션 없음",
    });
    expect(notifier).toHaveBeenCalledWith("TOAST", {
      code: "SESSION_TOAST_NOT_FOUND",
      message: "세션 없음",
    });
  });

  it("비표준 예외(문자열/메시지 객체/미상 값)를 InvokeError로 정규화한다", () => {
    expect(normalizeInvokeError("raw string error")).toEqual({
      code: "DB_TOAST_UNKNOWN_ERROR",
      message: "raw string error",
    });
    expect(normalizeInvokeError(new Error("boom"))).toEqual({
      code: "DB_TOAST_UNKNOWN_ERROR",
      message: "boom",
    });
    expect(normalizeInvokeError(null)).toEqual({
      code: "DB_TOAST_UNKNOWN_ERROR",
      message: "알 수 없는 오류가 발생했습니다.",
    });
  });

  it("민감 키(apiKey, env 등)를 ***로 마스킹한다", () => {
    const masked = maskSensitiveFields({
      apiKey: "AIzaSecret",
      env: { SECRET_TOKEN: "abc" },
      title: "일반 제목",
    });
    expect(masked).toEqual({
      apiKey: "***",
      env: "***",
      title: "일반 제목",
    });
  });
});
