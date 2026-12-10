use std::collections::HashMap;

/// `env` 맵에서 민감 값은 제외하고 키 이름 목록만 정렬해 추출합니다.
pub fn extract_env_keys(env: &HashMap<String, String>) -> Vec<String> {
    let mut keys: Vec<String> = env.keys().cloned().collect();
    keys.sort();
    keys
}

/// 외부 MCP 도구명 충돌 방지를 위해 `mcp__<server>__<tool>` 네임스페이스 이름을 생성합니다.
pub fn format_namespaced_tool_name(server_name: &str, tool_name: &str) -> String {
    let sanitize = |s: &str| -> String {
        s.trim()
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                    c
                } else {
                    '_'
                }
            })
            .collect()
    };
    format!("mcp__{}__{}", sanitize(server_name), sanitize(tool_name))
}
