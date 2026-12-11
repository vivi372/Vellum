// 설정 모달 컨테이너 컴포넌트 (3개 탭 전환 및 드래프트 저장/취소 제어)

import type React from "react";
import { useEffect, useState } from "react";
import { BookMarked, Cpu, Plug, Sliders, X } from "lucide-react";
import { notifyInvokeError } from "../../shared/api/tauriClient";
import { VellumLogo } from "../../shared/components/VellumBrand";
import { AgentTokenTab } from "./components/AgentTokenTab";
import { ApiModelTab } from "./components/ApiModelTab";
import { ExternalMcpTab } from "./components/ExternalMcpTab";
import { SkillManagementTab } from "./components/SkillManagementTab";
import { validateSettingsDraft } from "./helpers/settingsValidationHelper";
import type {
  AppSettings,
  ConnectMcpServerRequest,
  McpServerStatusResponse,
} from "./types/settings";
import type { SaveSkillConfigRequest, SkillConfig } from "./types/skill";

type SettingsTabId = "api" | "agent" | "mcp" | "skill";

const SETTINGS_TABS: Array<{
  id: SettingsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "api", label: "API 및 모델", icon: Cpu },
  { id: "agent", label: "에이전트 및 토큰 제어", icon: Sliders },
  { id: "mcp", label: "외부 MCP 서버 관리", icon: Plug },
  { id: "skill", label: "스킬 관리", icon: BookMarked },
];

const FALLBACK_SETTINGS: AppSettings = {
  geminiApiKey: "",
  tavilyApiKey: "",
  model: "Gemini 4 Hydrogen",
  systemPrompt: "",
  defaultWorkspacePath: "",
  maxToolLoopCount: 15,
  contextLimitN: 20,
  contextTrimBlockM: 10,
};

interface SettingsTabButtonProps {
  tab: (typeof SETTINGS_TABS)[number];
  isActive: boolean;
  onSelect: (id: SettingsTabId) => void;
}

const SettingsTabButton: React.FC<SettingsTabButtonProps> = ({
  tab,
  isActive,
  onSelect,
}) => {
  const Icon = tab.icon;
  const tabClass = isActive
    ? "border-[var(--v-accent)] text-[var(--v-ink)] bg-[var(--v-paper)]"
    : "border-transparent text-[var(--v-muted)] hover:text-[var(--v-ink)]";

  return (
    <button
      type="button"
      onClick={() => onSelect(tab.id)}
      className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2.5 text-[12px] sm:text-[12.5px] font-medium border-b-2 rounded-none -mb-px whitespace-nowrap transition-colors duration-150 ${tabClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{tab.label}</span>
    </button>
  );
};

interface SettingsModalProps {
  isOpen: boolean;
  darkMode: boolean;
  settings: AppSettings | null;
  saving: boolean;
  mcpServers: McpServerStatusResponse[];
  mcpConnecting: boolean;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => Promise<AppSettings | null>;
  onConnectMcp: (
    request: ConnectMcpServerRequest
  ) => Promise<McpServerStatusResponse | null>;
  onToggleMcp: (
    serverName: string,
    enabled: boolean
  ) => Promise<McpServerStatusResponse | null>;
  onDeleteMcp?: (serverName: string) => Promise<boolean>;
  skills?: SkillConfig[];
  onToggleSkill?: (name: string) => Promise<SkillConfig | null>;
  onSaveSkill?: (payload: SaveSkillConfigRequest) => Promise<SkillConfig | null>;
  onDeleteSkill?: (name: string) => Promise<boolean>;
}

/**
 * API/모델, 에이전트/토큰 제어, 외부 MCP 서버 관리, 스킬 관리 4개 탭을 제공하는 설정 모달입니다.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  darkMode,
  settings,
  saving,
  mcpServers,
  mcpConnecting,
  onClose,
  onSaveSettings,
  onConnectMcp,
  onToggleMcp,
  onDeleteMcp,
  skills = [],
  onToggleSkill = async () => null,
  onSaveSkill = async () => null,
  onDeleteSkill = async () => false,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>("api");
  const [draft, setDraft] = useState<AppSettings>(
    settings ?? FALLBACK_SETTINGS
  );

  useEffect(() => {
    if (isOpen) {
      setDraft(settings ?? FALLBACK_SETTINGS);
    }
  }, [isOpen, settings]);

  if (!isOpen) {
    return null;
  }

  const handlePatchDraft = (patch: Partial<AppSettings>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveClick = async () => {
    const validationError = validateSettingsDraft(draft);
    if (validationError) {
      notifyInvokeError({
        code: "SETTINGS_MODAL_INVALID_CONFIG",
        message: validationError,
      });
      return;
    }

    const saved = await onSaveSettings(draft);
    if (saved) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Vellum 환경 설정"
    >
      <div className="bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden">
        {/* 모달 헤더 */}
        <div className="h-12 px-5 bg-[var(--v-paper)] border-b border-[var(--v-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <VellumLogo className="h-7 w-auto" darkMode={darkMode} />
            <span className="h-3.5 w-px bg-[var(--v-border)]" />
            <h2 className="font-mono text-[11.5px] uppercase tracking-[0.05em] font-medium text-[var(--v-ink)]">
              SETTINGS
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] hidden sm:inline">
              · TAURI-PLUGIN-STORE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] border border-transparent hover:border-[var(--v-border)] rounded-none transition-colors duration-150"
            aria-label="설정 모달 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 설정 탭 바 */}
        <div className="flex border-b border-[var(--v-border)] bg-[var(--v-canvas)] px-5 shrink-0 overflow-hidden">
          {SETTINGS_TABS.map((tab) => (
            <SettingsTabButton
              key={tab.id}
              tab={tab}
              isActive={activeTab === tab.id}
              onSelect={setActiveTab}
            />
          ))}
        </div>

        {/* 탭 본문 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === "api" && (
            <ApiModelTab draft={draft} onPatchDraft={handlePatchDraft} />
          )}
          {activeTab === "agent" && (
            <AgentTokenTab draft={draft} onPatchDraft={handlePatchDraft} />
          )}
          {activeTab === "mcp" && (
            <ExternalMcpTab
              servers={mcpServers}
              connecting={mcpConnecting}
              onConnectServer={onConnectMcp}
              onToggleServer={onToggleMcp}
              onDeleteServer={onDeleteMcp}
            />
          )}
          {activeTab === "skill" && (
            <SkillManagementTab
              skills={skills}
              onToggleSkill={onToggleSkill}
              onSaveSkill={onSaveSkill}
              onDeleteSkill={onDeleteSkill}
            />
          )}
        </div>

        {/* 모달 푸터 */}
        <div className="px-5 py-3 bg-[var(--v-paper)] border-t border-[var(--v-border)] flex items-center justify-between shrink-0">
          <span className="font-mono text-[11px] text-[var(--v-muted)]">
            Vellum · Tauri 2.0 Local Workbench
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12.5px] font-medium border border-[var(--v-border)] text-[var(--v-ink-body)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] rounded-none transition-colors duration-150"
            >
              닫기
            </button>
            {activeTab !== "mcp" && activeTab !== "skill" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveClick()}
                className="px-4 py-1.5 text-[12.5px] font-medium bg-[var(--v-btn-primary-bg)] hover:bg-[var(--v-btn-primary-hover)] text-[var(--v-btn-primary-text)] disabled:opacity-50 rounded-none transition-colors duration-150"
              >
                {saving ? "저장 중..." : "저장"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
