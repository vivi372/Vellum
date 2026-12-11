// 설정 및 외부 MCP 서버 연동을 위한 프론트엔드 DTO 타입 정의

/** 백엔드 `AppSettings`와 매핑되는 통합 설정 모델 */
export interface AppSettings {
  geminiApiKey?: string;
  tavilyApiKey?: string;
  model: "Gemini 4 Hydrogen" | "Gemini 4 Neon";
  systemPrompt: string;
  defaultWorkspacePath: string;
  maxToolLoopCount: number;
  contextLimitN: number;
  contextTrimBlockM: number;
}

/** 외부 stdio MCP 서버 구성 타입 */
export interface ExternalMcpConfig {
  serverName: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  enabled?: boolean;
}

/** `connect_mcp_server` IPC 요청 페이로드 */
export interface ConnectMcpServerRequest {
  serverName: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** `toggle_mcp_server` IPC 요청 페이로드 */
export interface ToggleMcpServerRequest {
  serverName: string;
  enabled: boolean;
}

/** `delete_mcp_server` IPC 요청 페이로드 */
export interface DeleteMcpServerRequest {
  serverName: string;
}

/** `connect_mcp_server` / `toggle_mcp_server` IPC 응답 DTO */
export interface McpServerStatusResponse {
  serverName: string;
  enabled: boolean;
  tools: string[];
}
