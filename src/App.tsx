// Vellum 데스크톱 AI 워크스테이션 루트 애플리케이션 (Unit 6 4영역 레이아웃 & 훅 조립)

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import {
  ChatArea,
  type ChatInputHandle,
  type ChatSendOptions,
  type ChatToolStatusPayload,
  useChatStream,
  useInterview,
  useMcpApproval,
  useMessagePagination,
  useSessionPlan,
  useSkillApproval,
} from "./features/chat";
import { PreviewPanel, usePreviewTabs } from "./features/preview";
import {
  Sidebar,
  setDraftWorkspace,
  useSessions,
  useWorkspaceExplorer,
  useWorkspacePicker,
  WorkspaceBar,
} from "./features/session";
import {
  type AppSettings,
  SettingsModal,
  useExternalMcp,
  useSettings,
  useSkills,
} from "./features/settings";
import { registerErrorNotifier } from "./shared/api/tauriClient";
import { ErrorModal, ToastBanner } from "./shared/components";
import { TAURI_EVENTS } from "./shared/constants/events";
import { useTauriEvent } from "./shared/hooks/useTauriEvent";
import type { InvokeError } from "./shared/types/ipc";

function maskInlineSecretTokens(text: string): string {
  return text.replace(
    /\b(?:github_pat_|ghp_|gho_|ghu_|ghs_|AIza|tvly-|sk-|xoxb-|xoxp-)[A-Za-z0-9_.-]{8,}/g,
    "***"
  );
}

function runSafely(promise: Promise<unknown>): void {
  void promise.catch(() => undefined);
}

interface PendingSendItem {
  sessionId: string | null;
  message: string;
  options?: ChatSendOptions;
  resolve: () => void;
  reject: (err: unknown) => void;
}

const THEME_STORAGE_KEY = "vellum_theme";

function readInitialDarkMode(): boolean {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "dark";
  } catch {
    return false;
  }
}

