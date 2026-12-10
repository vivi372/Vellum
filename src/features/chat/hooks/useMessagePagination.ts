import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getMessages } from "../api/chatApi";
import type { ChatMessage } from "../types/chat";

export const DEFAULT_MESSAGE_PAGE_SIZE = 20;

export interface ScrollAnchor {
  previousScrollHeight: number;
  previousScrollTop: number;
}

export interface UseMessagePaginationResult {
  messages: ChatMessage[];
  hasMore: boolean;
  nextCursor: number | null;
  isLoadingInitial: boolean;
  isLoadingMore: boolean;
  loadInitial: () => Promise<void>;
  loadOlderMessages: (container?: HTMLElement | null) => Promise<void>;
  appendMessage: (message: ChatMessage) => void;
  restoreScrollOffset: (container: HTMLElement | null, anchor: ScrollAnchor | null) => void;
}

/**
 * 스크롤 컨테이너의 현재 오프셋 스냅샷을 캡처합니다 (역방향 무한스크롤 튐 방지용).
 */
export function captureScrollAnchor(container: HTMLElement | null | undefined): ScrollAnchor | null {
  if (!container) {
    return null;
  }
  return {
    previousScrollHeight: container.scrollHeight,
    previousScrollTop: container.scrollTop,
  };
}

/**
 * 과거 메시지 추가(Prepend) 후 직전 스크롤 위치를 유지하도록 `scrollTop`을 보정합니다.
 */
export function computeRestoredScrollTop(
  currentScrollHeight: number,
  anchor: ScrollAnchor
): number {
  const delta = currentScrollHeight - anchor.previousScrollHeight;
  return Math.max(0, anchor.previousScrollTop + delta);
}

/**
 * 커서 기반 메시지 페이징(`limit: 20`, `beforeCreatedAt`) 및 역방향 무한스크롤 오프셋 보정을 관리하는 훅입니다.
 */
export function useMessagePagination(
  sessionId: string | null,
  pageSize = DEFAULT_MESSAGE_PAGE_SIZE
): UseMessagePaginationResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  // 세션별 요청 경합 및 중복 커서 호출 방어용 ref
  const inFlightTokenRef = useRef<number | null>(null);
  const requestSeqRef = useRef<number>(0);
  const activeSessionRef = useRef<string | null>(sessionId);
  activeSessionRef.current = sessionId;

  // React DOM 커밋 직후 스크롤 오프셋 복원을 위한 보류 앵커
  const pendingRestoreRef = useRef<{
    container: HTMLElement;
    anchor: ScrollAnchor;
  } | null>(null);

  const restoreScrollOffset = useCallback(
    (container: HTMLElement | null, anchor: ScrollAnchor | null): void => {
      if (!container || !anchor) {
        return;
      }
      container.scrollTop = computeRestoredScrollTop(container.scrollHeight, anchor);
    },
    []
  );

  // Prepend 직후 레이아웃 커밋 타이밍에 맞춰 오프셋을 동기적으로 복원
  useLayoutEffect(() => {
    const pending = pendingRestoreRef.current;
    if (pending) {
      pendingRestoreRef.current = null;
      restoreScrollOffset(pending.container, pending.anchor);
    }
  }, [messages, restoreScrollOffset]);

  const loadInitial = useCallback(async (): Promise<void> => {
    // 세션 전환 시 이전 세션의 메시지/커서/잠금 상태를 즉시 초기화
    inFlightTokenRef.current = null;
    pendingRestoreRef.current = null;
    setMessages([]);
    setHasMore(false);
    setNextCursor(null);
    setIsLoadingMore(false);

    if (!sessionId) {
      setIsLoadingInitial(false);
      return;
    }

    const targetSession = sessionId;
    setIsLoadingInitial(true);

    try {
      const res = await getMessages({ sessionId: targetSession, limit: pageSize });
      if (activeSessionRef.current !== targetSession) {
        return;
      }
      setMessages(res.messages);
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
    } finally {
      if (activeSessionRef.current === targetSession) {
        setIsLoadingInitial(false);
      }
    }
  }, [sessionId, pageSize]);

  const loadOlderMessages = useCallback(
    async (container?: HTMLElement | null): Promise<void> => {
      if (!sessionId || !hasMore || nextCursor === null || inFlightTokenRef.current !== null) {
        return;
      }

      const targetSession = sessionId;
      const reqToken = ++requestSeqRef.current;
      inFlightTokenRef.current = reqToken;
      setIsLoadingMore(true);

      try {
        const res = await getMessages({
          sessionId: targetSession,
          limit: pageSize,
          beforeCreatedAt: nextCursor,
        });
        if (activeSessionRef.current !== targetSession || inFlightTokenRef.current !== reqToken) {
          return;
        }

        // 비동기 응답 도착 후 실제 Prepend 직전에 스크롤 스냅샷 캡처
        const anchor = captureScrollAnchor(container);
        if (container && anchor) {
          pendingRestoreRef.current = { container, anchor };
        }

        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const uniqueOlder = res.messages.filter((m) => !existingIds.has(m.id));
          return [...uniqueOlder, ...prev];
        });
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
      } finally {
        if (inFlightTokenRef.current === reqToken) {
          inFlightTokenRef.current = null;
        }
        if (activeSessionRef.current === targetSession) {
          setIsLoadingMore(false);
        }
      }
    },
    [sessionId, hasMore, nextCursor, pageSize]
  );

  const appendMessage = useCallback((message: ChatMessage): void => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === message.id)) {
        return prev;
      }
      return [...prev, message];
    });
  }, []);

  useEffect(() => {
    void loadInitial().catch(() => {
      // 에러 알림은 tauriClient의 UX 태그 분기 핸들러에서 처리됨
    });
  }, [loadInitial]);

  return {
    messages,
    hasMore,
    nextCursor,
    isLoadingInitial,
    isLoadingMore,
    loadInitial,
    loadOlderMessages,
    appendMessage,
    restoreScrollOffset,
  };
}
