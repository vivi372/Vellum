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