function App() {
  const [darkMode, setDarkMode] = useState<boolean>(readInitialDarkMode);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, darkMode ? "dark" : "light");
    } catch {
      // 스토리지 접근 불가 환경에서는 무시
    }
  }, [darkMode]);
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [draftWorkspacePath, setDraftWorkspacePath] = useState<string | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [insertedPathFeedback, setInsertedPathFeedback] = useState<
    string | null
  >(null);
  const [toastError, setToastError] = useState<InvokeError | null>(null);
  const [modalError, setModalError] = useState<InvokeError | null>(null);

  const chatInputRef = useRef<ChatInputHandle | null>(null);
  const pendingSendRef = useRef<PendingSendItem | null>(null);
  const provisionalSessionIdRef = useRef<string | null>(null);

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

  const { settings, saving: settingsSaving, loadSettings, saveSettings } =
    useSettings();
  const {
    servers: externalMcpServers,
    connecting: mcpConnecting,
    refreshServers: refreshMcpServers,
    connectServer: connectMcpServer,
    toggleServer: toggleMcpServer,
    deleteServer: deleteMcpServer,
  } = useExternalMcp([], true);

  // 설정 모달 열림 시 최신 외부 MCP 서버 목록 동기화
  useEffect(() => {
    if (isSettingsOpen) {
      runSafely(refreshMcpServers());
    }
  }, [isSettingsOpen, refreshMcpServers]);

  const {
    skills,
    activeSkills,
    refreshSkills,
    saveSkill,
    removeSkill,
    toggleSkillEnabled,
  } = useSkills();

  const activeSkillOptions = useMemo(
    () =>
      activeSkills.map((s) => ({
        name: s.name,
        description: s.description,
      })),
    [activeSkills]
  );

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
    renameSessionTitle,
  } = useSessions(true);

  const {
    pendingSkillApprovals,
    resolvingSkillIds,
    approveSkill,
    rejectSkill,
  } = useSkillApproval(activeSessionId, () => runSafely(refreshSkills()));

  const initialSessionSelectedRef = useRef(false);

  // 초기 세션 목록 로드 시 1회만 첫 번째 세션을 자동 선택 (이후 +새 대화 클릭 시 null 유지)
  useEffect(() => {
    if (
      !initialSessionSelectedRef.current &&
      !activeSessionId &&
      sessions.length > 0 &&
      !pendingSendRef.current
    ) {
      initialSessionSelectedRef.current = true;
      selectSession(sessions[0].id);
    }
  }, [activeSessionId, sessions, selectSession]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const activeWorkspacePath = activeSession
    ? (activeSession.workspacePath ?? settings?.defaultWorkspacePath ?? null)
    : (draftWorkspacePath ?? settings?.defaultWorkspacePath ?? null);

  const {
    rootNodes,
    childrenByPath,
    expandedPaths,
    loadingPaths,
    isLoadingRoot,
    refreshTree,
    toggleFolder,
    deleteItem,
    moveItem,
    importExternalFiles,
  } = useWorkspaceExplorer(activeSessionId, activeWorkspacePath);

  const { pickWorkspaceFolder } = useWorkspacePicker({
    sessionId: activeSessionId,
    onWorkspaceChanged: (newPath) => {
      if (!activeSessionId) {
        setDraftWorkspacePath(newPath);
      }
      runSafely(refreshSessions());
      runSafely(refreshTree());
    },
  });

  const {
    isOpen: previewOpen,
    tabs: previewTabs,
    activeTabId: activePreviewTabId,
    activeTab: activePreviewTab,
    loading: previewLoading,
    setOpen: setPreviewOpen,
    selectTab: selectPreviewTab,
    closeTab: closePreviewTab,
    clearHighlight: clearPreviewHighlight,
    openFromFile,
    refreshTab: refreshPreviewTab,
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
    if (
      provisionalSessionIdRef.current &&
      provisionalSessionIdRef.current === activeSessionId
    ) {
      provisionalSessionIdRef.current = null;
    }
    runSafely(loadInitial());
    runSafely(refreshSessions());
    runSafely(refreshMcpServers());
  }, [activeSessionId, loadInitial, refreshMcpServers, refreshSessions]);

  const handleStreamError = useCallback(() => {
    const provisionalId = provisionalSessionIdRef.current;
    if (provisionalId && provisionalId === activeSessionId) {
      provisionalSessionIdRef.current = null;
      runSafely(removeSession(provisionalId));
      return;
    }
    runSafely(loadInitial());
  }, [activeSessionId, loadInitial, removeSession]);

  const {
    streamingText,
    isStreaming,
    toolStatuses,
    cachedContentTokenCount,
    totalCachedTokens,
    canRetry,
    sendMessage,
    retryChat,
    abortStream,
  } = useChatStream({
    sessionId: activeSessionId,
    onStreamDone: handleStreamDone,
    onStreamError: handleStreamError,
  });

  const {
    plan: sessionPlan,
    clearPlan: clearSessionPlan,
  } = useSessionPlan(activeSessionId);

  // 첫 응답 청크 또는 도구 상태가 도착하면 임시 세션 확정
  useEffect(() => {
    if (
      provisionalSessionIdRef.current &&
      provisionalSessionIdRef.current === activeSessionId &&
      (streamingText.length > 0 || toolStatuses.length > 0)
    ) {
      provisionalSessionIdRef.current = null;
    }
  }, [activeSessionId, streamingText, toolStatuses]);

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
    sendMessage(pending.message, targetId, pending.options)
      .then(() => {
        appendMessage({
          id: `local-user-${Date.now()}`,
          sessionId: targetId,
          role: "user",
          content: maskInlineSecretTokens(pending.message),
          toolMeta: null,
          createdAt: Date.now(),
        });
        runSafely(refreshSessions());
        pending.resolve();
      })
      .catch((err) => {
        // 최초 대화 전송 단계에서 즉시 오류가 발생하면 방금 생성한 빈 세션을 롤백
        if (provisionalSessionIdRef.current === targetId) {
          provisionalSessionIdRef.current = null;
          runSafely(removeSession(targetId));
        }
        pending.reject(err);
      });
  }, [activeSessionId, isLoadingInitial, appendMessage, removeSession, sendMessage]);

  const {
    pendingApprovals,
    resolvingIds,
    approve: approveMcp,
    reject: rejectMcp,
  } = useMcpApproval(activeSessionId);

  const {
    pendingInterviews,
    resolvingInterviewIds,
    submitInterview,
    skipInterview,
  } = useInterview(activeSessionId);

  // AI가 write_file / edit_file 완료 시 작업 폴더 탐색기를, save_skill 완료 시 스킬 목록을 갱신
  const handleToolStatusForExplorer = useCallback(
    (payload: ChatToolStatusPayload) => {
      if (!activeSessionId || payload.sessionId !== activeSessionId) {
        return;
      }
      if (payload.status !== "completed") {
        return;
      }
      if (
        payload.toolName === "write_file" ||
        payload.toolName === "edit_file" ||
        payload.toolName === "xlsx_update_cells" ||
        payload.toolName === "xlsx_format" ||
        payload.toolName === "xlsx_export_sql"
      ) {
        runSafely(refreshTree());
      } else if (payload.toolName === "save_skill") {
        runSafely(refreshSkills());
      }
    },
    [activeSessionId, refreshSkills, refreshTree]
  );

  useTauriEvent<ChatToolStatusPayload>(
    TAURI_EVENTS.CHAT_TOOL_STATUS,
    handleToolStatusForExplorer,
    Boolean(activeSessionId)
  );

  const handleCreateSession = useCallback(() => {
    initialSessionSelectedRef.current = true;
    provisionalSessionIdRef.current = null;
    setDraftWorkspacePath(null);
    runSafely(setDraftWorkspace(null));
    selectSession(null);
    setSidebarOpenMobile(false);
    chatInputRef.current?.focus();
  }, [selectSession]);

  const handleDeleteSession = useCallback(
    (sessionId: string) => {
      runSafely(removeSession(sessionId));
    },
    [removeSession]
  );

  const handleRenameSession = useCallback(
    (sessionId: string, title: string) => {
      runSafely(renameSessionTitle(sessionId, title));
    },
    [renameSessionTitle]
  );

  const handleInsertPath = useCallback(
    (relativePath: string, options?: { insertAsText?: boolean }) => {
      if (options?.insertAsText) {
        chatInputRef.current?.insertAtCursor(relativePath);
      } else {
        chatInputRef.current?.attachFile(relativePath);
      }
      setInsertedPathFeedback(relativePath);
      setTimeout(() => {
        setInsertedPathFeedback((prev) => (prev === relativePath ? null : prev));
      }, 1200);
    },
    []
  );

  const handleOpenPreviewFile = useCallback(
    (filePath: string) => {
      runSafely(openFromFile(filePath));
    },
    [openFromFile]
  );

  const handleSendMessage = useCallback(
    async (text: string, options?: ChatSendOptions): Promise<void> => {
      if (!activeSessionId) {
        return new Promise<void>((resolve, reject) => {
          pendingSendRef.current = {
            sessionId: null,
            message: text,
            options,
            resolve,
            reject,
          };
          createNewSession(
            draftWorkspacePath ? { workspacePath: draftWorkspacePath } : undefined
          )
            .then((created) => {
              setDraftWorkspacePath(null);
              runSafely(setDraftWorkspace(null));
              if (!created.id) {
                pendingSendRef.current = null;
                resolve();
                return;
              }
              if (pendingSendRef.current) {
                provisionalSessionIdRef.current = created.id;
                pendingSendRef.current.sessionId = created.id;
              }
            })
            .catch((err) => {
              pendingSendRef.current = null;
              reject(err);
            });
        });
      }

      await sendMessage(text, undefined, options);
      appendMessage({
        id: `local-user-${Date.now()}`,
        sessionId: activeSessionId,
        role: "user",
        content: maskInlineSecretTokens(text),
        toolMeta: null,
        createdAt: Date.now(),
      });
      runSafely(refreshSessions());
    },
    [
      activeSessionId,
      appendMessage,
      createNewSession,
      draftWorkspacePath,
      refreshSessions,
      sendMessage,
    ]
  );

  const handleSaveSettings = useCallback(
    async (next: AppSettings): Promise<AppSettings | null> => {
      const saved = await saveSettings(next);
      if (saved) {
        runSafely(refreshSessions());
        runSafely(refreshTree());
      }
      return saved;
    },
    [refreshSessions, refreshTree, saveSettings]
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
        modelName={modelName}
        cachedContentTokenCount={displayCachedTokens}
        contextLimitN={contextLimitN}
        contextTrimBlockM={contextTrimBlockM}
        previewOpen={previewOpen}
        previewTabCount={previewTabs.length}
        onToggleSidebarMobile={() => setSidebarOpenMobile((o) => !o)}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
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
          canPickWorkspace={activeSessionId === null}
          onCloseMobile={() => setSidebarOpenMobile(false)}
          onCreateSession={handleCreateSession}
          onSelectSession={selectSession}
          onDeleteSession={handleDeleteSession}
          onRenameSession={handleRenameSession}
          onRefreshExplorer={() => runSafely(refreshTree())}
          onToggleFolder={(path) => runSafely(toggleFolder(path))}
          onPickWorkspace={() => {
            if (!activeSessionId) {
              runSafely(pickWorkspaceFolder());
            }
          }}
          onOpenFile={handleOpenPreviewFile}
          onInsertPath={handleInsertPath}
          onResizingChange={setSidebarResizing}
          onDeleteWorkspaceItem={(path) => runSafely(deleteItem(path))}
          onMoveWorkspaceItem={(src, dir) => runSafely(moveItem(src, dir))}
          onImportWorkspaceFiles={(paths) => runSafely(importExternalFiles(paths))}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />

        <main
          className={`flex-1 min-w-0 grid ${splitGridClass} overflow-hidden ${
            sidebarResizing ? "pointer-events-none select-none" : ""
          }`}
        >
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
            pendingSkillApprovals={pendingSkillApprovals}
            resolvingSkillIds={resolvingSkillIds}
            pendingInterviews={pendingInterviews}
            resolvingInterviewIds={resolvingInterviewIds}
            activeSkills={activeSkillOptions}
            canRetry={canRetry}
            sessionPlan={sessionPlan}
            chatInputRef={chatInputRef}
            onLoadOlder={(el) => runSafely(loadOlderMessages(el))}
            onSendMessage={handleSendMessage}
            onClearSessionPlan={() => runSafely(clearSessionPlan())}
            onRetryChat={() => runSafely(retryChat())}
            onAbortStream={() => runSafely(abortStream())}
            onApproveMcp={(id) => runSafely(approveMcp(id))}
            onRejectMcp={(id) => runSafely(rejectMcp(id))}
            onApproveSkill={(id) => runSafely(approveSkill(id))}
            onRejectSkill={(id) => runSafely(rejectSkill(id))}
            onSubmitInterview={(id, answers) =>
              runSafely(submitInterview(id, answers))
            }
            onSkipInterview={(id) => runSafely(skipInterview(id))}
          />

          {previewOpen && (
            <PreviewPanel
              tabs={previewTabs}
              activeTabId={activePreviewTabId}
              activeTab={activePreviewTab}
              loading={previewLoading}
              onSelectTab={selectPreviewTab}
              onCloseTab={closePreviewTab}
              onClearHighlight={clearPreviewHighlight}
              onRefreshTab={refreshPreviewTab}
              onClosePanel={() => setPreviewOpen(false)}
            />
          )}
        </main>
      </div>

      <SettingsModal
        isOpen={isSettingsOpen}
        darkMode={darkMode}
        settings={settings}
        saving={settingsSaving}
        mcpServers={externalMcpServers}
        mcpConnecting={mcpConnecting}
        onClose={() => setIsSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onConnectMcp={connectMcpServer}
        onToggleMcp={toggleMcpServer}
        onDeleteMcp={deleteMcpServer}
        skills={skills}
        onToggleSkill={(name) => toggleSkillEnabled(name)}
        onSaveSkill={saveSkill}
        onDeleteSkill={removeSkill}
      />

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
