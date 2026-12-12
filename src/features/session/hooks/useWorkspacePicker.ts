import { useCallback, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { setDraftWorkspace, setSessionWorkspace } from "../api/sessionApi";

export interface UseWorkspacePickerOptions {
  sessionId: string | null;
  onWorkspaceChanged?: (newPath: string) => void;
}

export interface UseWorkspacePickerResult {
  isPicking: boolean;
  pickWorkspaceFolder: () => Promise<string | null>;
  changeWorkspaceFolder: (path: string) => Promise<void>;
}

/**
 * `tauri-plugin-dialog`로 로컬 폴더를 선택하고 `set_session_workspace`를 호출해 작업 폴더를 즉시 전환하는 훅입니다.
 */
export function useWorkspacePicker({
  sessionId,
  onWorkspaceChanged,
}: UseWorkspacePickerOptions): UseWorkspacePickerResult {
  const [isPicking, setIsPicking] = useState<boolean>(false);

  const changeWorkspaceFolder = useCallback(
    async (path: string): Promise<void> => {
      if (!path.trim()) {
        return;
      }
      if (!sessionId) {
        await setDraftWorkspace(path);
        onWorkspaceChanged?.(path);
        return;
      }
      await setSessionWorkspace({ sessionId, path });
      onWorkspaceChanged?.(path);
    },
    [sessionId, onWorkspaceChanged]
  );

  const pickWorkspaceFolder = useCallback(async (): Promise<string | null> => {
    setIsPicking(true);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "작업 폴더 선택",
      });

      if (typeof selected !== "string" || !selected.trim()) {
        return null;
      }

      await changeWorkspaceFolder(selected);
      return selected;
    } finally {
      setIsPicking(false);
    }
  }, [sessionId, changeWorkspaceFolder]);

  return {
    isPicking,
    pickWorkspaceFolder,
    changeWorkspaceFolder,
  };
}
