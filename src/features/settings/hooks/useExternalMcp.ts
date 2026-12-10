// 외부 stdio MCP 서버 연결 및 활성화/비활성화 상태 관리 훅

import { useCallback, useState } from "react";
import { connectMcpServer, toggleMcpServer } from "../api/settingsApi";
import { parseAndValidateMcpConfigJson } from "../helpers/mcpConfigHelper";
import type {
  ConnectMcpServerRequest,
  McpServerStatusResponse,
} from "../types/settings";

export interface UseExternalMcpResult {
  servers: McpServerStatusResponse[];
  connecting: boolean;
  error: string | null;
  connectServer: (
    request: ConnectMcpServerRequest
  ) => Promise<McpServerStatusResponse | null>;
  connectFromJson: (
    rawJson: string
  ) => Promise<McpServerStatusResponse | null>;
  toggleServer: (
    serverName: string,
    enabled: boolean
  ) => Promise<McpServerStatusResponse | null>;
}

/**
 * 외부 stdio MCP 서버 목록과 연결/토글 동작을 관리하는 커스텀 훅입니다.
 */
export function useExternalMcp(
  initialServers: McpServerStatusResponse[] = []
): UseExternalMcpResult {
  const [servers, setServers] =
    useState<McpServerStatusResponse[]>(initialServers);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upsertServer = useCallback((status: McpServerStatusResponse) => {
    setServers((prev) => {
      const idx = prev.findIndex((s) => s.serverName === status.serverName);
      if (idx === -1) {
        return [...prev, status];
      }
      const next = [...prev];
      next[idx] = status;
      return next;
    });
  }, []);

  const connectServer = useCallback(
    async (
      request: ConnectMcpServerRequest
    ): Promise<McpServerStatusResponse | null> => {
      setConnecting(true);
      setError(null);
      try {
        const status = await connectMcpServer(request);
        upsertServer(status);
        return status;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === "object" && err !== null && "message" in err
              ? String((err as { message: unknown }).message)
              : "MCP 서버 연결에 실패했습니다.";
        setError(msg);
        return null;
      } finally {
        setConnecting(false);
      }
    },
    [upsertServer]
  );

  const connectFromJson = useCallback(
    async (rawJson: string): Promise<McpServerStatusResponse | null> => {
      try {
        const parsed = parseAndValidateMcpConfigJson(rawJson);
        return await connectServer(parsed);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "MCP JSON 설정이 올바르지 않습니다.";
        setError(msg);
        return null;
      }
    },
    [connectServer]
  );

  const toggleServer = useCallback(
    async (
      serverName: string,
      enabled: boolean
    ): Promise<McpServerStatusResponse | null> => {
      setConnecting(true);
      setError(null);
      try {
        const status = await toggleMcpServer({ serverName, enabled });
        upsertServer(status);
        return status;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === "object" && err !== null && "message" in err
              ? String((err as { message: unknown }).message)
              : "MCP 서버 상태 전환에 실패했습니다.";
        setError(msg);
        return null;
      } finally {
        setConnecting(false);
      }
    },
    [upsertServer]
  );

  return {
    servers,
    connecting,
    error,
    connectServer,
    connectFromJson,
    toggleServer,
  };
}
