/**
 * 긴 작업 폴더 경로를 UI 표시용으로 앞/뒤 핵심 세그먼트만 남기고 축약합니다.
 */
export function shortenWorkspacePath(
  path: string | null | undefined,
  maxLength = 36
): string {
  if (!path || !path.trim()) {
    return "폴더 미지정";
  }

  const normalized = path.trim().replace(/\\/g, "/");
  if (normalized.length <= maxLength) {
    return normalized;
  }

  if (maxLength <= 0) {
    return "";
  }
  if (maxLength <= 3) {
    return normalized.slice(0, maxLength);
  }

  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 2) {
    return `...${normalized.slice(-(maxLength - 3))}`;
  }

  const tail = parts.slice(-2).join("/");
  if (tail.length + 4 <= maxLength) {
    return `.../${tail}`;
  }

  const last = parts[parts.length - 1];
  if (last.length + 4 <= maxLength) {
    return `.../${last}`;
  }

  return `...${last.slice(-(maxLength - 3))}`;
}
