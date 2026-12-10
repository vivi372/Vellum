/** 백엔드 에러 코드 UX 태그 유형 */
export type UxTag = "MODAL" | "TOAST";

/** 백엔드 `AppError`에서 직렬화되어 전달되는 공통 IPC 에러 구조체 */
export interface InvokeError {
  code: string;
  message: string;
}

/** UX 태그 기반 에러 알림 자동 분기 콜백 타입 */
export type ErrorNotificationHandler = (tag: UxTag, error: InvokeError) => void;
