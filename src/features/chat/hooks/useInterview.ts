// 채팅 내 ask_user_interview 요청(chat:interview_request) 구독 및 응답 훅

import { useCallback, useEffect, useState } from "react";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { resolveInterview } from "../api/interviewApi";
import type { ChatDoneEvent, ChatErrorEvent } from "../types/chat";
import type {
  ChatInterviewRequestPayload,
  InterviewAnswer,
  InterviewCardItem,
} from "../types/interview";

export interface UseInterviewResult {
  pendingInterviews: InterviewCardItem[];
  resolvingInterviewIds: Record<string, boolean>;
  submitInterview: (requestId: string, answers: InterviewAnswer[]) => Promise<void>;
  skipInterview: (requestId: string) => Promise<void>;
}

/**
 * `chat:interview_request` 이벤트를 구독해 `InterviewCard` 상태와 `resolve_interview` IPC를 관리합니다.
 */
export function useInterview(sessionId: string | null): UseInterviewResult {
  const [interviews, setInterviews] = useState<InterviewCardItem[]>([]);
  const [resolvingInterviewIds, setResolvingInterviewIds] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    setInterviews([]);
    setResolvingInterviewIds({});
  }, [sessionId]);

  const handleRequest = useCallback(
    (payload: ChatInterviewRequestPayload) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setInterviews((prev) => {
        if (prev.some((item) => item.id === payload.requestId)) {
          return prev;
        }
        return [
          ...prev,
          {
            id: payload.requestId,
            sessionId: payload.sessionId,
            title: payload.title,
            questions: payload.questions,
            status: "pending",
            submittedAnswers: [],
          },
        ];
      });
    },
    [sessionId]
  );

  // 턴 완료(chat:done) 또는 오류/중단(chat:error) 시 완료된 인터뷰 카드를 정리
  const handleDoneOrError = useCallback(
    (payload: ChatDoneEvent | ChatErrorEvent) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setInterviews([]);
      setResolvingInterviewIds({});
    },
    [sessionId]
  );

  useTauriEvent<ChatInterviewRequestPayload>(
    TAURI_EVENTS.CHAT_INTERVIEW_REQUEST,
    handleRequest,
    Boolean(sessionId)
  );
  useTauriEvent<ChatDoneEvent>(
    TAURI_EVENTS.CHAT_DONE,
    handleDoneOrError,
    Boolean(sessionId)
  );
  useTauriEvent<ChatErrorEvent>(
    TAURI_EVENTS.CHAT_ERROR,
    handleDoneOrError,
    Boolean(sessionId)
  );

  const sendResolve = useCallback(
    async (
      requestId: string,
      submitted: boolean,
      answers: InterviewAnswer[]
    ) => {
      if (!sessionId) {
        return;
      }
      setResolvingInterviewIds((prev) => ({ ...prev, [requestId]: true }));
      try {
        await resolveInterview({
          requestId,
          sessionId,
          submitted,
          answers,
        });
        setInterviews((prev) =>
          prev.map((item) =>
            item.id === requestId
              ? {
                  ...item,
                  status: submitted ? "submitted" : "skipped",
                  submittedAnswers: answers,
                }
              : item
          )
        );
      } catch (err) {
        const errCode =
          typeof err === "object" && err !== null && "code" in err
            ? String((err as { code: unknown }).code)
            : "";
        // 필수 항목 누락 등 재시도 가능한 유효성 오류는 카드를 유지해 보완·재제출 허용
        if (errCode !== "CHAT_TOAST_INTERVIEW_INVALID") {
          setInterviews((prev) => prev.filter((item) => item.id !== requestId));
        }
      } finally {
        setResolvingInterviewIds((prev) => {
          const next = { ...prev };
          delete next[requestId];
          return next;
        });
      }
    },
    [sessionId]
  );

  const submitInterview = useCallback(
    async (requestId: string, answers: InterviewAnswer[]) => {
      await sendResolve(requestId, true, answers);
    },
    [sendResolve]
  );

  const skipInterview = useCallback(
    async (requestId: string) => {
      await sendResolve(requestId, false, []);
    },
    [sendResolve]
  );

  return {
    pendingInterviews: interviews,
    resolvingInterviewIds,
    submitInterview,
    skipInterview,
  };
}
