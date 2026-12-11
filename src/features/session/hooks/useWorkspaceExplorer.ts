import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteWorkspaceItem,
  getWorkspaceTree,
  importWorkspaceFiles,
  moveWorkspaceItem,
} from "../api/sessionApi";
import type { WorkspaceTreeNode } from "../types/session";

export interface UseWorkspaceExplorerResult {
  rootNodes: WorkspaceTreeNode[];
  childrenByPath: Record<string, WorkspaceTreeNode[]>;
  expandedPaths: Record<string, boolean>;
  loadingPaths: Record<string, boolean>;
  isLoadingRoot: boolean;
  refreshTree: () => Promise<void>;
  toggleFolder: (folderPath: string) => Promise<void>;
  deleteItem: (targetPath: string) => Promise<void>;
  moveItem: (sourcePath: string, targetDirPath: string | null) => Promise<void>;
  importExternalFiles: (
    sourcePaths: string[],
    targetDirPath?: string | null
  ) => Promise<void>;
}

/**
 * 작업 폴더 내 `.md`/`.html` 문서 및 일반 하위 폴더를 1뎁스 지연 로딩으로 조회하는 탐색기 훅입니다.
 */
export function useWorkspaceExplorer(
  sessionId: string | null,
  workspacePath: string | null
): UseWorkspaceExplorerResult {
  const [rootNodes, setRootNodes] = useState<WorkspaceTreeNode[]>([]);
  const [childrenByPath, setChildrenByPath] = useState<Record<string, WorkspaceTreeNode[]>>({});
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({});
  const [loadingPaths, setLoadingPaths] = useState<Record<string, boolean>>({});
  const [isLoadingRoot, setIsLoadingRoot] = useState<boolean>(false);

  // 세션 및 작업 폴더 전환 시 오래된 비동기 응답을 폐기하기 위한 세대 카운터
  const generationRef = useRef<number>(0);

  const refreshTree = useCallback(async (): Promise<void> => {
    const gen = ++generationRef.current;
    setRootNodes([]);
    setChildrenByPath({});
    setExpandedPaths({});
    setLoadingPaths({});

    if (!sessionId) {
      setIsLoadingRoot(false);
      return;
    }

    setIsLoadingRoot(true);
    try {
      // workspacePath가 null이어도 백엔드의 default_workspace_path 폴백 트리를 조회
      const nodes = await getWorkspaceTree({ sessionId });
      if (generationRef.current !== gen) {
        return;
      }
      setRootNodes(nodes);
    } finally {
      if (generationRef.current === gen) {
        setIsLoadingRoot(false);
      }
    }
  }, [sessionId, workspacePath]);

  const toggleFolder = useCallback(
    async (folderPath: string): Promise<void> => {
      if (!sessionId) {
        return;
      }

      const isCurrentlyExpanded = Boolean(expandedPaths[folderPath]);
      if (isCurrentlyExpanded) {
        setExpandedPaths((prev) => ({ ...prev, [folderPath]: false }));
        return;
      }

      setExpandedPaths((prev) => ({ ...prev, [folderPath]: true }));

      // 이미 로드된 하위 노드가 있으면 재요청하지 않음
      if (childrenByPath[folderPath] || loadingPaths[folderPath]) {
        return;
      }

      const gen = generationRef.current;
      setLoadingPaths((prev) => ({ ...prev, [folderPath]: true }));
      try {
        const children = await getWorkspaceTree({
          sessionId,
          subPath: folderPath,
        });
        if (generationRef.current !== gen) {
          return;
        }
        setChildrenByPath((prev) => ({ ...prev, [folderPath]: children }));
      } catch (err) {
        if (generationRef.current === gen) {
          // 실패 시 펼침 상태를 원복
          setExpandedPaths((prev) => ({ ...prev, [folderPath]: false }));
        }
        throw err;
      } finally {
        if (generationRef.current === gen) {
          setLoadingPaths((prev) => ({ ...prev, [folderPath]: false }));
        }
      }
    },
    [sessionId, expandedPaths, childrenByPath, loadingPaths]
  );

  useEffect(() => {
    void refreshTree().catch(() => {
      // 에러 알림은 tauriClient의 UX 태그 분기 핸들러에서 처리됨
    });
  }, [refreshTree]);

  const deleteItem = useCallback(
    async (targetPath: string): Promise<void> => {
      await deleteWorkspaceItem({ sessionId, targetPath });
      await refreshTree();
    },
    [sessionId, refreshTree]
  );

  const moveItem = useCallback(
    async (sourcePath: string, targetDirPath: string | null): Promise<void> => {
      await moveWorkspaceItem({ sessionId, sourcePath, targetDirPath });
      await refreshTree();
    },
    [sessionId, refreshTree]
  );

  const importExternalFiles = useCallback(
    async (
      sourcePaths: string[],
      targetDirPath?: string | null
    ): Promise<void> => {
      if (sourcePaths.length === 0) {
        return;
      }
      await importWorkspaceFiles({ sessionId, sourcePaths, targetDirPath });
      await refreshTree();
    },
    [sessionId, refreshTree]
  );

  return {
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
  };
}
