// .md 프리뷰 뷰어 및 라인/키워드 하이라이트·자동 스크롤 컴포넌트

import React, { useEffect, useMemo, useRef } from "react";
import { EditorialMarkdown } from "../../../shared/components/EditorialMarkdown";
import {
  buildMarkdownHighlightLines,
  type MarkdownHighlightLineData,
} from "../helpers/markdownHighlightHelper";
import type { PreviewHighlight } from "../types/preview";

interface MarkdownViewerProps {
  fileName: string;
  content: string;
  highlight?: PreviewHighlight;
}

interface MarkdownHighlightLineProps {
  line: MarkdownHighlightLineData;
  firstMatchRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * 하이라이트 모드에서 마크다운 단일 줄과 강조 세그먼트를 렌더링하는 하위 컴포넌트입니다.
 */
const MarkdownHighlightLine: React.FC<MarkdownHighlightLineProps> = ({
  line,
  firstMatchRef,
}) => {
  const rowClass = line.isMatched
    ? "bg-yellow-200/40 border-l-2 border-l-[var(--v-accent)] text-[var(--v-ink)]"
    : "text-[var(--v-ink-body)]";

  return (
    <div
      ref={line.isFirstMatch ? firstMatchRef : undefined}
      data-highlighted={line.isMatched ? "true" : "false"}
      className={`flex gap-3 px-2 py-0.5 ${rowClass}`}
    >
      <span className="w-8 text-right text-[var(--v-faint)] select-none shrink-0">
        {line.lineNumber}
      </span>
      <span className="whitespace-pre-wrap break-all flex-1">
        {line.segments.map((seg, idx) =>
          seg.highlighted ? (
            <mark
              key={idx}
              className="bg-yellow-300 text-slate-950 px-0.5 rounded-none"
            >
              {seg.text}
            </mark>
          ) : (
            <React.Fragment key={idx}>{seg.text}</React.Fragment>
          )
        )}
      </span>
    </div>
  );
};

/**
 * `.md` 문서를 에디토리얼 타이포그래피로 렌더링하고 `open_preview` 강조(`startLine`/`endLine`/`query`)를 지원합니다.
 */
export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  fileName,
  content,
  highlight,
}) => {
  const firstMatchRef = useRef<HTMLDivElement | null>(null);

  const highlightLines = useMemo(
    () => (highlight ? buildMarkdownHighlightLines(content, highlight) : []),
    [content, highlight]
  );

  useEffect(() => {
    if (highlight && firstMatchRef.current) {
      firstMatchRef.current.scrollIntoView?.({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [content, highlight]);

  return (
    <div className="h-full overflow-y-auto bg-[var(--v-paper)] px-7 py-8">
      <div className="max-w-2xl mx-auto">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-4 pb-2 border-b border-[var(--v-border)] flex items-center justify-between">
          <span>MARKDOWN PREVIEW · {fileName}</span>
          <span>DIRECT RUST READ · NO AI</span>
        </div>

        {highlight ? (
          <div className="space-y-0.5 font-mono text-[12.5px] leading-relaxed border border-[var(--v-border)] bg-[var(--v-canvas)] p-3">
            {highlightLines.map((line) => (
              <MarkdownHighlightLine
                key={line.lineNumber}
                line={line}
                firstMatchRef={firstMatchRef}
              />
            ))}
          </div>
        ) : (
          <EditorialMarkdown content={content} />
        )}
      </div>
    </div>
  );
};
