import type { InvokeError, UxTag } from "../types/ipc";
import { maskSensitiveFields } from "../utils/format";

/** 종단간 추적을 위한 고유 `traceId`를 생성합니다. */
export function generateTraceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `trace-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const MAX_LOG_STRING_LEN = 200;

/** 대용량 파일 본문(`content` 등)이 콘솔 로그를 도배하지 않도록 길이를 축약합니다. */
function summarizePayloadForLog(value: unknown): unknown {
  const masked = maskSensitiveFields(value);
  if (typeof masked === "string") {
    return masked.length > MAX_LOG_STRING_LEN
      ? `<truncated len=${masked.length}>`
      : masked;
  }
  if (Array.isArray(masked)) {
    return masked.map((item) => summarizePayloadForLog(item));
  }
  if (masked !== null && typeof masked === "object") {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(masked as Record<string, unknown>)) {
      next[k] = summarizePayloadForLog(v);
    }
    return next;
  }
  return masked;
}

/** IPC 호출 시작 로그를 기록합니다. */
export function logTraceStart(
  traceId: string,
  command: string,
  args?: Record<string, unknown>
): void {
  console.info("[IPC:START]", {
    traceId,
    command,
    params: summarizePayloadForLog(args ?? {}),
  });
}

/** IPC 호출 성공 로그(리턴값 및 실행 시간 포함)를 기록합니다. */
export function logTraceSuccess(
  traceId: string,
  command: string,
  result: unknown,
  elapsedMs: number
): void {
  console.info("[IPC:SUCCESS]", {
    traceId,
    command,
    result: summarizePayloadForLog(result),
    elapsedMs,
  });
}

/** IPC 호출 실패 로그(에러 코드, UX 태그, 실행 시간 포함)를 기록합니다. */
export function logTraceError(
  traceId: string,
  command: string,
  error: InvokeError,
  uxTag: UxTag,
  elapsedMs: number
): void {
  console.error("[IPC:ERROR]", {
    traceId,
    command,
    uxTag,
    error,
    elapsedMs,
  });
}
