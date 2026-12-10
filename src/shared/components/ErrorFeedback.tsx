// UX 태그(TOAST / MODAL) 기반 전역 에러 피드백 UI 컴포넌트

import type React from "react";
import { ShieldAlert, X } from "lucide-react";
import type { InvokeError } from "../types/ipc";

interface ToastBannerProps {
  error: InvokeError | null;
  onDismiss: () => void;
}

/** `*_TOAST_*` 에러를 화면 우측 하단에 간결하게 표시하는 토스트 배너입니다. */
export const ToastBanner: React.FC<ToastBannerProps> = ({
  error,
  onDismiss,
}) => {
  if (!error) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-sm bg-[var(--v-paper)] border border-[var(--v-red)] rounded-none px-3.5 py-2.5 flex items-start gap-2.5 shadow-sm"
    >
      <ShieldAlert className="w-4 h-4 text-[var(--v-red)] shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-red)]">
          {error.code}
        </div>
        <p className="text-[12px] text-[var(--v-ink)] mt-0.5 break-words">
          {error.message}
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="알림 닫기"
        className="text-[var(--v-muted)] hover:text-[var(--v-ink)] p-0.5"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

interface ErrorModalProps {
  error: InvokeError | null;
  onClose: () => void;
  onOpenSettings?: () => void;
}

/** `*_MODAL_*` 치명적/설정 필요 에러를 모달로 표시합니다. */
export const ErrorModal: React.FC<ErrorModalProps> = ({
  error,
  onClose,
  onOpenSettings,
}) => {
  if (!error) {
    return null;
  }

  const isApiKeyError = error.code.includes("API_KEY");

  const handleOpenSettingsClick = () => {
    onClose();
    onOpenSettings?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-5">
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--v-border)]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[var(--v-red)]" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)]">
              {error.code}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="오류 모달 닫기"
            className="text-[var(--v-muted)] hover:text-[var(--v-ink)] p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[13px] leading-relaxed text-[var(--v-ink-body)] break-words">
          {error.message}
        </p>
        <div className="flex items-center justify-end gap-2 mt-5 pt-3 border-t border-[var(--v-border)]">
          {isApiKeyError && onOpenSettings && (
            <button
              type="button"
              onClick={handleOpenSettingsClick}
              className="px-3.5 py-1.5 text-[12px] font-medium bg-[var(--v-accent)] text-white rounded-none"
            >
              설정 열기
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-[12px] font-medium bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] hover:bg-[var(--v-btn-primary-hover)] rounded-none"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
};
