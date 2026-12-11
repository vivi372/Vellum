// 사용자 인터뷰 응답(`resolve_interview`) Tauri IPC 호출 래퍼

import { invokeCommand } from "../../../shared/api/tauriClient";
import type { ResolveInterviewRequest } from "../types/interview";

/** 사용자가 제출하거나 건너뛴 인터뷰 응답을 백엔드로 전달합니다. */
export async function resolveInterview(
  request: ResolveInterviewRequest
): Promise<void> {
  return invokeCommand<void>("resolve_interview", { request });
}
