// Unit 8 SettingsModal 4번째 탭(스킬 관리) 단위 테스트

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SettingsModal } from "./SettingsModal";
import type { AppSettings } from "./types/settings";
import type { SkillConfig } from "./types/skill";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

const BASE_SETTINGS: AppSettings = {
  geminiApiKey: "***",
  tavilyApiKey: "***",
  model: "Gemini 4 Hydrogen",
  systemPrompt: "기본",
  defaultWorkspacePath: "C:/ws",
  maxToolLoopCount: 15,
  contextLimitN: 20,
  contextTrimBlockM: 10,
};

const SAMPLE_SKILLS: SkillConfig[] = [
  {
    name: "csv-report",
    description: "CSV 요약 표 생성",
    content: "# csv-report",
    enabled: true,
  },
];

describe("SettingsModal SkillManagementTab", () => {
  it("스킬 관리 탭에서 목록 조회, ON/OFF 토글, 새 스킬 작성 및 삭제를 처리한다", async () => {
    const onToggleSkill = vi.fn().mockResolvedValue({
      ...SAMPLE_SKILLS[0],
      enabled: false,
    });
    const onSaveSkill = vi.fn().mockResolvedValue({
      name: "sql-check",
      description: "SQL 점검",
      content: "# sql",
      enabled: true,
    });
    const onDeleteSkill = vi.fn().mockResolvedValue(true);

    render(
      <SettingsModal
        isOpen={true}
        darkMode={false}
        settings={BASE_SETTINGS}
        saving={false}
        mcpServers={[]}
        mcpConnecting={false}
        onClose={vi.fn()}
        onSaveSettings={vi.fn()}
        onConnectMcp={vi.fn()}
        onToggleMcp={vi.fn()}
        skills={SAMPLE_SKILLS}
        onToggleSkill={onToggleSkill}
        onSaveSkill={onSaveSkill}
        onDeleteSkill={onDeleteSkill}
      />
    );

    fireEvent.click(screen.getByText("스킬 관리"));
    expect(screen.getByText("@csv-report")).toBeTruthy();

    // ON/OFF 토글
    await act(async () => {
      fireEvent.click(screen.getByRole("switch"));
    });
    expect(onToggleSkill).toHaveBeenCalledWith("csv-report");

    // + 새 스킬 작성
    fireEvent.click(screen.getByText("새 스킬 작성"));
    fireEvent.change(screen.getByLabelText("스킬 ID (name)"), {
      target: { value: "SQL_Check" },
    });
    fireEvent.change(screen.getByLabelText("한 줄 설명 (description)"), {
      target: { value: "SQL 점검" },
    });
    fireEvent.change(screen.getByLabelText("지침 본문 (Markdown Content)"), {
      target: { value: "# sql" },
    });

    await act(async () => {
      fireEvent.click(screen.getByText("저장"));
    });
    expect(onSaveSkill).toHaveBeenCalledWith({
      name: "sql-check",
      description: "SQL 점검",
      content: "# sql",
      originalName: undefined,
    });

    // 삭제
    await act(async () => {
      fireEvent.click(screen.getByLabelText("csv-report 삭제"));
    });
    expect(onDeleteSkill).toHaveBeenCalledWith("csv-report");
  });
});
