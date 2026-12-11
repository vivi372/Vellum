// 전역 @스킬 설정 기능 모듈 타입 정의

export interface SkillConfig {
  name: string;
  description: string;
  content: string;
  enabled: boolean;
}

export interface SaveSkillConfigRequest {
  name: string;
  description: string;
  content: string;
  originalName?: string;
}

export interface DeleteSkillRequest {
  name: string;
}

export interface ToggleSkillRequest {
  name: string;
  enabled: boolean;
}
