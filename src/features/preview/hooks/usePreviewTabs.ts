// 다중 파일 라이브 프리뷰 탭, 자동 분할 열림, 강조 제어 및 수동 새로고침 훅

import { useCallback, useEffect, useMemo, useState } from "react";
import { TAURI_EVENTS } from "../../../shared/constants/events";
import { useTauriEvent } from "../../../shared/hooks/useTauriEvent";
import { readPreviewFile } from "../api/previewApi";
import {
  buildPreviewTab,
  closePreviewTab,
  upsertPreviewTab,
} from "../helpers/previewTabHelper";
import type { PreviewTab, PreviewTriggerPayload } from "../types/preview";

interface PreviewState {
  isOpen: boolean;
  tabs: PreviewTab[];
  activeTabId: string | null;
}

const INITIAL_PREVIEW_STATE: PreviewState = {
  isOpen: false,
  tabs: [],
  activeTabId: null,
};

export interface UsePreviewTabsResult {
  isOpen: boolean;
  tabs: PreviewTab[];
  activeTabId: string | null;
  activeTab: PreviewTab | null;
  loading: boolean;
  setOpen: (open: boolean) => void;
  selectTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  clearHighlight: (tabId?: string) => void;
  openFromFile: (path: string) => Promise<PreviewTab | null>;
  refreshTab: (tabId?: string) => Promise<PreviewTab | null>;
}

/**
 * `chat:preview_trigger` 구독, 우측 패널 자동 분할 열림, 다중 탭 관리, 하이라이트 제어 및 수동 새로고침을 제공합니다.
 */
export function usePreviewTabs(sessionId: string | null): UsePreviewTabsResult {
  const [state, setState] = useState<PreviewState>(INITIAL_PREVIEW_STATE);
  const [loading, setLoading] = useState(false);

  // 세션 전환 시 이전 세션의 프리뷰 탭/강조 상태 초기화
  useEffect(() => {
    setState(INITIAL_PREVIEW_STATE);
  }, [sessionId]);

  const handlePreviewTrigger = useCallback(
    (payload: PreviewTriggerPayload) => {
      if (!sessionId || payload.sessionId !== sessionId) {
        return;
      }
      const nextTab = buildPreviewTab({
        path: payload.path,
        fileName: payload.fileName,
        content: payload.content,
        workbookData: payload.workbookData,
        truncated: payload.truncated,
        highlight: payload.highlight,
      });
      setState((prev) => ({
        isOpen: true,
        tabs: upsertPreviewTab(prev.tabs, nextTab),
        activeTabId: nextTab.id,
      }));
    },
    [sessionId]
  );

  useTauriEvent<PreviewTriggerPayload>(
    TAURI_EVENTS.CHAT_PREVIEW_TRIGGER,
    handlePreviewTrigger,
    Boolean(sessionId)
  );

  const setOpen = useCallback((open: boolean) => {
    setState((prev) => ({ ...prev, isOpen: open }));
  }, []);

  const selectTab = useCallback((tabId: string) => {
    setState((prev) => ({ ...prev, activeTabId: tabId }));
  }, []);

  const closeTab = useCallback((tabId: string) => {
    setState((prev) => {
      const { tabs: nextTabs, nextActiveTabId } = closePreviewTab(
        prev.tabs,
        prev.activeTabId,
        tabId
      );
      return {
        isOpen: nextTabs.length > 0 ? prev.isOpen : false,
        tabs: nextTabs,
        activeTabId: nextActiveTabId,
      };
    });
  }, []);

  const clearHighlight = useCallback((tabId?: string) => {
    setState((prev) => {
      const targetId = tabId ?? prev.activeTabId;
      if (!targetId) {
        return prev;
      }
      return {
        ...prev,
        tabs: prev.tabs.map((tab) =>
          tab.id === targetId ? { ...tab, highlight: undefined } : tab
        ),
      };
    });
  }, []);

  const openFromFile = useCallback(
    async (path: string): Promise<PreviewTab | null> => {
      setLoading(true);
      try {
        const res = await readPreviewFile({
          path,
          sessionId: sessionId ?? undefined,
        });
        const nextTab = buildPreviewTab({
          path: res.path,
          fileName: res.fileName,
          content: res.content,
          workbookData: res.workbookData,
          truncated: res.truncated,
          highlight: undefined,
        });
        setState((prev) => ({
          isOpen: true,
          tabs: upsertPreviewTab(prev.tabs, nextTab),
          activeTabId: nextTab.id,
        }));
        return nextTab;
      } finally {
        setLoading(false);
      }
    },
    [sessionId]
  );

  const refreshTab = useCallback(
    async (tabId?: string): Promise<PreviewTab | null> => {
      const targetId = tabId ?? state.activeTabId;
      const target = state.tabs.find((t) => t.id === targetId);
      if (!target) {
        return null;
      }
      setLoading(true);
      try {
        const res = await readPreviewFile({
          path: target.path,
          sessionId: sessionId ?? undefined,
        });
        const refreshed = buildPreviewTab({
          path: res.path,
          fileName: res.fileName,
          content: res.content,
          workbookData: res.workbookData,
          truncated: res.truncated,
          highlight: undefined,
        });
        setState((prev) => ({
          ...prev,
          tabs: upsertPreviewTab(prev.tabs, refreshed),
        }));
        return refreshed;
      } finally {
        setLoading(false);
      }
    },
    [sessionId, state.activeTabId, state.tabs]
  );

  const activeTab = useMemo(
    () => state.tabs.find((t) => t.id === state.activeTabId) ?? null,
    [state.tabs, state.activeTabId]
  );

  return {
    isOpen: state.isOpen,
    tabs: state.tabs,
    activeTabId: state.activeTabId,
    activeTab,
    loading,
    setOpen,
    selectTab,
    closeTab,
    clearHighlight,
    openFromFile,
    refreshTab,
  };
}
