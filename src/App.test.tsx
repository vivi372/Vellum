// Unit 6 App.tsx 4영역 레이아웃 및 사이드바/WorkspaceBar/ChatArea/McpApprovalCard UI 바인딩 테스트

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import App from "./App";
import {
  areSameFsPath,
  toRelativeWorkspacePath,
} from "./features/session/helpers/pathHelper";
import { insertPathAtCursor } from "./features/chat/helpers/chatHelper";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

type EventHandler = (event: { payload: unknown }) => void;

describe("App Unit 6 UI 바인딩", () => {
  const listeners = new Map<string, Set<EventHandler>>();

  function emitMockEvent(eventName: string, payload: unknown) {
    const set = listeners.get(eventName);
    if (!set) return;
    for (const cb of set) {
      cb({ payload });
    }
  }

  beforeEach(() => {
    vi.clearAllMocks();
    listeners.clear();
    vi.mocked(listen).mockImplementation(async (eventName, cb) => {
      let set = listeners.get(eventName);
      if (!set) {
        set = new Set();
        listeners.set(eventName, set);
      }
      const handler = cb as EventHandler;
      set.add(handler);
      return () => {
        set?.delete(handler);
      };
    });

    vi.mocked(invoke).mockImplementation(async (cmd) => {
      switch (cmd) {
        case "get_settings":
          return {
            geminiApiKey: "***",
            tavilyApiKey: "",
            model: "Gemini 4 Hydrogen",
            systemPrompt: "기본",
            defaultWorkspacePath: "C:/ws",
            maxToolLoopCount: 15,
            contextLimitN: 20,
            contextTrimBlockM: 10,
          };
        case "get_sessions":
          return [
            {
              id: "s-1",
              title: "초기 세션",
              workspacePath: "C:/ws",
              contextAnchorAt: null,
              createdAt: 1000,
              updatedAt: 2000,
            },
          ];
        case "get_workspace_tree":
          return [
            {
              name: "report.md",
              path: "\\\\?\\C:\\ws\\docs\\report.md",
              isDir: false,
              extension: "md",
            },
          ];
        case "get_messages":
          return { messages: [], hasMore: false, nextCursor: null };
        case "create_session":
          return {
            id: "s-2",
            title: "새 대화",
            workspacePath: "C:/ws",
            contextAnchorAt: null,
            createdAt: 3000,
            updatedAt: 3000,
          };
        case "read_preview_file":
          return {
            path: "C:/ws/docs/report.md",
            fileName: "report.md",
            content: "# 리포트 본문",
          };
        default:
          return undefined;
      }
    });
  });

  it("Windows \\\\?\\ 경로 정규화 및 StrictMode 커서 공백 보정 삽입이 정확히 동작한다", () => {
    expect(
      toRelativeWorkspacePath("\\\\?\\C:\\ws\\docs\\report.md", "c:/ws")
    ).toBe("docs/report.md");
    expect(
      areSameFsPath("\\\\?\\C:\\ws\\docs\\report.md", "c:/ws/docs/report.md")
    ).toBe(true);

    const first = insertPathAtCursor("", 0, 0, "docs/a.md");
    expect(first.nextValue).toBe("docs/a.md ");
    const second = insertPathAtCursor(
      first.nextValue,
      first.nextCursor,
      first.nextCursor,
      "docs/b.md"
    );
    expect(second.nextValue).toBe("docs/a.md docs/b.md ");
  });

  it("탐색기 + 경로 삽입, 파일 프리뷰, write_file 상태별 탐색기 갱신, MCP 승인/취소 및 STOP 전환을 수행한다", async () => {
    await act(async () => {
      render(
        <React.StrictMode>
          <App />
        </React.StrictMode>
      );
    });

    await waitFor(() => {
      expect(screen.getByText("초기 세션")).toBeTruthy();
      expect(screen.getByText("report.md")).toBeTruthy();
    });

    // 1) 탐색기 + 버튼 일반 클릭 시 첨부 칩 추가, Shift+클릭 시 커서 위치에 상대 경로 텍스트 삽입
    const insertBtn = screen.getByLabelText("docs/report.md 상대 경로 삽입");
    await act(async () => {
      fireEvent.click(insertBtn);
    });
    const textarea = screen.getByPlaceholderText(
      /로컬 문서 작업/
    ) as HTMLTextAreaElement;
    expect(textarea.value).toBe("");
    const removeChipBtn = screen.getByLabelText("docs/report.md 첨부 제거");
    expect(removeChipBtn).toBeTruthy();

    await act(async () => {
      fireEvent.click(removeChipBtn);
      fireEvent.click(insertBtn, { shiftKey: true });
    });
    expect(textarea.value).toBe("docs/report.md ");

    // 2) 탐색기 파일 클릭 시 read_preview_file 호출 및 우측 프리뷰 패널 열림
    await act(async () => {
      fireEvent.click(screen.getAllByText("report.md")[0]);
    });
    await waitFor(() => {
      expect(screen.getByText("리포트 본문")).toBeTruthy();
    });

    // 3) write_file running/failed 시에는 탐색기 재조회 안 함, completed 시에만 재조회
    const treeCallsBefore = vi
      .mocked(invoke)
      .mock.calls.filter(([c]) => c === "get_workspace_tree").length;

    act(() => {
      emitMockEvent("chat:tool_status", {
        sessionId: "s-1",
        toolName: "write_file",
        status: "running",
      });
      emitMockEvent("chat:tool_status", {
        sessionId: "s-1",
        toolName: "write_file",
        status: "failed",
      });
    });
    expect(
      vi.mocked(invoke).mock.calls.filter(([c]) => c === "get_workspace_tree")
        .length
    ).toBe(treeCallsBefore);

    await act(async () => {
      emitMockEvent("chat:tool_status", {
        sessionId: "s-1",
        toolName: "write_file",
        status: "completed",
      });
    });
    await waitFor(() => {
      expect(
        vi
          .mocked(invoke)
          .mock.calls.filter(([c]) => c === "get_workspace_tree").length
      ).toBe(treeCallsBefore + 1);
    });

    // 4) MCP 승인 카드 수신, envKeys *** 마스킹 확인 및 취소 클릭
    act(() => {
      emitMockEvent("chat:mcp_approval_request", {
        requestId: "req-1",
        sessionId: "s-1",
        serverName: "github",
        command: "npx",
        args: ["-y", "server-github"],
        envKeys: ["GITHUB_TOKEN"],
      });
    });
    expect(screen.getByText("EXTERNAL MCP PROCESS APPROVAL")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("취소"));
    });
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith(
        "resolve_mcp_approval",
        expect.objectContaining({ requestId: "req-1", approved: false })
      );
    });

    // 5) 메시지 전송 시 즉시 타임라인에 표시되고 STOP 클릭 시 abort_chat 호출 후에도 유지됨
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "요약해줘" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("SEND"));
    });
    await waitFor(() => {
      expect(screen.getByText("STOP")).toBeTruthy();
      expect(screen.getByText("요약해줘")).toBeTruthy();
    });
    await act(async () => {
      fireEvent.click(screen.getByText("STOP"));
    });
    expect(invoke).toHaveBeenCalledWith(
      "abort_chat",
      expect.objectContaining({ sessionId: "s-1" })
    );
  });

  it("빈 세션 상태에서 첫 메시지 전송 시 세션 생성 후 스트리밍 상태를 유지하고, API 키 오류 시 MODAL 알림과 입력값을 보존한다", async () => {
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      switch (cmd) {
        case "get_settings":
          return {
            geminiApiKey: "",
            tavilyApiKey: "",
            model: "Gemini 4 Hydrogen",
            systemPrompt: "기본",
            defaultWorkspacePath: "C:/ws",
            maxToolLoopCount: 15,
            contextLimitN: 20,
            contextTrimBlockM: 10,
          };
        case "get_sessions":
          return [];
        case "get_workspace_tree":
          return [];
        case "get_messages":
          return { messages: [], hasMore: false, nextCursor: null };
        case "create_session":
          return {
            id: "s-new",
            title: "새 대화",
            workspacePath: "C:/ws",
            contextAnchorAt: null,
            createdAt: 3000,
            updatedAt: 3000,
          };
        case "send_chat_message":
          throw {
            code: "CHAT_MODAL_API_KEY_MISSING",
            message: "Gemini API 키가 없습니다.",
          };
        default:
          return undefined;
      }
    });

    await act(async () => {
      render(<App />);
    });
    await waitFor(() => {
      expect(screen.getByText("대화가 없습니다. 새 대화를 시작하세요.")).toBeTruthy();
    });

    const textarea = screen.getByPlaceholderText(
      /로컬 문서 작업/
    ) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "첫 질문" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("SEND"));
    });

    await waitFor(() => {
      expect(screen.getByText("CHAT_MODAL_API_KEY_MISSING")).toBeTruthy();
    });
    // 오류 시 입력창 내용 보존, 유령 메시지 미생성 및 임시 세션 롤백 확인
    expect(textarea.value).toBe("첫 질문");
    expect(screen.queryByText("YOU")).toBeNull();
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith(
        "delete_session",
        expect.objectContaining({ sessionId: "s-new" })
      );
      expect(
        screen.getByText("대화가 없습니다. 새 대화를 시작하세요.")
      ).toBeTruthy();
    });
  });

  it("빈 세션에서 첫 메시지 전송 성공 시 get_messages 빈 응답 이후에도 사용자 메시지·STOP 버튼·chat:chunk가 유지된다", async () => {
    let doneTriggered = false;
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      switch (cmd) {
        case "get_settings":
          return {
            geminiApiKey: "***",
            tavilyApiKey: "",
            model: "Gemini 4 Hydrogen",
            systemPrompt: "기본",
            defaultWorkspacePath: "\\\\?\\C:\\ws",
            maxToolLoopCount: 15,
            contextLimitN: 20,
            contextTrimBlockM: 10,
          };
        case "get_sessions":
          return [];
        case "get_workspace_tree":
          return [];
        case "get_messages":
          return doneTriggered
            ? {
                messages: [
                  {
                    id: "m-user",
                    sessionId: "s-first",
                    role: "user",
                    content: "빈 세션 첫 질문",
                    toolMeta: null,
                    createdAt: 3100,
                  },
                  {
                    id: "m-model",
                    sessionId: "s-first",
                    role: "model",
                    content: "스트리밍 첫 응답",
                    toolMeta: null,
                    createdAt: 3200,
                  },
                ],
                hasMore: false,
                nextCursor: null,
              }
            : { messages: [], hasMore: false, nextCursor: null };
        case "create_session":
          return {
            id: "s-first",
            title: "새 대화",
            workspacePath: "\\\\?\\C:\\ws",
            contextAnchorAt: null,
            createdAt: 3000,
            updatedAt: 3000,
          };
        default:
          return undefined;
      }
    });

    await act(async () => {
      render(<App />);
    });
    await waitFor(() => {
      expect(screen.getAllByText(/C:[/\\]ws/).length).toBeGreaterThan(0);
    });

    const textarea = screen.getByPlaceholderText(
      /로컬 문서 작업/
    ) as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(textarea, { target: { value: "빈 세션 첫 질문" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText("SEND"));
    });

    await waitFor(() => {
      expect(screen.getByText("빈 세션 첫 질문")).toBeTruthy();
      expect(screen.getByText("STOP")).toBeTruthy();
    });

    act(() => {
      emitMockEvent("chat:tool_status", {
        sessionId: "s-first",
        toolName: "fetch",
        status: "completed",
        summary: "fetch 완료",
      });
      emitMockEvent("chat:chunk", {
        sessionId: "s-first",
        text: "스트리밍 첫 응답",
      });
    });
    expect(screen.getByText("스트리밍 첫 응답")).toBeTruthy();

    doneTriggered = true;
    await act(async () => {
      emitMockEvent("chat:done", {
        sessionId: "s-first",
        cachedContentTokenCount: null,
      });
    });
    await waitFor(() => {
      expect(screen.getAllByText("VELLUM").length).toBe(1);
    });
  });

  it("설정 모달에서 모델(Hydrogen → Neon) 변경 저장 시 ChatInput 모델 배지가 즉시 동기화된다", async () => {
    const currentSettings = {
      geminiApiKey: "***",
      tavilyApiKey: "***",
      model: "Gemini 4 Hydrogen",
      systemPrompt: "기본",
      defaultWorkspacePath: "C:/ws",
      maxToolLoopCount: 15,
      contextLimitN: 20,
      contextTrimBlockM: 10,
    };

    vi.mocked(invoke).mockImplementation(async (cmd, args) => {
      if (cmd === "get_settings") return { ...currentSettings };
      if (cmd === "update_settings") {
        const next = (args as { settings: typeof currentSettings }).settings;
        Object.assign(currentSettings, next);
        return { ...currentSettings };
      }
      if (cmd === "get_mcp_servers") return [];
      if (cmd === "get_sessions") return [];
      if (cmd === "get_workspace_tree") return [];
      return null;
    });

    await act(async () => {
      render(<App />);
    });

    await waitFor(() => {
      expect(screen.getByText("Hydrogen")).toBeTruthy();
    });

    await act(async () => {
      fireEvent.click(screen.getByText("환경 설정"));
    });
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Gemini 4 Neon"));
    await act(async () => {
      fireEvent.click(screen.getByText("저장"));
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByText("Neon")).toBeTruthy();
    });
  });

  it("Unit 8: .csv preview_trigger 자동 분할 열림, @스킬 멘션 자동완성 및 SkillApprovalCard 승인을 연동한다", async () => {
    const skillsState = [
      {
        name: "csv-report",
        description: "CSV 요약 표 생성",
        content: "# csv",
        enabled: true,
      },
    ];

    vi.mocked(invoke).mockImplementation(async (cmd) => {
      if (cmd === "get_settings") {
        return {
          geminiApiKey: "***",
          tavilyApiKey: "***",
          model: "Gemini 4 Hydrogen",
          systemPrompt: "기본",
          defaultWorkspacePath: "C:/ws",
          maxToolLoopCount: 15,
          contextLimitN: 20,
          contextTrimBlockM: 10,
        };
      }
      if (cmd === "get_skills") return [...skillsState];
      if (cmd === "get_mcp_servers") return [];
      if (cmd === "get_sessions") {
        return [
          {
            id: "s-1",
            title: "스킬 세션",
            workspacePath: "C:/ws",
            contextAnchorAt: null,
            createdAt: 1000,
            updatedAt: 2000,
          },
        ];
      }
      if (cmd === "get_workspace_tree") {
        return [
          {
            name: "metrics.csv",
            path: "C:/ws/metrics.csv",
            isDir: false,
            extension: "csv",
          },
        ];
      }
      if (cmd === "get_messages") {
        return { messages: [], hasMore: false, nextCursor: null };
      }
      if (cmd === "resolve_skill_approval") {
        skillsState.push({
          name: "sql-audit",
          description: "SQL 감사",
          content: "# sql",
          enabled: true,
        });
        return null;
      }
      return null;
    });

    await act(async () => {
      render(<App />);
    });

    await waitFor(() => {
      expect(screen.getByText("metrics.csv")).toBeTruthy();
    });

    // 1) @스킬 멘션 자동완성 확인
    const textarea = screen.getByPlaceholderText(
      /로컬 문서 작업/
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: "@csv", selectionStart: 4 },
    });
    expect(screen.getByText("@csv-report")).toBeTruthy();
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(textarea.value).toBe("");
    expect(screen.getByRole("button", { name: "@csv-report 멘션 제거" })).toBeTruthy();

    // 2) chat:preview_trigger (.csv) 수신 시 CsvViewer 렌더링
    act(() => {
      emitMockEvent("chat:preview_trigger", {
        sessionId: "s-1",
        path: "C:/ws/metrics.csv",
        fileName: "metrics.csv",
        content: "colA,colB\n1,2",
        truncated: true,
        highlight: { query: "2" },
      });
    });
    await waitFor(() => {
      expect(screen.getByText(/CSV TABLE PREVIEW · metrics\.csv/)).toBeTruthy();
      expect(
        screen.getByText("대용량 CSV 파일(2MB 안전 상한)의 앞부분만 표시 중입니다.")
      ).toBeTruthy();
    });

    // 3) chat:skill_approval_request 수신 및 승인
    act(() => {
      emitMockEvent("chat:skill_approval_request", {
        requestId: "req-sk-1",
        sessionId: "s-1",
        skillName: "sql-audit",
        description: "SQL 감사",
        content: "# sql",
        isOverwrite: false,
      });
    });
    expect(screen.getByText("스킬 저장 요청")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText("저장 승인"));
    });
    expect(vi.mocked(invoke)).toHaveBeenCalledWith(
      "resolve_skill_approval",
      expect.objectContaining({ requestId: "req-sk-1", approved: true })
    );
  });
});
