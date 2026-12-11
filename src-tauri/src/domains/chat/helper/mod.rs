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

/// 텍스트 메시지 히스토리를 Gemini API `contents` 배열로 변환합니다.
pub fn history_to_gemini_contents(history: &[ChatMessage]) -> Vec<Value> {
    history
        .iter()
        .map(|msg| {
            let gemini_role = if msg.role == "model" { "model" } else { "user" };
            json!({
                "role": gemini_role,
                "parts": [{ "text": msg.content }]
            })
        })
        .collect()
}

/// 사전 구성된 `contents` 배열로 Gemini 4 암시적 캐싱 순서(`generationConfig` → `tools` → `system_instruction` → `contents`) 페이로드를 조립합니다.
pub fn build_gemini_payload_with_contents(
    thinking_level: &str,
    tools: &[Value],
    system_instruction: &str,
    contents: &[Value],
) -> Value {
    let wrapped_tools = if tools.is_empty() {
        Vec::new()
    } else {
        vec![json!({ "functionDeclarations": tools })]
    };

    let payload = GeminiRequestPayload {
        generation_config: GenerationConfigPayload {
            thinking_config: ThinkingConfigPayload { thinking_level },
        },
        tools: wrapped_tools,
        system_instruction: json!({
            "parts": [{ "text": system_instruction }]
        }),
        contents: contents.to_vec(),
    };

    serde_json::to_value(payload).unwrap_or(Value::Null)
}

/// Gemini 4 암시적 캐싱 직렬화 순서(`generationConfig` → `tools` → `system_instruction` → `contents`)에 맞춰 요청 페이로드를 조립합니다.
pub fn build_gemini_payload(
    thinking_level: &str,
    tools: &[Value],
    system_instruction: &str,
    history: &[ChatMessage],
) -> Value {
    let contents = history_to_gemini_contents(history);
    build_gemini_payload_with_contents(thinking_level, tools, system_instruction, &contents)
}

/// `ChatMessage`의 `content`와 `tool_meta`에 포함된 민감 `env` 값을 `***`로 마스킹합니다.
pub fn mask_message_sensitive(mut msg: ChatMessage) -> ChatMessage {
    msg.content = mask_env_in_text(&msg.content);
    msg.tool_meta = msg.tool_meta.as_deref().map(mask_env_in_text);
    msg
}

/// JSON `env` 마스킹과 함께 실제 `env` 값 문자열(평문 포함, 길이 4자 이상·긴 문자열 우선)을 `***`로 치환합니다.
pub fn mask_secrets_with_values(input: &str, secret_values: &[String]) -> String {
    let mut masked = mask_env_in_text(input);
    let mut sorted_secrets: Vec<&str> = secret_values
        .iter()
        .map(|s| s.trim())
        .filter(|s| s.len() >= 4)
        .collect();
    sorted_secrets.sort_by_key(|a| std::cmp::Reverse(a.len()));
    sorted_secrets.dedup();
    for secret in sorted_secrets {
        masked = masked.replace(secret, "***");
    }
    masked
}

/// 조회된 히스토리 개수가 `limit_n`을 초과할 때만 가장 오래된 `trim_block_m`개를 건너뛰는 다음 `context_anchor_at`을 계산합니다.
pub fn compute_next_context_anchor(
    history: &[ChatMessage],
    limit_n: usize,
    trim_block_m: usize,
) -> Option<i64> {
    if history.len() <= limit_n || trim_block_m == 0 || trim_block_m >= history.len() {
        return None;
    }
    Some(history[trim_block_m].created_at)
}

/// `ask_user_interview` 도구 인자에서 질문 목록을 파싱·정규화합니다 (중복 ID 고유화 포함).
pub fn parse_interview_questions(args: &Value) -> Vec<crate::domains::chat::model::InterviewQuestion> {
    let Some(raw_arr) = args.get("questions").and_then(|v| v.as_array()) else {
        return Vec::new();
    };
    let mut seen_ids = std::collections::HashSet::new();
    raw_arr
        .iter()
        .enumerate()
        .filter_map(|(idx, item)| {
            let question = item.get("question").and_then(|v| v.as_str())?.trim().to_string();
            if question.is_empty() {
                return None;
            }
            let base_id = item
                .get("id")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("q_{}", idx + 1));
            let id = if seen_ids.insert(base_id.clone()) {
                base_id
            } else {
                let mut suffix = idx + 1;
                let mut candidate = format!("{base_id}_{suffix}");
                while !seen_ids.insert(candidate.clone()) {
                    suffix += 1;
                    candidate = format!("{base_id}_{suffix}");
                }
                candidate
            };
            let q_type = match item.get("type").and_then(|v| v.as_str()) {
                Some("single_choice") => "single_choice",
                Some("multi_choice") => "multi_choice",
                _ => "text",
            }
            .to_string();
            let options = item.get("options").and_then(|v| v.as_array()).map(|arr| {
                arr.iter()
                    .filter_map(|o| o.as_str().map(str::trim))
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
                    .collect::<Vec<_>>()
            });
            let required = item.get("required").and_then(|v| v.as_bool());
            Some(crate::domains::chat::model::InterviewQuestion {
                id,
                question,
                question_type: q_type,
                options,
                required,
            })
        })
        .collect()
}

/// 제출된 인터뷰 응답을 다음 턴 컨텍스트 기억용 `[인터뷰 응답]` 마크다운 요약으로 포맷팅합니다.
pub fn format_interview_summary_message(
    title: &str,
    answers: &[crate::domains::chat::model::InterviewAnswer],
) -> String {
    let mut lines = vec![format!("[인터뷰 응답] {}", title.trim())];
    for ans in answers {
        let mut parts: Vec<String> = Vec::new();
        if let Some(opts) = &ans.selected_options {
            let cleaned: Vec<&str> = opts.iter().map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
            if !cleaned.is_empty() {
                parts.push(cleaned.join(", "));
            }
        }
        if let Some(txt) = &ans.text_answer {
            let trimmed = txt.trim();
            if !trimmed.is_empty() {
                parts.push(trimmed.to_string());
            }
        }
        let value_text = if parts.is_empty() {
            "(미응답)".to_string()
        } else {
            parts.join(" / ")
        };
        lines.push(format!("- **{}**: {}", ans.question.trim(), value_text));
    }
    lines.join("\n")
}
