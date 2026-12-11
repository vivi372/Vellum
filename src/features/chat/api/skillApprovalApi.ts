// 채팅 스킬 저장 승인 응답 Tauri IPC API 래퍼

import { invokeCommand } from "../../../shared/api/tauriClient";
import type { ResolveSkillApprovalRequest } from "../types/skillApproval";

/** 채팅 `SkillApprovalCard`의 저장 승인 또는 취소 응답을 백엔드 `oneshot` 채널로 전달합니다. */
export async function resolveSkillApproval(
  payload: ResolveSkillApprovalRequest
): Promise<void> {
  return invokeCommand<void>("resolve_skill_approval", {
    requestId: payload.requestId,
    approved: payload.approved,
  });
}
