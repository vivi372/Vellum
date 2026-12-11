use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use uuid::Uuid;

/// 현재 Unix Epoch 밀리초 타임스탬프를 반환합니다.
pub fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// 새로운 UUID v4 식별자를 생성합니다.
pub fn new_id() -> String {
    Uuid::new_v4().to_string()
}

/// 민감한 문자열(API 키, env 값 등)을 `***`로 마스킹합니다.
pub fn mask_sensitive(_value: &str) -> String {
    "***".to_string()
}

fn mask_json_env_recursive(value: &mut Value) {
    match value {
        Value::Object(map) => {
            for (k, v) in map.iter_mut() {
                let lower = k.to_ascii_lowercase();
                if lower == "env" {
                    if let Value::Object(env_map) = v {
                        for env_val in env_map.values_mut() {
                            *env_val = Value::String("***".to_string());
                        }
                    } else {
                        *v = Value::String("***".to_string());
                    }
                } else if lower.contains("api_key")
                    || lower.contains("apikey")
                    || lower.contains("secret")
                    || lower.contains("token")
                {
                    *v = Value::String("***".to_string());
                } else {
                    mask_json_env_recursive(v);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr.iter_mut() {
                mask_json_env_recursive(item);
            }
        }
        _ => {}
    }
}

/// 평문 내 주요 API/액세스 토큰 패턴을 탐지해 플레이스홀더(`{{VELLUM_SECRET_N}}`) 및 `***` 마스킹을 생성합니다.
pub fn extract_and_mask_secrets(input: &str) -> (String, String, Vec<(String, String)>) {
    const PREFIXES: &[&str] = &[
        "github_pat_",
        "ghp_",
        "gho_",
        "ghu_",
        "ghs_",
        "AIza",
        "tvly-",
        "sk-",
        "xoxb-",
        "xoxp-",
    ];

    let mut raw_secrets: Vec<String> = Vec::new();
    let mut i = 0;
    let bytes = input.as_bytes();

    while i < bytes.len() {
        let rest = &input[i..];
        let matched_prefix = PREFIXES.iter().find(|p| rest.starts_with(**p));
        if let Some(prefix) = matched_prefix {
            let start = i;
            let mut end = i + prefix.len();
            while end < bytes.len() {
                let b = bytes[end];
                let is_token_char = b.is_ascii_alphanumeric() || b == b'_' || b == b'-' || b == b'.';
                if !is_token_char {
                    break;
                }
                end += 1;
            }
            if end - start >= prefix.len() + 8 {
                let token = input[start..end].to_string();
                if !raw_secrets.contains(&token) {
                    raw_secrets.push(token);
                }
                i = end;
                continue;
            }
        }
        let ch_len = rest.chars().next().map(|c| c.len_utf8()).unwrap_or(1);
        i += ch_len;
    }

    let mut db_masked = input.to_string();
    let mut llm_masked = input.to_string();
    let mut placeholders: Vec<(String, String)> = Vec::new();

    for (idx, secret) in raw_secrets.iter().enumerate() {
        let placeholder = format!("{{{{VELLUM_SECRET_{}}}}}", idx + 1);
        db_masked = db_masked.replace(secret, "***");
        llm_masked = llm_masked.replace(secret, &placeholder);
        placeholders.push((placeholder, secret.clone()));
    }

    // 단독 JSON 입력인 경우 기존 JSON env/키 마스킹도 함께 적용
    if let Ok(mut json) = serde_json::from_str::<Value>(&db_masked) {
        mask_json_env_recursive(&mut json);
        db_masked = json.to_string();
    }

    (db_masked, llm_masked, placeholders)
}

/// 플레이스홀더(`{{VELLUM_SECRET_N}}`)를 실제 원본 시크릿 값으로 복원합니다.
pub fn restore_secret_placeholders(input: &str, placeholders: &[(String, String)]) -> String {
    let mut out = input.to_string();
    for (placeholder, secret) in placeholders {
        out = out.replace(placeholder, secret);
    }
    out
}

/// 문자열 내 JSON `env`, 민감 키 및 평문 API/액세스 토큰 값을 `***`로 마스킹합니다.
pub fn mask_env_in_text(input: &str) -> String {
    extract_and_mask_secrets(input).0
}

#[cfg(test)]
mod tests {
    use super::{extract_and_mask_secrets, mask_env_in_text, restore_secret_placeholders};

    #[test]
    fn extract_and_mask_secrets_isolates_tokens_from_llm_and_restores_for_mcp() {
        let raw = "GitHub MCP 연결하자 ghp_AbCdEfGhIjKlMnOpQrStUvWxYz123456";
        let (db_masked, llm_masked, placeholders) = extract_and_mask_secrets(raw);
        assert!(!db_masked.contains("ghp_AbCdEf"));
        assert!(db_masked.contains("***"));
        assert!(!llm_masked.contains("ghp_AbCdEf"));
        assert!(llm_masked.contains("{{VELLUM_SECRET_1}}"));
        assert_eq!(
            restore_secret_placeholders("{{VELLUM_SECRET_1}}", &placeholders),
            "ghp_AbCdEfGhIjKlMnOpQrStUvWxYz123456"
        );
        assert!(!mask_env_in_text(raw).contains("ghp_AbCdEf"));
    }
}
