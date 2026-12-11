/** 백엔드 `Session` DTO (`camelCase` 직렬화 일치) */
export interface Session {
  id: string;
  title: string;
  workspacePath: string | null;
  contextAnchorAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** 세션 생성 요청 페이로드 */
export interface CreateSessionPayload {
  title?: string;
  workspacePath?: string;
}

/** 세션 삭제 요청 페이로드 */
export interface DeleteSessionPayload {
  sessionId: string;
}

/** 세션 제목 변경 요청 페이로드 */
export interface RenameSessionPayload {
  sessionId: string;
  title: string;
}

/** 세션 작업 폴더 전환 요청 페이로드 */
export interface SetSessionWorkspacePayload {
  sessionId: string;
  path: string;
}

/** 작업 폴더 지연 로딩 탐색기 트리 노드 DTO */
export interface WorkspaceTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  extension: string | null;
}

/** 작업 폴더 트리 조회 요청 페이로드 */
export interface GetWorkspaceTreePayload {
  sessionId: string;
  subPath?: string;
}

/** 작업 폴더 항목 삭제 요청 페이로드 */
export interface DeleteWorkspaceItemPayload {
  sessionId?: string | null;
  targetPath: string;
}

/** 작업 폴더 항목 이동 요청 페이로드 */
export interface MoveWorkspaceItemPayload {
  sessionId?: string | null;
  sourcePath: string;
  targetDirPath?: string | null;
}

/** 외부 파일 작업 폴더 복사 가져오기 요청 페이로드 */
export interface ImportWorkspaceFilesPayload {
  sessionId?: string | null;
  sourcePaths: string[];
  targetDirPath?: string | null;
}
