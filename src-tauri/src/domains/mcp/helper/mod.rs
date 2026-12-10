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

/// `mcp__<server>__<tool>` 형식의 네임스페이스 도구 이름에서 `(server, tool)`을 분리합니다.
pub fn parse_namespaced_tool_name(namespaced: &str) -> Option<(String, String)> {
    let rest = namespaced.strip_prefix("mcp__")?;
    let (server, tool) = rest.split_once("__")?;
    if server.is_empty() || tool.is_empty() {
        return None;
    }
    Some((server.to_string(), tool.to_string()))
}
