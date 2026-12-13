import { useCallback, useEffect, useRef, useState } from "react";
import { notifyInvokeError } from "../../../shared/api/tauriClient";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { abortChat, retryChat as retryChatApi, sendChatMessage } from "../api/chatApi";
import type { ChatSendOptions } from "../components/ChatInput";
import type {
  ChatChunkEvent,
  ChatDoneEvent,
  ChatErrorEvent,
  ChatToolStatusPayload,
} from "../types/chat";

export interface UseChatStreamOptions {
  sessionId: string | null;
  onStreamDone?: (finalText: string, cachedContentTokenCount?: number | null) => void;
  onStreamError?: () => void;
}

export interface UseChatStreamResult {
  streamingText: string;
  isStreaming: boolean;
  toolStatuses: ChatToolStatusPayload[];
  cachedContentTokenCount: number | null;
  totalCachedTokens: number;
  canRetry: boolean;
  sendMessage: (
    message: string,
    overrideSessionId?: string,
    options?: ChatSendOptions
  ) => Promise<void>;
  retryChat: () => Promise<void>;
  abortStream: () => Promise<void>;
}

/**
 * Gemini SSE 스트리밍 청크 수신(`chat:chunk`), 완료(`chat:done`), 비동기 오류(`chat:error`), 중단 제어(`abort_chat`)를 관리하는 훅입니다.
 */
export function useChatStream({
  sessionId,
  onStreamDone,
  onStreamError,
}: UseChatStreamOptions): UseChatStreamResult {
  const [streamingText, setStreamingText] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [toolStatuses, setToolStatuses] = useState<ChatToolStatusPayload[]>([]);
  const [cachedContentTokenCount, setCachedContentTokenCount] = useState<number | null>(null);
  const [totalCachedTokens, setTotalCachedTokens] = useState<number>(0);
  const [retryableSessions, setRetryableSessions] = useState<Record<string, boolean>>({});

  const streamingTextRef = useRef<string>("");
  const prevSessionIdRef = useRef<string | null>(sessionId);
  const activeSendSessionRef = useRef<string | null>(null);
  const onStreamDoneRef = useRef(onStreamDone);
  onStreamDoneRef.current = onStreamDone;
  const onStreamErrorRef = useRef(onStreamError);
  onStreamErrorRef.current = onStreamError;

  // 세션 전환 시 이전 세션의 스트리밍 잔여 상태 초기화 (빈 상태 -> 방금 생성된 세션으로의 전송 전환은 유지)
  useEffect(() => {
    const prevId = prevSessionIdRef.current;
    prevSessionIdRef.current = sessionId;

    if (
      prevId === null &&
      sessionId !== null &&
      activeSendSessionRef.current === sessionId
    ) {
      return;
    }

    streamingTextRef.current = "";
    setStreamingText("");
    setIsStreaming(false);
    setToolStatuses([]);
    setCachedContentTokenCount(null);
    setTotalCachedTokens(0);
  }, [sessionId]);

  const handleChunk = useCallback(
    (payload: ChatChunkEvent) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      streamingTextRef.current += payload.text;
      setStreamingText(streamingTextRef.current);
      setIsStreaming(true);
    },
    [sessionId]
  );

  const handleToolStatus = useCallback(
    (payload: ChatToolStatusPayload) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setToolStatuses((prev) => {
        let idx = -1;
        for (let i = prev.length - 1; i >= 0; i--) {
          if (prev[i]?.toolName === payload.toolName && prev[i]?.status === "running") {
            idx = i;
            break;
          }
        }
        if (idx !== -1 && payload.status !== "running") {
          const next = [...prev];
          next[idx] = payload;
          return next;
        }
        return [...prev, payload];
      });
    },
    [sessionId]
  );

  const handleDone = useCallback(
    (payload: ChatDoneEvent) => {
      if (typeof payload.retryAvailable === "boolean") {
        const flag = payload.retryAvailable;
        setRetryableSessions((prev) => ({
          ...prev,
          [payload.sessionId]: flag,
        }));
      }
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      const completedText = streamingTextRef.current;
      const cached = payload.cachedContentTokenCount ?? null;

      streamingTextRef.current = "";
      activeSendSessionRef.current = null;
      setStreamingText("");
      setIsStreaming(false);
      setToolStatuses([]);
      setCachedContentTokenCount(cached);
      if (typeof cached === "number" && cached > 0) {
        setTotalCachedTokens((prev) => prev + cached);
      }

      onStreamDoneRef.current?.(completedText, cached);
    },
    [sessionId]
  );

  const handleError = useCallback(
    (payload: ChatErrorEvent) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      activeSendSessionRef.current = null;
      setIsStreaming(false);
      setToolStatuses([]);
      notifyInvokeError({ code: payload.code, message: payload.message });
      onStreamErrorRef.current?.();
    },
    [sessionId]
  );

  useTauriEvent<ChatChunkEvent>(
    TAURI_EVENTS.CHAT_CHUNK,
    handleChunk,
    Boolean(sessionId)
  );
  useTauriEvent<ChatToolStatusPayload>(
    TAURI_EVENTS.CHAT_TOOL_STATUS,
    handleToolStatus,
    Boolean(sessionId)
  );
  useTauriEvent<ChatDoneEvent>(
    TAURI_EVENTS.CHAT_DONE,
    handleDone,
    true
  );
  useTauriEvent<ChatErrorEvent>(
    TAURI_EVENTS.CHAT_ERROR,
    handleError,
    Boolean(sessionId)
  );

  const sendMessage = useCallback(
    async (
      message: string,
      overrideSessionId?: string,
      options?: ChatSendOptions
    ): Promise<void> => {
      const targetSessionId = overrideSessionId ?? sessionId;
      if (!targetSessionId || !message.trim()) {
        return;
      }
      activeSendSessionRef.current = targetSessionId;
      streamingTextRef.current = "";
      setStreamingText("");
      setToolStatuses([]);
      setIsStreaming(true);
      setRetryableSessions((prev) => ({
        ...prev,
        [targetSessionId]: false,
      }));
      try {
        await sendChatMessage({
          sessionId: targetSessionId,
          message,
          planMode: options?.planMode,
          skills: options?.skills,
        });
      } catch (err) {
        activeSendSessionRef.current = null;
        setIsStreaming(false);
        throw err;
      }
    },
    [sessionId]
  );

  const retryChat = useCallback(async (): Promise<void> => {
    if (!sessionId) {
      return;
    }
    const targetSessionId = sessionId;
    activeSendSessionRef.current = targetSessionId;
    streamingTextRef.current = "";
    setStreamingText("");
    setToolStatuses([]);
    setIsStreaming(true);
    setRetryableSessions((prev) => ({
      ...prev,
      [targetSessionId]: false,
    }));
    try {
      await retryChatApi({ sessionId: targetSessionId });
    } catch (err) {
      activeSendSessionRef.current = null;
      setIsStreaming(false);
      throw err;
    }
  }, [sessionId]);

  const abortStream = useCallback(async (): Promise<void> => {
    if (!sessionId) {
      return;
    }
    await abortChat({ sessionId });
    setIsStreaming(false);
  }, [sessionId]);

  const canRetry = Boolean(sessionId && retryableSessions[sessionId]);

  return {
    streamingText,
    isStreaming,
    toolStatuses,
    cachedContentTokenCount,
    totalCachedTokens,
    canRetry,
    sendMessage,
    retryChat,
    abortStream,
  };
}
