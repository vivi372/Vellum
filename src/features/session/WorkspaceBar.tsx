// 상단 글로벌 Workspace & Telemetry 커스텀 타이틀바 컴포넌트

import type React from "react";
import { useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Menu,
  Minus,
  Moon,
  PanelRight,
  PanelRightClose,
  Square,
  Sun,
  X,
} from "lucide-react";
import { VellumLogo, VellumMark } from "../../shared/components/VellumBrand";

interface WorkspaceBarProps {
  darkMode: boolean;
  modelName: string;
  cachedContentTokenCount: number;
  contextLimitN: number;
  contextTrimBlockM: number;
  previewOpen: boolean;
  previewTabCount: number;
  onToggleSidebarMobile: () => void;
  onToggleDarkMode: () => void;
  onTogglePreview: () => void;
}

/**
 * 상단 글로벌 커스텀 타이틀바(드래그 이동, 테마 전환, 모델·캐시 지표, 프리뷰 토글, 창 제어)입니다.
 */
export const WorkspaceBar: React.FC<WorkspaceBarProps> = ({
  darkMode,
  modelName,
  cachedContentTokenCount,
  contextLimitN,
  contextTrimBlockM,
  previewOpen,
  previewTabCount,
  onToggleSidebarMobile,
  onToggleDarkMode,
  onTogglePreview,
}) => {
  const [cachePopoverOpen, setCachePopoverOpen] = useState(false);

  const shortModel = modelName.includes("Neon") ? "Neon" : "Hydrogen";

  const handleMinimize = () => {
    try {
      void getCurrentWindow().minimize();
    } catch {
      // 브라우저 테스트 등 Tauri 런타임 외부 환경에서는 무시합니다.
    }
  };

  const handleToggleMaximize = () => {
    try {
      void getCurrentWindow().toggleMaximize();
    } catch {
      // 브라우저 테스트 등 Tauri 런타임 외부 환경에서는 무시합니다.
    }
  };

  const handleCloseWindow = () => {
    try {
      void getCurrentWindow().close();
    } catch {
      // 브라우저 테스트 등 Tauri 런타임 외부 환경에서는 무시합니다.
    }
  };

  const previewBtnClass = previewOpen
    ? "bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] border-[var(--v-btn-primary-bg)]"
    : "bg-[var(--v-paper)] text-[var(--v-muted)] border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 hover:text-[var(--v-ink)]";

  const previewBadgeClass = previewOpen
    ? "bg-current/15 text-current"
    : "bg-[var(--v-subtle)] text-[var(--v-ink)]";

  return (
    <header
      data-tauri-drag-region
      className="h-11 bg-[var(--v-canvas)] border-b border-[var(--v-border)] pl-3 sm:pl-4 pr-0 flex items-center justify-between gap-3 shrink-0 z-30 select-none"
    >
      {/* 좌측: 모바일 사이드바 토글 + 브랜드 + 드래그 영역 */}
      <div
        data-tauri-drag-region
        className="flex-1 flex items-center gap-2.5 min-w-0 h-full"
      >
        <button
          type="button"
          onClick={onToggleSidebarMobile}
          className="md:hidden p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] border border-transparent hover:border-[var(--v-border)] rounded-none"
          aria-label="사이드바 열기"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div data-tauri-drag-region className="flex items-center shrink-0">
          <VellumMark className="w-4 h-4 sm:hidden" darkMode={darkMode} />
          <VellumLogo
            className="hidden sm:block h-8 w-auto"
            darkMode={darkMode}
          />
        </div>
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

        {/* 커스텀 타이틀바 창 제어 버튼 */}
        <div className="flex items-center h-11 ml-1 border-l border-[var(--v-border)]">
          <button
            type="button"
            onClick={handleMinimize}
            className="h-full w-10 flex items-center justify-center text-[var(--v-muted)] hover:text-[var(--v-ink)] hover:bg-[var(--v-subtle)] transition-colors duration-150"
            aria-label="창 최소화"
            title="최소화"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleMaximize}
            className="h-full w-10 flex items-center justify-center text-[var(--v-muted)] hover:text-[var(--v-ink)] hover:bg-[var(--v-subtle)] transition-colors duration-150"
            aria-label="창 최대화 또는 복원"
            title="최대화/복원"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleCloseWindow}
            className="h-full w-10 flex items-center justify-center text-[var(--v-muted)] hover:text-white hover:bg-[#DC2626] transition-colors duration-150"
            aria-label="창 닫기"
            title="닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
