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

/// 문자열 내 JSON `env` 및 민감 키 값을 `***`로 마스킹합니다.
pub fn mask_env_in_text(input: &str) -> String {
    if let Ok(mut json) = serde_json::from_str::<Value>(input) {
        mask_json_env_recursive(&mut json);
        return json.to_string();
    }
    input.to_string()
}
