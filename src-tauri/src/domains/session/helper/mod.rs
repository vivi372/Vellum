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
