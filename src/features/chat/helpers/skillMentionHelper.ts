// 채팅 입력창 @스킬명 멘션 감지, 필터링 및 텍스트 치환 순수 헬퍼

import type { SkillMentionOption } from "../types/skillApproval";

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
  const match = textBeforeCaret.match(/(?:^|\s)@([a-z0-9-]*)$/);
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
