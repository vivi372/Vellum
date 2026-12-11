// 라이브 프리뷰 기능 모듈 타입 정의

/** 지원되는 프리뷰 문서 형식 */
export type PreviewKind = "markdown" | "html" | "csv";

/** `open_preview` 및 `chat:preview_trigger` 강조 정보 */
export interface PreviewHighlight {
  query?: string;
  startLine?: number;
  endLine?: number;
}

/** `chat:preview_trigger` Tauri 이벤트 페이로드 */
export interface PreviewTriggerPayload {
  sessionId: string;
  path: string;
  fileName: string;
  content: string;
  truncated?: boolean;
  highlight?: PreviewHighlight;
}

/** `read_preview_file` Tauri IPC 요청 페이로드 */
export interface ReadPreviewFileRequest {
  path: string;
  sessionId?: string;
}

/** `read_preview_file` Tauri IPC 응답 DTO */
export interface ReadPreviewFileResponse {
  path: string;
  fileName: string;
  content: string;
  truncated?: boolean;
}

/** 우측 라이브 프리뷰 패널의 단일 탭 모델 */
export interface PreviewTab {
  id: string;
  path: string;
  fileName: string;
  kind: PreviewKind;
  content: string;
  truncated?: boolean;
  highlight?: PreviewHighlight;
  updatedAt: number;
}
