// Unit 8 SkillApprovalCard & SkillMentionPopover 단위 테스트

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatInput } from "./components/ChatInput";
import { SkillApprovalCard } from "./components/SkillApprovalCard";
import {
  applySkillMentionSelection,
  detectMentionAtCaret,
  filterMentionSkills,
} from "./helpers/skillMentionHelper";

describe("SkillApprovalCard & SkillMentionPopover", () => {
  it("SkillApprovalCard가 신규/덮어쓰기 배지, 마크다운 토글 및 승인/취소 액션을 처리한다", () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();

    render(
      <SkillApprovalCard
        approval={{
          id: "req-skill-1",
          sessionId: "s-1",
          skillName: "csv-report",
          description: "CSV 리포트 작성",
          content: "# 지침\n- 요약 표 생성",
          isOverwrite: true,
          status: "pending",
        }}
        onApprove={onApprove}
        onReject={onReject}
      />
    );

    expect(screen.getByText("기존 스킬 덮어쓰기")).toBeTruthy();
    expect(screen.getByText("@csv-report")).toBeTruthy();

    fireEvent.click(screen.getByText("저장 승인"));
    expect(onApprove).toHaveBeenCalledWith("req-skill-1");

    fireEvent.click(screen.getByText("취소"));
    expect(onReject).toHaveBeenCalledWith("req-skill-1");
  });

  it("ChatInput에서 @ 입력 시 SkillMentionPopover를 띄우고 Enter로 @스킬명을 삽입한다", () => {
    const onSend = vi.fn();
    render(
      <ChatInput
        isStreaming={false}
        previewOpen={false}
        modelName="Gemini 4 Hydrogen"
        cachedContentTokenCount={0}
        activeSkills={[
          { name: "csv-report", description: "CSV 분석" },
          { name: "editorial-brief", description: "HTML 브리핑" },
        ]}
        onSend={onSend}
        onAbort={vi.fn()}
      />
    );

    const textarea = screen.getByPlaceholderText(
      /로컬 문서 작업/
    ) as HTMLTextAreaElement;

    fireEvent.change(textarea, {
      target: { value: "@csv", selectionStart: 4 },
    });
    expect(screen.getByRole("listbox", { name: "스킬 자동완성 목록" })).toBeTruthy();
    expect(screen.getByText("@csv-report")).toBeTruthy();
    expect(screen.queryByText("@editorial-brief")).toBeNull();

    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(textarea.value).toBe("");
    expect(screen.getByRole("button", { name: "@csv-report 멘션 제거" })).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();

    // @plan 내장 모드 선택 및 칩 렌더링 확인
    fireEvent.change(textarea, {
      target: { value: "@pl", selectionStart: 3 },
    });
    expect(screen.getByText("@plan")).toBeTruthy();
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(screen.getByRole("button", { name: "@plan 멘션 제거" })).toBeTruthy();

    // 검색 결과 0건 상태에서도 Escape 키로 팝오버를 닫을 수 있어야 함
    fireEvent.change(textarea, {
      target: { value: "@zzz", selectionStart: 4 },
    });
    expect(screen.getByText("일치하는 활성 스킬 또는 모드가 없습니다.")).toBeTruthy();
    fireEvent.keyDown(textarea, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "스킬 자동완성 목록" })).toBeNull();
  });

  it("skillMentionHelper가 커서 위치 @멘션 감지·필터링·치환을 정확히 계산한다", () => {
    const detected = detectMentionAtCaret("안녕 @edi", 7);
    expect(detected).toEqual({ open: true, query: "edi", startIdx: 3 });

    const filtered = filterMentionSkills(
      [
        { name: "csv-report", description: "CSV" },
        { name: "editorial-brief", description: "HTML" },
      ],
      detected.query
    );
    expect(filtered).toHaveLength(1);

    const applied = applySkillMentionSelection(
      "안녕 @edi 요청",
      7,
      detected.startIdx,
      "editorial-brief"
    );
    expect(applied.nextText).toBe("안녕 @editorial-brief  요청");
  });

  it("멘션 칩 중복 방지, 한글 설명 필터링, ×/커서 0 백스페이스 삭제 및 칩 단독 전송 차단을 검증한다", () => {
    const onSend = vi.fn();
    render(
      <ChatInput
        isStreaming={false}
        previewOpen={false}
        modelName="Gemini 4 Hydrogen"
        cachedContentTokenCount={0}
        activeSkills={[{ name: "csv-report", description: "CSV 요약" }]}
        onSend={onSend}
        onAbort={vi.fn()}
      />
    );

    const textarea = screen.getByPlaceholderText(
      /로컬 문서 작업/
    ) as HTMLTextAreaElement;

    // 1) 한글 설명 키워드(@체크리스트)로 @plan 필터링 및 중복 선택 방지
    fireEvent.change(textarea, {
      target: { value: "@체크리스트", selectionStart: 6 },
    });
    expect(screen.getByText("@plan")).toBeTruthy();
    fireEvent.keyDown(textarea, { key: "Enter" });

    fireEvent.change(textarea, {
      target: { value: "@pl", selectionStart: 3 },
    });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(screen.getAllByRole("button", { name: "@plan 멘션 제거" })).toHaveLength(1);

    // 2) 칩만 있고 본문 텍스트/첨부 파일이 없으면 전송되지 않음
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();

    // 3) 본문 텍스트가 있어도 커서가 맨 앞(0, 0)일 때 Backspace로 마지막 칩 제거
    fireEvent.change(textarea, {
      target: { value: "본문", selectionStart: 0 },
    });
    textarea.setSelectionRange(0, 0);
    fireEvent.keyDown(textarea, { key: "Backspace" });
    expect(screen.queryByRole("button", { name: "@plan 멘션 제거" })).toBeNull();

    // 4) × 버튼 클릭으로 스킬 칩 제거
    fireEvent.change(textarea, {
      target: { value: "@csv", selectionStart: 4 },
    });
    fireEvent.keyDown(textarea, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "@csv-report 멘션 제거" }));
    expect(screen.queryByRole("button", { name: "@csv-report 멘션 제거" })).toBeNull();
  });
});
