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

  const normalized = normalizeFsPath(path);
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


/**
 * Windows `\\?\` / `//?/` verbatim 접두사를 제거하고 구분자를 `/`로 통일합니다.
 */
export function normalizeFsPath(rawPath: string): string {
  let normalized = rawPath.trim().replace(/\\/g, "/");
  if (normalized.startsWith("//?/UNC/")) {
    normalized = `//${normalized.slice(8)}`;
  } else if (normalized.startsWith("//?/")) {
    normalized = normalized.slice(4);
  }
  return normalized.replace(/\/+$/, "");
}

function toComparisonKey(normalizedPath: string): string {
  // Windows 드라이브 경로(예: C:/...)는 대소문자를 구분하지 않고 비교합니다.
  if (/^[a-zA-Z]:/.test(normalizedPath)) {
    return normalizedPath.toLowerCase();
  }
  return normalizedPath;
}

/**
 * 두 파일 시스템 경로가 동일한 대상을 가리키는지 비교합니다(`\\?\` 및 드라이브 대소문자 무시).
 */
export function areSameFsPath(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (!a || !b) {
    return false;
  }
  return (
    toComparisonKey(normalizeFsPath(a)) === toComparisonKey(normalizeFsPath(b))
  );
}

/**
 * 절대 경로에서 작업 폴더 루트 접두사를 제거해 상대 경로를 반환합니다.
 */
export function toRelativeWorkspacePath(
  fullPath: string,
  workspaceRoot: string | null
): string {
  const normFull = normalizeFsPath(fullPath);
  if (!workspaceRoot) {
    return normFull;
  }
  const normRoot = normalizeFsPath(workspaceRoot);
  const fullKey = toComparisonKey(normFull);
  const rootKey = toComparisonKey(normRoot);

  if (fullKey.startsWith(`${rootKey}/`)) {
    return normFull.slice(normRoot.length + 1);
  }
  return normFull;
}
