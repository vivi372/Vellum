// 채팅 입력창 상단에 표시되는 접이식 미니 작업 계획 체크리스트 바

import type React from "react";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ListTodo,
  Loader2,
  X,
} from "lucide-react";
import type { PlanStep, PlanStepStatus, SessionPlan } from "../types/plan";

interface PlanStepRowProps {
  step: PlanStep;
}

const PlanStepStatusIcon: React.FC<{ status: PlanStepStatus }> = ({ status }) => {
  if (status === "done") {
    return <CheckCircle2 className="w-3.5 h-3.5 text-[var(--v-emerald)] shrink-0" />;
  }
  if (status === "in_progress") {
    return <Loader2 className="w-3.5 h-3.5 text-[var(--v-accent)] animate-spin shrink-0" />;
  }
  return <Circle className="w-3.5 h-3.5 text-[var(--v-faint)] shrink-0" />;
};

const PlanStepRow: React.FC<PlanStepRowProps> = ({ step }) => {
  let labelClass = "text-[var(--v-ink-body)]";
  if (step.status === "done") {
    labelClass = "text-[var(--v-muted)] line-through";
  } else if (step.status === "in_progress") {
    labelClass = "text-[var(--v-ink)] font-medium";
  }

  return (
    <li className="flex items-center gap-2 py-1 text-[12px]">
      <PlanStepStatusIcon status={step.status} />
      <span className={`min-w-0 flex-1 truncate ${labelClass}`}>{step.label}</span>
    </li>
  );
};

interface PlanChecklistBarProps {
  plan: SessionPlan | null;
  previewOpen: boolean;
  onClear: () => Promise<void> | void;
}

/**
 * `update_plan`으로 등록된 단계 목록을 접이식 미니 체크리스트로 표시합니다.
 */
export const PlanChecklistBar: React.FC<PlanChecklistBarProps> = ({
  plan,
  previewOpen,
  onClear,
}) => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [plan?.sessionId]);

  if (!plan || plan.steps.length === 0) {
    return null;
  }

  const totalCount = plan.steps.length;
  const doneCount = plan.steps.filter((s) => s.status === "done").length;
  const allDone = doneCount === totalCount;
  const activeStep = plan.steps.find((s) => s.status === "in_progress");
  const nextPendingStep = plan.steps.find((s) => s.status === "pending");

  let summaryText = "대기 중";
  if (allDone) {
    summaryText = "모든 단계 완료";
  } else if (activeStep) {
    summaryText = activeStep.label;
  } else if (nextPendingStep) {
    summaryText = nextPendingStep.label;
  }

  const containerWidthClass = previewOpen
    ? "max-w-none px-5 sm:px-6"
    : "max-w-3xl px-5 sm:px-8";

  const handleToggleExpand = () => {
    setExpanded((prev) => !prev);
  };

  const handleClearClick = () => {
    void Promise.resolve(onClear()).catch(() => undefined);
  };

  return (
    <div className="shrink-0 bg-[var(--v-canvas)]">
      <div className={`mx-auto w-full ${containerWidthClass} pt-1`}>
        <div className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none">
          <div className="px-3 py-1.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleToggleExpand}
              aria-expanded={expanded}
              className="flex items-center gap-2 min-w-0 flex-1 text-left"
            >
              <ListTodo className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
              <span className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 bg-[var(--v-subtle)] border border-[var(--v-border)] text-[var(--v-ink)] shrink-0">
                {doneCount}/{totalCount}
              </span>
              {plan.title && (
                <span className="text-[11.5px] font-semibold text-[var(--v-ink)] truncate max-w-[160px] shrink-0">
                  {plan.title}
                </span>
              )}
              <span className="text-[11.5px] text-[var(--v-muted)] truncate">
                {summaryText}
              </span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0 ml-auto" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0 ml-auto" />
              )}
            </button>

            <button
              type="button"
              onClick={handleClearClick}
              aria-label="작업 계획 닫기"
              title="작업 계획 닫기"
              className="p-0.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {expanded && (
            <ul className="px-3 py-2 border-t border-[var(--v-border)] max-h-44 overflow-y-auto divide-y divide-[var(--v-subtle)]">
              {plan.steps.map((step) => (
                <PlanStepRow key={step.id} step={step} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
