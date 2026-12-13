// 채팅 입력창 @스킬명 자동완성 상태 및 키보드 내비게이션 훅

import { useCallback, useMemo, useState } from "react";
import {
  applySkillMentionSelection,
  detectMentionAtCaret,
  filterMentionItems,
  PLAN_MENTION_OPTION,
  stripMentionTriggerAtCaret,
  type MentionTriggerState,
} from "../helpers/skillMentionHelper";
import type { MentionItem } from "../types/plan";
import type { SkillMentionOption } from "../types/skillApproval";

export interface UseSkillMentionResult {
  mentionOpen: boolean;
  mentionQuery: string;
  filteredSkills: SkillMentionOption[];
  includePlan: boolean;
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  syncMentionFromInput: (value: string, caretPos: number) => void;
  closeMention: () => void;
  selectMentionSkill: (skill: SkillMentionOption) => void;
  selectMentionItem: (item: MentionItem) => void;
  handleMentionKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => boolean;
}

const CLOSED_MENTION: MentionTriggerState = {
  open: false,
  query: "",
  startIdx: -1,
};

/**
 * `@` 입력 감지, 활성 스킬 필터링, 키보드(`↑`/`↓`/`Enter`/`Tab`/`Esc`) 선택을 관리합니다.
 */
export function useSkillMention(params: {
  skills: SkillMentionOption[];
  value: string;
  onChangeValue: (next: string) => void;
  onSelectMention?: (item: MentionItem) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}): UseSkillMentionResult {
  const { skills, value, onChangeValue, onSelectMention, textareaRef } = params;
  const [trigger, setTrigger] = useState<MentionTriggerState>(CLOSED_MENTION);
  const [activeIndex, setActiveIndex] = useState(0);

  const { skills: filteredSkills, includePlan } = useMemo(
    () => filterMentionItems(skills, trigger.query),
    [skills, trigger.query]
  );

  const combinedItems = useMemo<MentionItem[]>(() => {
    const skillItems: MentionItem[] = filteredSkills.map((s) => ({
      kind: "skill",
      name: s.name,
      description: s.description,
    }));
    if (includePlan) {
      skillItems.push(PLAN_MENTION_OPTION);
    }
    return skillItems;
  }, [filteredSkills, includePlan]);

  const syncMentionFromInput = useCallback(
    (nextValue: string, caretPos: number) => {
      const detected = detectMentionAtCaret(nextValue, caretPos);
      setTrigger(detected);
      if (detected.open) {
        setActiveIndex(0);
      }
    },
    []
  );

  const closeMention = useCallback(() => {
    setTrigger(CLOSED_MENTION);
  }, []);

  const selectMentionItem = useCallback(
    (item: MentionItem) => {
      const el = textareaRef.current;
      const caret = el ? (el.selectionStart ?? value.length) : value.length;
      const { nextText, nextCaret } = onSelectMention
        ? stripMentionTriggerAtCaret(value, caret, trigger.startIdx)
        : applySkillMentionSelection(value, caret, trigger.startIdx, item.name);

      onChangeValue(nextText);
      onSelectMention?.(item);
      setTrigger(CLOSED_MENTION);

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [onChangeValue, onSelectMention, textareaRef, trigger.startIdx, value]
  );

  const selectMentionSkill = useCallback(
    (skill: SkillMentionOption) => {
      selectMentionItem({
        kind: "skill",
        name: skill.name,
        description: skill.description,
      });
    },
    [selectMentionItem]
  );

  const handleMentionKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (!trigger.open) {
        return false;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        setTrigger(CLOSED_MENTION);
        return true;
      }

      if (combinedItems.length === 0) {
        return false;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % combinedItems.length);
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex(
          (prev) => (prev - 1 + combinedItems.length) % combinedItems.length
        );
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const chosen = combinedItems[activeIndex] ?? combinedItems[0];
        if (chosen) {
          selectMentionItem(chosen);
        }
        return true;
      }
      return false;
    },
    [activeIndex, combinedItems, selectMentionItem, trigger.open]
  );

  return {
    mentionOpen: trigger.open,
    mentionQuery: trigger.query,
    filteredSkills,
    includePlan,
    activeIndex,
    setActiveIndex,
    syncMentionFromInput,
    closeMention,
    selectMentionSkill,
    selectMentionItem,
    handleMentionKeyDown,
  };
}
