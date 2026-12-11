use std::collections::HashSet;

use crate::shared::error::AppError;

/// 스킬 ID(`name`) 형식을 검증하고 정규화된 소문자 문자열을 반환합니다.
/// - 영문 소문자, 숫자, 하이픈(`-`)만 허용하며 앞뒤 하이픈 및 `..`/`/`/`\`를 차단합니다.
pub fn validate_skill_name(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim().trim_start_matches('@');
    if trimmed.is_empty() || trimmed.len() > 64 {
        return Err(AppError::SkillInvalidFormat(
            "스킬 이름은 1~64자의 영문 소문자, 숫자, 하이픈(-)만 사용할 수 있습니다.".to_string(),
        ));
    }
    if trimmed.starts_with('-')
        || trimmed.ends_with('-')
        || trimmed.contains("--")
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    {
        return Err(AppError::SkillInvalidFormat(format!(
            "유효하지 않은 스킬 이름입니다: {raw}"
        )));
    }
    Ok(trimmed.to_string())
}

/// YAML Frontmatter(`--- name / description ---`)와 본문 마크다운을 파싱합니다.
pub fn parse_skill_markdown(
    raw: &str,
    fallback_name: &str,
) -> Result<(String, String, String), AppError> {
    let normalized = raw.replace("\r\n", "\n");
    let mut name = fallback_name.to_string();
    let mut description = String::new();
    let mut content = normalized.clone();

    if let Some(rest) = normalized.strip_prefix("---\n")
        && let Some(end_idx) = rest.find("\n---\n")
    {
        let frontmatter = &rest[..end_idx];
        content = rest[end_idx + 5..].trim_start_matches('\n').to_string();

        for line in frontmatter.lines() {
            if let Some((key, val)) = line.split_once(':') {
                let k = key.trim();
                let v = val.trim().trim_matches('"').trim_matches('\'');
                if k == "name" && !v.is_empty() {
                    name = validate_skill_name(v).unwrap_or_else(|_| fallback_name.to_string());
                } else if k == "description" {
                    description = v.to_string();
                }
            }
        }
    } else if let Some(rest) = normalized.strip_prefix("---\n")
        && let Some(end_idx) = rest.find("\n---")
    {
        let frontmatter = &rest[..end_idx];
        content = rest[end_idx + 4..].trim_start_matches('\n').to_string();
        for line in frontmatter.lines() {
            if let Some((key, val)) = line.split_once(':') {
                let k = key.trim();
                let v = val.trim().trim_matches('"').trim_matches('\'');
                if k == "name" && !v.is_empty() {
                    name = validate_skill_name(v).unwrap_or_else(|_| fallback_name.to_string());
                } else if k == "description" {
                    description = v.to_string();
                }
            }
        }
    }

    if description.is_empty() {
        description = content
            .lines()
            .find(|l| !l.trim().is_empty())
            .map(|l| l.trim().trim_start_matches('#').trim().to_string())
            .unwrap_or_else(|| format!("@{name} 전역 스킬"));
    }

    Ok((name, description, content))
}

/// YAML Frontmatter를 포함한 전역 스킬 마크다운 문자열을 생성합니다.
pub fn serialize_skill_markdown(name: &str, description: &str, content: &str) -> String {
    let safe_desc = description.replace('\n', " ").trim().to_string();
    let trimmed_content = content.trim_start_matches('\n');
    format!("---\nname: {name}\ndescription: {safe_desc}\n---\n\n{trimmed_content}")
}

/// 사용자 메시지에서 `@스킬명` 토큰 목록을 중복 없이 등장 순서대로 추출합니다.
pub fn extract_skill_mentions(message: &str) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    let chars: Vec<char> = message.chars().collect();
    let len = chars.len();
    let mut i = 0;

    while i < len {
        if chars[i] == '@' {
            let prev_ok = i == 0 || chars[i - 1].is_whitespace();
            if prev_ok {
                let mut j = i + 1;
                let mut token = String::new();
                while j < len
                    && (chars[j].is_ascii_lowercase() || chars[j].is_ascii_digit() || chars[j] == '-')
                {
                    token.push(chars[j]);
                    j += 1;
                }
                let cleaned = token.trim_matches('-').to_string();
                if !cleaned.is_empty() && seen.insert(cleaned.clone()) {
                    result.push(cleaned);
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }

    result
}
