// 에디토리얼 마크다운 렌더러 공용 컴포넌트 (chat · preview 공용)

import React from "react";

interface EditorialMarkdownProps {
  content: string;
}

interface ListItemData {
  indent: number;
  ordered: boolean;
  text: string;
}

type MarkdownBlock =
  | { type: "code"; lang: string; code: string }
  | { type: "hr" }
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "blockquote"; lines: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "list"; items: ListItemData[] }
  | { type: "paragraph"; text: string };

const INLINE_TOKEN_RE =
  /(`[^`]+`|\*\*[^*]+\*\*|~~[^~]+~~|\[[^\]]+\]\([^)]+\)|\*[^*\s][^*]*\*)/g;

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) {
      return null;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[13px] bg-[var(--v-subtle)] text-[var(--v-ink)] px-1.5 py-0.5 rounded-none border border-[var(--v-border)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--v-ink)]">
          {renderInline(part.slice(2, -2))}
        </strong>
      );
    }
    if (part.startsWith("~~") && part.endsWith("~~") && part.length >= 4) {
      return (
        <del key={idx} className="line-through text-[var(--v-muted)]">
          {renderInline(part.slice(2, -2))}
        </del>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length >= 3) {
      return (
        <em key={idx} className="italic">
          {renderInline(part.slice(1, -1))}
        </em>
      );
    }
    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-[var(--v-accent)] underline-offset-2 text-[var(--v-accent)] hover:opacity-80"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function isListLine(line: string): boolean {
  return /^\s*(?:[-*+]|\d+\.)\s+/.test(line);
}

function isBlockStarter(lines: string[], idx: number): boolean {
  const line = lines[idx] ?? "";
  const trimmed = line.trim();
  if (!trimmed) {
    return true;
  }
  if (trimmed.startsWith("```")) {
    return true;
  }
  if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
    return true;
  }
  if (/^#{1,4}\s+/.test(trimmed)) {
    return true;
  }
  if (trimmed.startsWith(">")) {
    return true;
  }
  if (isListLine(line)) {
    return true;
  }
  if (
    trimmed.includes("|") &&
    idx + 1 < lines.length &&
    /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[idx + 1] ?? "")
  ) {
    return true;
  }
  return false;
}

function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // 펜스 코드 블록
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim() || "text";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push({ type: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // 구분선
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // 제목 (H1 ~ H4)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ type: "heading", level, text: headingMatch[2] });
      i += 1;
      continue;
    }

    // 테이블
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1] ?? "")
    ) {
      const parseCells = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) {
        rows.push(parseCells(lines[i] ?? ""));
        i += 1;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // 인용문
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        quoteLines.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    // 순서/비순서 목록 (들여쓰기 및 항목별 ordered/unordered 구분 보존)
    if (isListLine(line)) {
      const items: ListItemData[] = [];
      while (i < lines.length && isListLine(lines[i] ?? "")) {
        const cur = lines[i] ?? "";
        const match = /^(\s*)(?:([-*+])|(\d+)\.)\s+(.*)$/.exec(cur);
        if (match) {
          items.push({
            indent: Math.floor(match[1].length / 2),
            ordered: Boolean(match[3]),
            text: match[4],
          });
        }
        i += 1;
      }
      blocks.push({ type: "list", items });
      continue;
    }

    // 일반 문단
    const paraLines: string[] = [];
    while (i < lines.length && !isBlockStarter(lines, i)) {
      paraLines.push(lines[i] ?? "");
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join("\n") });
    } else {
      i += 1;
    }
  }

  return blocks;
}

