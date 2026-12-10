// 애플리케이션 설정 조회·수정 상태 관리 훅

import { useCallback, useState } from "react";
import { getSettings, updateSettings } from "../api/settingsApi";
import type { AppSettings } from "../types/settings";

export interface UseSettingsResult {
  settings: AppSettings | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  loadSettings: () => Promise<AppSettings | null>;
  saveSettings: (next: AppSettings) => Promise<AppSettings | null>;
}

/**
 * 설정 조회 및 저장 상태를 관리하는 커스텀 훅입니다.
 */
export function useSettings(): UseSettingsResult {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async (): Promise<AppSettings | null> => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSettings();
      setSettings(data);
      return data;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : "설정을 불러오지 못했습니다.";
      setError(msg);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const saveSettings = useCallback(
    async (next: AppSettings): Promise<AppSettings | null> => {
      setSaving(true);
      setError(null);
      try {
        await updateSettings(next);
        const refreshed = await getSettings();
        setSettings(refreshed);
        return refreshed;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === "object" && err !== null && "message" in err
              ? String((err as { message: unknown }).message)
              : "설정을 저장하지 못했습니다.";
        setError(msg);
        return null;
      } finally {
        setSaving(false);
      }
    },
    []
  );

  return {
    settings,
    loading,
    saving,
    error,
    loadSettings,
    saveSettings,
  };
}
