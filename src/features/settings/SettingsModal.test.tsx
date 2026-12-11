// Unit 7 SettingsModal 3개 탭(API/모델, 에이전트/토큰, 외부 MCP) 단위 테스트

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { registerErrorNotifier } from "../../shared/api/tauriClient";
import { SettingsModal } from "./SettingsModal";
import { parseAndValidateMcpConfigList } from "./helpers/mcpConfigHelper";
import type { AppSettings } from "./types/settings";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

const BASE_SETTINGS: AppSettings = {
  geminiApiKey: "***",
  tavilyApiKey: "***",
  model: "Gemini 4 Hydrogen",
  systemPrompt: "정적 프롬프트",
  defaultWorkspacePath: "C:/ws",
  maxToolLoopCount: 15,
  contextLimitN: 20,
  contextTrimBlockM: 10,
};

describe("SettingsModal & parseAndValidateMcpConfigList", () => {
  it("3개 탭을 전환하며 모델 변경 저장 시 *** API 키를 보존한 채 onSaveSettings를 호출한다", async () => {
    const onClose = vi.fn();
    const onSaveSettings = vi.fn().mockResolvedValue({
      ...BASE_SETTINGS,
      model: "Gemini 4 Neon",
    });

    render(
      <SettingsModal
        isOpen={true}
        darkMode={false}
        settings={BASE_SETTINGS}
        saving={false}
        mcpServers={[
          { serverName: "github", enabled: true, tools: ["create_issue"] },
        ]}
        mcpConnecting={false}
        onClose={onClose}
        onSaveSettings={onSaveSettings}
        onConnectMcp={vi.fn()}
        onToggleMcp={vi.fn()}
      />
    );

    // 1) API 및 모델 탭: Neon 선택
    fireEvent.click(screen.getByText("Gemini 4 Neon"));

    // 2) 에이전트 및 토큰 제어 탭 전환
    fireEvent.click(screen.getByText("에이전트 및 토큰 제어"));
    const nInput = screen.getByLabelText("텍스트 대화 상한 (N)") as HTMLInputElement;
    fireEvent.change(nInput, { target: { value: "30" } });

    // 3) 저장 클릭 시 드래프트 전달 및 모달 닫힘 확인
    await act(async () => {
      fireEvent.click(screen.getByText("저장"));
    });

    expect(onSaveSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        geminiApiKey: "***",
        tavilyApiKey: "***",
        model: "Gemini 4 Neon",
        contextLimitN: 30,
      })
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("외부 MCP 서버 관리 탭에서 ON/OFF 토글 및 다중 mcpServers JSON 등록을 처리한다", async () => {
    const onConnectMcp = vi.fn().mockResolvedValue({
      serverName: "fs",
      enabled: true,
      tools: ["read_file"],
    });
    const onToggleMcp = vi.fn().mockResolvedValue({
      serverName: "github",
      enabled: false,
      tools: [],
    });

    render(
      <SettingsModal
        isOpen={true}
        darkMode={false}
        settings={BASE_SETTINGS}
        saving={false}
        mcpServers={[
          { serverName: "github", enabled: true, tools: ["create_issue"] },
        ]}
        mcpConnecting={false}
        onClose={vi.fn()}
        onSaveSettings={vi.fn()}
        onConnectMcp={onConnectMcp}
        onToggleMcp={onToggleMcp}
      />
    );

    fireEvent.click(screen.getByText("외부 MCP 서버 관리"));
    expect(screen.getByText("github")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText("ON"));
    });
    expect(onToggleMcp).toHaveBeenCalledWith("github", false);

    const textarea = screen.getByLabelText("STDIO MCP JSON 설정 편집기");
    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify({
          mcpServers: {
            fs: { command: "npx", args: ["-y", "server-fs"] },
          },
        }),
      },
    });

    await act(async () => {
      fireEvent.click(screen.getByText("JSON 저장 및 적용"));
    });
    expect(onConnectMcp).toHaveBeenCalledWith({
      serverName: "fs",
      command: "npx",
      args: ["-y", "server-fs"],
      env: {},
    });
  });

  it("parseAndValidateMcpConfigList가 단일 및 다중 mcpServers JSON을 모두 검증한다", () => {
    const single = parseAndValidateMcpConfigList(
      JSON.stringify({ serverName: "git", command: "uvx", args: ["mcp-git"] })
    );
    expect(single).toHaveLength(1);
    expect(single[0]?.serverName).toBe("git");

    const multi = parseAndValidateMcpConfigList(
      JSON.stringify({
        mcpServers: {
          a: { command: "node", args: ["a.js"] },
          b: { command: "node", args: ["b.js"], env: { KEY: "val" } },
        },
      })
    );
    expect(multi).toHaveLength(2);
    expect(multi[1]?.env).toEqual({ KEY: "val" });
  });

  it("AgentTokenTab에서 M >= N, 음수, 0 등 경계값 오류 시 SETTINGS_MODAL_INVALID_CONFIG를 알리고 모달을 유지한다", async () => {
    const notifier = vi.fn();
    registerErrorNotifier(notifier);
    const onSaveSettings = vi.fn().mockResolvedValue(BASE_SETTINGS);
    const onClose = vi.fn();

    try {
      render(
        <SettingsModal
          isOpen={true}
          darkMode={false}
          settings={BASE_SETTINGS}
          saving={false}
          mcpServers={[]}
          mcpConnecting={false}
          onClose={onClose}
          onSaveSettings={onSaveSettings}
          onConnectMcp={vi.fn()}
          onToggleMcp={vi.fn()}
        />
      );

      fireEvent.click(screen.getByText("에이전트 및 토큰 제어"));

      const inputN = screen.getByLabelText("텍스트 대화 상한 (N)") as HTMLInputElement;
      const inputM = screen.getByLabelText("블록 트리밍 단위 (M)") as HTMLInputElement;

      fireEvent.change(inputN, { target: { value: "0" } });
      expect(inputN.value).toBe("0");
      await act(async () => {
        fireEvent.click(screen.getByText("저장"));
      });
      expect(notifier).toHaveBeenCalledWith(
        "MODAL",
        expect.objectContaining({ code: "SETTINGS_MODAL_INVALID_CONFIG" })
      );
      expect(onSaveSettings).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.change(inputN, { target: { value: "-5" } });
      await act(async () => {
        fireEvent.click(screen.getByText("저장"));
      });
      expect(onSaveSettings).not.toHaveBeenCalled();

      fireEvent.change(inputN, { target: { value: "10" } });
      fireEvent.change(inputM, { target: { value: "10" } });
      await act(async () => {
        fireEvent.click(screen.getByText("저장"));
      });
      expect(onSaveSettings).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      registerErrorNotifier(null);
    }
  });

  it("ExternalMcpTab에서 잘못된 JSON 차단, 연결 실패 복구 및 성공 후 env 평문 초기화를 수행한다", async () => {
    const onConnectMcp = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        serverName: "sec",
        enabled: true,
        tools: ["ping"],
      });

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
        onConnectMcp={onConnectMcp}
        onToggleMcp={vi.fn()}
      />
    );

    fireEvent.click(screen.getByText("외부 MCP 서버 관리"));
    const textarea = screen.getByLabelText(
      "STDIO MCP JSON 설정 편집기"
    ) as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: "{bad json" } });
    await act(async () => {
      fireEvent.click(screen.getByText("JSON 저장 및 적용"));
    });
    expect(onConnectMcp).not.toHaveBeenCalled();

    fireEvent.change(textarea, {
      target: { value: JSON.stringify({ serverName: "no-cmd" }) },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("JSON 저장 및 적용"));
    });
    expect(onConnectMcp).not.toHaveBeenCalled();

    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify({
          serverName: "sec",
          command: "npx",
          args: [],
          env: { SECRET_TOKEN: "super-secret" },
        }),
      },
    });
    await act(async () => {
      fireEvent.click(screen.getByText("JSON 저장 및 적용"));
    });
    expect(screen.getByText("'sec' 서버 연결에 실패했습니다.")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText("JSON 저장 및 적용"));
    });
    expect(textarea.value).toBe("");
  });

  it("ApiModelTab에서 원문 API 키를 password 기본 마스킹으로 바인딩하고 보이기 토글 시 평문으로 노출한다", () => {
    const rawSettings: AppSettings = {
      ...BASE_SETTINGS,
      geminiApiKey: "AIza-real-gemini-key",
      tavilyApiKey: "tvly-real-tavily-key",
    };

    render(
      <SettingsModal
        isOpen={true}
        darkMode={false}
        settings={rawSettings}
        saving={false}
        mcpServers={[]}
        mcpConnecting={false}
        onClose={vi.fn()}
        onSaveSettings={vi.fn()}
        onConnectMcp={vi.fn()}
        onToggleMcp={vi.fn()}
      />
    );

    const geminiInput = screen.getByLabelText(
      /Gemini API Key/
    ) as HTMLInputElement;
    const tavilyInput = screen.getByLabelText(
      /Tavily Search API Key/
    ) as HTMLInputElement;

    expect(geminiInput.value).toBe("AIza-real-gemini-key");
    expect(geminiInput.type).toBe("password");
    expect(tavilyInput.value).toBe("tvly-real-tavily-key");
    expect(tavilyInput.type).toBe("password");

    fireEvent.click(screen.getByLabelText("Gemini API 키 표시 전환"));
    fireEvent.click(screen.getByLabelText("Tavily API 키 표시 전환"));

    expect(geminiInput.type).toBe("text");
    expect(tavilyInput.type).toBe("text");
  });
});
