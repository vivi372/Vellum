// 역방향 무한스크롤, 도구 상태 배지, MCP 승인 카드 및 스트리밍을 표시하는 타임라인 컴포넌트

import type React from "react";
import { useEffect, useRef } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { VellumMark } from "../../../shared/components/VellumBrand";
import { formatTimestamp } from "../../../shared/utils/format";
import { parseToolMetaEntries } from "../helpers/chatHelper";
import type {
  ChatMcpApprovalRequestPayload,
  ChatMessage,
  ChatToolStatusPayload,
} from "../types/chat";
import type {
  InterviewAnswer,
  InterviewCardItem,
} from "../types/interview";
import type { SkillApprovalItem } from "../types/skillApproval";
import { EditorialMarkdown } from "./EditorialMarkdown";
import { InterviewCard } from "./InterviewCard";
import { McpApprovalCard } from "./McpApprovalCard";
import { SkillApprovalCard } from "./SkillApprovalCard";
import { ToolStatusBadge } from "./ToolStatusBadge";

const STARTER_PROMPTS = [
  {
    title: "비용 · 성능 비교 분석 보고서",
    desc: "핵심 지표와 비교 표를 포함한 리포트 작성",
    prompt: "로컬 도구 캐싱 비용과 성능 비교 분석 보고서를 작성해줘",
  },
  {
    title: "로컬 에이전트 리서치 브리핑",
    desc: "자료 조사 및 핵심 요약 브리핑 정리",
    prompt: "로컬 퍼스트 데스크톱 에이전트 아키텍처 리서치 브리핑을 정리해줘",
  },
  {
    title: "릴리즈 실행 로드맵 구성",
    desc: "단계별 진행 흐름과 체크리스트 정리",
    prompt: "Vellum v1.0 릴리즈 실행 로드맵과 체크리스트를 작성해줘",
  },
  {
    title: "백엔드 기술 명세 정리",
    desc: "시스템 구조 및 모듈 규칙 마크다운 문서화",
    prompt: "로컬 백엔드 아키텍처 기술 명세 문서를 정리해줘",
  },
];

interface TimelineMessageItemProps {
  msg: ChatMessage;
  darkMode: boolean;
  modelName: string;
}

const TimelineMessageItem: React.FC<TimelineMessageItemProps> = ({
  msg,
  darkMode,
  modelName,
}) => {
  const formattedTime = formatTimestamp(msg.createdAt);

  if (msg.role === "user") {
    const isInterviewSummary = msg.content.startsWith("[인터뷰 응답]");
    return (
      <article className="mb-6 flex justify-end">
        <div className="max-w-[78%] min-w-0 rounded-xl border border-[var(--v-border)] bg-[var(--v-surface)] px-4 py-3">
          <div className="flex items-center justify-end gap-2.5 mb-1.5">
            <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
              {formattedTime}
            </span>
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-muted)]">
              YOU
            </span>
          </div>
          {isInterviewSummary ? (
            <div className="text-left min-w-0 break-words [overflow-wrap:anywhere]">
              <EditorialMarkdown content={msg.content} />
            </div>
          ) : (
            <div className="text-[15px] font-medium leading-[1.7] text-[var(--v-ink)] whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-left">
              {msg.content}
            </div>
          )}
        </div>
      </article>
    );
  }

  if (msg.role === "tool") {
    const entries = parseToolMetaEntries(msg.toolMeta);
    return (
      <article className="mb-4 max-w-[68ch]">
        {entries.length > 0 ? (
          entries.map((entry, idx) => (
            <ToolStatusBadge key={`${msg.id}-${idx}`} tool={entry} />
          ))
        ) : (
          <ToolStatusBadge
            tool={{
              toolName: "tool",
              status: "completed",
              summary: msg.content,
            }}
          />
        )}
      </article>
    );
  }

  return (
    <article className="mb-6">
      <div className="py-2">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <VellumMark className="w-5 h-5 shrink-0" darkMode={darkMode} />
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--v-ink)]">
              VELLUM
            </span>
            <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
              / {modelName}
            </span>
          </div>
          <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
            {formattedTime}
          </span>
        </div>

        <div className="max-w-[68ch]">
          <EditorialMarkdown content={msg.content} />
        </div>
      </div>
    </article>
  );
};

