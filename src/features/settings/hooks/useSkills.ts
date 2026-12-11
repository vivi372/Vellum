// 전역 @스킬 목록 로드, 생성/수정/삭제/토글 상태 관리 훅

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteSkill,
  getSkills,
  saveSkillConfig,
  toggleSkill,
} from "../api/skillApi";
import type { SaveSkillConfigRequest, SkillConfig } from "../types/skill";

export interface UseSkillsResult {
  skills: SkillConfig[];
  activeSkills: SkillConfig[];
  loading: boolean;
  refreshSkills: () => Promise<SkillConfig[]>;
  saveSkill: (payload: SaveSkillConfigRequest) => Promise<SkillConfig | null>;
  removeSkill: (name: string) => Promise<boolean>;
  toggleSkillEnabled: (
    name: string,
    enabled?: boolean
  ) => Promise<SkillConfig | null>;
}

/**
 * 전역 `references/skills/*.md` 스킬 목록과 활성 상태(`disabled_skills`)를 관리하는 훅입니다.
 */
export function useSkills(): UseSkillsResult {
  const [skills, setSkills] = useState<SkillConfig[]>([]);
  const [loading, setLoading] = useState(false);

  const refreshSkills = useCallback(async (): Promise<SkillConfig[]> => {
    setLoading(true);
    try {
      const list = await getSkills();
      const safeList = Array.isArray(list) ? list : [];
      setSkills(safeList);
      return safeList;
    } catch {
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSkills();
  }, [refreshSkills]);

  const saveSkill = useCallback(
    async (payload: SaveSkillConfigRequest): Promise<SkillConfig | null> => {
      try {
        const saved = await saveSkillConfig(payload);
        await refreshSkills();
        return saved;
      } catch {
        return null;
      }
    },
    [refreshSkills]
  );

  const removeSkill = useCallback(
    async (name: string): Promise<boolean> => {
      try {
        await deleteSkill({ name });
        setSkills((prev) => prev.filter((s) => s.name !== name));
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const toggleSkillEnabled = useCallback(
    async (name: string, enabled?: boolean): Promise<SkillConfig | null> => {
      const current = skills.find((s) => s.name === name);
      const nextEnabled =
        enabled !== undefined ? enabled : !(current?.enabled ?? true);
      try {
        const updated = await toggleSkill({ name, enabled: nextEnabled });
        setSkills((prev) =>
          prev.map((s) => (s.name === name ? updated : s))
        );
        return updated;
      } catch {
        return null;
      }
    },
    [skills]
  );

  const activeSkills = useMemo(
    () => skills.filter((s) => s.enabled),
    [skills]
  );

  return {
    skills,
    activeSkills,
    loading,
    refreshSkills,
    saveSkill,
    removeSkill,
    toggleSkillEnabled,
  };
}
