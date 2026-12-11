// 설정 및 외부 stdio MCP 서버 관련 Tauri IPC 호출 래퍼

import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  AppSettings,
  ConnectMcpServerRequest,
  McpServerStatusResponse,
  ToggleMcpServerRequest,
} from "../types/settings";

/** 저장된 애플리케이션 설정을 조회합니다(API 키는 `***`로 마스킹됨). */
export async function getSettings(): Promise<AppSettings> {
  return invokeCommand<AppSettings>("get_settings");
}

/** 애플리케이션 설정을 검증 및 저장합니다. */
export async function updateSettings(settings: AppSettings): Promise<void> {
  return invokeCommand<void>("update_settings", { settings });
}

/** 외부 stdio MCP 서버를 등록·스폰하고 수집된 도구 목록을 반환합니다. */
export async function connectMcpServer(
  request: ConnectMcpServerRequest
): Promise<McpServerStatusResponse> {
  return invokeCommand<McpServerStatusResponse>("connect_mcp_server", {
    serverName: request.serverName,
    command: request.command,
    args: request.args,
    env: request.env,
  });
}

/** 등록된 외부 stdio MCP 서버 목록과 활성 도구 상태를 조회합니다. */
export async function getMcpServers(): Promise<McpServerStatusResponse[]> {
  return invokeCommand<McpServerStatusResponse[]>("get_mcp_servers");
}

/** 등록된 외부 stdio MCP 서버를 활성화하거나 중지합니다. */
export async function toggleMcpServer(
  request: ToggleMcpServerRequest
): Promise<McpServerStatusResponse> {
  return invokeCommand<McpServerStatusResponse>("toggle_mcp_server", {
    serverName: request.serverName,
    enabled: request.enabled,
  });
}

/** 등록된 외부 stdio MCP 서버를 종료·삭제합니다. */
export async function deleteMcpServer(serverName: string): Promise<void> {
  return invokeCommand<void>("delete_mcp_server", {
    serverName,
  });
}
