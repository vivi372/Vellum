import { useEffect, useRef } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

/**
 * Tauri 백엔드 이벤트를 안전하게 구독하고 언마운트 시 해제하는 공통 훅입니다.
 */
export function useTauriEvent<T>(
  eventName: string,
  handler: (payload: T) => void,
  enabled = true
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let isMounted = true;
    let unlisten: UnlistenFn | null = null;

    void listen<T>(eventName, (event) => {
      if (isMounted) {
        handlerRef.current(event.payload);
      }
    })
      .then((fn) => {
        if (isMounted) {
          unlisten = fn;
        } else {
          // 비동기 구독 완료 전 컴포넌트가 이미 언마운트된 경우 즉시 해제
          fn();
        }
      })
      .catch((err) => {
        console.error(`[useTauriEvent] 이벤트 구독 실패 (${eventName}):`, err);
      });

    return () => {
      isMounted = false;
      if (unlisten) {
        unlisten();
        unlisten = null;
      }
    };
  }, [eventName, enabled]);
}
