// 채팅 타임라인 내 AI 사용자 인터뷰 질문 카드 컴포넌트

import type React from "react";
import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, HelpCircle, SkipForward } from "lucide-react";
import type {
  InterviewAnswer,
  InterviewCardItem,
  InterviewQuestion,
} from "../types/interview";

interface InterviewCardProps {
  interview: InterviewCardItem;
  resolving?: boolean;
  onSubmit: (requestId: string, answers: InterviewAnswer[]) => void;
  onSkip: (requestId: string) => void;
}

interface QuestionDraft {
  selectedOptions: string[];
  useCustom: boolean;
  customText: string;
}

const QUESTIONS_PER_PAGE = 4;

const EMPTY_DRAFT: QuestionDraft = {
  selectedOptions: [],
  useCustom: false,
  customText: "",
};

function isQuestionAnswered(
  q: InterviewQuestion,
  draft: QuestionDraft | undefined
): boolean {
  if (!draft) {
    return false;
  }
  if (q.type === "text") {
    return draft.customText.trim().length > 0;
  }
  const hasOption = draft.selectedOptions.length > 0;
  const hasCustom = draft.useCustom && draft.customText.trim().length > 0;
  return hasOption || hasCustom;
}

function formatAnswerSummary(ans: InterviewAnswer): string {
  const parts: string[] = [];
  if (ans.selectedOptions && ans.selectedOptions.length > 0) {
    parts.push(ans.selectedOptions.join(", "));
  }
  if (ans.textAnswer && ans.textAnswer.trim()) {
    parts.push(ans.textAnswer.trim());
  }
  return parts.length > 0 ? parts.join(" / ") : "(미응답)";
}

interface CompletedInterviewBodyProps {
  status: "submitted" | "skipped";
  submittedAnswers: InterviewAnswer[];
}

const CompletedInterviewBody: React.FC<CompletedInterviewBodyProps> = ({
  status,
  submittedAnswers,
}) => {
  if (status === "skipped") {
    return (
      <p className="font-mono text-[11.5px] text-[var(--v-muted)]">
        인터뷰를 건너뛰고 기본 가정으로 진행합니다.
      </p>
    );
  }

  return (
    <div className="space-y-2 text-[12.5px] max-h-72 overflow-y-auto pr-1">
      {submittedAnswers.map((ans) => (
        <div key={ans.questionId} className="space-y-0.5">
          <div className="font-medium text-[var(--v-ink)]">{ans.question}</div>
          <div className="font-mono text-[11.5px] text-[var(--v-emerald)]">
            → {formatAnswerSummary(ans)}
          </div>
        </div>
      ))}
    </div>
  );
};

interface InterviewQuestionBlockProps {
  interviewId: string;
  question: InterviewQuestion;
  index: number;
  draft: QuestionDraft;
  onSelectSingle: (questionId: string, option: string) => void;
  onSelectSingleCustom: (questionId: string) => void;
  onToggleMulti: (questionId: string, option: string) => void;
  onToggleMultiCustom: (questionId: string) => void;
  onTextChange: (
    questionId: string,
    value: string,
    enableCustom?: boolean
  ) => void;
}

