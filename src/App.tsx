// Vellum 데스크톱 AI 워크스테이션 루트 애플리케이션 (Unit 6 4영역 레이아웃 & 훅 조립)

import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import "./App.css";
import {
  ChatArea,
  type ChatInputHandle,
  type ChatToolStatusPayload,
  useChatStream,
  useMcpApproval,
  useMessagePagination,
} from "./features/chat";
import { type PreviewTab, usePreviewTabs } from "./features/preview";
import {
  Sidebar,
  useSessions,
  useWorkspaceExplorer,
  useWorkspacePicker,
  WorkspaceBar,
} from "./features/session";
import { useExternalMcp, useSettings } from "./features/settings";
import { registerErrorNotifier } from "./shared/api/tauriClient";
import { ErrorModal, ToastBanner } from "./shared/components";
import { TAURI_EVENTS } from "./shared/constants/events";
import { useTauriEvent } from "./shared/hooks/useTauriEvent";
import type { InvokeError } from "./shared/types/ipc";

function runSafely(promise: Promise<unknown>): void {
  void promise.catch(() => undefined);
}

interface PreviewTabButtonProps {
  tab: PreviewTab;
  isActive: boolean;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
}

const PreviewTabButton: React.FC<PreviewTabButtonProps> = ({
  tab,
  isActive,
  onSelect,
  onClose,
}) => {
  const tabClass = isActive
    ? "bg-[var(--v-paper)] text-[var(--v-ink)] border-[var(--v-border)]"
    : "bg-transparent text-[var(--v-muted)] border-transparent hover:text-[var(--v-ink)]";

  const handleCloseClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onClose(tab.id);
  };

  return (
    <div
      className={`flex items-center gap-1.5 px-2.5 py-1 border rounded-none text-[11.5px] font-mono cursor-pointer ${tabClass}`}
      onClick={() => onSelect(tab.id)}
    >
      <span className="truncate max-w-[140px]">{tab.fileName}</span>
      <button
        type="button"
        onClick={handleCloseClick}
        aria-label={`${tab.fileName} 탭 닫기`}
        className="text-[var(--v-muted)] hover:text-[var(--v-ink)]"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};

interface PendingSendItem {
  sessionId: string | null;
  message: string;
  resolve: () => void;
  reject: (err: unknown) => void;
}

