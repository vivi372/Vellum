// 설정 모달 - 체크포인트 컨텍스트(N/M), 도구 반복 상한 및 기본 작업 폴더 탭

import type React from "react";
import { open } from "@tauri-apps/plugin-dialog";
import type { AppSettings } from "../types/settings";

interface AgentTokenTabProps {
  draft: AppSettings;
  onPatchDraft: (patch: Partial<AppSettings>) => void;
}

/**
 * 체크포인트 기반 N/M 트리밍, Tool Calling 연속 상한(5~30) 및 기본 작업 폴더 설정 탭입니다.
 */
export const AgentTokenTab: React.FC<AgentTokenTabProps> = ({
  draft,
  onPatchDraft,
}) => {
  const handlePickDefaultFolder = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        defaultPath: draft.defaultWorkspacePath || undefined,
        title: "기본 작업 폴더 선택",
      });
      if (typeof selected === "string" && selected.trim()) {
        onPatchDraft({ defaultWorkspacePath: selected });
      }
    } catch {
      // 브라우저 테스트 등 Tauri 다이얼로그 미지원 환경에서는 무시합니다.
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--v-paper)] border border-[var(--v-border)] p-4 rounded-none space-y-4">
        <div>
          <h3 className="text-[13.5px] font-semibold text-[var(--v-ink)]">
            체크포인트 기반 컨텍스트 관리
          </h3>
          <p className="text-[12px] text-[var(--v-muted)] mt-0.5">
            도구 로그는 제외하고 텍스트 대화(user/model)만 유지하며, 상한 도달 시에만 블록 단위로 앞부분을 잘라 캐시 적중을 극대화합니다.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="vellum-context-n"
              className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5"
            >
              텍스트 대화 상한 (N)
            </label>
            <input
              id="vellum-context-n"
              type="number"
              min={2}
              max={100}
              value={Number.isNaN(draft.contextLimitN) ? "" : draft.contextLimitN}
              onChange={(e) =>
                onPatchDraft({
                  contextLimitN:
                    e.target.value === "" ? Number.NaN : Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[13px] text-[var(--v-ink)] outline-none transition-colors duration-150"
            />
          </div>
          <div>
            <label
              htmlFor="vellum-context-m"
              className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5"
            >
              블록 트리밍 단위 (M)
            </label>
            <input
              id="vellum-context-m"
              type="number"
              min={1}
              max={50}
              value={
                Number.isNaN(draft.contextTrimBlockM)
                  ? ""
                  : draft.contextTrimBlockM
              }
              onChange={(e) =>
                onPatchDraft({
                  contextTrimBlockM:
                    e.target.value === "" ? Number.NaN : Number(e.target.value),
                })
              }
              className="w-full px-3 py-2 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[13px] text-[var(--v-ink)] outline-none transition-colors duration-150"
            />
          </div>
        </div>
      </div>

      <div className="bg-[var(--v-paper)] border border-[var(--v-border)] p-4 rounded-none space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[13.5px] font-semibold text-[var(--v-ink)]">
              최대 Tool Calling 연속 횟수 상한
            </h3>
            <p className="text-[12px] text-[var(--v-muted)]">
              무한 루프 및 월간 크레딧 낭비 방지 (권장 15~20회, 최대 100회)
            </p>
          </div>
          <span className="font-mono text-[14px] font-semibold text-[var(--v-accent)]">
            {draft.maxToolLoopCount}회
          </span>
        </div>
        <input
          aria-label="최대 Tool Calling 연속 횟수 상한"
          type="range"
          min={5}
          max={100}
          value={draft.maxToolLoopCount}
          onChange={(e) =>
            onPatchDraft({ maxToolLoopCount: Number(e.target.value) })
          }
          className="w-full accent-[#4F46E5]"
        />
      </div>

      <div className="bg-[var(--v-paper)] border border-[var(--v-border)] p-4 rounded-none space-y-2.5">
        <label
          htmlFor="vellum-default-workspace"
          className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]"
        >
          기본 작업 폴더 (default_workspace_path)
        </label>
        <div className="flex gap-2">
          <input
            id="vellum-default-workspace"
            type="text"
            value={draft.defaultWorkspacePath}
            onChange={(e) =>
              onPatchDraft({ defaultWorkspacePath: e.target.value })
            }
            className="flex-1 px-3 py-2 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[12.5px] text-[var(--v-ink)] outline-none transition-colors duration-150"
          />
          <button
            type="button"
            onClick={() => void handlePickDefaultFolder()}
            className="px-3 py-2 text-[12px] font-medium text-[var(--v-ink)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-canvas)] bg-[var(--v-paper)] rounded-none transition-colors duration-150"
          >
            폴더 변경
          </button>
        </div>
        <p className="text-[11.5px] text-[var(--v-muted)]">
          새 채팅방(workspace_path가 NULL) 진입 시 대기 없이 즉시 연결되는 Path Guard 루트 경로입니다.
        </p>
      </div>
    </div>
  );
};