const InterviewQuestionBlock: React.FC<InterviewQuestionBlockProps> = ({
  interviewId,
  question,
  index,
  draft,
  onSelectSingle,
  onSelectSingleCustom,
  onToggleMulti,
  onToggleMultiCustom,
  onTextChange,
}) => {
  const options = question.options ?? [];

  return (
    <div className="space-y-2">
      <div className="flex items-baseline gap-1.5 font-medium text-[var(--v-ink)]">
        <span className="font-mono text-[11px] text-[var(--v-muted)]">
          Q{index + 1}.
        </span>
        <span>{question.question}</span>
        {question.required && (
          <span className="font-mono text-[10px] text-[var(--v-red)]">
            *필수
          </span>
        )}
      </div>

      {question.type === "text" && (
        <input
          type="text"
          value={draft.customText}
          onChange={(e) => onTextChange(question.id, e.target.value)}
          placeholder="답변을 입력하세요..."
          aria-label={question.question}
          className="w-full px-2.5 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-accent)] rounded-none text-[12.5px] text-[var(--v-ink)] outline-none"
        />
      )}

      {question.type === "single_choice" && (
        <div className="space-y-1.5 pl-1">
          {options.map((opt) => (
            <label
              key={opt}
              className="flex items-center gap-2 cursor-pointer text-[var(--v-ink-body)] hover:text-[var(--v-ink)]"
            >
              <input
                type="radio"
                name={`interview-${interviewId}-${question.id}`}
                checked={!draft.useCustom && draft.selectedOptions[0] === opt}
                onChange={() => onSelectSingle(question.id, opt)}
                className="accent-[var(--v-accent)]"
              />
              <span>{opt}</span>
            </label>
          ))}
          <label className="flex items-center gap-2 cursor-pointer text-[var(--v-ink-body)] hover:text-[var(--v-ink)]">
            <input
              type="radio"
              name={`interview-${interviewId}-${question.id}`}
              checked={draft.useCustom}
              onChange={() => onSelectSingleCustom(question.id)}
              className="accent-[var(--v-accent)]"
            />
            <span>직접 입력(기타)</span>
          </label>
          {draft.useCustom && (
            <input
              type="text"
              value={draft.customText}
              onChange={(e) => onTextChange(question.id, e.target.value, true)}
              placeholder="직접 내용을 입력하세요..."
              aria-label={`${question.question} 직접 입력`}
              className="w-full mt-1 px-2.5 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-accent)] rounded-none text-[12px] text-[var(--v-ink)] outline-none"
            />
          )}
        </div>
      )}

      {question.type === "multi_choice" && (
        <div className="space-y-1.5 pl-1">
          {options.map((opt) => (
            <label
              key={opt}
              className="flex items-center gap-2 cursor-pointer text-[var(--v-ink-body)] hover:text-[var(--v-ink)]"
            >
              <input
                type="checkbox"
                checked={draft.selectedOptions.includes(opt)}
                onChange={() => onToggleMulti(question.id, opt)}
                className="accent-[var(--v-accent)]"
              />
              <span>{opt}</span>
            </label>
          ))}
          <label className="flex items-center gap-2 cursor-pointer text-[var(--v-ink-body)] hover:text-[var(--v-ink)]">
            <input
              type="checkbox"
              checked={draft.useCustom}
              onChange={() => onToggleMultiCustom(question.id)}
              className="accent-[var(--v-accent)]"
            />
            <span>직접 입력(기타)</span>
          </label>
          {draft.useCustom && (
            <input
              type="text"
              value={draft.customText}
              onChange={(e) => onTextChange(question.id, e.target.value, true)}
              placeholder="직접 내용을 입력하세요..."
              aria-label={`${question.question} 직접 입력`}
              className="w-full mt-1 px-2.5 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-accent)] rounded-none text-[12px] text-[var(--v-ink)] outline-none"
            />
          )}
        </div>
      )}
    </div>
  );
};

/**
 * AI가 `ask_user_interview` 호출 시 사용자에게 구조화된 질문을 제시하고 응답을 받는 인라인 카드입니다.
 */
