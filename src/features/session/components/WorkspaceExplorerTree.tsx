// 작업 폴더 내 .md/.html/.csv 문서 및 지연 로딩 폴더 트리 컴포넌트 (우클릭 삭제·포인터 드래그 이동 지원)

import type React from "react";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Plus,
  Table,
  Trash2,
} from "lucide-react";
import {
  areSameFsPath,
  toRelativeWorkspacePath,
} from "../helpers/pathHelper";
import type { WorkspaceTreeNode } from "../types/session";

interface WorkspaceExplorerTreeProps {
  nodes: WorkspaceTreeNode[];
  depth?: number;
  workspaceRoot: string | null;
  childrenByPath: Record<string, WorkspaceTreeNode[]>;
  expandedPaths: Record<string, boolean>;
  loadingPaths: Record<string, boolean>;
  activePreviewPath: string | null;
  insertedPathFeedback: string | null;
  dropTargetFolderPath?: string | null;
  draggingSourcePath?: string | null;
  onToggleFolder: (folderPath: string) => void;
  onOpenFile: (filePath: string) => void;
  onInsertPath: (relativePath: string, options?: { insertAsText?: boolean }) => void;
  onStartPointerDrag?: (
    e: React.PointerEvent<HTMLElement>,
    node: WorkspaceTreeNode
  ) => void;
  onOpenContextMenu?: (
    e: React.MouseEvent<HTMLElement>,
    node: WorkspaceTreeNode
  ) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  node: WorkspaceTreeNode;
  confirmingDelete: boolean;
}

interface PointerDragState {
  sourcePath: string;
  sourceName: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  active: boolean;
  dropFolderPath: string | null;
  dropRoot: boolean;
}

interface ExplorerNodeItemProps
  extends Omit<WorkspaceExplorerTreeProps, "nodes"> {
  node: WorkspaceTreeNode;
  depth: number;
}

