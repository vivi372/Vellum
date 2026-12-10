const SENSITIVE_KEY_PATTERN = /(api_?key|secret|token|password|env)/i;

/** Unix 밀리초 타임스탬프를 한국어 로케일 날짜/시각 문자열로 포맷팅합니다. */
export function formatTimestamp(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "-";
  }
  return new Intl.DateTimeFormat("ko-KR", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

/** 숫자를 천 단위 구분 기호가 포함된 문자열로 포맷팅합니다. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "0";
  }
  return new Intl.NumberFormat("ko-KR").format(value);
}

/** 로그 기록 전 민감 키(API 키, env 등)를 `***`로 마스킹합니다. */
export function maskSensitiveFields(input: unknown): unknown {
  if (input === null || input === undefined) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map(maskSensitiveFields);
  }
  if (typeof input === "object") {
    const masked: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      masked[key] = SENSITIVE_KEY_PATTERN.test(key) ? "***" : maskSensitiveFields(val);
    }
    return masked;
  }
  return input;
}
