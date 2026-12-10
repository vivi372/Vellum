use serde::Serialize;
use serde_json::{Value, json};

use crate::domains::chat::model::ChatMessage;
use crate::shared::utils::mask_env_in_text;

#[derive(Serialize)]
struct ThinkingConfigPayload<'a> {
    #[serde(rename = "thinkingLevel")]
    thinking_level: &'a str,
}

#[derive(Serialize)]
struct GenerationConfigPayload<'a> {
    #[serde(rename = "thinkingConfig")]
    thinking_config: ThinkingConfigPayload<'a>,
}

#[derive(Serialize)]
struct GeminiRequestPayload<'a> {
    #[serde(rename = "generationConfig")]
    generation_config: GenerationConfigPayload<'a>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    tools: Vec<Value>,
    system_instruction: Value,
    contents: Vec<Value>,
}

/// Gemini 4 암시적 캐싱 직렬화 순서(`generationConfig` → `tools` → `system_instruction` → `contents`)에 맞춰 요청 페이로드를 조립합니다.
pub fn build_gemini_payload(
    thinking_level: &str,
    tools: &[Value],
    system_instruction: &str,
    history: &[ChatMessage],
) -> Value {
    let contents: Vec<Value> = history
        .iter()
        .map(|msg| {
            let gemini_role = if msg.role == "model" { "model" } else { "user" };
            json!({
                "role": gemini_role,
                "parts": [{ "text": msg.content }]
            })
        })
        .collect();

    let payload = GeminiRequestPayload {
        generation_config: GenerationConfigPayload {
            thinking_config: ThinkingConfigPayload { thinking_level },
        },
        tools: tools.to_vec(),
        system_instruction: json!({
            "parts": [{ "text": system_instruction }]
        }),
        contents,
    };

    serde_json::to_value(payload).unwrap_or(Value::Null)
}

/// `ChatMessage`의 `content`와 `tool_meta`에 포함된 민감 `env` 값을 `***`로 마스킹합니다.
pub fn mask_message_sensitive(mut msg: ChatMessage) -> ChatMessage {
    msg.content = mask_env_in_text(&msg.content);
    msg.tool_meta = msg.tool_meta.as_deref().map(mask_env_in_text);
    msg
}