function renderNestedList(
  items: ListItemData[],
  keyPrefix: string,
  isNested = false
): React.ReactNode {
  if (items.length === 0) {
    return null;
  }

  const baseIndent = Math.min(...items.map((item) => item.indent));
  const groups: {
    ordered: boolean;
    entries: { item: ListItemData; children: ListItemData[] }[];
  }[] = [];

  let i = 0;
  while (i < items.length) {
    const cur = items[i];
    if (cur.indent > baseIndent) {
      // 상위 항목 없이 들여쓰기된 경우 현재 레벨로 정규화
      const childRun: ListItemData[] = [];
      while (i < items.length && items[i].indent > baseIndent) {
        childRun.push(items[i]);
        i += 1;
      }
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.entries.length > 0) {
        lastGroup.entries[lastGroup.entries.length - 1].children.push(...childRun);
      } else {
        groups.push({
          ordered: childRun[0].ordered,
          entries: [{ item: childRun[0], children: childRun.slice(1) }],
        });
      }
      continue;
    }

    const children: ListItemData[] = [];
    let j = i + 1;
    while (j < items.length && items[j].indent > baseIndent) {
      children.push(items[j]);
      j += 1;
    }

    const lastGroup = groups[groups.length - 1];
    if (lastGroup && lastGroup.ordered === cur.ordered) {
      lastGroup.entries.push({ item: cur, children });
    } else {
      groups.push({ ordered: cur.ordered, entries: [{ item: cur, children }] });
    }
    i = j;
  }

  return (
    <>
      {groups.map((group, gIdx) => {
        const ListTag = group.ordered ? "ol" : "ul";
        const listStyleClass = group.ordered
          ? "list-decimal"
          : isNested
            ? "list-[circle]"
            : "list-disc";
        const spacingClass = isNested ? "mt-1.5 space-y-1 pl-5" : "space-y-1.5 pl-5";
        return (
          <ListTag
            key={`${keyPrefix}-g-${gIdx}`}
            className={`${spacingClass} ${listStyleClass} marker:text-[var(--v-faint)]`}
          >
            {group.entries.map((entry, eIdx) => (
              <li key={`${keyPrefix}-e-${gIdx}-${eIdx}`} className="pl-1">
                {renderInline(entry.item.text)}
                {entry.children.length > 0 &&
                  renderNestedList(
                    entry.children,
                    `${keyPrefix}-${gIdx}-${eIdx}`,
                    true
                  )}
              </li>
            ))}
          </ListTag>
        );
      })}
    </>
  );
}

function renderBlock(block: MarkdownBlock, index: number): React.ReactNode {
  switch (block.type) {
    case "code":
      return (
        <div
          key={index}
          className="border border-[var(--v-border)] bg-[var(--v-subtle)] rounded-none overflow-hidden my-3"
        >
          <div className="px-3 py-1 border-b border-[var(--v-border)] flex items-center justify-between bg-[var(--v-canvas)]">
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--v-muted)]">
              {block.lang}
            </span>
          </div>
          <pre className="p-3.5 overflow-x-auto font-mono text-[12.5px] leading-relaxed text-[var(--v-ink)]">
            <code>{block.code}</code>
          </pre>
        </div>
      );
    case "hr":
      return <hr key={index} className="my-5 border-t border-[var(--v-border)]" />;
    case "heading": {
      if (block.level === 1) {
        return (
          <h1
            key={index}
            className="font-vellum-serif text-2xl font-normal tracking-[-0.02em] text-[var(--v-ink)] pb-2 border-b border-[var(--v-border)]"
          >
            {renderInline(block.text)}
          </h1>
        );
      }
      if (block.level === 2) {
        return (
          <h2
            key={index}
            className="font-vellum-serif text-lg font-medium tracking-[-0.01em] text-[var(--v-ink)] pt-2"
          >
            {renderInline(block.text)}
          </h2>
        );
      }
      if (block.level === 3) {
        return (
          <h3 key={index} className="text-[15.5px] font-semibold text-[var(--v-ink)] pt-1">
            {renderInline(block.text)}
          </h3>
        );
      }
      return (
        <h4 key={index} className="text-[14.5px] font-semibold text-[var(--v-ink)] pt-1">
          {renderInline(block.text)}
        </h4>
      );
    }
    case "table":
      return (
        <div
          key={index}
          className="overflow-x-auto border border-[var(--v-border)] rounded-none bg-[var(--v-paper)] my-3"
        >
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[var(--v-border)] bg-[var(--v-canvas)]">
                {block.headers.map((h, i) => (
                  <th
                    key={i}
                    className="px-3 py-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] font-medium"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b last:border-b-0 border-[var(--v-border)]">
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
    case "blockquote":
      return (
        <blockquote
          key={index}
          className="border-l-2 border-[var(--v-ink)] pl-4 py-1.5 text-[14px] text-[var(--v-muted)] bg-[var(--v-subtle)]/70 rounded-none space-y-1"
        >
          {block.lines.map((line, lIdx) => (
            <p key={lIdx}>{renderInline(line)}</p>
          ))}
        </blockquote>
      );
    case "list":
      return (
        <React.Fragment key={index}>
          {renderNestedList(block.items, `list-${index}`)}
        </React.Fragment>
      );
    case "paragraph":
      return (
        <p key={index} className="whitespace-pre-line">
          {renderInline(block.text)}
        </p>
      );
  }
}

/**
 * 마크다운 본문을 에디토리얼 타이포그래피로 렌더링하는 공용 뷰어입니다.
 */
export const EditorialMarkdown: React.FC<EditorialMarkdownProps> = ({
  content,
}) => {
  const blocks = parseMarkdownBlocks(content);
  return (
    <div className="space-y-4 text-[15px] leading-[1.75] text-[var(--v-ink)]">
      {blocks.map((block, index) => renderBlock(block, index))}
    </div>
  );
};
