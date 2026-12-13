/** 플랜 단계 진행 상태 */
export type PlanStepStatus = "pending" | "in_progress" | "done";

/** 플랜 체크리스트의 개별 단계 항목 */
export interface PlanStep {
  id: string;
  label: string;
  status: PlanStepStatus;
}

/** 세션별 영구 보관되는 작업 계획 DTO */
export interface SessionPlan {
  sessionId: string;
  title?: string;
  steps: PlanStep[];
  updatedAt: number;
}

/** `chat:plan_updated` 이벤트 페이로드 */
export interface ChatPlanUpdatedPayload {
  sessionId: string;
  plan: SessionPlan | null;
}

/** `@` 멘션 팝오버 항목(스킬 또는 내장 `@plan` 모드) */
export interface MentionItem {
  kind: "skill" | "plan";
  name: string;
  description: string;
}
