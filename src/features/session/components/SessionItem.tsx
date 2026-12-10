// 사이드바 세션 목록 개별 항목 컴포넌트

import type React from "react";
import { Clock, Trash2 } from "lucide-react";
import { formatTimestamp } from "../../../shared/utils/format";
import type { Session } from "../types/session";

interface SessionItemProps {
  session: Session;
  isActive: boolean;
  onSelect: (sessionId: string) => void;
  onDelete: (sessionId: string) => void;
}

/**
 * 좌측 사이드바의 단일 대화 세션 카드 컴포넌트입니다.
 */
export const SessionItem: React.FC<SessionItemProps> = ({
  session,
  isActive,
  onSelect,
  onDelete,
}) => {
  const containerClass = isActive
    ? "bg-[var(--v-canvas)] border-[var(--v-border)] border-l-2 border-l-[var(--v-accent)]"
    : "bg-[var(--v-paper)] border-transparent hover:bg-[var(--v-canvas)] hover:border-[var(--v-border)]";
  const titleClass = isActive
    ? "font-medium text-[var(--v-ink)]"
    : "text-[var(--v-ink-body)]";
  const formattedTime = formatTimestamp(session.updatedAt);

  const handleDeleteClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onDelete(session.id);
  };

  return (
    <div
      onClick={() => onSelect(session.id)}
      className={`group relative px-2.5 py-2 cursor-pointer border rounded-none transition-colors duration-150 ${containerClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className={`text-[12.5px] truncate ${titleClass}`}>
            {session.title}
          </div>
          <div className="flex items-center gap-1.5 mt-1 font-mono text-[10px] text-[var(--v-muted)]">
            <Clock className="w-2.5 h-2.5 shrink-0" />
            <span>{formattedTime}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDeleteClick}
          className="opacity-0 group-hover:opacity-100 p-1 text-[var(--v-muted)] hover:text-[var(--v-red)] rounded-none transition-opacity duration-150"
          title="세션 삭제"
          aria-label="세션 삭제"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
