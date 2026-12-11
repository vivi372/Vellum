// 채팅 타임라인 내 AI 스킬 저장 승인 카드 컴포넌트

import type React from "react";
import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Sparkles, X } from "lucide-react";
import type { SkillApprovalItem } from "../types/skillApproval";

interface SkillApprovalCardProps {
  approval: SkillApprovalItem;
  resolving?: boolean;
  onApprove: (requestId: string) => void;
  onReject: (requestId: string) => void;
}

/**
 * AI가 `save_skill` 호출 시 사용자 승인을 받기 위해 렌더링하는 인라인 승인 카드입니다.
 */
export const SkillApprovalCard: React.FC<SkillApprovalCardProps> = ({
  approval,
  resolving = false,
  onApprove,
  onReject,
}) => {
  const [previewExpanded, setPreviewExpanded] = useState(true);
  const lineCount = (approval.content || "").split("\n").length;

  const badgeClass = approval.isOverwrite
    ? "border-amber-500/50 text-amber-600 dark:text-amber-400 bg-amber-500/10"
    : "border-[var(--v-accent)]/40 text-[var(--v-accent)] bg-[var(--v-accent-tint)]";

  return (
    <div className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-4 my-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--v-border)]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)]">
            스킬 저장 요청
          </span>
        </div>

        <span
          className={`font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-0.5 border rounded-none ${badgeClass}`}
        >
          {approval.isOverwrite ? "기존 스킬 덮어쓰기" : "신규 생성"}
        </span>
      </div>

      <div className="space-y-3 text-[12.5px]">
        <div className="grid grid-cols-1 sm:grid-cols-[96px_1fr] gap-1 sm:gap-2 items-baseline">
          <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
            스킬명
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[12.5px] font-semibold text-[var(--v-accent)]">
              @{approval.skillName}
            </span>
            <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
              (references/skills/{approval.skillName}.md)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[96px_1fr] gap-1 sm:gap-2 items-baseline">
          <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
            설명
          </span>
          <p className="text-[13px] text-[var(--v-ink-body)] leading-snug">
            {approval.description}
          </p>
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={() => setPreviewExpanded((prev) => !prev)}
            className="w-full flex items-center justify-between px-2.5 py-1.5 bg-[var(--v-subtle)] hover:bg-[var(--v-subtle-hover)] border border-[var(--v-border)] rounded-none font-mono text-[11px] text-[var(--v-ink)] transition-colors duration-150"
          >
            <span className="flex items-center gap-1.5">
              {previewExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--v-muted)]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[var(--v-muted)]" />
              )}
              <span>마크다운 본문 미리보기</span>
            </span>
            <span className="text-[10px] text-[var(--v-muted)]">
              {lineCount} LINES
            </span>
          </button>

          {previewExpanded && (
            <pre className="max-h-44 overflow-y-auto p-3 bg-[var(--v-canvas)] border-x border-b border-[var(--v-border)] rounded-none font-mono text-[11.5px] leading-relaxed text-[var(--v-ink)] whitespace-pre-wrap">
              {approval.content}
            </pre>
          )}
        </div>
      </div>

      {approval.status === "pending" && (
        <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[var(--v-border)]">
          <button
            type="button"
            disabled={resolving}
            onClick={() => onReject(approval.id)}
            className="px-3.5 py-1.5 text-[12px] font-medium border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-paper)] hover:bg-[var(--v-canvas)] text-[var(--v-ink-body)] hover:text-[var(--v-ink)] disabled:opacity-50 rounded-none transition-colors duration-150"
          >
            취소
          </button>
          <button
            type="button"
            disabled={resolving}
            onClick={() => onApprove(approval.id)}
            className="px-3.5 py-1.5 text-[12px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 text-white border border-[#4F46E5] rounded-none transition-colors duration-150"
          >
            {resolving ? "처리 중..." : "저장 승인"}
          </button>
        </div>
      )}

      {approval.status === "approved" && (
        <div className="mt-3 pt-2.5 border-t border-[var(--v-border)] flex items-center justify-between font-mono text-[11.5px]">
          <span className="text-[var(--v-emerald)] flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            <span>
              저장 승인됨 · references/skills/{approval.skillName}.md 반영 완료
            </span>
          </span>
        </div>
      )}

      {approval.status === "rejected" && (
        <div className="mt-3 pt-2.5 border-t border-[var(--v-border)] flex items-center justify-between font-mono text-[11.5px]">
          <span className="text-[var(--v-muted)] flex items-center gap-1.5">
            <X className="w-3.5 h-3.5 text-[var(--v-red)]" />
            <span>취소됨 · 스킬 파일이 저장되지 않았습니다</span>
          </span>
        </div>
      )}
    </div>
  );
};
