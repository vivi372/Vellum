// 사용자 인터뷰 도구(ask_user_interview) 관련 타입 정의

export type InterviewQuestionType = "single_choice" | "multi_choice" | "text";

export interface InterviewQuestion {
  id: string;
  question: string;
  type: InterviewQuestionType;
  options?: string[];
  required?: boolean;
}

export interface InterviewAnswer {
  questionId: string;
  question: string;
  selectedOptions?: string[];
  textAnswer?: string;
}

/** `chat:interview_request` Tauri 이벤트 페이로드 */
export interface ChatInterviewRequestPayload {
  requestId: string;
  sessionId: string;
  title: string;
  questions: InterviewQuestion[];
}

/** `resolve_interview` Tauri IPC 요청 페이로드 */
export interface ResolveInterviewRequest {
  requestId: string;
  sessionId: string;
  submitted: boolean;
  answers: InterviewAnswer[];
}

/** 타임라인 내 인터뷰 카드 UI 상태 */
export interface InterviewCardItem {
  id: string;
  sessionId: string;
  title: string;
  questions: InterviewQuestion[];
  status: "pending" | "submitted" | "skipped";
  submittedAnswers: InterviewAnswer[];
}
