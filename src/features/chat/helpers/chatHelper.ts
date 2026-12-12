export interface CodeBlockItem {
  language: string;
  code: string;
}

/** 마크다운 본문에서 펜스드 코드 블록(` ``` `)을 추출합니다. */
export function extractCodeBlocks(markdown: string): CodeBlockItem[] {
  if (!markdown) {
    return [];
  }

  const blocks: CodeBlockItem[] = [];
  const pattern = /```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null = pattern.exec(markdown);

  while (match !== null) {
    blocks.push({
      language: (match[1] || "text").trim(),
      code: match[2].replace(/\r?\n$/, ""),
    });
    match = pattern.exec(markdown);
  }

  return blocks;
}

/** 캐시 적중 토큰 수(`cachedContentTokenCount`)를 UI 표시용 문자열로 포맷팅합니다. */
export function formatCacheHitSummary(
  cachedTokens?: number | null,
  totalPromptTokens?: number | null
): string {
  if (cachedTokens === null || cachedTokens === undefined || cachedTokens <= 0) {
    return "캐시 적중 0토큰";
  }

  const formattedCached = new Intl.NumberFormat("ko-KR").format(cachedTokens);
  if (totalPromptTokens && totalPromptTokens > 0) {
    const ratio = Math.min(100, Math.round((cachedTokens / totalPromptTokens) * 100));
    return `캐시 적중 ${formattedCached}토큰 (${ratio}%)`;
  }

  return `캐시 적중 ${formattedCached}토큰`;
}


export interface ParsedToolMetaEntry {
  toolName: string;
  status: "running" | "completed" | "failed";
  summary?: string;
  args?: unknown;
  output?: unknown;
}

interface RawToolMetaEntry {
  toolName?: string;
  args?: unknown;
  success?: boolean;
  output?: unknown;
}

/** `messages.toolMeta` JSON 문자열을 UI 배지용 배열로 안전하게 파싱합니다. */
export function parseToolMetaEntries(
  toolMeta?: string | null
): ParsedToolMetaEntry[] {
  if (!toolMeta) {
    return [];
  }
  try {
    const parsed = JSON.parse(toolMeta);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter(
        (item): item is RawToolMetaEntry =>
          typeof item === "object" && item !== null
      )
      .map((item) => ({
        toolName: String(item.toolName ?? "tool"),
        status: item.success === false ? "failed" : "completed",
        args: item.args,
        output: item.output,
      }));
  } catch {
    return [];
  }
}

/**
 * 현재 입력 문자열의 지정 커서 범위에 경로를 삽입하고 인접 토큰과 공백 경계를 보정합니다.
 */
export function insertPathAtCursor(
  currentValue: string,
  start: number,
  end: number,
  insertedText: string
): { nextValue: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(start, currentValue.length));
  const safeEnd = Math.max(safeStart, Math.min(end, currentValue.length));
  const before = currentValue.slice(0, safeStart);
  const after = currentValue.slice(safeEnd);

  const needsLeadingSpace =
    before.length > 0 && !/\s$/.test(before) && !/^\s/.test(insertedText);
  const needsTrailingSpace =
    after.length === 0 || (!/^\s/.test(after) && !/\s$/.test(insertedText));

  const prefix = needsLeadingSpace ? " " : "";
  const suffix = needsTrailingSpace ? " " : "";
  const token = `${prefix}${insertedText}${suffix}`;

  const nextValue = `${before}${token}${after}`;
  const nextCursor = before.length + token.length;
  return { nextValue, nextCursor };
}

/**
 * 첨부 파일 칩 목록을 사용자 메시지 본문과 명확히 분리된 `[첨부 파일]` 블록으로 조합합니다.
 */
export function formatMessageWithAttachedFiles(
  message: string,
  attachedFiles: string[]
): string {
  const trimmedMsg = message.trim();
  if (attachedFiles.length === 0) {
    return trimmedMsg;
  }
  const fileLines = attachedFiles.map((path) => `- \`${path}\``).join("\n");
  if (!trimmedMsg) {
    return `[첨부 파일]\n${fileLines}`;
  }
  return `[첨부 파일]\n${fileLines}\n\n${trimmedMsg}`;
}
