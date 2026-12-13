import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PlanChecklistBar } from "./PlanChecklistBar";
import type { SessionPlan } from "../types/plan";

const SAMPLE_PLAN: SessionPlan = {
  sessionId: "s-1",
  title: "보고서 파이프라인",
  updatedAt: 1000,
  steps: [
    { id: "step_1", label: "문서 탐색", status: "done" },
    { id: "step_2", label: "데이터 정리", status: "in_progress" },
    { id: "step_3", label: "결과 보고서 작성", status: "pending" },
  ],
};

describe("PlanChecklistBar", () => {
  it("진행률과 현재 진행 중 단계를 표시하고 접기/펼치기 및 닫기(×)를 처리한다", () => {
    const onClear = vi.fn();
    render(
      <PlanChecklistBar plan={SAMPLE_PLAN} previewOpen={false} onClear={onClear} />
    );

    expect(screen.getByText("1/3")).toBeTruthy();
    expect(screen.getByText("보고서 파이프라인")).toBeTruthy();
    expect(screen.getByText("데이터 정리")).toBeTruthy();
    expect(screen.queryByText("결과 보고서 작성")).toBeNull();

    // 펼치기 클릭 시 전체 단계 노출
    fireEvent.click(screen.getByRole("button", { name: /보고서 파이프라인/ }));
    expect(screen.getByText("문서 탐색")).toBeTruthy();
    expect(screen.getByText("결과 보고서 작성")).toBeTruthy();

    // 닫기(×) 클릭 시 onClear 호출
    fireEvent.click(screen.getByRole("button", { name: "작업 계획 닫기" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("모든 단계가 done이면 완료 상태를 유지하며 닫기 전까지 사라지지 않는다", () => {
    const completedPlan: SessionPlan = {
      ...SAMPLE_PLAN,
      steps: SAMPLE_PLAN.steps.map((s) => ({ ...s, status: "done" })),
    };
    render(
      <PlanChecklistBar plan={completedPlan} previewOpen={true} onClear={vi.fn()} />
    );

    expect(screen.getByText("3/3")).toBeTruthy();
    expect(screen.getByText("모든 단계 완료")).toBeTruthy();
  });
});
