/// 세션 제목이 비어 있거나 누락된 경우 기본 제목(`새 대화`)으로 정규화합니다.
pub fn normalize_session_title(title: Option<String>) -> String {
    title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "새 대화".to_string())
}

/// 작업 폴더 경로 문자열을 트림하고 빈 문자열인 경우 `None`으로 변환합니다.
pub fn normalize_workspace_path(path: Option<String>) -> Option<String> {
    path.map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

/// 첫 사용자 질문 본문에서 사이드바 표시용 자동 세션 제목(최대 28자)을 추출합니다.
pub fn derive_auto_session_title(message: &str) -> String {
    let collapsed = message.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim();
    if trimmed.is_empty() {
        return "새 대화".to_string();
    }

    const MAX_CHARS: usize = 28;
    let char_count = trimmed.chars().count();
    if char_count <= MAX_CHARS {
        return trimmed.to_string();
    }

    let prefix: String = trimmed.chars().take(MAX_CHARS).collect();
    format!("{}...", prefix.trim_end())
}

#[cfg(test)]
mod tests {
    use super::derive_auto_session_title;

    #[test]
    fn derive_auto_session_title_collapses_and_truncates() {
        assert_eq!(derive_auto_session_title("   \n  "), "새 대화");
        assert_eq!(
            derive_auto_session_title("안녕   반가워\n오늘 할 일"),
            "안녕 반가워 오늘 할 일"
        );
        let long = "가나다라마바사아자차카타파하가나다라마바사아자차카타파하12345";
        let derived = derive_auto_session_title(long);
        assert!(derived.ends_with("..."));
        assert_eq!(derived.chars().count(), 31);
    }
}