const ExplorerNodeItem: React.FC<ExplorerNodeItemProps> = ({
  node,
  depth,
  workspaceRoot,
  childrenByPath,
  expandedPaths,
  loadingPaths,
  activePreviewPath,
  insertedPathFeedback,
  dropTargetFolderPath,
  draggingSourcePath,
  onToggleFolder,
  onOpenFile,
  onInsertPath,
  onStartPointerDrag,
  onOpenContextMenu,
}) => {
  const paddingLeft = 10 + depth * 12;
  const isBeingDragged = draggingSourcePath === node.path;

  if (node.isDir) {
    const isExpanded = Boolean(expandedPaths[node.path]);
    const isLoading = Boolean(loadingPaths[node.path]);
    const children = childrenByPath[node.path] ?? [];
    const isDropTarget = dropTargetFolderPath === node.path;
    const folderClass = isDropTarget
      ? "bg-[var(--v-accent)]/15 border border-dashed border-[var(--v-accent)] text-[var(--v-ink)]"
      : "text-[var(--v-ink-body)] hover:bg-[var(--v-subtle)] hover:text-[var(--v-ink)]";
    const opacityClass = isBeingDragged ? "opacity-50" : "";

    return (
      <div>
        <div
          data-drop-folder-path={node.path}
          onPointerDown={(e) => onStartPointerDrag?.(e, node)}
          onContextMenu={(e) => onOpenContextMenu?.(e, node)}
          onClick={() => onToggleFolder(node.path)}
          style={{ paddingLeft: `${paddingLeft}px` }}
          className={`group w-full pr-2 py-1 flex items-center gap-1.5 cursor-pointer select-none rounded-none transition-colors duration-150 ${folderClass} ${opacityClass}`}
        >
          {isExpanded ? (
            <ChevronDown className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
          )}
          {isExpanded ? (
            <FolderOpen className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          )}
          <span className="font-mono text-[11.5px] truncate flex-1" title={node.name}>
            {node.name}
          </span>
          {isLoading && (
            <Loader2 className="w-3 h-3 animate-spin text-[var(--v-muted)] shrink-0" />
          )}
        </div>

        {isExpanded && children.length > 0 && (
          <WorkspaceExplorerTree
            nodes={children}
            depth={depth + 1}
            workspaceRoot={workspaceRoot}
            childrenByPath={childrenByPath}
            expandedPaths={expandedPaths}
            loadingPaths={loadingPaths}
            activePreviewPath={activePreviewPath}
            insertedPathFeedback={insertedPathFeedback}
            dropTargetFolderPath={dropTargetFolderPath}
            draggingSourcePath={draggingSourcePath}
            onToggleFolder={onToggleFolder}
            onOpenFile={onOpenFile}
            onInsertPath={onInsertPath}
            onStartPointerDrag={onStartPointerDrag}
            onOpenContextMenu={onOpenContextMenu}
          />
        )}
      </div>
    );
  }

  const relativePath = toRelativeWorkspacePath(node.path, workspaceRoot);
  const isPreviewActive = areSameFsPath(activePreviewPath, node.path);
  const justInserted = insertedPathFeedback === relativePath;
  const isHtml = node.extension === "html" || node.extension === "htm";
  const isCsv = node.extension === "csv";
  const isXlsx = node.extension === "xlsx";

  const rowClass = isPreviewActive
    ? "bg-[var(--v-canvas)] text-[var(--v-ink)] font-medium border-l-2 border-l-[var(--v-accent)]"
    : "text-[var(--v-ink-body)] hover:bg-[var(--v-subtle)] hover:text-[var(--v-ink)]";
  const opacityClass = isBeingDragged ? "opacity-50" : "";

  const insertBtnClass = justInserted
    ? "opacity-100 border-[#4F46E5] bg-[#4F46E5] text-white"
    : "opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 border-transparent hover:border-[var(--v-border-hover)] bg-[var(--v-paper)] text-[var(--v-muted)] hover:text-[var(--v-ink)]";

  const handleInsertClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onInsertPath(relativePath, { insertAsText: e.shiftKey });
  };

  const handleInsertPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
  };

  return (
    <div
      onPointerDown={(e) => onStartPointerDrag?.(e, node)}
      onContextMenu={(e) => onOpenContextMenu?.(e, node)}
      onClick={() => onOpenFile(node.path)}
      style={{ paddingLeft: `${paddingLeft + 14}px` }}
      className={`group pr-2 py-1 flex items-center justify-between gap-1.5 cursor-pointer select-none rounded-none transition-colors duration-150 ${rowClass} ${opacityClass}`}
    >
      <span className="flex items-center gap-1.5 min-w-0">
        {isHtml && (
          <FileCode className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
        )}
        {isCsv && (
          <Table className="w-3.5 h-3.5 text-[var(--v-emerald)] shrink-0" />
        )}
        {isXlsx && (
          <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--v-emerald)] shrink-0" />
        )}
        {!isHtml && !isCsv && !isXlsx && (
          <FileText className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
        )}
        <span className="font-mono text-[11.5px] truncate" title={node.name}>
          {node.name}
        </span>
      </span>

      <button
        type="button"
        onPointerDown={handleInsertPointerDown}
        onClick={handleInsertClick}
        title={`클릭: 파일 첨부 칩 추가 · Shift+클릭: 커서 위치에 "${relativePath}" 삽입`}
        aria-label={`${relativePath} 상대 경로 삽입`}
        className={`p-0.5 border rounded-none shrink-0 transition-all duration-150 ${insertBtnClass}`}
      >
        {justInserted ? (
          <Check className="w-3 h-3" />
        ) : (
          <Plus className="w-3 h-3" />
        )}
      </button>
    </div>
  );
};

/**
 * `.md`/`.html`/`.csv` 중심의 1뎁스 지연 로딩 작업 폴더 탐색기 트리 컴포넌트입니다.
 * 루트(`depth === 0`)에서 포인터 기반 내부 드래그 이동과 우클릭 컨텍스트 메뉴 삭제를 통합 관리합니다.
 */
export const WorkspaceExplorerTree: React.FC<
  WorkspaceExplorerTreeProps & {
    onDeleteItem?: (targetPath: string) => void;
    onMoveItem?: (sourcePath: string, targetDirPath: string | null) => void;
    onRootDropHighlightChange?: (active: boolean) => void;
  }
