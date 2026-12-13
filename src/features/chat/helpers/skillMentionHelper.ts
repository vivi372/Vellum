// 채팅 입력창 @스킬명 멘션 감지, 필터링 및 텍스트 치환 순수 헬퍼

import type { MentionItem } from "../types/plan";
import type { SkillMentionOption } from "../types/skillApproval";

export const PLAN_MENTION_OPTION: MentionItem = {
  kind: "plan",
  name: "plan",
  description: "단계별 작업 계획을 세우고 체크리스트로 진행",
};

export interface MentionTriggerState {
  open: boolean;
  query: string;
  startIdx: number;
}

/**
 * 커서 앞 텍스트에서 `@스킬검색어` 멘션 트리거 상태를 감지합니다.
 */
export function detectMentionAtCaret(
  value: string,
  caretPos: number
): MentionTriggerState {
  const textBeforeCaret = value.slice(0, caretPos);
  const match = textBeforeCaret.match(/(?:^|\s)@([^\s@]*)$/);
  if (!match) {
    return { open: false, query: "", startIdx: -1 };
  }
  const query = match[1] ?? "";
  const startIdx = caretPos - query.length - 1;
  return { open: true, query, startIdx };
}

/**
 * 검색어(`query`)로 활성 스킬 목록을 필터링합니다.
 */
export function filterMentionSkills(
  skills: SkillMentionOption[],
  query: string
): SkillMentionOption[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return skills;
  }
  return skills.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
  );
}

/**
 * 선택한 `@스킬명 `을 커서 위치에 삽입하고 다음 커서 인덱스를 반환합니다.
 */
export function applySkillMentionSelection(
  value: string,
  caretPos: number,
  startIdx: number,
  skillName: string
): { nextText: string; nextCaret: number } {
  const safeStart = startIdx >= 0 ? startIdx : 0;
  const before = value.slice(0, safeStart);
  const after = value.slice(caretPos);
  const inserted = `@${skillName} `;
  return {
    nextText: `${before}${inserted}${after}`,
    nextCaret: before.length + inserted.length,
  };
}

/**
 * 검색어(`query`)로 활성 스킬과 내장 `@plan` 모드를 함께 필터링합니다.
 */
export function filterMentionItems(
  skills: SkillMentionOption[],
  query: string
): { skills: SkillMentionOption[]; includePlan: boolean } {
  const matchedSkills = filterMentionSkills(skills, query);
  const q = query.trim().toLowerCase();
  const includePlan =
    !q ||
    PLAN_MENTION_OPTION.name.includes(q) ||
    PLAN_MENTION_OPTION.description.toLowerCase().includes(q);
  return { skills: matchedSkills, includePlan };
}

/**
 * 칩 선택 시 입력창의 `@검색어` 토큰만 제거하고 다음 커서 인덱스를 반환합니다.
 */
export function stripMentionTriggerAtCaret(
  value: string,
  caretPos: number,
  startIdx: number
): { nextText: string; nextCaret: number } {
  const safeStart = startIdx >= 0 ? startIdx : 0;
  const before = value.slice(0, safeStart);
  const after = value.slice(caretPos);
  const needsSpaceTrim = before.endsWith(" ") && after.startsWith(" ");
  const nextAfter = needsSpaceTrim ? after.slice(1) : after;
  return {
    nextText: `${before}${nextAfter}`,
    nextCaret: before.length,
  };
}
