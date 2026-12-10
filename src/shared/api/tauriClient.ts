import { invoke } from "@tauri-apps/api/core";
import {
  generateTraceId,
  logTraceError,
  logTraceStart,
  logTraceSuccess,
} from "../logger/traceLogger";
import type { ErrorNotificationHandler, InvokeError, UxTag } from "../types/ipc";

let errorNotifier: ErrorNotificationHandler | null = null;

/** UX 태그(`MODAL` / `TOAST`)에 따른 UI 에러 알림 핸들러를 등록합니다. */
export function registerErrorNotifier(handler: ErrorNotificationHandler | null): void {
  errorNotifier = handler;
}

/** 비동기 이벤트(`chat:error` 등) 또는 IPC 실패 에러를 UX 태그 규칙에 따라 알림 핸들러로 전달합니다. */
export function notifyInvokeError(error: InvokeError): void {
  if (!errorNotifier) {
    return;
  }
  const uxTag = parseUxTag(error.code);
  errorNotifier(uxTag, error);
}

/** `[도메인]_[UX태그]_[상세원인]` 형식의 에러 코드에서 UX 태그를 추출합니다. */
export function parseUxTag(code: string): UxTag {
  const parts = code.toUpperCase().split("_");
  if (parts.length >= 2) {
    if (parts[1] === "MODAL") {
      return "MODAL";
    }
    if (parts[1] === "TOAST") {
      return "TOAST";
    }
  }
  return "TOAST";
}

/** 알 수 없는 예외 객체를 공통 `InvokeError` 형식으로 정규화합니다. */
export function normalizeInvokeError(err: unknown): InvokeError {
  if (typeof err === "object" && err !== null) {
    const record = err as Record<string, unknown>;
    if (typeof record.code === "string" && typeof record.message === "string") {
      return { code: record.code, message: record.message };
    }
    if (typeof record.message === "string") {
      return { code: "DB_TOAST_UNKNOWN_ERROR", message: record.message };
    }
  }
  if (typeof err === "string") {
    return { code: "DB_TOAST_UNKNOWN_ERROR", message: err };
  }
  return {
    code: "DB_TOAST_UNKNOWN_ERROR",
    message: "알 수 없는 오류가 발생했습니다.",
  };
}

/**
 * `traceId` 자동 주입, 실행 시간 로깅, UX 태그 기반 에러 분기를 수행하는 공통 Tauri `invoke` 래퍼입니다.
 */
export async function invokeCommand<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  const traceId = generateTraceId();
  const payload = { ...(args ?? {}), traceId };
  const startedAt = performance.now();

  logTraceStart(traceId, command, args);

  try {
    const result = await invoke<T>(command, payload);
    const elapsedMs = Math.round(performance.now() - startedAt);
    logTraceSuccess(traceId, command, result, elapsedMs);
    return result;
  } catch (rawError) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    const normalized = normalizeInvokeError(rawError);
    const uxTag = parseUxTag(normalized.code);

    logTraceError(traceId, command, normalized, uxTag, elapsedMs);

    if (errorNotifier) {
      errorNotifier(uxTag, normalized);
    }
    throw normalized;
  }
}
