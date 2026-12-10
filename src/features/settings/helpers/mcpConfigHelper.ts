// 외부 MCP 서버 JSON 설정 파싱 및 유효성 검사 보조 함수

import type { ConnectMcpServerRequest } from "../types/settings";

function validateServerEntry(
  serverName: string,
  entry: unknown
): ConnectMcpServerRequest {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
    throw new Error(`${serverName} 서버 설정은 JSON 객체여야 합니다.`);
  }

  const record = entry as Record<string, unknown>;
  const command =
    typeof record.command === "string" ? record.command.trim() : "";

  if (!serverName.trim()) {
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
    serverName: serverName.trim(),
    command,
    args,
    env,
  };
}

/**
 * 단일 MCP 서버 JSON(`{ serverName, command, args?, env? }`)을 파싱·검증합니다.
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
  return validateServerEntry(serverName, record);
}

/**
 * `{ serverName, command, args?, env? }` 단일 형식과 `{ mcpServers: { [name]: ... } }` 다중 형식을 모두 파싱·검증합니다.
 */
export function parseAndValidateMcpConfigList(
  rawJson: string
): ConnectMcpServerRequest[] {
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
  if ("mcpServers" in record) {
    const serversObj = record.mcpServers;
    if (
      typeof serversObj !== "object" ||
      serversObj === null ||
      Array.isArray(serversObj)
    ) {
      throw new Error('"mcpServers" 필드는 키-값 객체여야 합니다.');
    }
    const entries = Object.entries(serversObj as Record<string, unknown>);
    if (entries.length === 0) {
      throw new Error("등록할 MCP 서버 항목이 비어 있습니다.");
    }
    return entries.map(([name, cfg]) => validateServerEntry(name, cfg));
  }

  const serverName =
    typeof record.serverName === "string" ? record.serverName.trim() : "";
  return [validateServerEntry(serverName, record)];
}
