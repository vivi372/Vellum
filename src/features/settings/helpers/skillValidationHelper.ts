// 스킬 ID 정규화 및 작성/편집 폼 유효성 검증 헬퍼

/**
 * 입력 중인 스킬 ID를 영문 소문자·숫자·단일 하이픈 형태로 정규화합니다.
 */
export function sanitizeSkillNameInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/--+/g, "-");
}

/**
 * 스킬 저장 전 ID·한 줄 설명·마크다운 본문의 유효성을 검증합니다.
 */
export function validateSkillForm(params: {
  name: string;
  description: string;
  content: string;
}): { cleanName: string; error: string | null } {
  const cleanName = params.name.replace(/^-+|-+$/g, "");
  if (!cleanName) {
    return {
      cleanName,
      error: "스킬 ID(name)를 영문 소문자와 하이픈으로 입력해 주세요.",
    };
  }
  if (!params.description.trim()) {
    return {
      cleanName,
      error: "한 줄 설명(description)을 입력해 주세요.",
    };
  }
  if (!params.content.trim()) {
    return {
      cleanName,
      error: "마크다운 지침 본문(content)을 입력해 주세요.",
    };
  }
  return { cleanName, error: null };
}
