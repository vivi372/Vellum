// 채팅 내 스킬 저장 승인 카드 및 @스킬 멘션 자동완성 타입 정의

export interface ChatSkillApprovalRequestPayload {
  requestId: string;
  sessionId: string;
  skillName: string;
  description: string;
  content: string;
  isOverwrite: boolean;
}

export interface ResolveSkillApprovalRequest {
  requestId: string;
  approved: boolean;
}

export interface SkillApprovalItem {
  id: string;
  sessionId: string;
  skillName: string;
  description: string;
  content: string;
  isOverwrite: boolean;
  status: "pending" | "approved" | "rejected";
}

/** 채팅 입력창 @자동완성에 표시되는 활성 스킬 요약 항목 (`features/` 간 격리용 로컬 타입) */
export interface SkillMentionOption {
  name: string;
  description: string;
}