> = ({
  nodes,
  depth = 0,
  workspaceRoot,
  childrenByPath,
  expandedPaths,
  loadingPaths,
  activePreviewPath,
  insertedPathFeedback,
  dropTargetFolderPath: externalDropFolder,
  draggingSourcePath: externalDraggingPath,
  onToggleFolder,
  onOpenFile,
  onInsertPath,
  onStartPointerDrag,
  onOpenContextMenu,
  onDeleteItem,
  onMoveItem,
  onRootDropHighlightChange,
}) => {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dragState, setDragState] = useState<PointerDragState | null>(null);
  const suppressNextClickRef = useRef(false);
  const dragStateRef = useRef<PointerDragState | null>(null);
  dragStateRef.current = dragState;

  const onMoveRef = useRef(onMoveItem);
  onMoveRef.current = onMoveItem;
  const onRootHighlightRef = useRef(onRootDropHighlightChange);
  onRootHighlightRef.current = onRootDropHighlightChange;

  // 루트 컨텍스트 메뉴 외부 클릭 / Esc 닫기
  useEffect(() => {
    if (depth !== 0 || !contextMenu) {
      return;
    }
    const handleClose = () => setContextMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setContextMenu(null);
      }
    };
    window.addEventListener("pointerdown", handleClose);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handleClose);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [depth, contextMenu]);

  // 루트 포인터 기반 드래그 앤 드롭 추적 (Tauri WebView2 HTML5 드래그 차단 우회)
  useEffect(() => {
    if (depth !== 0 || !dragState) {
      return;
    }

    const resolveDropTarget = (x: number, y: number, sourcePath: string) => {
      const el = document.elementFromPoint(x, y);
      const folderEl = el?.closest("[data-drop-folder-path]") as HTMLElement | null;
      const folderPath = folderEl?.getAttribute("data-drop-folder-path") ?? null;
      if (folderPath && folderPath !== sourcePath) {
        return { dropFolderPath: folderPath, dropRoot: false };
      }
      const rootEl = el?.closest("[data-drop-explorer-root='true']");
      if (rootEl) {
        return { dropFolderPath: null, dropRoot: true };
      }
      return { dropFolderPath: null, dropRoot: false };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragStateRef.current;
      if (!cur) {
        return;
      }
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const nextActive = cur.active || dist > 5;
      if (!nextActive) {
        return;
      }
      const target = resolveDropTarget(e.clientX, e.clientY, cur.sourcePath);
      onRootHighlightRef.current?.(target.dropRoot);
      setDragState({
        ...cur,
        currentX: e.clientX,
        currentY: e.clientY,
        active: true,
        dropFolderPath: target.dropFolderPath,
        dropRoot: target.dropRoot,
      });
    };

    const handlePointerUp = () => {
      const cur = dragStateRef.current;
      onRootHighlightRef.current?.(false);
      setDragState(null);
      if (!cur || !cur.active) {
        return;
      }
      suppressNextClickRef.current = true;
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 0);

      if (cur.dropFolderPath) {
        onMoveRef.current?.(cur.sourcePath, cur.dropFolderPath);
      } else if (cur.dropRoot) {
        onMoveRef.current?.(cur.sourcePath, null);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [depth, Boolean(dragState)]);

  if (depth > 0) {
    return (
      <>
        {nodes.map((node) => (
          <ExplorerNodeItem
            key={node.path}
            node={node}
            depth={depth}
            workspaceRoot={workspaceRoot}
            childrenByPath={childrenByPath}
            expandedPaths={expandedPaths}
            loadingPaths={loadingPaths}
            activePreviewPath={activePreviewPath}
            insertedPathFeedback={insertedPathFeedback}
            dropTargetFolderPath={externalDropFolder}
            draggingSourcePath={externalDraggingPath}
            onToggleFolder={onToggleFolder}
            onOpenFile={onOpenFile}
            onInsertPath={onInsertPath}
            onStartPointerDrag={onStartPointerDrag}
            onOpenContextMenu={onOpenContextMenu}
          />
        ))}
      </>
    );
  }

  if (nodes.length === 0) {
    return (
      <div className="px-3 py-3 font-vellum-sans text-[12px] leading-relaxed text-[var(--v-muted)]">
        표시할 .md / .html / .csv / .xlsx 문서가 없습니다.
      </div>
    );
  }

  const handleStartPointerDrag = (
    e: React.PointerEvent<HTMLElement>,
    node: WorkspaceTreeNode
  ) => {
    if (!onMoveItem || e.button !== 0) {
      return;
    }
    setDragState({
      sourcePath: node.path,
      sourceName: node.name,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      active: false,
      dropFolderPath: null,
      dropRoot: false,
    });
  };

  const handleOpenContextMenu = (
    e: React.MouseEvent<HTMLElement>,
    node: WorkspaceTreeNode
  ) => {
    if (!onDeleteItem) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      node,
      confirmingDelete: false,
    });
  };

  const handleSafeOpenFile = (filePath: string) => {
    if (suppressNextClickRef.current) {
      return;
    }
    onOpenFile(filePath);
  };

  const handleSafeToggleFolder = (folderPath: string) => {
    if (suppressNextClickRef.current) {
      return;
    }
    onToggleFolder(folderPath);
  };

  const handleConfirmDeleteClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!contextMenu) {
      return;
    }
    const targetPath = contextMenu.node.path;
    setContextMenu(null);
    onDeleteItem?.(targetPath);
  };

  const handleRequestDeleteClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setContextMenu((prev) =>
      prev ? { ...prev, confirmingDelete: true } : null
    );
  };

  const activeDraggingPath = dragState?.active ? dragState.sourcePath : null;
  const activeDropFolder = dragState?.active ? dragState.dropFolderPath : null;

  return (
    <>
      {nodes.map((node) => (
        <ExplorerNodeItem
          key={node.path}
          node={node}
          depth={0}
          workspaceRoot={workspaceRoot}
          childrenByPath={childrenByPath}
          expandedPaths={expandedPaths}
          loadingPaths={loadingPaths}
          activePreviewPath={activePreviewPath}
          insertedPathFeedback={insertedPathFeedback}
          dropTargetFolderPath={activeDropFolder}
          draggingSourcePath={activeDraggingPath}
          onToggleFolder={handleSafeToggleFolder}
          onOpenFile={handleSafeOpenFile}
          onInsertPath={onInsertPath}
          onStartPointerDrag={handleStartPointerDrag}
          onOpenContextMenu={handleOpenContextMenu}
        />
      ))}

      {dragState?.active && (
        <div
          style={{
            left: `${dragState.currentX + 12}px`,
            top: `${dragState.currentY + 12}px`,
          }}
          className="fixed z-50 pointer-events-none px-2 py-1 bg-[var(--v-paper)] border border-[var(--v-accent)] shadow-md font-mono text-[11px] text-[var(--v-ink)]"
        >
          {dragState.sourceName} 이동
        </div>
      )}

      {contextMenu && (
        <div
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed z-50 min-w-[152px] bg-[var(--v-paper)] border border-[var(--v-border)] shadow-lg py-1 font-vellum-sans text-[12px]"
        >
          <div className="px-2.5 py-1 border-b border-[var(--v-border)] font-mono text-[10.5px] text-[var(--v-muted)] truncate max-w-[200px]">
            {contextMenu.node.name}
          </div>
          {!contextMenu.confirmingDelete ? (
            <button
              type="button"
              onClick={handleRequestDeleteClick}
              className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left text-[var(--v-red)] hover:bg-[var(--v-subtle)] transition-colors duration-150"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{contextMenu.node.isDir ? "폴더 삭제" : "파일 삭제"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirmDeleteClick}
              className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left bg-[var(--v-red)]/10 text-[var(--v-red)] font-medium hover:bg-[var(--v-red)]/20 transition-colors duration-150"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>정말 삭제할까요?</span>
            </button>
          )}
        </div>
      )}
    </>
  );
};
