// 외부 MCP 서버 JSON 설정 파싱 및 유효성 검사 보조 함수

import type { ConnectMcpServerRequest } from "../types/settings";

/**
 * 사용자가 입력한 MCP 서버 JSON 문자열을 파싱하여 `ConnectMcpServerRequest`로 정규화합니다.
 * `{ serverName, command, args?, env? }` 형태를 지원합니다.
 */
export function parseAndValidateMcpConfigJson(
  rawJson: string
): ConnectMcpServerRequest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("유효한 JSON 형식이 아닙니다.");
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("MCP 설정은 JSON 객체여야 합니다.");
  }

  const record = parsed as Record<string, unknown>;
  const serverName =
    typeof record.serverName === "string" ? record.serverName.trim() : "";
  const command =
    typeof record.command === "string" ? record.command.trim() : "";

  if (!serverName) {
    throw new Error("serverName 필드가 필요합니다.");
  }
  if (!command) {
    throw new Error("command 필드가 필요합니다.");
  }

  let args: string[] = [];
  if (record.args !== undefined) {
    if (
      !Array.isArray(record.args) ||
      !record.args.every((item) => typeof item === "string")
    ) {
      throw new Error("args 필드는 문자열 배열이어야 합니다.");
    }
    args = record.args;
  }

  const env: Record<string, string> = {};
  if (record.env !== undefined) {
    if (
      typeof record.env !== "object" ||
      record.env === null ||
      Array.isArray(record.env)
    ) {
      throw new Error("env 필드는 키-값 문자열 객체여야 합니다.");
    }
    for (const [k, v] of Object.entries(record.env as Record<string, unknown>)) {
      if (typeof v !== "string") {
        throw new Error(`env.${k} 값은 문자열이어야 합니다.`);
      }
      env[k] = v;
    }
  }

  return {
    serverName,
    command,
    args,
    env,
  };
}
