// 채팅 입력창 상단 @스킬명 자동완성 팝오버 컴포넌트

import type React from "react";
import { PLAN_MENTION_OPTION } from "../helpers/skillMentionHelper";
import type { MentionItem } from "../types/plan";
import type { SkillMentionOption } from "../types/skillApproval";

interface SkillMentionRowProps {
  skill: SkillMentionOption;
  index: number;
  isHighlighted: boolean;
  onHoverIndex: (index: number) => void;
  onSelect: (skill: SkillMentionOption) => void;
}

const SkillMentionRow: React.FC<SkillMentionRowProps> = ({
  skill,
  index,
  isHighlighted,
  onHoverIndex,
  onSelect,
}) => {
  const rowClass = isHighlighted
    ? "bg-[var(--v-subtle)] border-l-2 border-l-[var(--v-accent)]"
    : "bg-[var(--v-paper)] hover:bg-[var(--v-subtle)]/60";
  const badgeClass = isHighlighted
    ? "text-[var(--v-accent)] bg-[var(--v-accent-tint)] border-[var(--v-accent)]/40"
    : "text-[var(--v-ink)] bg-[var(--v-canvas)] border-[var(--v-border)]";

  const handleMouseDown = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    onSelect(skill);
  };

  return (
    <button
      type="button"
      role="option"
      aria-selected={isHighlighted}
      onMouseEnter={() => onHoverIndex(index)}
      onMouseDown={handleMouseDown}
      className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left rounded-none transition-colors duration-100 ${rowClass}`}
    >
      <span
        className={`font-mono text-[12px] font-semibold px-1.5 py-0.5 border rounded-none shrink-0 ${badgeClass}`}
      >
        @{skill.name}
      </span>

      <span className="text-[12px] text-[var(--v-muted)] truncate flex-1 text-right sm:text-left">
        {skill.description}
      </span>
    </button>
  );
};

interface SkillMentionPopoverProps {
  isOpen: boolean;
  query: string;
  skills: SkillMentionOption[];
  includePlan?: boolean;
  activeIndex: number;
  onHoverIndex: (index: number) => void;
  onSelectSkill: (skill: SkillMentionOption) => void;
  onSelectPlan?: () => void;
}

/**
 * `@` 입력 시 채팅 입력창 바로 위에 플로팅 노출되는 활성 스킬 및 내장 `@plan` 자동완성 팝오버입니다.
 */
export const SkillMentionPopover: React.FC<SkillMentionPopoverProps> = ({
  isOpen,
  query,
  skills,
  includePlan = true,
  activeIndex,
  onHoverIndex,
  onSelectSkill,
  onSelectPlan,
}) => {
  if (!isOpen) {
    return null;
  }

  const planIndex = skills.length;
  const isPlanHighlighted = includePlan && activeIndex === planIndex;
  const planOption: SkillMentionOption = {
    name: PLAN_MENTION_OPTION.name,
    description: PLAN_MENTION_OPTION.description,
  };
  const hasAnyResult = skills.length > 0 || includePlan;

  const handleSelectPlan = () => {
    if (onSelectPlan) {
      onSelectPlan();
      return;
    }
    const item: MentionItem = PLAN_MENTION_OPTION;
    onSelectSkill({ name: item.name, description: item.description });
  };

  return (
    <div
      role="listbox"
      aria-label="스킬 자동완성 목록"
      className="absolute bottom-full left-0 right-0 mb-1.5 z-40 bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none overflow-hidden"
    >
      <div className="px-3 py-1.5 bg-[var(--v-canvas)] border-b border-[var(--v-border)] flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)]">
        <span>
          MENTIONS {query ? `· FILTER "@${query}"` : "· SKILLS & MODE"}
        </span>
        <span>↑↓ NAVIGATE · ENTER SELECT · ESC CLOSE</span>
      </div>

      {!hasAnyResult ? (
        <div className="px-3.5 py-3 font-mono text-[11.5px] text-[var(--v-muted)]">
          일치하는 활성 스킬 또는 모드가 없습니다.
        </div>
      ) : (
        <div className="max-h-60 overflow-y-auto">
          {skills.length > 0 && (
            <div className="divide-y divide-[var(--v-border)]">
              {skills.map((skill, idx) => (
                <SkillMentionRow
                  key={skill.name}
                  skill={skill}
                  index={idx}
                  isHighlighted={idx === activeIndex}
                  onHoverIndex={onHoverIndex}
                  onSelect={onSelectSkill}
                />
              ))}
            </div>
          )}

          {includePlan && (
            <div
              className={
                skills.length > 0
                  ? "border-t border-[var(--v-border)]"
                  : undefined
              }
            >
              <div className="px-3.5 py-1 bg-[var(--v-canvas)] border-b border-[var(--v-border)] font-mono text-[9.5px] uppercase tracking-[0.05em] text-[var(--v-muted)]">
                BUILTIN MODE
              </div>
              <SkillMentionRow
                skill={planOption}
                index={planIndex}
                isHighlighted={isPlanHighlighted}
                onHoverIndex={onHoverIndex}
                onSelect={handleSelectPlan}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
