// .md 프리뷰 하이라이트 라인 계산 및 키워드 분할 순수 헬퍼 함수

import type { PreviewHighlight } from "../types/preview";

export interface MarkdownHighlightLineData {
  lineNumber: number;
  text: string;
  isMatched: boolean;
  isFirstMatch: boolean;
  segments: Array<{ text: string; highlighted: boolean }>;
}

/**
 * 키워드를 대소문자 무시로 분할하여 강조 세그먼트 배열을 생성합니다.
 */
export function splitLineByQuery(
  lineText: string,
  query: string
): Array<{ text: string; highlighted: boolean }> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [{ text: lineText || " ", highlighted: false }];
  }

  const lowerLine = lineText.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const idx = lowerLine.indexOf(lowerQuery);
  if (idx === -1) {
    return [{ text: lineText || " ", highlighted: false }];
  }

  const result: Array<{ text: string; highlighted: boolean }> = [];
  if (idx > 0) {
    result.push({ text: lineText.slice(0, idx), highlighted: false });
  }
  result.push({
    text: lineText.slice(idx, idx + trimmed.length),
    highlighted: true,
  });
  const tail = lineText.slice(idx + trimmed.length);
  if (tail) {
    result.push({ text: tail, highlighted: false });
  }
  return result;
}

/**
 * 마크다운 본문 각 줄에 대해 라인 범위·키워드 매칭 및 최초 매치 여부를 계산합니다.
 */
export function buildMarkdownHighlightLines(
  content: string,
  highlight: PreviewHighlight
): MarkdownHighlightLineData[] {
  const lines = content.split("\n");
  const hasLineRange =
    highlight.startLine !== undefined && highlight.startLine > 0;
  const startLine = highlight.startLine ?? 0;
  const endLine = highlight.endLine ?? startLine;
  const trimmedQuery = highlight.query?.trim() ?? "";
  const lowerQuery = trimmedQuery.toLowerCase();

  let foundFirst = false;

  return lines.map((text, idx) => {
    const lineNumber = idx + 1;
    const inLineRange =
      hasLineRange && lineNumber >= startLine && lineNumber <= endLine;
    const matchesQuery =
      Boolean(lowerQuery) && text.toLowerCase().includes(lowerQuery);
    const isMatched = inLineRange || matchesQuery;
    const isFirstMatch = isMatched && !foundFirst;
    if (isFirstMatch) {
      foundFirst = true;
    }

    return {
      lineNumber,
      text,
      isMatched,
      isFirstMatch,
      segments: splitLineByQuery(text, trimmedQuery),
    };
  });
}
