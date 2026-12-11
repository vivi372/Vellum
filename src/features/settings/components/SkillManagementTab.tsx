// 설정 모달 4번째 탭 — 전역 @스킬 관리 UI 컴포넌트

import type React from "react";
import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import {
  sanitizeSkillNameInput,
  validateSkillForm,
} from "../helpers/skillValidationHelper";
import type { SaveSkillConfigRequest, SkillConfig } from "../types/skill";

interface EditingSkillState {
  isNew: boolean;
  originalName?: string;
  name: string;
  description: string;
  content: string;
}

interface SkillListRowProps {
  skill: SkillConfig;
  onToggle: (name: string) => void;
  onEdit: (skill: SkillConfig) => void;
  onDelete: (name: string) => void;
}

const SkillListRow: React.FC<SkillListRowProps> = ({
  skill,
  onToggle,
  onEdit,
  onDelete,
}) => {
  const rowBg = skill.enabled
    ? "bg-[var(--v-paper)]"
    : "bg-[var(--v-canvas)]/70";
  const badgeClass = skill.enabled
    ? "text-[var(--v-accent)] bg-[var(--v-accent-tint)] border-[var(--v-accent)]/35"
    : "text-[var(--v-muted)] bg-[var(--v-subtle)] border-[var(--v-border)]";
  const descClass = skill.enabled
    ? "text-[var(--v-ink-body)]"
    : "text-[var(--v-muted)]";
  const toggleClass = skill.enabled
    ? "bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] border-[var(--v-btn-primary-bg)]"
    : "bg-[var(--v-canvas)] text-[var(--v-muted)] border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:text-[var(--v-ink)]";

  return (
    <div
      className={`px-3.5 py-3 flex items-center justify-between gap-3 transition-colors duration-150 ${rowBg}`}
    >
      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
        <span
          className={`inline-flex items-center self-start font-mono text-[12px] font-medium px-2 py-0.5 border rounded-none shrink-0 ${badgeClass}`}
        >
          @{skill.name}
        </span>

        <p className={`text-[12.5px] truncate ${descClass}`} title={skill.description}>
          {skill.description}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          role="switch"
          aria-checked={skill.enabled}
          onClick={() => onToggle(skill.name)}
          title={skill.enabled ? "비활성화 (@ 자동완성 제외)" : "활성화"}
          className={`px-2 py-1 font-mono text-[10.5px] border rounded-none transition-colors duration-150 ${toggleClass}`}
        >
          {skill.enabled ? "ON" : "OFF"}
        </button>

        <button
          type="button"
          onClick={() => onEdit(skill)}
          className="p-1.5 border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none transition-colors duration-150"
          title="스킬 편집"
          aria-label={`${skill.name} 편집`}
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onDelete(skill.name)}
          className="p-1.5 border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] text-[var(--v-muted)] hover:text-[var(--v-red)] rounded-none transition-colors duration-150"
          title="스킬 삭제"
          aria-label={`${skill.name} 삭제`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface SkillManagementTabProps {
  skills: SkillConfig[];
  onToggleSkill: (name: string) => Promise<SkillConfig | null>;
  onSaveSkill: (payload: SaveSkillConfigRequest) => Promise<SkillConfig | null>;
  onDeleteSkill: (name: string) => Promise<boolean>;
}

/**
 * 전역 스킬 폴더(`references/skills/`) 기반 목록 조회, 활성/비활성 토글 및 인라인 작성·편집 탭입니다.
 */
export const SkillManagementTab: React.FC<SkillManagementTabProps> = ({
  skills,
  onToggleSkill,
  onSaveSkill,
  onDeleteSkill,
}) => {
  const [editingSkill, setEditingSkill] = useState<EditingSkillState | null>(
    null
  );
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const openCreateForm = () => {
    setFormError("");
    setEditingSkill({
      isNew: true,
      name: "",
      description: "",
      content: "# 지침 목적\n\n- 작업 수행 규칙을 마크다운으로 작성하세요.\n",
    });
  };

  const openEditForm = (skill: SkillConfig) => {
    setFormError("");
    setEditingSkill({
      isNew: false,
      originalName: skill.name,
      name: skill.name,
      description: skill.description,
      content: skill.content,
    });
  };

  const handleNameChange = (raw: string) => {
    const sanitized = sanitizeSkillNameInput(raw);
    setEditingSkill((prev) => (prev ? { ...prev, name: sanitized } : null));
  };

  const handleDescriptionChange = (raw: string) => {
    setEditingSkill((prev) => (prev ? { ...prev, description: raw } : null));
  };

  const handleContentChange = (raw: string) => {
    setEditingSkill((prev) => (prev ? { ...prev, content: raw } : null));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSkill || submitting) return;

    const { cleanName, error } = validateSkillForm(editingSkill);
    if (error) {
      setFormError(error);
      return;
    }

    setSubmitting(true);
    try {
      const saved = await onSaveSkill({
        name: cleanName,
        description: editingSkill.description.trim(),
        content: editingSkill.content,
        originalName: editingSkill.isNew ? undefined : editingSkill.originalName,
      });
      if (saved) {
        setEditingSkill(null);
        setFormError("");
      } else {
        setFormError("스킬 저장에 실패했습니다.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeCount = skills.filter((s) => s.enabled).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--v-border)]">
        <p className="text-[12px] text-[var(--v-muted)] leading-relaxed">
          전역 스킬 폴더(
          <code className="font-mono text-[11.5px] text-[var(--v-ink)] bg-[var(--v-subtle)] px-1 py-0.5 border border-[var(--v-border)]">
            references/skills/
          </code>
          ) 기반 지침을 관리합니다. 비활성화 시{" "}
          <span className="font-mono text-[var(--v-ink)]">@</span> 자동완성과
          AI 조회에서 제외됩니다.
        </p>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#4F46E5] hover:bg-[#4338CA] text-white rounded-none text-[12px] font-medium shrink-0 transition-colors duration-150"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>새 스킬 작성</span>
        </button>
      </div>

      {editingSkill && (
        <form
          onSubmit={(e) => void handleSubmitForm(e)}
          className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-4 space-y-4"
        >
          <div className="flex items-center justify-between pb-2.5 border-b border-[var(--v-border)]">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)]">
              {editingSkill.isNew
                ? "NEW SKILL · references/skills/"
                : `EDIT SKILL · @${editingSkill.originalName}`}
            </span>
            <button
              type="button"
              onClick={() => setEditingSkill(null)}
              className="p-1 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none"
              aria-label="폼 닫기"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="vellum-skill-id"
                className="block font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5"
              >
                스킬 ID (name)
              </label>
              <div className="flex items-center bg-[var(--v-canvas)] border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] rounded-none">
                <span className="px-2.5 py-1.5 font-mono text-[12.5px] text-[var(--v-accent)] border-r border-[var(--v-border)] select-none">
                  @
                </span>
                <input
                  id="vellum-skill-id"
                  type="text"
                  value={editingSkill.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="csv-clean"
                  className="flex-1 px-2.5 py-1.5 bg-transparent font-mono text-[12.5px] text-[var(--v-ink)] placeholder:text-[var(--v-faint)] outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="vellum-skill-desc"
                className="block font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5"
              >
                한 줄 설명 (description)
              </label>
              <input
                id="vellum-skill-desc"
                type="text"
                value={editingSkill.description}
                onChange={(e) => handleDescriptionChange(e.target.value)}
                placeholder="AI와 @ 자동완성 목록에 표시될 용도 설명"
                className="w-full px-3 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none text-[12.5px] text-[var(--v-ink)] placeholder:text-[var(--v-faint)] outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="vellum-skill-content"
                className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--v-muted)]"
              >
                지침 본문 (Markdown Content)
              </label>
              <span className="font-mono text-[10px] text-[var(--v-muted)]">
                {editingSkill.name
                  ? `references/skills/${editingSkill.name}.md`
                  : "SKILL.md"}
              </span>
            </div>
            <textarea
              id="vellum-skill-content"
              rows={6}
              value={editingSkill.content}
              onChange={(e) => handleContentChange(e.target.value)}
              spellCheck={false}
              placeholder="마크다운 형식의 에이전트 지침을 입력하세요..."
              className="w-full p-3 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[12px] leading-relaxed text-[var(--v-ink)] placeholder:text-[var(--v-faint)] outline-none resize-y"
            />
          </div>

          {formError && (
            <p className="font-mono text-[11.5px] text-[var(--v-red)]">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--v-border)]">
            <button
              type="button"
              onClick={() => setEditingSkill(null)}
              className="px-3.5 py-1.5 text-[12px] font-medium border border-[var(--v-border)] hover:border-[var(--v-border-hover)] bg-[var(--v-canvas)] text-[var(--v-ink-body)] hover:text-[var(--v-ink)] rounded-none transition-colors duration-150"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-1.5 text-[12px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 text-white border border-[#4F46E5] rounded-none transition-colors duration-150"
            >
              {submitting ? "저장 중..." : "저장"}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
          <span>REGISTERED SKILLS ({skills.length})</span>
          <span>ACTIVE: {activeCount}</span>
        </div>

        {skills.length === 0 ? (
          <div className="p-8 bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none text-center font-mono text-[12px] text-[var(--v-muted)]">
            등록된 스킬이 없습니다. 우측 상단 [+ 새 스킬 작성] 버튼으로 추가하세요.
          </div>
        ) : (
          <div className="border border-[var(--v-border)] divide-y divide-[var(--v-border)] bg-[var(--v-paper)] rounded-none">
            {skills.map((skill) => (
              <SkillListRow
                key={skill.name}
                skill={skill}
                onToggle={(name) => void onToggleSkill(name)}
                onEdit={openEditForm}
                onDelete={(name) => void onDeleteSkill(name)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
