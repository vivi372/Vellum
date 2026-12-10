// 라이브 프리뷰 파일 읽기 Tauri IPC 호출 래퍼

import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  ReadPreviewFileRequest,
  ReadPreviewFileResponse,
} from "../types/preview";

/** Path Guard 검증을 거쳐 `.md`/`.html` 파일 본문을 백엔드에서 직접 읽습니다. */
export async function readPreviewFile(
  request: ReadPreviewFileRequest
): Promise<ReadPreviewFileResponse> {
  return invokeCommand<ReadPreviewFileResponse>("read_preview_file", {
    path: request.path,
    sessionId: request.sessionId,
  });
}
