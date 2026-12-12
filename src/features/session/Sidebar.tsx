// 좌측 사이드바 컴포넌트 (상단 세션 목록 아코디언 + 하단 작업 폴더 탐색기 + 최하단 고정 설정 버튼)

import type React from "react";
import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
} from "lucide-react";
import { shortenWorkspacePath } from "./helpers/pathHelper";
import type { Session, WorkspaceTreeNode } from "./types/session";
import { SessionItem } from "./components/SessionItem";
import { WorkspaceExplorerTree } from "./components/WorkspaceExplorerTree";

const SIDEBAR_DEFAULT_WIDTH = 260;
const SIDEBAR_MIN_WIDTH = 220;
const SIDEBAR_MAX_WIDTH = 400;
const SIDEBAR_WIDTH_STORAGE_KEY = "vellum:sidebarWidth";

function readInitialSidebarWidth(): number {
  if (typeof window === "undefined") {
    return SIDEBAR_DEFAULT_WIDTH;
  }
  const raw = window.localStorage?.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
  const parsed = raw ? Number(raw) : NaN;
  if (!Number.isFinite(parsed)) {
    return SIDEBAR_DEFAULT_WIDTH;
  }
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(parsed)));
}

interface SidebarProps {
  isOpenMobile: boolean;
  sessions: Session[];
  activeSessionId: string | null;
  workspacePath: string | null;
  rootNodes: WorkspaceTreeNode[];
  childrenByPath: Record<string, WorkspaceTreeNode[]>;
  expandedPaths: Record<string, boolean>;
  loadingPaths: Record<string, boolean>;
  isLoadingRoot: boolean;
  activePreviewPath: string | null;
  insertedPathFeedback: string | null;
  activeMcpCount?: number;
  canPickWorkspace?: boolean;
  onCloseMobile: () => void;
  onCreateSession: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onRenameSession?: (sessionId: string, title: string) => void;
  onRefreshExplorer: () => void;
  onToggleFolder: (folderPath: string) => void;
  onPickWorkspace: () => void;
  onOpenFile: (filePath: string) => void;
  onInsertPath: (relativePath: string, options?: { insertAsText?: boolean }) => void;
  onResizingChange?: (resizing: boolean) => void;
  onDeleteWorkspaceItem?: (targetPath: string) => void;
  onMoveWorkspaceItem?: (sourcePath: string, targetDirPath: string | null) => void;
  onImportWorkspaceFiles?: (sourcePaths: string[]) => void;
  onOpenSettings: () => void;
}

/**
 * 상·하단 아코디언(세션 목록 + 작업 폴더 탐색기)과 최하단 고정 설정 버튼을 제공하는 좌측 사이드바입니다.
 */