function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [insertedPathFeedback, setInsertedPathFeedback] = useState<
    string | null
  >(null);
  const [toastError, setToastError] = useState<InvokeError | null>(null);
  const [modalError, setModalError] = useState<InvokeError | null>(null);

  const chatInputRef = useRef<ChatInputHandle | null>(null);
  const pendingSendRef = useRef<PendingSendItem | null>(null);

  // Google Fonts 에디토리얼 타이포그래피 로드
  useEffect(() => {
    const linkId = "vellum-google-fonts";
    if (!document.getElementById(linkId)) {
      const link = document.createElement("link");
      link.id = linkId;
      link.rel = "stylesheet";
      link.href =
        "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=Noto+Serif+KR:wght@400;500&display=swap";
      document.head.appendChild(link);
    }
  }, []);

  // UX 태그(TOAST / MODAL) 전역 에러 알림 라우팅 등록
  useEffect(() => {
    registerErrorNotifier((uxTag, err) => {
      if (uxTag === "MODAL") {
        setModalError(err);
      } else {
        setToastError(err);
      }
    });
    return () => registerErrorNotifier(null);
  }, []);

  useEffect(() => {
    if (!toastError) {
      return;
    }
    const timer = setTimeout(() => setToastError(null), 5000);
    return () => clearTimeout(timer);
  }, [toastError]);

  const { settings, loadSettings } = useSettings();
  const { servers: externalMcpServers } = useExternalMcp();

  useEffect(() => {
    runSafely(loadSettings());
  }, [loadSettings]);

  const {
    sessions,
    activeSessionId,
    selectSession,
    refreshSessions,
    createNewSession,
    removeSession,
  } = useSessions(true);

  // 초기 세션 목록 로드 시 활성 세션이 없으면 첫 번째 세션을 자동 선택
  useEffect(() => {
    if (!activeSessionId && sessions.length > 0 && !pendingSendRef.current) {
      selectSession(sessions[0].id);
    }
  }, [activeSessionId, sessions, selectSession]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const activeWorkspacePath =
    activeSession?.workspacePath ?? settings?.defaultWorkspacePath ?? null;

  const {
    rootNodes,
    childrenByPath,
    expandedPaths,
    loadingPaths,
    isLoadingRoot,
    refreshTree,
    toggleFolder,
  } = useWorkspaceExplorer(activeSessionId, activeWorkspacePath);

  const { isPicking, pickWorkspaceFolder } = useWorkspacePicker({
    sessionId: activeSessionId,
    onWorkspaceChanged: () => {
      runSafely(refreshSessions());
      runSafely(refreshTree());
    },
  });

  const {
    isOpen: previewOpen,
    tabs: previewTabs,
    activeTabId: activePreviewTabId,
    activeTab: activePreviewTab,
    setOpen: setPreviewOpen,
    selectTab: selectPreviewTab,
    closeTab: closePreviewTab,
    openFromFile,
  } = usePreviewTabs(activeSessionId);

  const {
    messages,
    hasMore,
    isLoadingInitial,
    isLoadingMore,
    loadInitial,
    loadOlderMessages,
    appendMessage,
  } = useMessagePagination(activeSessionId, 20);

  const handleStreamDone = useCallback(() => {
    runSafely(loadInitial());
    runSafely(refreshSessions());
  }, [loadInitial, refreshSessions]);

  const handleStreamError = useCallback(() => {
    runSafely(loadInitial());
  }, [loadInitial]);

  const {
    streamingText,
    isStreaming,
    toolStatuses,
    cachedContentTokenCount,
    totalCachedTokens,
    sendMessage,
    abortStream,
  } = useChatStream({
    sessionId: activeSessionId,
    onStreamDone: handleStreamDone,
    onStreamError: handleStreamError,
  });

  // 빈 상태에서 새 세션 생성 및 초기 get_messages 완료 후 보류된 전송을 안전하게 실행
  useEffect(() => {
    const pending = pendingSendRef.current;
    if (
      !pending ||
      !pending.sessionId ||
      activeSessionId !== pending.sessionId ||
      isLoadingInitial
    ) {
      return;
    }
    pendingSendRef.current = null;
    const targetId = pending.sessionId;
    sendMessage(pending.message, targetId)
      .then(() => {
        appendMessage({
          id: `local-user-${Date.now()}`,
          sessionId: targetId,
          role: "user",
          content: pending.message,
          toolMeta: null,
          createdAt: Date.now(),
        });
        pending.resolve();
      })
      .catch(pending.reject);
  }, [activeSessionId, isLoadingInitial, appendMessage, sendMessage]);

  const {
    pendingApprovals,
    resolvingIds,
    approve: approveMcp,
    reject: rejectMcp,
  } = useMcpApproval(activeSessionId);

  // AI가 write_file / edit_file 완료 시 작업 폴더 탐색기 자동 갱신
  const handleToolStatusForExplorer = useCallback(
    (payload: ChatToolStatusPayload) => {
      if (!activeSessionId || payload.sessionId !== activeSessionId) {
        return;
      }
      if (
        payload.status === "completed" &&
        (payload.toolName === "write_file" || payload.toolName === "edit_file")
      ) {
        runSafely(refreshTree());
      }
    },
    [activeSessionId, refreshTree]
  );

  useTauriEvent<ChatToolStatusPayload>(
    TAURI_EVENTS.CHAT_TOOL_STATUS,
    handleToolStatusForExplorer,
    Boolean(activeSessionId)
  );

  const handleCreateSession = useCallback(() => {
    runSafely(createNewSession());
  }, [createNewSession]);

  const handleDeleteSession = useCallback(
    (sessionId: string) => {
      runSafely(removeSession(sessionId));
    },
    [removeSession]
  );

  const handleInsertPath = useCallback((relativePath: string) => {
    chatInputRef.current?.insertAtCursor(relativePath);
    setInsertedPathFeedback(relativePath);
    setTimeout(() => {
      setInsertedPathFeedback((prev) => (prev === relativePath ? null : prev));
    }, 1200);
  }, []);

  const handleOpenPreviewFile = useCallback(
    (filePath: string) => {
      runSafely(openFromFile(filePath));
    },
    [openFromFile]
  );

  const handleSendMessage = useCallback(
    async (text: string): Promise<void> => {
      if (!activeSessionId) {
        return new Promise<void>((resolve, reject) => {
          pendingSendRef.current = {
            sessionId: null,
            message: text,
            resolve,
            reject,
          };
          createNewSession()
            .then((created) => {
              if (!created.id) {
                pendingSendRef.current = null;
                resolve();
                return;
              }
              if (pendingSendRef.current) {
                pendingSendRef.current.sessionId = created.id;
              }
            })
            .catch((err) => {
              pendingSendRef.current = null;
              reject(err);
            });
        });
      }

      await sendMessage(text);
      appendMessage({
        id: `local-user-${Date.now()}`,
        sessionId: activeSessionId,
        role: "user",
        content: text,
        toolMeta: null,
        createdAt: Date.now(),
      });
    },
    [activeSessionId, appendMessage, createNewSession, sendMessage]
  );

  const modelName = settings?.model ?? "Gemini 4 Hydrogen";
  const contextLimitN = settings?.contextLimitN ?? 20;
  const contextTrimBlockM = settings?.contextTrimBlockM ?? 10;
  const displayCachedTokens =
    cachedContentTokenCount ?? totalCachedTokens ?? 0;
  const activeMcpCount = externalMcpServers.filter((s) => s.enabled).length;
  const splitGridClass = previewOpen
    ? "grid-cols-1 lg:grid-cols-[minmax(380px,45%)_1fr]"
    : "grid-cols-1";

  return (
    <div
      data-theme={darkMode ? "dark" : "light"}
      className="vellum-theme-root h-screen w-full bg-[var(--v-canvas)] text-[var(--v-ink)] flex flex-col overflow-hidden select-auto font-vellum-sans transition-colors duration-150"
    >
      <WorkspaceBar
        darkMode={darkMode}
        workspacePath={activeWorkspacePath}
        modelName={modelName}
        cachedContentTokenCount={displayCachedTokens}
        contextLimitN={contextLimitN}
        contextTrimBlockM={contextTrimBlockM}
        previewOpen={previewOpen}
        previewTabCount={previewTabs.length}
        isPickingWorkspace={isPicking}
        onToggleSidebarMobile={() => setSidebarOpenMobile((o) => !o)}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onPickWorkspace={() => runSafely(pickWorkspaceFolder())}
        onTogglePreview={() => setPreviewOpen(!previewOpen)}
      />

      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {sidebarOpenMobile && (
          <div
            className="fixed inset-0 bg-black/30 z-30 md:hidden"
            onClick={() => setSidebarOpenMobile(false)}
          />
        )}

        <Sidebar
          isOpenMobile={sidebarOpenMobile}
          sessions={sessions}
          activeSessionId={activeSessionId}
          workspacePath={activeWorkspacePath}
          rootNodes={rootNodes}
          childrenByPath={childrenByPath}
          expandedPaths={expandedPaths}
          loadingPaths={loadingPaths}
          isLoadingRoot={isLoadingRoot}
          activePreviewPath={activePreviewTab?.path ?? null}
          insertedPathFeedback={insertedPathFeedback}
          activeMcpCount={activeMcpCount}
          onCloseMobile={() => setSidebarOpenMobile(false)}
          onCreateSession={handleCreateSession}
          onSelectSession={selectSession}
          onDeleteSession={handleDeleteSession}
          onRefreshExplorer={() => runSafely(refreshTree())}
          onToggleFolder={(path) => runSafely(toggleFolder(path))}
          onPickWorkspace={() => runSafely(pickWorkspaceFolder())}
          onOpenFile={handleOpenPreviewFile}
          onInsertPath={handleInsertPath}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />

        <main className={`flex-1 min-w-0 grid ${splitGridClass} overflow-hidden`}>
          <ChatArea
            sessionId={activeSessionId}
            sessionTitle={activeSession?.title ?? "새 대화"}
            workspacePath={activeWorkspacePath}
            darkMode={darkMode}
            previewOpen={previewOpen}
            modelName={modelName}
            cachedContentTokenCount={displayCachedTokens}
            messages={messages}
            hasMore={hasMore}
            isLoadingInitial={isLoadingInitial}
            isLoadingMore={isLoadingMore}
            isStreaming={isStreaming}
            streamingText={streamingText}
            toolStatuses={toolStatuses}
            pendingApprovals={pendingApprovals}
            resolvingApprovalIds={resolvingIds}
            chatInputRef={chatInputRef}
            onLoadOlder={(el) => runSafely(loadOlderMessages(el))}
            onSendMessage={handleSendMessage}
            onAbortStream={() => runSafely(abortStream())}
            onApproveMcp={(id) => runSafely(approveMcp(id))}
            onRejectMcp={(id) => runSafely(rejectMcp(id))}
          />

          {/* Unit 7에서 PreviewPanel 전용 뷰어(.md/.html iframe/하이라이트)로 교체될 프리뷰 분할 경계 */}
          {previewOpen && (
            <aside className="border-l border-[var(--v-border)] bg-[var(--v-paper)] flex flex-col min-w-0 min-h-0">
              <div className="h-10 border-b border-[var(--v-border)] bg-[var(--v-canvas)] px-2 flex items-center justify-between gap-2 overflow-x-auto">
                <div className="flex items-center gap-1 min-w-0">
                  {previewTabs.map((tab) => (
                    <PreviewTabButton
                      key={tab.id}
                      tab={tab}
                      isActive={tab.id === activePreviewTabId}
                      onSelect={selectPreviewTab}
                      onClose={closePreviewTab}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  aria-label="프리뷰 닫기"
                  className="p-1 text-[var(--v-muted)] hover:text-[var(--v-ink)] shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-4 font-mono text-[12px] text-[var(--v-ink-body)] whitespace-pre-wrap">
                {activePreviewTab
                  ? activePreviewTab.content
                  : "열린 프리뷰 문서가 없습니다."}
              </div>
            </aside>
          )}
        </main>
      </div>

      {/* Unit 7에서 3개 탭 SettingsModal로 교체될 설정 모달 진입 경계 */}
      {isSettingsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-5">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--v-border)]">
              <span className="font-mono text-[12px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)]">
                SETTINGS (UNIT 7 BINDING TARGET)
              </span>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                aria-label="설정 모달 닫기"
                className="text-[var(--v-muted)] hover:text-[var(--v-ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[13px] text-[var(--v-muted)] leading-relaxed">
              설정 모달 상세 탭(API/모델, 에이전트/토큰, 외부 MCP 서버) 바인딩은 Unit 7에서 연결됩니다.
            </p>
          </div>
        </div>
      )}

      <ToastBanner error={toastError} onDismiss={() => setToastError(null)} />
      <ErrorModal
        error={modalError}
        onClose={() => setModalError(null)}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />
    </div>
  );
}

export default App;
