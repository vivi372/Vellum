// 설정 모달 - 외부 stdio MCP 서버 관리 및 JSON 등록 탭

import type React from "react";
import { useState } from "react";
import { Check, Database, ShieldAlert, Trash2 } from "lucide-react";
import { parseAndValidateMcpConfigList } from "../helpers/mcpConfigHelper";
import type {
  ConnectMcpServerRequest,
  McpServerStatusResponse,
} from "../types/settings";

const DEFAULT_MCP_TEMPLATE = JSON.stringify(
  {
    serverName: "example-server",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-everything"],
    env: {},
  },
  null,
  2
);

interface McpServerRowProps {
  server: McpServerStatusResponse;
  connecting: boolean;
  onToggle: (
    serverName: string,
    enabled: boolean
  ) => Promise<McpServerStatusResponse | null>;
  onDelete?: (serverName: string) => Promise<boolean>;
}

const McpServerRow: React.FC<McpServerRowProps> = ({
  server,
  connecting,
  onToggle,
  onDelete,
}) => {
  const dotClass = server.enabled
    ? "bg-[var(--v-emerald)]"
    : "bg-[var(--v-faint)]";
  const stateTextClass = server.enabled
    ? "text-[var(--v-emerald)]"
    : "text-[var(--v-muted)]";
  const btnClass = server.enabled
    ? "bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] border-[var(--v-btn-primary-bg)]"
    : "bg-[var(--v-canvas)] text-[var(--v-muted)] border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:text-[var(--v-ink)]";

  return (
    <div className="px-3.5 py-3 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className={`w-1.5 h-1.5 rounded-none ${dotClass}`} />
          <span className="font-mono text-[13px] font-medium text-[var(--v-ink)]">
            {server.serverName}
          </span>
          <span className={`font-mono text-[10px] uppercase ${stateTextClass}`}>
            {server.enabled ? "CONNECTED" : "DISABLED"}
          </span>
        </div>
        <div className="font-mono text-[11px] text-[var(--v-muted)] truncate mt-0.5">
          {server.tools.length > 0
            ? `도구 ${server.tools.length}개: ${server.tools.join(", ")}`
            : "수집된 도구 없음"}
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={connecting}
          onClick={() => void onToggle(server.serverName, !server.enabled)}
          className={`px-2.5 py-1 font-mono text-[11px] border rounded-none transition-colors duration-150 disabled:opacity-50 ${btnClass}`}
        >
          {server.enabled ? "ON" : "OFF"}
        </button>
        {onDelete && (
          <button
            type="button"
            disabled={connecting}
            onClick={() => void onDelete(server.serverName)}
            title={`${server.serverName} 서버 삭제`}
            aria-label={`${server.serverName} 서버 삭제`}
            className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-red)] border border-[var(--v-border)] hover:border-[var(--v-red)] bg-[var(--v-canvas)] rounded-none transition-colors duration-150 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

interface ExternalMcpTabProps {
  servers: McpServerStatusResponse[];
  connecting: boolean;
  onConnectServer: (
    request: ConnectMcpServerRequest
  ) => Promise<McpServerStatusResponse | null>;
  onToggleServer: (
    serverName: string,
    enabled: boolean
  ) => Promise<McpServerStatusResponse | null>;
  onDeleteServer?: (serverName: string) => Promise<boolean>;
}

/**
 * Rust 내장 도구 안내, 등록된 외부 stdio MCP 서버 ON/OFF 토글 및 JSON 등록 편집기 탭입니다.
 */
export const ExternalMcpTab: React.FC<ExternalMcpTabProps> = ({
  servers,
  connecting,
  onConnectServer,
  onToggleServer,
  onDeleteServer,
}) => {
  const [mcpJsonText, setMcpJsonText] = useState(DEFAULT_MCP_TEMPLATE);
  const [jsonError, setJsonError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");

  const handleApplyMcpJson = async () => {
    setJsonError("");
    setSavedNotice("");

    let configs: ConnectMcpServerRequest[];
    try {
      configs = parseAndValidateMcpConfigList(mcpJsonText);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "MCP JSON 형식이 올바르지 않습니다.";
      setJsonError(message);
      return;
    }

    for (const cfg of configs) {
      const res = await onConnectServer(cfg);
      if (!res) {
        setJsonError(`'${cfg.serverName}' 서버 연결에 실패했습니다.`);
        return;
      }
    }

    // 연결 성공 후 env 평문이 편집기에 잔류하지 않도록 입력값을 초기화합니다.
    setMcpJsonText("");
    setSavedNotice("MCP 서버가 연결되고 도구 스키마가 알파벳순 정렬되었습니다.");
  };

  return (
    <div className="space-y-5">
      <div className="bg-[var(--v-subtle)] border border-[var(--v-border)] p-3.5 rounded-none text-[12.5px] text-[var(--v-ink-body)] flex items-start gap-2.5">
        <Database className="w-4 h-4 text-[var(--v-ink)] shrink-0 mt-0.5" />
        <div>
          <strong className="text-[var(--v-ink)]">
            Rust 네이티브 내장 도구 10종 기본 활성화:
          </strong>{" "}
          <span className="font-mono text-[11.5px] text-[var(--v-ink)]">
            list_files, read_file, write_file, edit_file, search_docs,
            web_search, fetch, read_html_reference, open_preview,
            register_mcp_server
          </span>
          는 별도 MCP 프로세스 없이 백엔드에 내장되어 자동 실행됩니다.
        </div>
      </div>

      <div className="space-y-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
          등록된 STDIO 외부 MCP 서버 ({servers.length})
        </div>
        <div className="border border-[var(--v-border)] divide-y divide-[var(--v-border)] bg-[var(--v-paper)] rounded-none">
          {servers.length === 0 ? (
            <div className="px-3.5 py-4 text-[12px] font-mono text-[var(--v-muted)]">
              등록된 외부 MCP 서버가 없습니다. 아래 JSON 편집기에서 추가할 수 있습니다.
            </div>
          ) : (
            servers.map((srv) => (
              <McpServerRow
                key={srv.serverName}
                server={srv}
                connecting={connecting}
                onToggle={onToggleServer}
                onDelete={onDeleteServer}
              />
            ))
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor="vellum-mcp-json"
            className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]"
          >
            STDIO MCP JSON 설정 편집기
          </label>
          <button
            type="button"
            disabled={connecting}
            onClick={() => void handleApplyMcpJson()}
            className="px-3 py-1 text-[11.5px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] text-white rounded-none transition-colors duration-150 disabled:opacity-50"
          >
            {connecting ? "연결 중..." : "JSON 저장 및 적용"}
          </button>
        </div>
        <textarea
          id="vellum-mcp-json"
          rows={8}
          value={mcpJsonText}
          onChange={(e) => setMcpJsonText(e.target.value)}
          spellCheck={false}
          className="w-full p-3 bg-[var(--v-paper)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[12px] leading-relaxed text-[var(--v-ink)] outline-none transition-colors duration-150"
        />
        {jsonError && (
          <div className="text-[12px] text-[var(--v-red)] font-mono flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{jsonError}</span>
          </div>
        )}
        {savedNotice && (
          <div className="text-[12px] text-[var(--v-emerald)] font-mono flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}
      </div>
    </div>
  );
};
