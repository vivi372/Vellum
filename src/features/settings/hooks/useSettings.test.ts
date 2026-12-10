// Unit 4 설정 API 래퍼, MCP JSON 파서 및 useSettings / useExternalMcp 훅 단위 테스트

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import {
  connectMcpServer,
  getSettings,
  toggleMcpServer,
  updateSettings,
} from "../api/settingsApi";
import { parseAndValidateMcpConfigJson } from "../helpers/mcpConfigHelper";
import { useExternalMcp } from "./useExternalMcp";
import { useSettings } from "./useSettings";
import type { AppSettings } from "../types/settings";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const BASE_SETTINGS: AppSettings = {
  geminiApiKey: "***",
  model: "Gemini 4 Hydrogen",
  systemPrompt: "기본 프롬프트",
  defaultWorkspacePath: "C:/workspace",
  maxToolLoopCount: 15,
  contextLimitN: 20,
  contextTrimBlockM: 10,
};

describe("settingsApi, mcpConfigHelper & hooks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getSettings와 updateSettings(void)가 traceId를 포함해 IPC를 호출한다", async () => {
    vi.mocked(invoke).mockResolvedValueOnce(BASE_SETTINGS);
    const loaded = await getSettings();
    expect(loaded).toEqual(BASE_SETTINGS);
    expect(invoke).toHaveBeenCalledWith(
      "get_settings",
      expect.objectContaining({ traceId: expect.any(String) })
    );

    vi.mocked(invoke).mockResolvedValueOnce(undefined);
    await expect(updateSettings(BASE_SETTINGS)).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith(
      "update_settings",
      expect.objectContaining({
        settings: BASE_SETTINGS,
        traceId: expect.any(String),
      })
    );
  });

  it("connectMcpServer와 toggleMcpServer가 올바른 camelCase 인자를 전달한다", async () => {
    vi.mocked(invoke).mockResolvedValueOnce({
      serverName: "github",
      enabled: true,
      tools: ["create_issue"],
    });

    const connected = await connectMcpServer({
      serverName: "github",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-github"],
      env: { GITHUB_TOKEN: "secret" },
    });
    expect(connected.tools).toEqual(["create_issue"]);
    expect(invoke).toHaveBeenCalledWith(
      "connect_mcp_server",
      expect.objectContaining({
        serverName: "github",
        command: "npx",
        traceId: expect.any(String),
      })
    );

    vi.mocked(invoke).mockResolvedValueOnce({
      serverName: "github",
      enabled: false,
      tools: [],
    });

    const toggled = await toggleMcpServer({
      serverName: "github",
      enabled: false,
    });
    expect(toggled.enabled).toBe(false);
    expect(invoke).toHaveBeenCalledWith(
      "toggle_mcp_server",
      expect.objectContaining({
        serverName: "github",
        enabled: false,
        traceId: expect.any(String),
      })
    );
  });

  it("parseAndValidateMcpConfigJson이 유효한 JSON과 누락·타입 불일치 오류를 정확히 구분한다", () => {
    const valid = parseAndValidateMcpConfigJson(
      JSON.stringify({
        serverName: "fs",
        command: "npx",
        args: ["-y", "server-fs"],
        env: { TOKEN: "abc" },
      })
    );
    expect(valid).toEqual({
      serverName: "fs",
      command: "npx",
      args: ["-y", "server-fs"],
      env: { TOKEN: "abc" },
    });

    expect(() => parseAndValidateMcpConfigJson("{bad json")).toThrow();
    expect(() =>
      parseAndValidateMcpConfigJson(JSON.stringify({ serverName: "", command: "npx" }))
    ).toThrow();
    expect(() =>
      parseAndValidateMcpConfigJson(JSON.stringify({ serverName: "fs" }))
    ).toThrow();
    expect(() =>
      parseAndValidateMcpConfigJson(
        JSON.stringify({ serverName: "fs", command: "npx", args: "not-array" })
      )
    ).toThrow();
    expect(() =>
      parseAndValidateMcpConfigJson(
        JSON.stringify({ serverName: "fs", command: "npx", env: { A: 123 } })
      )
    ).toThrow();
  });

  it("useSettings 훅이 설정 조회, 저장 후 재조회 및 오류 상태를 올바르게 관리한다", async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(BASE_SETTINGS)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ ...BASE_SETTINGS, model: "Gemini 4 Neon" });

    const { result } = renderHook(() => useSettings());

    await act(async () => {
      const loaded = await result.current.loadSettings();
      expect(loaded?.model).toBe("Gemini 4 Hydrogen");
    });
    expect(result.current.settings?.model).toBe("Gemini 4 Hydrogen");

    await act(async () => {
      const saved = await result.current.saveSettings({
        ...BASE_SETTINGS,
        model: "Gemini 4 Neon",
      });
      expect(saved?.model).toBe("Gemini 4 Neon");
    });
    expect(result.current.settings?.model).toBe("Gemini 4 Neon");
    expect(result.current.error).toBeNull();

    vi.mocked(invoke).mockRejectedValueOnce({
      code: "SETTINGS_MODAL_INVALID_CONFIG",
      message: "잘못된 설정",
    });
    await act(async () => {
      const failed = await result.current.saveSettings(BASE_SETTINGS);
      expect(failed).toBeNull();
    });
    expect(result.current.error).toBe("잘못된 설정");
  });

  it("useExternalMcp 훅이 JSON 연결, 서버 토글 및 잘못된 JSON 오류를 처리한다", async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce({
        serverName: "github",
        enabled: true,
        tools: ["create_issue"],
      })
      .mockResolvedValueOnce({
        serverName: "github",
        enabled: false,
        tools: [],
      });

    const { result } = renderHook(() => useExternalMcp());

    await act(async () => {
      const connected = await result.current.connectFromJson(
        JSON.stringify({
          serverName: "github",
          command: "npx",
          args: ["-y", "server-github"],
        })
      );
      expect(connected?.enabled).toBe(true);
    });
    expect(result.current.servers).toHaveLength(1);
    expect(result.current.servers[0]?.tools).toEqual(["create_issue"]);

    await act(async () => {
      const toggled = await result.current.toggleServer("github", false);
      expect(toggled?.enabled).toBe(false);
    });
    expect(result.current.servers[0]?.enabled).toBe(false);

    await act(async () => {
      const invalid = await result.current.connectFromJson("{bad json");
      expect(invalid).toBeNull();
    });
    expect(result.current.error).toBe("유효한 JSON 형식이 아닙니다.");
  });
});
