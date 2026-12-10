// 외부 MCP 서버 등록 oneshot 승인 카드 컴포넌트

import type React from "react";
import { useState } from "react";
import { ChevronDown, ChevronRight, Terminal } from "lucide-react";
import type { ChatMcpApprovalRequestPayload } from "../types/chat";

interface McpApprovalCardProps {
  approval: ChatMcpApprovalRequestPayload;
  isResolving?: boolean;
  onApprove: (requestId: string) => void;
  onReject: (requestId: string) => void;
}

/**
 * `register_mcp_server` 호출 시 채팅 타임라인에 표시되는 외부 MCP 프로세스 승인 카드입니다.
 */
export const McpApprovalCard: React.FC<McpApprovalCardProps> = ({
  approval,
  isResolving = false,
  onApprove,
  onReject,
}) => {
  const [showEnvDetail, setShowEnvDetail] = useState(false);

  return (
    <div className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-4 my-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--v-border)]">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[var(--v-ink)]" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)]">
            EXTERNAL MCP PROCESS APPROVAL
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.05em] px-1.5 py-0.5 border rounded-none border-[var(--v-accent)] text-[var(--v-accent)] bg-[var(--v-accent-tint)]">
          AWAITING ONESHOT
        </span>
      </div>

      <div className="space-y-3 font-mono text-[12px]">
        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-2">
          <span className="text-[var(--v-muted)] text-[11px] uppercase tracking-[0.04em]">
            Server Name
          </span>
          <span className="text-[var(--v-ink)] font-medium">
            {approval.serverName}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-2">
          <span className="text-[var(--v-muted)] text-[11px] uppercase tracking-[0.04em]">
            Command
          </span>
          <code className="bg-[var(--v-subtle)] border border-[var(--v-border)] px-2.5 py-1.5 rounded-none text-[var(--v-ink)] break-all">
            {approval.command} {approval.args.join(" ")}
          </code>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-2 items-start">
          <span className="text-[var(--v-muted)] text-[11px] uppercase tracking-[0.04em] pt-0.5">
            Env Keys
          </span>
          <div>
            <button
              type="button"
              onClick={() => setShowEnvDetail((s) => !s)}
              className="flex items-center gap-1.5 text-[11px] text-[var(--v-ink-body)] hover:text-[var(--v-ink)] transition-colors duration-150"
            >
              {showEnvDetail ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
              <span>
                {approval.envKeys.length}개 환경변수 감지됨 (저장 시 SQLite{" "}
                <code className="text-[var(--v-ink)]">***</code> 마스킹)
              </span>
            </button>
            {showEnvDetail && (
              <div className="mt-2 bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none p-2 space-y-1">
                {approval.envKeys.length === 0 ? (
                  <div className="text-[11px] text-[var(--v-muted)]">
                    전달된 환경변수가 없습니다.
                  </div>
                ) : (
                  approval.envKeys.map((key) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-[var(--v-ink)]">{key}</span>
                      <span className="text-[var(--v-muted)]">***</span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[var(--v-border)]">
        <button
          type="button"
          disabled={isResolving}
          onClick={() => onReject(approval.requestId)}
          className="px-3.5 py-1.5 text-[12px] font-medium border border-[var(--v-border)] text-[var(--v-ink-body)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-canvas)] hover:text-[var(--v-ink)] bg-[var(--v-paper)] disabled:opacity-50 rounded-none transition-colors duration-150 ease-out"
        >
          취소
        </button>
        <button
          type="button"
          disabled={isResolving}
          onClick={() => onApprove(approval.requestId)}
          className="px-3.5 py-1.5 text-[12px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] text-white border border-[#4F46E5] disabled:opacity-50 rounded-none transition-colors duration-150 ease-out"
        >
          연결 승인
        </button>
      </div>
    </div>
  );
};
