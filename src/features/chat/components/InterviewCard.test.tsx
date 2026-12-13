import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { InterviewCard } from "./InterviewCard";
import type { InterviewCardItem } from "../types/interview";

const SAMPLE_INTERVIEW: InterviewCardItem = {
  id: "req-int-1",
  sessionId: "s-1",
  title: "보고서 작성 방향 확인",
  status: "pending",
  submittedAnswers: [],
  questions: [
    {
      id: "q1",
      question: "대상 독자를 선택하세요",
      type: "single_choice",
      options: ["경영진", "개발팀"],
      required: true,
    },
    {
      id: "q2",
      question: "포함할 섹션을 고르세요",
      type: "multi_choice",
      options: ["요약", "리스크"],
      required: false,
    },
    {
      id: "q3",
      question: "추가 요청사항",
      type: "text",
      required: false,
    },
  ],
};

describe("InterviewCard", () => {
  it("필수 질문 미응답 시 제출 버튼을 비활성화하고, 직접 입력(기타) 포함 응답 후 제출한다", () => {
    const onSubmit = vi.fn();
    const onSkip = vi.fn();
    render(
      <InterviewCard
        interview={SAMPLE_INTERVIEW}
        onSubmit={onSubmit}
        onSkip={onSkip}
      />
    );

    const submitBtn = screen.getByRole("button", { name: "제출" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    // single_choice 직접 입력(기타) 선택 및 입력
    const customRadios = screen.getAllByLabelText("직접 입력(기타)");
    fireEvent.click(customRadios[0]);
    fireEvent.change(screen.getByLabelText("대상 독자를 선택하세요 직접 입력"), {
      target: { value: "외부 투자자" },
    });

    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledWith("req-int-1", [
      {
        questionId: "q1",
        question: "대상 독자를 선택하세요",
        selectedOptions: undefined,
        textAnswer: "외부 투자자",
      },
      {
        questionId: "q2",
        question: "포함할 섹션을 고르세요",
        selectedOptions: undefined,
        textAnswer: undefined,
      },
      {
        questionId: "q3",
        question: "추가 요청사항",
        textAnswer: undefined,
      },
    ]);
  });

  it("제출 완료 상태에서는 읽기 전용 요약만 표시한다", () => {
    render(
      <InterviewCard
        interview={{
          ...SAMPLE_INTERVIEW,
          status: "submitted",
          submittedAnswers: [
            {
              questionId: "q1",
              question: "대상 독자를 선택하세요",
              selectedOptions: ["경영진"],
            },
          ],
        }}
        onSubmit={vi.fn()}
        onSkip={vi.fn()}
      />
    );

    expect(screen.getByText("제출 완료")).toBeTruthy();
    expect(screen.getByText("→ 경영진")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "제출" })).toBeNull();
  });

  it("직접 입력 미선택 시 입력칸을 숨기고, 공백 입력 차단·multi_choice 동시 선택·빈 options·건너뛰기를 처리한다", () => {
    const onSubmit = vi.fn();
    const onSkip = vi.fn();
    render(
      <InterviewCard
        interview={{
          id: "req-edge",
          sessionId: "s-1",
          title: "경계값 확인",
          status: "pending",
          submittedAnswers: [],
          questions: [
            {
              id: "q-empty",
              question: "빈 옵션 선택",
              type: "single_choice",
              options: [],
              required: true,
            },
            {
              id: "q-multi",
              question: "복수 선택",
              type: "multi_choice",
              options: ["요약", "차트"],
              required: false,
            },
          ],
        }}
        onSubmit={onSubmit}
        onSkip={onSkip}
      />
    );

    // 직접 입력(기타) 미선택 시 입력칸 비노출
    expect(screen.queryByLabelText("빈 옵션 선택 직접 입력")).toBeNull();
    const submitBtn = screen.getByRole("button", { name: "제출" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    // 직접 입력 선택 후 공백만 입력하면 여전히 차단
    const customInputs = screen.getAllByLabelText("직접 입력(기타)");
    fireEvent.click(customInputs[0]);
    fireEvent.change(screen.getByLabelText("빈 옵션 선택 직접 입력"), {
      target: { value: "   " },
    });
    expect(submitBtn.disabled).toBe(true);

    // 유효 값 입력 및 multi_choice 기존 옵션 + 직접 입력 동시 선택
    fireEvent.change(screen.getByLabelText("빈 옵션 선택 직접 입력"), {
      target: { value: "직접값" },
    });
    fireEvent.click(screen.getByLabelText("요약"));
    fireEvent.click(customInputs[1]);
    fireEvent.change(screen.getByLabelText("복수 선택 직접 입력"), {
      target: { value: "부록" },
    });

    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledWith("req-edge", [
      {
        questionId: "q-empty",
        question: "빈 옵션 선택",
        selectedOptions: undefined,
        textAnswer: "직접값",
      },
      {
        questionId: "q-multi",
        question: "복수 선택",
        selectedOptions: ["요약"],
        textAnswer: "부록",
      },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
    expect(onSkip).toHaveBeenCalledWith("req-edge");
  });

  it("질문이 4개를 초과하면 페이지네이션으로 분할 표시하고 페이지 이동 간 입력 상태를 유지한다", () => {
    const onSubmit = vi.fn();
    const onSkip = vi.fn();
    const manyQuestions: InterviewCardItem = {
      id: "req-paged",
      sessionId: "s-1",
      title: "대규모 인터뷰",
      status: "pending",
      submittedAnswers: [],
      questions: [
        { id: "q1", question: "질문 1", type: "text", required: true },
        { id: "q2", question: "질문 2", type: "text", required: false },
        { id: "q3", question: "질문 3", type: "text", required: false },
        { id: "q4", question: "질문 4", type: "text", required: false },
        { id: "q5", question: "질문 5", type: "text", required: true },
        { id: "q6", question: "질문 6", type: "text", required: false },
      ],
    };

    render(
      <InterviewCard
        interview={manyQuestions}
        onSubmit={onSubmit}
        onSkip={onSkip}
      />
    );

    expect(screen.getByText("1 / 2 (6문항)")).toBeTruthy();
    expect(screen.getByText("질문 1")).toBeTruthy();
    expect(screen.queryByText("질문 5")).toBeNull();

    fireEvent.change(screen.getByLabelText("질문 1"), {
      target: { value: "답변 1" },
    });

    const submitBtn = screen.getByRole("button", { name: "제출" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "다음 질문 페이지" }));
    expect(screen.getByText("2 / 2 (6문항)")).toBeTruthy();
    expect(screen.getByText("질문 5")).toBeTruthy();
    expect(screen.queryByText("질문 1")).toBeNull();

    fireEvent.change(screen.getByLabelText("질문 5"), {
      target: { value: "답변 5" },
    });
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "이전 질문 페이지" }));
    expect((screen.getByLabelText("질문 1") as HTMLInputElement).value).toBe("답변 1");

    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][1]).toHaveLength(6);
    expect(onSubmit.mock.calls[0][1][0].textAnswer).toBe("답변 1");
    expect(onSubmit.mock.calls[0][1][4].textAnswer).toBe("답변 5");
  });
});
