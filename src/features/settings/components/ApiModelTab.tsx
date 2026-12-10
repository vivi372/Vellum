// 설정 모달 - API 키, 모델 선택 및 정적 시스템 프롬프트 탭

import type React from "react";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { AppSettings } from "../types/settings";

const MODEL_OPTIONS: Array<{
  id: AppSettings["model"];
  badge: string;
  quota: string;
  desc: string;
}> = [
  {
    id: "Gemini 4 Hydrogen",
    badge: "경량 기본",
    quota: "RPM 1K · TPM 2M · RPD 10K",
    desc: "빠른 로컬 문서 편집 및 일상 워크플로우",
  },
  {
    id: "Gemini 4 Neon",
    badge: "플래그쉽",
    quota: "RPM 1K · TPM 2M · RPD 무제한",
    desc: "심층 리서치 · 복잡한 아키텍처 설계",
  },
];

interface ModelOptionCardProps {
  option: (typeof MODEL_OPTIONS)[number];
  selected: boolean;
  onSelect: (modelId: AppSettings["model"]) => void;
}

const ModelOptionCard: React.FC<ModelOptionCardProps> = ({
  option,
  selected,
  onSelect,
}) => {
  const cardClass = selected
    ? "bg-[var(--v-paper)] border-[var(--v-accent)]"
    : "bg-[var(--v-canvas)] border-[var(--v-border)] hover:border-[var(--v-border-hover)]";
  const badgeClass = selected
    ? "border-[var(--v-accent)] text-[var(--v-accent)] bg-[var(--v-accent-tint)]"
    : "border-[var(--v-border)] text-[var(--v-muted)]";

  return (
    <button
      type="button"
      onClick={() => onSelect(option.id)}
      className={`text-left p-3.5 border rounded-none transition-colors duration-150 ${cardClass}`}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[13.5px] font-semibold text-[var(--v-ink)]">
          {option.id}
        </span>
        <span
          className={`font-mono text-[10px] px-1.5 py-0.5 border rounded-none ${badgeClass}`}
        >
          {option.badge}
        </span>
      </div>
      <div className="font-mono text-[10.5px] text-[var(--v-muted)] mb-1.5">
        {option.quota}
      </div>
      <div className="text-[12px] text-[var(--v-ink-body)]">{option.desc}</div>
    </button>
  );
};

interface ApiModelTabProps {
  draft: AppSettings;
  onPatchDraft: (patch: Partial<AppSettings>) => void;
}

/**
 * Gemini/Tavily API 키(마스킹 유지/교체), 주력 모델 선택 및 정적 시스템 프롬프트 편집 탭입니다.
 */
export const ApiModelTab: React.FC<ApiModelTabProps> = ({
  draft,
  onPatchDraft,
}) => {
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showTavilyKey, setShowTavilyKey] = useState(false);

  return (
    <>
      <div className="space-y-4">
        <div>
          <label
            htmlFor="vellum-gemini-key"
            className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5"
          >
            Gemini API Key (Antigravity 분리 프로젝트 전용)
          </label>
          <div className="flex border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] bg-[var(--v-paper)] rounded-none transition-colors duration-150">
            <input
              id="vellum-gemini-key"
              type={showGeminiKey ? "text" : "password"}
              value={draft.geminiApiKey ?? ""}
              onChange={(e) => onPatchDraft({ geminiApiKey: e.target.value })}
              placeholder="AIzaSy..."
              className="flex-1 px-3 py-2 text-[13px] font-mono text-[var(--v-ink)] placeholder:text-[var(--v-faint)] bg-transparent outline-none"
            />
            <button
              type="button"
              onClick={() => setShowGeminiKey((v) => !v)}
              className="px-3 border-l border-[var(--v-border)] rounded-none text-[var(--v-muted)] hover:text-[var(--v-ink)]"
              aria-label="Gemini API 키 표시 전환"
            >
              {showGeminiKey ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <p className="mt-1 text-[11.5px] text-[var(--v-muted)]">
            로컬 저장소(tauri-plugin-store)에 보관되며 Rust 백엔드만 직접 참조합니다. (`***` 유지 시 기존 키 보존)
          </p>
        </div>

        <div>
          <label
            htmlFor="vellum-tavily-key"
            className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5"
          >
            Tavily Search API Key (내장 web_search 전용)
          </label>
          <div className="flex border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] bg-[var(--v-paper)] rounded-none transition-colors duration-150">
            <input
              id="vellum-tavily-key"
              type={showTavilyKey ? "text" : "password"}
              value={draft.tavilyApiKey ?? ""}
              onChange={(e) => onPatchDraft({ tavilyApiKey: e.target.value })}
              placeholder="tvly-..."
              className="flex-1 px-3 py-2 text-[13px] font-mono text-[var(--v-ink)] placeholder:text-[var(--v-faint)] bg-transparent outline-none"
            />
            <button
              type="button"
              onClick={() => setShowTavilyKey((v) => !v)}
              className="px-3 border-l border-[var(--v-border)] rounded-none text-[var(--v-muted)] hover:text-[var(--v-ink)]"
              aria-label="Tavily API 키 표시 전환"
            >
              {showTavilyKey ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <p className="mt-1 text-[11.5px] text-[var(--v-muted)]">
            무료 티어 월 1,000건 한도. 미설정 상태에서도 캐시 Prefix 유지를 위해 도구 스키마는 고정됩니다.
          </p>
        </div>
      </div>

      <div className="pt-4 border-t border-[var(--v-border)]">
        <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-2.5">
          주력 Gemini 4 모델 선택
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {MODEL_OPTIONS.map((m) => (
            <ModelOptionCard
              key={m.id}
              option={m}
              selected={draft.model === m.id}
              onSelect={(modelId) => onPatchDraft({ model: modelId })}
            />
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-[var(--v-border)]">
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="vellum-system-prompt"
            className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]"
          >
            정적 시스템 프롬프트 (Static System Instruction)
          </label>
          <span className="font-mono text-[10px] text-[var(--v-emerald)] bg-[var(--v-emerald-bg)] border border-[var(--v-emerald-border)] px-1.5 py-0.5 rounded-none">
            IMPLICIT CACHING PROTECTED
          </span>
        </div>
        <textarea
          id="vellum-system-prompt"
          rows={4}
          value={draft.systemPrompt}
          onChange={(e) => onPatchDraft({ systemPrompt: e.target.value })}
          className="w-full p-3 bg-[var(--v-paper)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none text-[13px] leading-relaxed text-[var(--v-ink)] outline-none resize-y transition-colors duration-150"
        />
        <p className="mt-1.5 text-[11.5px] text-[var(--v-muted)]">
          암시적 캐싱 Prefix 일치율을 유지하기 위해 현재 시각·작업 폴더 경로 등 동적 변수는 포함하지 마세요.
        </p>
      </div>
    </>
  );
};