export const InterviewCard: React.FC<InterviewCardProps> = ({
  interview,
  resolving = false,
  onSubmit,
  onSkip,
}) => {
  const [drafts, setDrafts] = useState<Record<string, QuestionDraft>>({});
  const [currentPage, setCurrentPage] = useState(0);

  const totalQuestions = interview.questions.length;
  const totalPages = Math.max(1, Math.ceil(totalQuestions / QUESTIONS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages - 1);
  const pageStartIndex = safePage * QUESTIONS_PER_PAGE;
  const visibleQuestions = interview.questions.slice(
    pageStartIndex,
    pageStartIndex + QUESTIONS_PER_PAGE
  );
  const showPagination = totalPages > 1;
  const isFirstPage = safePage === 0;
  const isLastPage = safePage >= totalPages - 1;

  const handlePrevPage = () => {
    setCurrentPage((prev) => Math.max(0, prev - 1));
  };

  const handleNextPage = () => {
    setCurrentPage((prev) => Math.min(totalPages - 1, prev + 1));
  };

  const isSubmitted = interview.status === "submitted";
  const isSkipped = interview.status === "skipped";
  const isCompleted = isSubmitted || isSkipped;

  let badgeLabel = "응답 대기";
  let badgeClass =
    "border-[var(--v-accent)]/40 text-[var(--v-accent)] bg-[var(--v-accent-tint)]";
  if (isSubmitted) {
    badgeLabel = "제출 완료";
    badgeClass =
      "border-[var(--v-emerald)]/40 text-[var(--v-emerald)] bg-[var(--v-emerald)]/10";
  } else if (isSkipped) {
    badgeLabel = "건너뜀";
    badgeClass =
      "border-[var(--v-border)] text-[var(--v-muted)] bg-[var(--v-subtle)]";
  }

  const canSubmit = useMemo(() => {
    return interview.questions.every((q) => {
      if (!q.required) {
        return true;
      }
      return isQuestionAnswered(q, drafts[q.id]);
    });
  }, [drafts, interview.questions]);

  const updateDraft = (
    questionId: string,
    updater: (prev: QuestionDraft) => QuestionDraft
  ) => {
    setDrafts((prev) => {
      const current = prev[questionId] ?? EMPTY_DRAFT;
      return { ...prev, [questionId]: updater(current) };
    });
  };

  const handleSelectSingle = (questionId: string, option: string) => {
    updateDraft(questionId, (prev) => ({
      ...prev,
      selectedOptions: [option],
      useCustom: false,
    }));
  };

  const handleSelectSingleCustom = (questionId: string) => {
    updateDraft(questionId, (prev) => ({
      ...prev,
      selectedOptions: [],
      useCustom: true,
    }));
  };

  const handleToggleMulti = (questionId: string, option: string) => {
    updateDraft(questionId, (prev) => {
      const exists = prev.selectedOptions.includes(option);
      const nextOptions = exists
        ? prev.selectedOptions.filter((o) => o !== option)
        : [...prev.selectedOptions, option];
      return { ...prev, selectedOptions: nextOptions };
    });
  };

  const handleToggleMultiCustom = (questionId: string) => {
    updateDraft(questionId, (prev) => ({
      ...prev,
      useCustom: !prev.useCustom,
    }));
  };

  const handleTextChange = (
    questionId: string,
    value: string,
    enableCustom = false
  ) => {
    updateDraft(questionId, (prev) => ({
      ...prev,
      useCustom: enableCustom ? true : prev.useCustom,
      customText: value,
    }));
  };

  const handleSubmitClick = () => {
    const answers: InterviewAnswer[] = interview.questions.map((q) => {
      const draft = drafts[q.id] ?? EMPTY_DRAFT;
      const trimmedText = draft.customText.trim();
      if (q.type === "text") {
        return {
          questionId: q.id,
          question: q.question,
          textAnswer: trimmedText || undefined,
        };
      }
      const selected =
        draft.selectedOptions.length > 0 ? draft.selectedOptions : undefined;
      const customAnswer =
        draft.useCustom && trimmedText ? trimmedText : undefined;
      return {
        questionId: q.id,
        question: q.question,
        selectedOptions: selected,
        textAnswer: customAnswer,
      };
    });
    onSubmit(interview.id, answers);
  };

  return (
    <div className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-4 my-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--v-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <HelpCircle className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)] truncate">
            {interview.title}
          </span>
        </div>

        <span
          className={`font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-0.5 border rounded-none shrink-0 ${badgeClass}`}
        >
          {badgeLabel}
        </span>
      </div>

      {isCompleted && (
        <CompletedInterviewBody
          status={isSkipped ? "skipped" : "submitted"}
          submittedAnswers={interview.submittedAnswers}
        />
      )}

      {!isCompleted && (
        <div className="space-y-4 text-[12.5px]">
          {visibleQuestions.map((q, qIdx) => (
            <InterviewQuestionBlock
              key={q.id}
              interviewId={interview.id}
              question={q}
              index={pageStartIndex + qIdx}
              draft={drafts[q.id] ?? EMPTY_DRAFT}
              onSelectSingle={handleSelectSingle}
              onSelectSingleCustom={handleSelectSingleCustom}
              onToggleMulti={handleToggleMulti}
              onToggleMultiCustom={handleToggleMultiCustom}
              onTextChange={handleTextChange}
            />
          ))}

          <div className="pt-2 border-t border-[var(--v-border)] flex items-center justify-between gap-2 flex-wrap">
            {showPagination ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isFirstPage}
                  onClick={handlePrevPage}
                  aria-label="이전 질문 페이지"
                  className="px-2 py-1 text-[11px] font-mono border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] text-[var(--v-ink-body)] rounded-none flex items-center gap-1 transition-colors duration-150 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>이전</span>
                </button>
                <span className="font-mono text-[11px] text-[var(--v-muted)] px-1.5">
                  {safePage + 1} / {totalPages} ({totalQuestions}문항)
                </span>
                <button
                  type="button"
                  disabled={isLastPage}
                  onClick={handleNextPage}
                  aria-label="다음 질문 페이지"
                  className="px-2 py-1 text-[11px] font-mono border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] text-[var(--v-ink-body)] rounded-none flex items-center gap-1 transition-colors duration-150 disabled:opacity-40"
                >
                  <span>다음</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={resolving}
                onClick={() => onSkip(interview.id)}
                className="px-3 py-1.5 text-[11.5px] font-medium border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] text-[var(--v-ink-body)] rounded-none flex items-center gap-1.5 transition-colors duration-150 disabled:opacity-50"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>건너뛰기</span>
              </button>
              <button
                type="button"
                disabled={resolving || !canSubmit}
                onClick={handleSubmitClick}
                className="px-3.5 py-1.5 text-[11.5px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] text-white rounded-none flex items-center gap-1.5 transition-colors duration-150 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{resolving ? "제출 중..." : "제출"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