interface MessageTimelineProps {
  sessionId: string | null;
  sessionTitle: string;
  workspacePath: string | null;
  darkMode: boolean;
  previewOpen: boolean;
  modelName: string;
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
  canRetry?: boolean;
  onLoadOlder: (container: HTMLElement | null) => void;
  onSelectStarterPrompt: (prompt: string) => void;
  onRetryChat?: () => void;
  onApproveMcp: (requestId: string) => void;
  onRejectMcp: (requestId: string) => void;
  onApproveSkill?: (requestId: string) => void;
  onRejectSkill?: (requestId: string) => void;
  onSubmitInterview?: (requestId: string, answers: InterviewAnswer[]) => void;
  onSkipInterview?: (requestId: string) => void;
}

/**
 * 세션 대화 내역, 상단 역방향 무한스크롤, 실시간 스트리밍 청크, 도구 상태 배지 및 MCP 승인 카드를 렌더링합니다.
 */
export const MessageTimeline: React.FC<MessageTimelineProps> = ({
  sessionId,
  sessionTitle,
  workspacePath,
  darkMode,
  previewOpen,
  modelName,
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
  canRetry = false,
  onLoadOlder,
  onSelectStarterPrompt,
  onRetryChat,
  onApproveMcp,
  onRejectMcp,
  onApproveSkill = () => undefined,
  onRejectSkill = () => undefined,
  onSubmitInterview = () => undefined,
  onSkipInterview = () => undefined,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevSessionRef = useRef<string | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const prevCanRetryRef = useRef<boolean>(false);

  // 세션 전환 또는 최신 메시지 추가/스트리밍 시 하단 스크롤 유지
  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    const lastId = messages[messages.length - 1]?.id ?? null;
    const sessionChanged = prevSessionRef.current !== sessionId;
    const latestAppended = lastId !== null && prevLastMsgIdRef.current !== lastId;
    const retryBecameAvailable = !prevCanRetryRef.current && canRetry;

    if (
      sessionChanged ||
      latestAppended ||
      isStreaming ||
      pendingInterviews.length > 0 ||
      retryBecameAvailable
    ) {
      el.scrollTop = el.scrollHeight;
    }
    prevSessionRef.current = sessionId;
    prevLastMsgIdRef.current = lastId;
    prevCanRetryRef.current = canRetry;
  }, [
    sessionId,
    messages,
    isStreaming,
    streamingText,
    pendingApprovals.length,
    pendingInterviews.length,
    canRetry,
  ]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollTop <= 40 && hasMore && !isLoadingMore && !isLoadingInitial) {
      onLoadOlder(el);
    }
  };

  const containerWidthClass = previewOpen
    ? "max-w-none px-5 sm:px-6"
    : "max-w-3xl px-5 sm:px-8";
  const displayWorkspace = workspacePath?.trim()
    ? workspacePath
    : "기본 작업 폴더";
  const hasContent =
    messages.length > 0 ||
    isStreaming ||
    toolStatuses.length > 0 ||
    pendingApprovals.length > 0 ||
    pendingSkillApprovals.length > 0 ||
    pendingInterviews.length > 0;
  const showActiveTurn =
    isStreaming ||
    toolStatuses.length > 0 ||
    pendingApprovals.length > 0 ||
    pendingSkillApprovals.length > 0 ||
    pendingInterviews.length > 0;
  const loadMoreLabel = isLoadingMore
    ? "LOADING..."
    : "↑ 이전 대화 기록 불러오기";

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto"
    >
      <div
        className={`mx-auto w-full transition-all duration-150 ease-out ${containerWidthClass} pt-6 pb-8`}
      >
        {hasMore && (
          <div className="mb-6 pb-4 border-b border-dashed border-[var(--v-border)] flex items-center justify-between">
            <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
              SQLITE CURSOR · OLDER MESSAGES AVAILABLE
            </span>
            <button
              type="button"
              onClick={() => onLoadOlder(containerRef.current)}
              disabled={isLoadingMore}
              className="px-2.5 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)] rounded-none font-mono text-[10.5px] text-[var(--v-ink)] transition-colors duration-150"
            >
              {loadMoreLabel}
            </button>
          </div>
        )}

        {isLoadingInitial && (
          <div className="py-16 flex items-center gap-2 font-mono text-[12px] text-[var(--v-muted)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--v-accent)]" />
            <span>대화 기록을 불러오는 중입니다...</span>
          </div>
        )}

        {!isLoadingInitial && !hasContent && (
          <div className="py-16 sm:py-24 space-y-6 flex flex-col items-center text-center">
            <div className="space-y-3">
              <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--v-muted)]">
                LOCAL WORKBENCH · READY
              </div>
              <h1 className="font-vellum-serif text-3xl sm:text-[34px] font-normal tracking-[-0.02em] leading-tight text-[var(--v-ink)]">
                어떤 로컬 문서나 리서치를
                <br />
                정리해 볼까요?
              </h1>
              <p className="text-[14.5px] text-[var(--v-muted)] max-w-lg mx-auto leading-relaxed">
                현재 활성 경로{" "}
                <code className="font-mono text-[12.5px] text-[var(--v-ink)] bg-[var(--v-subtle)] px-1.5 py-0.5 border border-[var(--v-border)] rounded-none">
                  {displayWorkspace}
                </code>{" "}
                내 파일은 Rust 내장 도구로 즉시 읽고 편집하며, 생성된{" "}
                <span className="font-mono text-[12.5px] text-[var(--v-ink)] whitespace-nowrap">
                  .md / .html / .csv
                </span>{" "}
                문서는 우측 패널로 자동 분할됩니다.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 w-full max-w-2xl mx-auto text-left">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onSelectStarterPrompt(item.prompt)}
                  className="p-3.5 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/50 rounded-none text-left transition-colors duration-150"
                >
                  <div className="text-[13.5px] font-medium text-[var(--v-ink)]">
                    {item.title}
                  </div>
                  <div className="text-[12px] text-[var(--v-muted)] mt-1">
                    {item.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {!isLoadingInitial && hasContent && (
          <div className="space-y-0">
            <div className="pb-5 mb-6 border-b border-[var(--v-border)]">
              <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-1">
                SESSION TRANSCRIPT · {displayWorkspace}
              </div>
              <h1 className="font-vellum-serif text-xl sm:text-2xl font-medium tracking-[-0.01em] text-[var(--v-ink)]">
                {sessionTitle}
              </h1>
            </div>

            {messages.map((msg) => (
              <TimelineMessageItem
                key={msg.id}
                msg={msg}
                darkMode={darkMode}
                modelName={modelName}
              />
            ))}

            {showActiveTurn && (
              <article className="mb-6">
                <div className="py-2">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <VellumMark className="w-5 h-5 shrink-0" darkMode={darkMode} />
                      <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--v-ink)]">
                        VELLUM
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
                        / {modelName}
                      </span>
                    </div>
                  </div>

                  {toolStatuses.length > 0 && (
                    <div className="mb-3.5 max-w-[68ch]">
                      {toolStatuses.map((tool, idx) => (
                        <ToolStatusBadge
                          key={`${tool.toolName}-${idx}`}
                          tool={{
                            toolName: tool.toolName,
                            status: tool.status,
                            summary: tool.summary,
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {pendingApprovals.map((approval) => (
                    <div key={approval.requestId} className="max-w-[68ch]">
                      <McpApprovalCard
                        approval={approval}
                        isResolving={resolvingApprovalIds.includes(
                          approval.requestId
                        )}
                        onApprove={onApproveMcp}
                        onReject={onRejectMcp}
                      />
                    </div>
                  ))}

                  {pendingSkillApprovals.map((skillApproval) => (
                    <div key={skillApproval.id} className="max-w-[68ch]">
                      <SkillApprovalCard
                        approval={skillApproval}
                        resolving={Boolean(resolvingSkillIds[skillApproval.id])}
                        onApprove={onApproveSkill}
                        onReject={onRejectSkill}
                      />
                    </div>
                  ))}

                  {pendingInterviews.map((interview) => (
                    <div key={interview.id} className="max-w-[68ch]">
                      <InterviewCard
                        interview={interview}
                        resolving={Boolean(resolvingInterviewIds[interview.id])}
                        onSubmit={onSubmitInterview}
                        onSkip={onSkipInterview}
                      />
                    </div>
                  ))}

                  <div className="max-w-[68ch]">
                    {streamingText && (
                      <EditorialMarkdown content={streamingText} />
                    )}
                    {!streamingText && isStreaming && (
                      <span className="inline-flex items-center gap-2 font-mono text-[12px] text-[var(--v-muted)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--v-accent)]" />
                        <span>Streaming SSE chunks from Rust backend...</span>
                      </span>
                    )}
                  </div>
                </div>
              </article>
            )}

            {canRetry && !isStreaming && onRetryChat && (
              <div className="mb-6 flex items-center gap-3 rounded-lg border border-[var(--v-border)] bg-[var(--v-surface)] px-4 py-3 max-w-[68ch]">
                <span className="font-vellum-sans text-[12.5px] text-[var(--v-muted)]">
                  응답이 중단되었거나 오류가 발생했습니다. 직전 지점부터 이어서 진행할 수 있습니다.
                </span>
                <button
                  type="button"
                  onClick={onRetryChat}
                  className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--v-accent)] bg-[var(--v-accent)] px-3 py-1.5 font-mono text-[11px] font-medium text-white transition-opacity hover:opacity-90"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>다시 시도</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
