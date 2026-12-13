// 중앙 채팅 영역 컨테이너 컴포넌트

import type React from "react";
import type {
  ChatMcpApprovalRequestPayload,
  ChatMessage,
  ChatToolStatusPayload,
} from "./types/chat";
import type {
  InterviewAnswer,
  InterviewCardItem,
} from "./types/interview";
import type { SessionPlan } from "./types/plan";
import type {
  SkillApprovalItem,
  SkillMentionOption,
} from "./types/skillApproval";
import {
  ChatInput,
  type ChatInputHandle,
  type ChatSendOptions,
} from "./components/ChatInput";
import { MessageTimeline } from "./components/MessageTimeline";
import { PlanChecklistBar } from "./components/PlanChecklistBar";

interface ChatAreaProps {
  sessionId: string | null;
  sessionTitle: string;
  workspacePath: string | null;
  darkMode: boolean;
  previewOpen: boolean;
  modelName: string;
  cachedContentTokenCount: number;
  messages: ChatMessage[];
  hasMore: boolean;
  isLoadingInitial: boolean;
  isLoadingMore: boolean;
  isStreaming: boolean;
  streamingText: string;
  toolStatuses: ChatToolStatusPayload[];
  pendingApprovals: ChatMcpApprovalRequestPayload[];
  resolvingApprovalIds: string[];
  pendingSkillApprovals?: SkillApprovalItem[];
  resolvingSkillIds?: Record<string, boolean>;
  pendingInterviews?: InterviewCardItem[];
  resolvingInterviewIds?: Record<string, boolean>;
  activeSkills?: SkillMentionOption[];
  canRetry?: boolean;
  sessionPlan?: SessionPlan | null;
  chatInputRef: React.RefObject<ChatInputHandle | null>;
  onLoadOlder: (container: HTMLElement | null) => void;
  onSendMessage: (
    message: string,
    options?: ChatSendOptions
  ) => Promise<void> | void;
  onClearSessionPlan?: () => Promise<void> | void;
  onRetryChat?: () => void;
  onAbortStream: () => void;
  onApproveMcp: (requestId: string) => void;
  onRejectMcp: (requestId: string) => void;
  onApproveSkill?: (requestId: string) => void;
  onRejectSkill?: (requestId: string) => void;
  onSubmitInterview?: (requestId: string, answers: InterviewAnswer[]) => void;
  onSkipInterview?: (requestId: string) => void;
}

/**
 * 중앙 채팅 타임라인(`MessageTimeline`)과 하단 입력창(`ChatInput`)을 조립하는 컨테이너입니다.
 */
export const ChatArea: React.FC<ChatAreaProps> = ({
  sessionId,
  sessionTitle,
  workspacePath,
  darkMode,
  previewOpen,
  modelName,
  cachedContentTokenCount,
  messages,
  hasMore,
  isLoadingInitial,
  isLoadingMore,
  isStreaming,
  streamingText,
  toolStatuses,
  pendingApprovals,
  resolvingApprovalIds,
  pendingSkillApprovals = [],
  resolvingSkillIds = {},
  pendingInterviews = [],
  resolvingInterviewIds = {},
  activeSkills = [],
  canRetry = false,
  sessionPlan = null,
  chatInputRef,
  onLoadOlder,
  onSendMessage,
  onClearSessionPlan,
  onRetryChat,
  onAbortStream,
  onApproveMcp,
  onRejectMcp,
  onApproveSkill,
  onRejectSkill,
  onSubmitInterview,
  onSkipInterview,
}) => {
  const handleSelectStarterPrompt = (prompt: string) => {
    void Promise.resolve(onSendMessage(prompt)).catch(() => undefined);
  };

  return (
    <section className="flex flex-col min-w-0 min-h-0 bg-[var(--v-canvas)]">
      <MessageTimeline
        sessionId={sessionId}
        sessionTitle={sessionTitle}
        workspacePath={workspacePath}
        darkMode={darkMode}
        previewOpen={previewOpen}
        modelName={modelName}
        messages={messages}
        hasMore={hasMore}
        isLoadingInitial={isLoadingInitial}
        isLoadingMore={isLoadingMore}
        isStreaming={isStreaming}
        streamingText={streamingText}
        toolStatuses={toolStatuses}
        pendingApprovals={pendingApprovals}
        resolvingApprovalIds={resolvingApprovalIds}
        pendingSkillApprovals={pendingSkillApprovals}
        resolvingSkillIds={resolvingSkillIds}
        pendingInterviews={pendingInterviews}
        resolvingInterviewIds={resolvingInterviewIds}
        canRetry={canRetry}
        onLoadOlder={onLoadOlder}
        onSelectStarterPrompt={handleSelectStarterPrompt}
        onRetryChat={onRetryChat}
        onApproveMcp={onApproveMcp}
        onRejectMcp={onRejectMcp}
        onApproveSkill={onApproveSkill}
        onRejectSkill={onRejectSkill}
        onSubmitInterview={onSubmitInterview}
        onSkipInterview={onSkipInterview}
      />

      <PlanChecklistBar
        plan={sessionPlan}
        previewOpen={previewOpen}
        onClear={onClearSessionPlan ?? (() => undefined)}
      />

      <ChatInput
        ref={chatInputRef}
        isStreaming={isStreaming}
        previewOpen={previewOpen}
        modelName={modelName}
        cachedContentTokenCount={cachedContentTokenCount}
        activeSkills={activeSkills}
        onSend={onSendMessage}
        onAbort={onAbortStream}
      />
    </section>
  );
};
