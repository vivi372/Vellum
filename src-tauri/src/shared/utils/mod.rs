use std::time::{SystemTime, UNIX_EPOCH};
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
