// 에디토리얼 마크다운 렌더러 공용 컴포넌트 (chat · preview 공용)

import React from "react";

interface EditorialMarkdownProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="font-mono text-[13px] bg-[var(--v-subtle)] text-[var(--v-ink)] px-1.5 py-0.5 rounded-none border border-[var(--v-border)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[var(--v-ink)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderMarkdownBlock(block: string, index: number): React.ReactNode {
  const trimmed = block.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("```")) {
    const lines = trimmed.split("\n");
    const lang = lines[0].replace("```", "").trim() || "text";
    const endSlice = lines[lines.length - 1] === "```" ? -1 : undefined;
    const code = lines.slice(1, endSlice).join("\n");
    return (
      <div
        key={index}
        className="border border-[var(--v-border)] bg-[var(--v-subtle)] rounded-none overflow-hidden my-3"
      >
        <div className="px-3 py-1 border-b border-[var(--v-border)] flex items-center justify-between bg-[var(--v-canvas)]">
          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--v-muted)]">
            {lang}
          </span>
        </div>
        <pre className="p-3.5 overflow-x-auto font-mono text-[12.5px] leading-relaxed text-[var(--v-ink)]">
          <code>{code}</code>
        </pre>
      </div>
    );
  }

  const lines = trimmed.split("\n");
  if (
    trimmed.includes("|") &&
    lines.length >= 3 &&
    lines[1].includes("---")
  ) {
    const rows = lines.map((r) =>
      r
        .split("|")
        .map((c) => c.trim())
        .filter(Boolean)
    );
    const headers = rows[0] ?? [];
    const bodyRows = rows.slice(2);
    return (
      <div
        key={index}
        className="overflow-x-auto border border-[var(--v-border)] rounded-none bg-[var(--v-paper)] my-3"
      >
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-[var(--v-border)] bg-[var(--v-canvas)]">
              {headers.map((h, i) => (
                <th
                  key={i}
                  className="px-3 py-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] font-medium"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className="border-b last:border-b-0 border-[var(--v-border)]"
              >
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2 text-[var(--v-ink)]">
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (trimmed.startsWith(">")) {
    return (
      <blockquote
        key={index}
        className="border-l-2 border-[var(--v-ink)] pl-4 py-1 text-[14px] text-[var(--v-muted)] bg-[var(--v-subtle)]/70 rounded-none"
      >
        {renderInline(trimmed.replace(/^>\s?/, ""))}
      </blockquote>
    );
  }

  if (trimmed.startsWith("# ")) {
    return (
      <h1
        key={index}
        className="font-vellum-serif text-2xl font-normal tracking-[-0.02em] text-[var(--v-ink)] pb-2 border-b border-[var(--v-border)]"
      >
        {trimmed.slice(2)}
      </h1>
    );
  }

  if (trimmed.startsWith("## ")) {
    return (
      <h2
        key={index}
        className="font-vellum-serif text-lg font-medium tracking-[-0.01em] text-[var(--v-ink)] pt-2"
      >
        {trimmed.slice(3)}
      </h2>
    );
  }

  if (trimmed.startsWith("### ")) {
    return (
      <h3
        key={index}
        className="text-[15px] font-semibold text-[var(--v-ink)] pt-1"
      >
        {trimmed.slice(4)}
      </h3>
    );
  }

  if (lines.every((l) => /^(-|\*|\d+\.)\s/.test(l.trim()))) {
    const isOrdered = /^\d+\./.test(lines[0].trim());
    const listStyleClass = isOrdered ? "list-decimal" : "list-disc";
    return (
      <ul
        key={index}
        className={`space-y-1.5 pl-5 ${listStyleClass} marker:text-[var(--v-faint)]`}
      >
        {lines.map((line, lIdx) => (
          <li key={lIdx} className="pl-1">
            {renderInline(line.trim().replace(/^(-|\*|\d+\.)\s+/, ""))}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <p key={index} className="whitespace-pre-line">
      {renderInline(trimmed)}
    </p>
  );
}

/**
 * 마크다운 본문을 에디토리얼 타이포그래피로 렌더링하는 공용 뷰어입니다.
 */
export const EditorialMarkdown: React.FC<EditorialMarkdownProps> = ({
  content,
}) => {
  const blocks = content.split("\n\n");
  return (
    <div className="space-y-4 text-[15px] leading-[1.75] text-[var(--v-ink)]">
      {blocks.map((block, index) => renderMarkdownBlock(block, index))}
    </div>
  );
};
