// 상단 글로벌 Workspace & Telemetry 바 컴포넌트

import type React from "react";
import { useState } from "react";
import {
  Folder,
  Menu,
  Moon,
  PanelRight,
  PanelRightClose,
  Sun,
} from "lucide-react";
import { VellumLogo, VellumMark } from "../../shared/components/VellumBrand";
import { shortenWorkspacePath } from "./helpers/pathHelper";

interface WorkspaceBarProps {
  darkMode: boolean;
  workspacePath: string | null;
  modelName: string;
  cachedContentTokenCount: number;
  contextLimitN: number;
  contextTrimBlockM: number;
  previewOpen: boolean;
  previewTabCount: number;
  isPickingWorkspace?: boolean;
  onToggleSidebarMobile: () => void;
  onToggleDarkMode: () => void;
  onPickWorkspace: () => void;
  onTogglePreview: () => void;
}

/**
 * 상단 글로벌 헤더(활성 작업 폴더 표시·변경, 모델·캐시 지표, 프리뷰 패널 토글)입니다.
 */
export const WorkspaceBar: React.FC<WorkspaceBarProps> = ({
  darkMode,
  workspacePath,
  modelName,
  cachedContentTokenCount,
  contextLimitN,
  contextTrimBlockM,
  previewOpen,
  previewTabCount,
  isPickingWorkspace = false,
  onToggleSidebarMobile,
  onToggleDarkMode,
  onPickWorkspace,
  onTogglePreview,
}) => {
  const [cachePopoverOpen, setCachePopoverOpen] = useState(false);

  const shortWorkspace = workspacePath
    ? shortenWorkspacePath(workspacePath, 34)
    : "작업 폴더 미지정";
  const shortModel = modelName.includes("Neon") ? "Neon" : "Hydrogen";

  const previewBtnClass = previewOpen
    ? "bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] border-[var(--v-btn-primary-bg)]"
    : "bg-[var(--v-paper)] text-[var(--v-muted)] border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 hover:text-[var(--v-ink)]";

  const previewBadgeClass = previewOpen
    ? "bg-current/15 text-current"
    : "bg-[var(--v-subtle)] text-[var(--v-ink)]";

  return (
    <header className="h-11 bg-[var(--v-canvas)] border-b border-[var(--v-border)] px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 z-30">
      {/* 좌측: 모바일 사이드바 토글 + 브랜드 + 활성 작업 폴더 배지 */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebarMobile}
          className="md:hidden p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] border border-transparent hover:border-[var(--v-border)] rounded-none"
          aria-label="사이드바 열기"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center shrink-0">
          <VellumMark className="w-4 h-4 sm:hidden" darkMode={darkMode} />
          <VellumLogo
            className="hidden sm:block h-8 w-auto"
            darkMode={darkMode}
          />
        </div>

        <button
          type="button"
          onClick={onPickWorkspace}
          disabled={isPickingWorkspace}
          title={workspacePath ?? "작업 폴더 선택"}
          className="flex items-center gap-1.5 px-2 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 rounded-none font-mono text-[11px] text-[var(--v-ink)] min-w-0 max-w-[260px] transition-colors duration-150"
        >
          <Folder className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          <span className="truncate">{shortWorkspace}</span>
        </button>
      </div>

      {/* 우측: 테마 토글 + 모델 배지 + 캐시 텔레메트리 + 프리뷰 패널 토글 */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="flex items-center gap-1.5 px-2 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 rounded-none font-mono text-[10.5px] tracking-[0.04em] text-[var(--v-ink)] transition-colors duration-150"
          title={darkMode ? "라이트 모드로 전환" : "다크 모드로 전환"}
          aria-label={darkMode ? "라이트 모드로 전환" : "다크 모드로 전환"}
        >
          {darkMode ? (
            <Sun className="w-3.5 h-3.5 text-[#38BDF8]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--v-muted)]" />
          )}
          <span className="hidden sm:inline">{darkMode ? "DARK" : "LIGHT"}</span>
        </button>

        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none font-mono text-[11px] text-[var(--v-ink)]">
          <span className="w-1.5 h-1.5 bg-[var(--v-accent)] rounded-none" />
          <span className="hidden sm:inline">{modelName}</span>
          <span className="sm:hidden">{shortModel}</span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setCachePopoverOpen((v) => !v)}
            className="flex items-center gap-1.5 px-2 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 rounded-none font-mono text-[10.5px] tracking-[0.04em] text-[var(--v-emerald)] transition-colors duration-150"
            title="암시적 캐싱 적중 지표 상세 보기"
          >
            <span className="w-1.5 h-1.5 bg-[var(--v-emerald)] rounded-none" />
            <span className="hidden sm:inline">CACHED</span>
            <span>{cachedContentTokenCount.toLocaleString()}</span>
          </button>

          {cachePopoverOpen && (
            <div className="absolute right-0 mt-1 w-64 bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-3.5 z-40 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--v-border)]">
                <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)]">
                  IMPLICIT CACHE TELEMETRY
                </span>
                <span className="font-mono text-[10px] text-[var(--v-emerald)]">
                  ACTIVE
                </span>
              </div>
              <div className="space-y-1.5 font-mono text-[11.5px]">
                <div className="flex justify-between">
                  <span className="text-[var(--v-muted)]">
                    cachedContentTokens
                  </span>
                  <span className="text-[var(--v-ink)] font-medium">
                    {cachedContentTokenCount.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--v-muted)]">Checkpoint Rule</span>
                  <span className="text-[var(--v-ink)]">
                    N={contextLimitN} / M={contextTrimBlockM}
                  </span>
                </div>
              </div>
              <div className="pt-2 border-t border-[var(--v-border)] text-[11px] text-[var(--v-muted)] leading-snug">
                정적 시스템 프롬프트 및 정렬된 도구 배열 Prefix가 유지되고 있습니다.
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onTogglePreview}
          className={`flex items-center gap-1.5 px-2.5 py-1 border rounded-none font-mono text-[11px] transition-colors duration-150 ${previewBtnClass}`}
          title="우측 라이브 프리뷰 패널 토글"
        >
          {previewOpen ? (
            <PanelRightClose className="w-3.5 h-3.5" />
          ) : (
            <PanelRight className="w-3.5 h-3.5" />
          )}
          <span className="hidden md:inline">PREVIEW</span>
          {previewTabCount > 0 && (
            <span className={`text-[10px] px-1 rounded-none ${previewBadgeClass}`}>
              {previewTabCount}
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
