import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  CreateSessionPayload,
  DeleteSessionPayload,
  Session,
} from "../types/session";

/** 새 대화 세션을 생성합니다. */
export async function createSession(
  payload?: CreateSessionPayload
): Promise<Session> {
  return invokeCommand<Session>("create_session", {
    title: payload?.title,
    workspacePath: payload?.workspacePath,
  });
}

/** 전체 세션 목록을 `updatedAt` 기준 내림차순으로 조회합니다. */
export async function getSessions(): Promise<Session[]> {
  return invokeCommand<Session[]>("get_sessions");
}

/** 지정된 세션을 삭제합니다 (`ON DELETE CASCADE` 연쇄 삭제). */
export async function deleteSession(
  payload: DeleteSessionPayload
): Promise<void> {
  return invokeCommand<void>("delete_session", {
    sessionId: payload.sessionId,
  });
}
