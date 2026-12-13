// 중앙 채팅 입력창 및 스트리밍 중단(Stop) 버튼 컴포넌트

import type React from "react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ArrowUp, FileText, ListTodo, Sparkles, Square, X } from "lucide-react";
import {
  formatMessageWithAttachedFiles,
  insertPathAtCursor,
} from "../helpers/chatHelper";
import { PLAN_MENTION_OPTION } from "../helpers/skillMentionHelper";
import { useSkillMention } from "../hooks/useSkillMention";
import type { MentionItem } from "../types/plan";
import type { SkillMentionOption } from "../types/skillApproval";
import { SkillMentionPopover } from "./SkillMentionPopover";

export interface ChatSendOptions {
  planMode?: boolean;
  skills?: string[];
}

export interface ChatInputHandle {
  insertAtCursor: (text: string) => void;
  attachFile: (relativePath: string) => void;
  focus: () => void;
}

interface ChatInputProps {
  isStreaming: boolean;
  previewOpen: boolean;
  modelName: string;
  cachedContentTokenCount: number;
  disabled?: boolean;
  activeSkills?: SkillMentionOption[];
  onSend: (
    message: string,
    options?: ChatSendOptions
  ) => Promise<void> | void;
  onAbort: () => void;
}

interface MentionChipProps {
  mention: MentionItem;
  onRemove: (item: MentionItem) => void;
}

const MentionChip: React.FC<MentionChipProps> = ({ mention, onRemove }) => {
  const isPlan = mention.kind === "plan";
  const chipToneClass = isPlan
    ? "bg-[var(--v-accent-tint)] border-[var(--v-accent)]/40 text-[var(--v-accent)]"
    : "bg-[var(--v-subtle)] border-[var(--v-border)] text-[var(--v-ink)]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 border text-[11.5px] font-mono ${chipToneClass}`}
      title={mention.description}
    >
      {isPlan ? (
        <ListTodo className="w-3 h-3 shrink-0" />
      ) : (
        <Sparkles className="w-3 h-3 text-[var(--v-accent)] shrink-0" />
      )}
      <span>@{mention.name}</span>
      <button
        type="button"
        onClick={() => onRemove(mention)}
        aria-label={`@${mention.name} 멘션 제거`}
        className="opacity-70 hover:opacity-100"
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  );
};

/**
 * 커서 위치 기반 경로 삽입(`+` 버튼 연동), 모델·캐시 지표 표시, 전송/중단 전환을 제공하는 입력창입니다.
 */
