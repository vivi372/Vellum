import { useCallback, useEffect, useRef, useState } from "react";
import { notifyInvokeError } from "../../../shared/api/tauriClient";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { abortChat, sendChatMessage } from "../api/chatApi";
import type { ChatChunkEvent, ChatDoneEvent, ChatErrorEvent } from "../types/chat";

export interface UseChatStreamOptions {
  sessionId: string | null;
  onStreamDone?: (finalText: string, cachedContentTokenCount?: number | null) => void;
}

export interface UseChatStreamResult {
  streamingText: string;
  isStreaming: boolean;
  cachedContentTokenCount: number | null;
  sendMessage: (message: string) => Promise<void>;
  abortStream: () => Promise<void>;
}

/**
 * Gemini SSE 스트리밍 청크 수신(`chat:chunk`), 완료(`chat:done`), 비동기 오류(`chat:error`), 중단 제어(`abort_chat`)를 관리하는 훅입니다.
 */
export function useChatStream({
  sessionId,
  onStreamDone,
}: UseChatStreamOptions): UseChatStreamResult {
  const [streamingText, setStreamingText] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [cachedContentTokenCount, setCachedContentTokenCount] = useState<number | null>(null);

  const streamingTextRef = useRef<string>("");
  const onStreamDoneRef = useRef(onStreamDone);
  onStreamDoneRef.current = onStreamDone;

  // 세션 전환 시 이전 세션의 스트리밍 잔여 상태 초기화
  useEffect(() => {
    streamingTextRef.current = "";
    setStreamingText("");
    setIsStreaming(false);
    setCachedContentTokenCount(null);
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

  const handleDone = useCallback(
    (payload: ChatDoneEvent) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      const completedText = streamingTextRef.current;
      const cached = payload.cachedContentTokenCount ?? null;

      streamingTextRef.current = "";
      setStreamingText("");
      setIsStreaming(false);
      setCachedContentTokenCount(cached);

      onStreamDoneRef.current?.(completedText, cached);
    },
    [sessionId]
  );

  const handleError = useCallback(
    (payload: ChatErrorEvent) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      setIsStreaming(false);
      notifyInvokeError({ code: payload.code, message: payload.message });
    },
    [sessionId]
  );

  useTauriEvent<ChatChunkEvent>(
    TAURI_EVENTS.CHAT_CHUNK,
    handleChunk,
    Boolean(sessionId)
  );
  useTauriEvent<ChatDoneEvent>(
    TAURI_EVENTS.CHAT_DONE,
    handleDone,
    Boolean(sessionId)
  );
  useTauriEvent<ChatErrorEvent>(
    TAURI_EVENTS.CHAT_ERROR,
    handleError,
    Boolean(sessionId)
  );

  const sendMessage = useCallback(
    async (message: string): Promise<void> => {
      if (!sessionId || !message.trim()) {
        return;
      }
      streamingTextRef.current = "";
      setStreamingText("");
      setIsStreaming(true);
      try {
        await sendChatMessage({ sessionId, message });
      } catch (err) {
        setIsStreaming(false);
        throw err;
      }
    },
    [sessionId]
  );

  const abortStream = useCallback(async (): Promise<void> => {
    if (!sessionId) {
      return;
    }
    await abortChat({ sessionId });
    setIsStreaming(false);
  }, [sessionId]);

  return {
    streamingText,
    isStreaming,
    cachedContentTokenCount,
    sendMessage,
    abortStream,
  };
}
