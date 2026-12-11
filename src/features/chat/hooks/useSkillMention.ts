// 채팅 입력창 @스킬명 자동완성 상태 및 키보드 내비게이션 훅

import { useCallback, useMemo, useState } from "react";
import {
  applySkillMentionSelection,
  detectMentionAtCaret,
  filterMentionSkills,
  type MentionTriggerState,
} from "../helpers/skillMentionHelper";
import type { SkillMentionOption } from "../types/skillApproval";

export interface UseSkillMentionResult {
  mentionOpen: boolean;
  mentionQuery: string;
  filteredSkills: SkillMentionOption[];
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  syncMentionFromInput: (value: string, caretPos: number) => void;
  closeMention: () => void;
  selectMentionSkill: (skill: SkillMentionOption) => void;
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
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}): UseSkillMentionResult {
  const { skills, value, onChangeValue, textareaRef } = params;
  const [trigger, setTrigger] = useState<MentionTriggerState>(CLOSED_MENTION);
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredSkills = useMemo(
    () => filterMentionSkills(skills, trigger.query),
    [skills, trigger.query]
  );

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

  const selectMentionSkill = useCallback(
    (skill: SkillMentionOption) => {
      const el = textareaRef.current;
      const caret = el ? (el.selectionStart ?? value.length) : value.length;
      const { nextText, nextCaret } = applySkillMentionSelection(
        value,
        caret,
        trigger.startIdx,
        skill.name
      );
      onChangeValue(nextText);
      setTrigger(CLOSED_MENTION);

      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [onChangeValue, textareaRef, trigger.startIdx, value]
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

      if (filteredSkills.length === 0) {
        return false;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % filteredSkills.length);
        return true;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex(
          (prev) => (prev - 1 + filteredSkills.length) % filteredSkills.length
        );
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const chosen = filteredSkills[activeIndex] ?? filteredSkills[0];
        if (chosen) {
          selectMentionSkill(chosen);
        }
        return true;
      }
      return false;
    },
    [activeIndex, filteredSkills, selectMentionSkill, trigger.open]
  );

  return {
    mentionOpen: trigger.open,
    mentionQuery: trigger.query,
    filteredSkills,
    activeIndex,
    setActiveIndex,
    syncMentionFromInput,
    closeMention,
    selectMentionSkill,
    handleMentionKeyDown,
  };
}
