import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  CreateSessionPayload,
  DeleteSessionPayload,
  DeleteWorkspaceItemPayload,
  GetWorkspaceTreePayload,
  ImportWorkspaceFilesPayload,
  MoveWorkspaceItemPayload,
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

/** 새 대화 시작 전 임시 작업 폴더(`draft_workspace`)를 설정하거나 초기화합니다. */
export async function setDraftWorkspace(path: string | null): Promise<void> {
  return invokeCommand<void>("set_draft_workspace", {
    path,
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

/** 작업 폴더 내 파일 또는 폴더를 삭제합니다. */
export async function deleteWorkspaceItem(
  payload: DeleteWorkspaceItemPayload
): Promise<void> {
  return invokeCommand<void>("delete_workspace_item", {
    sessionId: payload.sessionId ?? undefined,
    targetPath: payload.targetPath,
  });
}

/** 작업 폴더 내 파일 또는 폴더를 다른 폴더(또는 루트)로 이동합니다. */
export async function moveWorkspaceItem(
  payload: MoveWorkspaceItemPayload
): Promise<string> {
  return invokeCommand<string>("move_workspace_item", {
    sessionId: payload.sessionId ?? undefined,
    sourcePath: payload.sourcePath,
    targetDirPath: payload.targetDirPath ?? undefined,
  });
}

/** 외부 파일 탐색기에서 드롭한 파일/폴더를 작업 폴더로 복사해 가져옵니다. */
export async function importWorkspaceFiles(
  payload: ImportWorkspaceFilesPayload
): Promise<string[]> {
  return invokeCommand<string[]>("import_workspace_files", {
    sessionId: payload.sessionId ?? undefined,
    sourcePaths: payload.sourcePaths,
    targetDirPath: payload.targetDirPath ?? undefined,
  });
}