export const Sidebar: React.FC<SidebarProps> = ({
  isOpenMobile,
  sessions,
  activeSessionId,
  workspacePath,
  rootNodes,
  childrenByPath,
  expandedPaths,
  loadingPaths,
  isLoadingRoot,
  activePreviewPath,
  insertedPathFeedback,
  activeMcpCount = 0,
  canPickWorkspace = true,
  onCloseMobile,
  onCreateSession,
  onSelectSession,
  onDeleteSession,
  onRenameSession,
  onRefreshExplorer,
  onToggleFolder,
  onPickWorkspace,
  onOpenFile,
  onInsertPath,
  onResizingChange,
  onDeleteWorkspaceItem,
  onMoveWorkspaceItem,
  onImportWorkspaceFiles,
  onOpenSettings,
}) => {
  const [sessionsAccordionOpen, setSessionsAccordionOpen] = useState(true);
  const [explorerAccordionOpen, setExplorerAccordionOpen] = useState(true);
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);
  const [isRootMoveOver, setIsRootMoveOver] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState<number>(readInitialSidebarWidth);
  const [isResizing, setIsResizing] = useState(false);
  const explorerContainerRef = useRef<HTMLDivElement | null>(null);
  const onImportRef = useRef(onImportWorkspaceFiles);
  onImportRef.current = onImportWorkspaceFiles;
  const onResizingChangeRef = useRef(onResizingChange);
  onResizingChangeRef.current = onResizingChange;

  // Tauri WebView 외부 OS 파일 탐색기 드래그 앤 드롭 이벤트 구독
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("__TAURI_INTERNALS__" in window)
    ) {
      return;
    }
    let unlisten: (() => void) | null = null;
    let disposed = false;

    const isInsideExplorer = (pos: { x: number; y: number } | undefined) => {
      const el = explorerContainerRef.current;
      if (!el || !pos) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const clientX = pos.x / dpr;
      const clientY = pos.y / dpr;
      const inScaled =
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom;
      const inLogical =
        pos.x >= rect.left &&
        pos.x <= rect.right &&
        pos.y >= rect.top &&
        pos.y <= rect.bottom;
      return inScaled || inLogical;
    };

    try {
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          if (disposed) {
            return;
          }
          const payload = event.payload;
          if (payload.type === "enter" || payload.type === "over") {
            setIsExternalDragOver(isInsideExplorer(payload.position));
          } else if (payload.type === "leave") {
            setIsExternalDragOver(false);
          } else if (payload.type === "drop") {
            const inside = isInsideExplorer(payload.position);
            setIsExternalDragOver(false);
            if (inside && payload.paths.length > 0) {
              onImportRef.current?.(payload.paths);
            }
          }
        })
        .then((fn) => {
          if (disposed) {
            fn();
          } else {
            unlisten = fn;
          }
        })
        .catch(() => undefined);
    } catch {
      // 브라우저/테스트 환경에서는 WebView 드롭 리스너를 생략
    }

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const mobileClass = isOpenMobile
    ? "translate-x-0"
    : "-translate-x-full md:translate-x-0";
  const sessionsFlexClass = sessionsAccordionOpen ? "flex-1" : "shrink-0";
  const explorerFlexClass = explorerAccordionOpen ? "flex-1" : "shrink-0";
  const workspaceFolderLabel = workspacePath
    ? shortenWorkspacePath(workspacePath, 20)
    : "미지정";

  const handleSelectSession = (sessionId: string) => {
    onSelectSession(sessionId);
    onCloseMobile();
  };

  const handlePickWorkspaceClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onPickWorkspace();
  };

  const handleRefreshClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onRefreshExplorer();
  };

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) {
      return;
    }
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    let latestWidth = startWidth;
    setIsResizing(true);
    onResizingChangeRef.current?.(true);
    document.body.style.userSelect = "none";

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const next = Math.min(
        SIDEBAR_MAX_WIDTH,
        Math.max(SIDEBAR_MIN_WIDTH, Math.round(startWidth + (moveEvent.clientX - startX)))
      );
      latestWidth = next;
      setSidebarWidth(next);
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
      document.body.style.userSelect = "";
      setIsResizing(false);
      onResizingChangeRef.current?.(false);
      try {
        window.localStorage?.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(latestWidth));
      } catch {
        // 스토리지 접근 불가 환경에서는 무시
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  };

  const handleResizeDoubleClick = () => {
    setSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
    try {
      window.localStorage?.setItem(
        SIDEBAR_WIDTH_STORAGE_KEY,
        String(SIDEBAR_DEFAULT_WIDTH)
      );
    } catch {
      // 스토리지 접근 불가 환경에서는 무시
    }
  };

  return (
    <aside
      style={{ "--sidebar-w": `${sidebarWidth}px` } as React.CSSProperties}
      className={`${mobileClass} fixed md:static inset-y-0 left-0 z-40 w-60 md:w-[var(--sidebar-w)] bg-[var(--v-paper)] border-r border-[var(--v-border)] flex flex-col shrink-0 transition-transform duration-150 ease-out relative`}
    >
      {/* 새 대화 버튼 */}
      <div className="p-2.5 border-b border-[var(--v-border)] shrink-0">
        <button
          type="button"
          onClick={onCreateSession}
          className="w-full flex items-center justify-center gap-2 px-3 py-1.5 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] text-[var(--v-ink)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] rounded-none text-[12.5px] font-medium transition-colors duration-150 ease-out"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>새 대화</span>
        </button>
      </div>

      {/* 상·하단 아코디언 영역 */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 상단 아코디언: 세션 목록 */}
        <div className={`flex flex-col min-h-0 ${sessionsFlexClass}`}>
          <button
            type="button"
            onClick={() => setSessionsAccordionOpen((o) => !o)}
            className="w-full px-2.5 py-1.5 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] border-b border-[var(--v-border)] flex items-center justify-between text-left shrink-0 transition-colors duration-150"
          >
            <span className="flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--v-ink)]">
              {sessionsAccordionOpen ? (
                <ChevronDown className="w-3 h-3 text-[var(--v-muted)]" />
              ) : (
                <ChevronRight className="w-3 h-3 text-[var(--v-muted)]" />
              )}
              <span>SESSIONS</span>
            </span>
            <span className="font-mono text-[10px] text-[var(--v-muted)]">
              {sessions.length}
            </span>
          </button>

          {sessionsAccordionOpen && (
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {sessions.length === 0 ? (
                <div className="px-2 py-4 text-center font-vellum-sans text-[12px] leading-relaxed text-[var(--v-muted)]">
                  대화가 없습니다. 새 대화를 시작하세요.
                </div>
              ) : (
                sessions.map((session) => (
                  <SessionItem
                    key={session.id}
                    session={session}
                    isActive={session.id === activeSessionId}
                    onSelect={handleSelectSession}
                    onDelete={onDeleteSession}
                    onRename={onRenameSession}
                  />
                ))
              )}
            </div>
          )}
        </div>

        {/* 하단 아코디언: 작업 폴더 탐색기 */}
        <div
          ref={explorerContainerRef}
          data-drop-explorer-root="true"
          className={`relative flex flex-col min-h-0 border-t border-[var(--v-border)] ${explorerFlexClass} ${
            isRootMoveOver || isExternalDragOver
              ? "ring-2 ring-inset ring-[var(--v-accent)] bg-[var(--v-accent)]/5"
              : ""
          }`}
        >
          <div
            onClick={() => setExplorerAccordionOpen((o) => !o)}
            className="w-full px-2.5 py-1.5 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] border-b border-[var(--v-border)] flex items-center justify-between gap-1.5 cursor-pointer shrink-0 transition-colors duration-150"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {explorerAccordionOpen ? (
                <ChevronDown className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
              ) : (
                <ChevronRight className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
              )}
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--v-ink)] shrink-0">
                EXPLORER
              </span>
              <span className="font-mono text-[10px] text-[var(--v-muted)] truncate">
                · {workspaceFolderLabel}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleRefreshClick}
                title="작업 폴더 새로고침"
                aria-label="작업 폴더 새로고침"
                className="p-0.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none shrink-0"
              >
                {isLoadingRoot ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={handlePickWorkspaceClick}
                disabled={!canPickWorkspace}
                title={
                  canPickWorkspace
                    ? "작업 폴더 선택"
                    : "작업 폴더는 새 대화 시작 전에만 변경할 수 있습니다"
                }
                aria-label="작업 폴더 변경"
                className="p-0.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] disabled:opacity-35 disabled:cursor-not-allowed rounded-none shrink-0"
              >
                <Folder className="w-3 h-3" />
              </button>
            </div>
          </div>

          {explorerAccordionOpen && (
            <div className="flex-1 overflow-y-auto py-1.5">
              {isExternalDragOver && (
                <div className="mx-2 mb-1.5 px-2.5 py-2 border border-dashed border-[var(--v-accent)] bg-[var(--v-accent)]/10 text-[11px] font-mono text-[var(--v-ink)] text-center">
                  여기에 놓아 작업 폴더로 복사
                </div>
              )}
              <WorkspaceExplorerTree
                nodes={rootNodes}
                workspaceRoot={workspacePath}
                childrenByPath={childrenByPath}
                expandedPaths={expandedPaths}
                loadingPaths={loadingPaths}
                activePreviewPath={activePreviewPath}
                insertedPathFeedback={insertedPathFeedback}
                onToggleFolder={onToggleFolder}
                onOpenFile={onOpenFile}
                onInsertPath={onInsertPath}
                onDeleteItem={onDeleteWorkspaceItem}
                onMoveItem={onMoveWorkspaceItem}
                onRootDropHighlightChange={setIsRootMoveOver}
              />
            </div>
          )}
        </div>
      </div>

      {/* 사이드바 최하단 고정: 도구 요약 & 환경 설정 진입 버튼 */}
      <div className="p-2.5 border-t border-[var(--v-border)] bg-[var(--v-paper)] space-y-2 shrink-0">
        <div className="px-2 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none flex items-center justify-between font-mono text-[10.5px]">
          <span className="text-[var(--v-muted)]">RUST TOOLS + MCP</span>
          <span className="text-[var(--v-ink)] font-medium">
            10 + {activeMcpCount} ACTIVE
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full flex items-center justify-between px-2.5 py-2 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] rounded-none text-[12.5px] text-[var(--v-ink)] transition-colors duration-150"
        >
          <span className="flex items-center gap-2">
            <Settings className="w-3.5 h-3.5 text-[var(--v-muted)]" />
            <span>환경 설정</span>
          </span>
          <span className="font-mono text-[10px] text-[var(--v-muted)]">
            API · MCP
          </span>
        </button>
      </div>

      {/* 데스크톱 사이드바 우측 너비 조절 핸들 (220px ~ 400px, 더블클릭 시 260px 원복) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="사이드바 너비 조절"
        title="드래그하여 사이드바 너비 조절 (더블클릭 시 기본 너비 복원)"
        onPointerDown={handleResizeStart}
        onDoubleClick={handleResizeDoubleClick}
        className={`hidden md:block absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize z-20 transition-colors ${
          isResizing
            ? "bg-[var(--v-accent)]/60"
            : "hover:bg-[var(--v-accent)]/35"
        }`}
      />
    </aside>
  );
};
