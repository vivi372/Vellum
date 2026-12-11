// 작업 폴더 내 .md/.html 문서 및 지연 로딩 폴더 트리 컴포넌트

import type React from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Plus,
  Table,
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
  onToggleFolder: (folderPath: string) => void;
  onOpenFile: (filePath: string) => void;
  onInsertPath: (relativePath: string) => void;
}

interface ExplorerNodeItemProps extends Omit<WorkspaceExplorerTreeProps, "nodes"> {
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
  onToggleFolder,
  onOpenFile,
  onInsertPath,
}) => {
  const paddingLeft = 10 + depth * 12;

  if (node.isDir) {
    const isExpanded = Boolean(expandedPaths[node.path]);
    const isLoading = Boolean(loadingPaths[node.path]);
    const children = childrenByPath[node.path] ?? [];

    return (
      <div>
        <button
          type="button"
          onClick={() => onToggleFolder(node.path)}
          style={{ paddingLeft: `${paddingLeft}px` }}
          className="w-full pr-2 py-1 flex items-center gap-1.5 text-left text-[var(--v-ink-body)] hover:bg-[var(--v-subtle)] hover:text-[var(--v-ink)] rounded-none transition-colors duration-150"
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
          <span className="font-mono text-[11.5px] truncate flex-1">
            {node.name}
          </span>
          {isLoading && (
            <Loader2 className="w-3 h-3 animate-spin text-[var(--v-muted)] shrink-0" />
          )}
        </button>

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
            onToggleFolder={onToggleFolder}
            onOpenFile={onOpenFile}
            onInsertPath={onInsertPath}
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

  const rowClass = isPreviewActive
    ? "bg-[var(--v-canvas)] text-[var(--v-ink)] font-medium border-l-2 border-l-[var(--v-accent)]"
    : "text-[var(--v-ink-body)] hover:bg-[var(--v-subtle)] hover:text-[var(--v-ink)]";

  const insertBtnClass = justInserted
    ? "opacity-100 border-[#4F46E5] bg-[#4F46E5] text-white"
    : "opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 border-transparent hover:border-[var(--v-border-hover)] bg-[var(--v-paper)] text-[var(--v-muted)] hover:text-[var(--v-ink)]";

  const handleInsertClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onInsertPath(relativePath);
  };

  return (
    <div
      onClick={() => onOpenFile(node.path)}
      style={{ paddingLeft: `${paddingLeft + 14}px` }}
      className={`group pr-2 py-1 flex items-center justify-between gap-1.5 cursor-pointer rounded-none transition-colors duration-150 ${rowClass}`}
    >
      <span className="flex items-center gap-1.5 min-w-0">
        {isHtml && (
          <FileCode className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
        )}
        {isCsv && (
          <Table className="w-3.5 h-3.5 text-[var(--v-emerald)] shrink-0" />
        )}
        {!isHtml && !isCsv && (
          <FileText className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
        )}
        <span className="font-mono text-[11.5px] truncate">{node.name}</span>
      </span>

      <button
        type="button"
        onClick={handleInsertClick}
        title={`입력창 커서 위치에 "${relativePath}" 삽입`}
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
 * `.md`/`.html` 중심의 1뎁스 지연 로딩 작업 폴더 탐색기 트리 컴포넌트입니다.
 */
export const WorkspaceExplorerTree: React.FC<WorkspaceExplorerTreeProps> = ({
  nodes,
  depth = 0,
  workspaceRoot,
  childrenByPath,
  expandedPaths,
  loadingPaths,
  activePreviewPath,
  insertedPathFeedback,
  onToggleFolder,
  onOpenFile,
  onInsertPath,
}) => {
  if (nodes.length === 0 && depth === 0) {
    return (
      <div className="px-3 py-3 font-vellum-sans text-[12px] leading-relaxed text-[var(--v-muted)]">
        표시할 .md / .html / .csv 문서가 없습니다.
      </div>
    );
  }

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
          onToggleFolder={onToggleFolder}
          onOpenFile={onOpenFile}
          onInsertPath={onInsertPath}
        />
      ))}
    </>
  );
};
