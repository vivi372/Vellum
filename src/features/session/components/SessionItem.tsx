// 사이드바 세션 목록 개별 항목 컴포넌트

import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Clock, Pencil, Trash2 } from "lucide-react";
import { formatTimestamp } from "../../../shared/utils/format";
import type { Session } from "../types/session";

interface SessionItemProps {
  session: Session;
  isActive: boolean;
  onSelect: (sessionId: string) => void;
  onDelete: (sessionId: string) => void;
  onRename?: (sessionId: string, title: string) => void;
}

/**
 * 좌측 사이드바의 단일 대화 세션 카드 컴포넌트입니다.
 */
export const SessionItem: React.FC<SessionItemProps> = ({
  session,
  isActive,
  onSelect,
  onDelete,
  onRename,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(session.title);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftTitle(session.title);
  }, [session.title]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const containerClass = isActive
    ? "bg-[var(--v-canvas)] border-[var(--v-border)] border-l-2 border-l-[var(--v-accent)]"
    : "bg-[var(--v-paper)] border-transparent hover:bg-[var(--v-canvas)] hover:border-[var(--v-border)]";
  const titleClass = isActive
    ? "font-medium text-[var(--v-ink)]"
    : "text-[var(--v-ink-body)]";
  const formattedTime = formatTimestamp(session.updatedAt);

  const startEditing = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onRename) {
      return;
    }
    setDraftTitle(session.title);
    setIsEditing(true);
  };

  const commitRename = () => {
    setIsEditing(false);
    const trimmed = draftTitle.trim();
    if (!trimmed || trimmed === session.title || !onRename) {
      setDraftTitle(session.title);
      return;
    }
    onRename(session.id, trimmed);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitRename();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDraftTitle(session.title);
      setIsEditing(false);
    }
  };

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
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onBlur={commitRename}
              onKeyDown={handleInputKeyDown}
              aria-label="세션 이름 입력"
              className="w-full px-1.5 py-0.5 text-[12.5px] bg-[var(--v-paper)] text-[var(--v-ink)] border border-[var(--v-accent)] rounded-none outline-none"
            />
          ) : (
            <div
              onDoubleClick={startEditing}
              className={`text-[12.5px] truncate ${titleClass}`}
              title={session.title}
            >
              {session.title}
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-1 font-mono text-[10px] text-[var(--v-muted)]">
            <Clock className="w-2.5 h-2.5 shrink-0" />
            <span>{formattedTime}</span>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {onRename && !isEditing && (
            <button
              type="button"
              onClick={startEditing}
              className="opacity-0 group-hover:opacity-100 p-1 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none transition-opacity duration-150"
              title="세션 이름 변경"
              aria-label="세션 이름 변경"
            >
              <Pencil className="w-3 h-3" />
            </button>
          )}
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
    </div>
  );
};
