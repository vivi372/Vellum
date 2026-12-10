// 일반 도구 실행 인라인 상태 배지 컴포넌트

import type React from "react";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export interface ToolStatusDisplayItem {
  toolName: string;
  status: "running" | "completed" | "failed";
  summary?: string;
  args?: unknown;
  output?: unknown;
}

interface ToolStatusBadgeProps {
  tool: ToolStatusDisplayItem;
}

/**
 * 일반 도구(`write_file`, `web_search`, `open_preview` 등) 실행 상태를 접이식 인라인 배지로 표시합니다.
 */
export const ToolStatusBadge: React.FC<ToolStatusBadgeProps> = ({ tool }) => {
  const [expanded, setExpanded] = useState(false);
  const hasDetail = tool.args !== undefined || tool.output !== undefined;

  let statusLabel = "COMPLETED";
  if (tool.status === "running") {
    statusLabel = "RUNNING";
  } else if (tool.status === "failed") {
    statusLabel = "FAILED";
  }

  const summaryText = tool.summary
    ? `${tool.toolName} · ${tool.summary}`
    : `${tool.toolName} 실행 ${tool.status === "running" ? "중..." : tool.status === "failed" ? "실패" : "완료"}`;

  const statusColorClass =
    tool.status === "failed"
      ? "text-[var(--v-red)]"
      : "text-[var(--v-muted)]";

  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => hasDetail && setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 bg-[var(--v-subtle)] hover:bg-[var(--v-subtle-hover)] border border-[var(--v-border)] rounded-none px-3 py-1.5 text-left transition-colors duration-150 ease-out"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          )}
          <span className="font-mono text-[11.5px] text-[var(--v-ink)] truncate">
            {summaryText}
          </span>
        </div>
        <span
          className={`font-mono text-[10px] uppercase tracking-[0.05em] shrink-0 ${statusColorClass}`}
        >
          {statusLabel}
        </span>
      </button>

      {expanded && hasDetail && (
        <div className="border-x border-b border-[var(--v-border)] bg-[var(--v-paper)] px-3.5 py-2.5 rounded-none font-mono text-[11.5px] space-y-2">
          {tool.args !== undefined && (
            <div>
              <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] mb-1">
                Arguments
              </div>
              <pre className="text-[var(--v-ink)] bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none p-2 overflow-x-auto">
                {JSON.stringify(tool.args, null, 2)}
              </pre>
            </div>
          )}
          {tool.output !== undefined && (
            <div>
              <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] mb-1">
                Output (SQLite UI Log Only)
              </div>
              <pre className="text-[var(--v-ink-body)] whitespace-pre-wrap break-all">
                {typeof tool.output === "string"
                  ? tool.output
                  : JSON.stringify(tool.output, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
