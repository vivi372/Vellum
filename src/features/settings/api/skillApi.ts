// 전역 @스킬 관리 Tauri IPC API 래퍼

import { invokeCommand } from "../../../shared/api/tauriClient";
import type {
  DeleteSkillRequest,
  SaveSkillConfigRequest,
  SkillConfig,
  ToggleSkillRequest,
} from "../types/skill";

/** 전역 스킬 목록(`references/skills/*.md` + `disabled_skills`)을 조회합니다. */
export async function getSkills(): Promise<SkillConfig[]> {
  return invokeCommand<SkillConfig[]>("get_skills");
}

/** 전역 스킬을 신규 생성하거나 수정 저장합니다. */
export async function saveSkillConfig(
  payload: SaveSkillConfigRequest
): Promise<SkillConfig> {
  return invokeCommand<SkillConfig>("save_skill_config", {
    name: payload.name,
    description: payload.description,
    content: payload.content,
    originalName: payload.originalName,
  });
}

/** 전역 스킬 파일을 삭제합니다. */
export async function deleteSkill(payload: DeleteSkillRequest): Promise<void> {
  return invokeCommand<void>("delete_skill", { name: payload.name });
}

/** 전역 스킬 활성/비활성 상태를 토글합니다. */
export async function toggleSkill(
  payload: ToggleSkillRequest
): Promise<SkillConfig> {
  return invokeCommand<SkillConfig>("toggle_skill", {
    name: payload.name,
    enabled: payload.enabled,
  });
}
