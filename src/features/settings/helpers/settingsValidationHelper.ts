// 설정 모달 드래프트 유효성 검증 순수 헬퍼 함수

import type { AppSettings } from "../types/settings";

/**
 * 설정 저장 전 프론트엔드 경계값(N/M/루프 상한)을 검증해 백엔드 `SETTINGS_MODAL_INVALID_CONFIG` 규격 메시지를 반환합니다.
 */
export function validateSettingsDraft(draft: AppSettings): string | null {
  if (
    !Number.isInteger(draft.maxToolLoopCount) ||
    draft.maxToolLoopCount < 5 ||
    draft.maxToolLoopCount > 100
  ) {
    return `최대 도구 호출 반복 횟수는 5에서 100 사이의 정수여야 합니다 (입력값: ${draft.maxToolLoopCount})`;
  }

  if (
    !Number.isInteger(draft.contextLimitN) ||
    draft.contextLimitN < 2 ||
    draft.contextLimitN > 100
  ) {
    return `텍스트 대화 상한(N)은 2 이상 100 이하의 정수여야 합니다 (입력값: ${draft.contextLimitN})`;
  }

  if (
    !Number.isInteger(draft.contextTrimBlockM) ||
    draft.contextTrimBlockM < 1 ||
    draft.contextTrimBlockM >= draft.contextLimitN
  ) {
    return `트리밍 블록 단위(M)는 1 이상이고 컨텍스트 상한 N(${draft.contextLimitN})보다 작아야 합니다 (입력값: ${draft.contextTrimBlockM})`;
  }

  return null;
}
