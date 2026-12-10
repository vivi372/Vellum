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