export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(
  function ChatInput(
    {
      isStreaming,
      previewOpen,
      modelName,
      cachedContentTokenCount,
      disabled = false,
      activeSkills = [],
      onSend,
      onAbort,
    },
    ref
  ) {
    const [inputValue, setInputValue] = useState("");
    const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
    const [selectedMentions, setSelectedMentions] = useState<MentionItem[]>([]);
    const inputValueRef = useRef("");
    const attachedFilesRef = useRef<string[]>([]);
    const selectedMentionsRef = useRef<MentionItem[]>([]);
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const cursorPosRef = useRef<{ start: number; end: number }>({
      start: 0,
      end: 0,
    });

    useEffect(() => {
      inputValueRef.current = inputValue;
      const el = textareaRef.current;
      if (!el) {
        return;
      }
      el.style.height = "auto";
      const clamped = Math.min(Math.max(el.scrollHeight, 68), 220);
      el.style.height = `${clamped}px`;
    }, [inputValue]);

    useImperativeHandle(
      ref,
      () => ({
        insertAtCursor: (text: string) => {
          const current = inputValueRef.current;
          const { start, end } = cursorPosRef.current;
          const { nextValue, nextCursor } = insertPathAtCursor(
            current,
            start,
            end,
            text
          );
          inputValueRef.current = nextValue;
          cursorPosRef.current = { start: nextCursor, end: nextCursor };
          setInputValue(nextValue);

          requestAnimationFrame(() => {
            const el = textareaRef.current;
            if (el) {
              el.focus();
              el.setSelectionRange(nextCursor, nextCursor);
            }
          });
        },
        attachFile: (relativePath: string) => {
          const trimmed = relativePath.trim();
          if (!trimmed) {
            return;
          }
          setAttachedFiles((prev) => {
            if (prev.includes(trimmed)) {
              return prev;
            }
            const next = [...prev, trimmed];
            attachedFilesRef.current = next;
            return next;
          });
          requestAnimationFrame(() => {
            textareaRef.current?.focus();
          });
        },
        focus: () => {
          textareaRef.current?.focus();
        },
      }),
      []
    );

    const syncCursorFromEvent = (el: HTMLTextAreaElement) => {
      cursorPosRef.current = {
        start: el.selectionStart ?? 0,
        end: el.selectionEnd ?? 0,
      };
    };

    const handleMentionValueChange = (next: string) => {
      inputValueRef.current = next;
      setInputValue(next);
    };

    const handleAddMentionChip = (item: MentionItem) => {
      setSelectedMentions((prev) => {
        if (prev.some((m) => m.kind === item.kind && m.name === item.name)) {
          return prev;
        }
        const next = [...prev, item];
        selectedMentionsRef.current = next;
        return next;
      });
    };

    const handleRemoveMentionChip = (item: MentionItem) => {
      setSelectedMentions((prev) => {
        const next = prev.filter(
          (m) => !(m.kind === item.kind && m.name === item.name)
        );
        selectedMentionsRef.current = next;
        return next;
      });
    };

    const {
      mentionOpen,
      mentionQuery,
      filteredSkills,
      includePlan,
      activeIndex,
      setActiveIndex,
      syncMentionFromInput,
      closeMention,
      selectMentionSkill,
      selectMentionItem,
      handleMentionKeyDown,
    } = useSkillMention({
      skills: activeSkills,
      value: inputValue,
      onChangeValue: handleMentionValueChange,
      onSelectMention: handleAddMentionChip,
      textareaRef,
    });

    const handleTextareaChange = (
      e: React.ChangeEvent<HTMLTextAreaElement>
    ) => {
      inputValueRef.current = e.target.value;
      setInputValue(e.target.value);
      syncCursorFromEvent(e.target);
      syncMentionFromInput(
        e.target.value,
        e.target.selectionStart ?? e.target.value.length
      );
    };

    const handleRemoveAttachedFile = (targetPath: string) => {
      setAttachedFiles((prev) => {
        const next = prev.filter((item) => item !== targetPath);
        attachedFilesRef.current = next;
        return next;
      });
    };

    const handleSendClick = async () => {
      const trimmed = inputValueRef.current.trim();
      const files = attachedFilesRef.current;
      const mentions = selectedMentionsRef.current;
      if ((!trimmed && files.length === 0) || isStreaming || disabled) {
        return;
      }
      const planMode = mentions.some((m) => m.kind === "plan");
      const skills = mentions
        .filter((m) => m.kind === "skill")
        .map((m) => m.name);

      const prefixTokens: string[] = [];
      if (planMode && !trimmed.split(/\s+/).includes("@plan")) {
        prefixTokens.push("@plan");
      }
      for (const skillName of skills) {
        const token = `@${skillName}`;
        if (!trimmed.split(/\s+/).includes(token)) {
          prefixTokens.push(token);
        }
      }
      const baseWithMentions =
        prefixTokens.length > 0
          ? `${prefixTokens.join(" ")}${trimmed ? ` ${trimmed}` : ""}`
          : trimmed;
      const payload = formatMessageWithAttachedFiles(baseWithMentions, files);

      try {
        await onSend(payload, { planMode, skills });
        inputValueRef.current = "";
        attachedFilesRef.current = [];
        selectedMentionsRef.current = [];
        cursorPosRef.current = { start: 0, end: 0 };
        setInputValue("");
        setAttachedFiles([]);
        setSelectedMentions([]);
        closeMention();
      } catch {
        // IPC 오류 시 사용자가 작성한 입력 내용을 유지해 재전송할 수 있게 합니다.
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      if (handleMentionKeyDown(e)) {
        return;
      }
      const el = textareaRef.current;
      const caretAtStart = el
        ? (el.selectionStart ?? 0) === 0 && (el.selectionEnd ?? 0) === 0
        : inputValueRef.current.length === 0;
      if (
        e.key === "Backspace" &&
        caretAtStart &&
        selectedMentionsRef.current.length > 0
      ) {
        e.preventDefault();
        const last =
          selectedMentionsRef.current[selectedMentionsRef.current.length - 1];
        if (last) {
          handleRemoveMentionChip(last);
        }
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void handleSendClick();
      }
    };

    const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (!target.closest("button")) {
        textareaRef.current?.focus();
      }
    };

    const containerWidthClass = previewOpen
      ? "max-w-none px-5 sm:px-6"
      : "max-w-3xl px-5 sm:px-8";

    return (
      <div className="shrink-0 bg-[var(--v-canvas)]">
        <div
          className={`mx-auto w-full transition-all duration-150 ease-out ${containerWidthClass} pt-2 pb-5`}
        >
          <div className="relative">
            <SkillMentionPopover
              isOpen={mentionOpen}
              query={mentionQuery}
              skills={filteredSkills}
              includePlan={includePlan}
              activeIndex={activeIndex}
              onHoverIndex={setActiveIndex}
              onSelectSkill={selectMentionSkill}
              onSelectPlan={() => selectMentionItem(PLAN_MENTION_OPTION)}
            />
            <div
              onClick={handleContainerClick}
              className="bg-[var(--v-paper)] border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] rounded-none p-3 cursor-text transition-colors duration-150"
            >
            {(selectedMentions.length > 0 || attachedFiles.length > 0) && (
              <div className="flex flex-wrap gap-1.5 pb-2 mb-2 border-b border-[var(--v-subtle)]">
                {selectedMentions.map((mention) => (
                  <MentionChip
                    key={`${mention.kind}-${mention.name}`}
                    mention={mention}
                    onRemove={handleRemoveMentionChip}
                  />
                ))}
                {attachedFiles.map((filePath) => (
                  <span
                    key={filePath}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[var(--v-subtle)] border border-[var(--v-border)] text-[11.5px] font-mono text-[var(--v-ink)]"
                    title={filePath}
                  >
                    <FileText className="w-3 h-3 text-[var(--v-accent)] shrink-0" />
                    <span className="max-w-[220px] truncate">{filePath}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachedFile(filePath)}
                      aria-label={`${filePath} 첨부 제거`}
                      className="text-[var(--v-muted)] hover:text-[var(--v-ink)]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <textarea
              ref={textareaRef}
              rows={3}
              value={inputValue}
              disabled={disabled}
              onChange={handleTextareaChange}
              onSelect={(e) => syncCursorFromEvent(e.currentTarget)}
              onKeyUp={(e) => syncCursorFromEvent(e.currentTarget)}
              onClick={(e) => syncCursorFromEvent(e.currentTarget)}
              onKeyDown={handleKeyDown}
              placeholder="로컬 문서 작업, HTML 보고서 작성, 또는 외부 MCP 연결 명령어를 입력하세요..."
              className="block w-full min-h-[68px] resize-none bg-transparent text-[14px] leading-relaxed text-[var(--v-ink)] placeholder:text-[var(--v-faint)] outline-none"
            />

            <div className="flex items-center justify-between gap-2 pt-2 mt-1.5 border-t border-[var(--v-subtle)]">
              <div className="flex items-center gap-2.5 font-mono text-[10.5px] text-[var(--v-muted)] min-w-0 truncate">
                <span className="text-[var(--v-ink)] font-medium truncate">
                  {modelName}
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="text-[var(--v-emerald)] hidden sm:inline">
                  CACHED {cachedContentTokenCount.toLocaleString()} TOKENS
                </span>
              </div>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onAbort}
                  className="flex items-center gap-1.5 px-3 py-1 bg-[var(--v-paper)] border border-[var(--v-red)] text-[var(--v-red)] hover:bg-red-600 hover:text-white rounded-none font-mono text-[11px] font-medium transition-colors duration-150"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>STOP</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSendClick()}
                  disabled={(!inputValue.trim() && attachedFiles.length === 0) || disabled}
                  className="flex items-center gap-1.5 px-3 py-1 bg-[var(--v-btn-primary-bg)] hover:bg-[#4F46E5] hover:text-white disabled:bg-[var(--v-subtle)] disabled:text-[var(--v-muted)] text-[var(--v-btn-primary-text)] rounded-none font-mono text-[11px] font-medium transition-colors duration-150"
                >
                  <span>SEND</span>
                  <ArrowUp className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    );
  }
);
