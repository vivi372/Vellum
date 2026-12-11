import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  CreateSessionPayload,
  DeleteSessionPayload,
  GetWorkspaceTreePayload,
  RenameSessionPayload,
  Session,
  SetSessionWorkspacePayload,
  WorkspaceTreeNode,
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

/** 지정된 세션의 제목을 변경합니다. */
export async function renameSession(
  payload: RenameSessionPayload
): Promise<Session> {
  return invokeCommand<Session>("rename_session", {
    sessionId: payload.sessionId,
    title: payload.title,
  });
}

/** 세션의 활성 작업 폴더를 즉시 전환합니다. */
export async function setSessionWorkspace(
  payload: SetSessionWorkspacePayload
): Promise<void> {
  return invokeCommand<void>("set_session_workspace", {
    sessionId: payload.sessionId,
    path: payload.path,
  });
}

/** 작업 폴더 내 `.md`/`.html` 문서 및 일반 하위 폴더를 1뎁스 지연 로딩으로 조회합니다. */
export async function getWorkspaceTree(
  payload: GetWorkspaceTreePayload
): Promise<WorkspaceTreeNode[]> {
  return invokeCommand<WorkspaceTreeNode[]>("get_workspace_tree", {
    sessionId: payload.sessionId,
    subPath: payload.subPath,
  });
}
