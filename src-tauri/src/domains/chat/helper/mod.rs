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

/// `update_plan` 도구 인자를 검증·정규화해 `SessionPlan`으로 변환합니다.
pub fn parse_update_plan_args(
    session_id: &str,
    args: &Value,
    updated_at: i64,
) -> Result<crate::domains::chat::model::SessionPlan, crate::shared::error::AppError> {
    use crate::domains::chat::model::{PlanStep, PlanStepStatus, SessionPlan};
    use crate::shared::error::AppError;

    let title = args
        .get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let raw_steps = args
        .get("steps")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::ToolInvalidPlanArgs("steps 배열이 필요합니다.".to_string()))?;

    if raw_steps.is_empty() {
        return Err(AppError::ToolInvalidPlanArgs(
            "steps는 최소 1개 이상이어야 합니다.".to_string(),
        ));
    }
    if raw_steps.len() > 20 {
        return Err(AppError::ToolInvalidPlanArgs(format!(
            "steps는 최대 20개까지만 등록할 수 있습니다 (입력값: {}).",
            raw_steps.len()
        )));
    }

    let mut seen_ids = std::collections::HashSet::new();
    let mut steps = Vec::with_capacity(raw_steps.len());

    for (idx, item) in raw_steps.iter().enumerate() {
        let label = item
            .get("label")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::ToolInvalidPlanArgs(format!("{}번째 단계의 label이 비어 있습니다.", idx + 1))
            })?
            .to_string();

        let status_str = item
            .get("status")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .ok_or_else(|| {
                AppError::ToolInvalidPlanArgs(format!("{}번째 단계의 status가 누락되었습니다.", idx + 1))
            })?;

        let status = match status_str {
            "pending" => PlanStepStatus::Pending,
            "in_progress" => PlanStepStatus::InProgress,
            "done" => PlanStepStatus::Done,
            other => {
                return Err(AppError::ToolInvalidPlanArgs(format!(
                    "지원하지 않는 단계 상태입니다: '{other}' (pending|in_progress|done만 허용)"
                )));
            }
        };

        let base_id = item
            .get("id")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::ToolInvalidPlanArgs(format!("{}번째 단계의 id가 비어 있습니다.", idx + 1))
            })?
            .to_string();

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

        steps.push(PlanStep { id, label, status });
    }

    Ok(SessionPlan {
        session_id: session_id.to_string(),
        title,
        steps,
        updated_at,
    })
}

/// 모델이 남은 단계를 잊지 않도록 `update_plan` `functionResponse` 요약을 생성합니다.
pub fn build_update_plan_function_response(
    plan: &crate::domains::chat::model::SessionPlan,
) -> Value {
    use crate::domains::chat::model::PlanStepStatus;

    let total_count = plan.steps.len();
    let completed_count = plan
        .steps
        .iter()
        .filter(|s| s.status == PlanStepStatus::Done)
        .count();
    let current_step = plan
        .steps
        .iter()
        .find(|s| s.status == PlanStepStatus::InProgress)
        .map(|s| format!("{}: {}", s.id, s.label));
    let remaining_steps: Vec<Value> = plan
        .steps
        .iter()
        .filter(|s| s.status != PlanStepStatus::Done)
        .map(|s| serde_json::json!({ "id": s.id, "label": s.label, "status": s.status }))
        .collect();

    serde_json::json!({
        "status": "ok",
        "completedCount": completed_count,
        "totalCount": total_count,
        "currentStep": current_step,
        "remainingSteps": remaining_steps
    })
}

/// 사용자 메시지와 선택된 `planMode`/`skills`를 바탕으로 저장용 원문과 플랜 모드 활성화 여부를 계산합니다.
pub fn normalize_user_message_with_mentions(
    raw_message: &str,
    plan_mode: Option<bool>,
    skills: Option<&[String]>,
) -> (String, bool) {
    let trimmed = raw_message.trim();
    let mut prefix_tokens: Vec<String> = Vec::new();
    let has_plan_token = trimmed
        .split_whitespace()
        .any(|tok| tok == "@plan");
    let is_plan_active = plan_mode.unwrap_or(false) || has_plan_token;

    if is_plan_active && !has_plan_token {
        prefix_tokens.push("@plan".to_string());
    }

    if let Some(skill_list) = skills {
        for raw_name in skill_list {
            let name = raw_name.trim().trim_start_matches('@');
            if name.is_empty() {
                continue;
            }
            let token = format!("@{name}");
            let already_present = trimmed.split_whitespace().any(|w| w == token);
            if !already_present && !prefix_tokens.contains(&token) {
                prefix_tokens.push(token);
            }
        }
    }

    let stored_message = if prefix_tokens.is_empty() {
        trimmed.to_string()
    } else if trimmed.is_empty() {
        prefix_tokens.join(" ")
    } else {
        format!("{} {}", prefix_tokens.join(" "), trimmed)
    };

    (stored_message, is_plan_active)
}

#[cfg(test)]
mod tests {
    use super::{
        build_update_plan_function_response, normalize_user_message_with_mentions,
        parse_update_plan_args,
    };
    use crate::domains::chat::model::PlanStepStatus;
    use serde_json::json;

    #[test]
    fn parse_update_plan_args_validates_and_builds_remaining_steps() {
        let args = json!({
            "title": "재무 분석",
            "steps": [
                { "id": "step_1", "label": "자료 수집", "status": "done" },
                { "id": "step_2", "label": "요약 작성", "status": "in_progress" },
                { "id": "step_3", "label": "프리뷰 열기", "status": "pending" }
            ]
        });
        let plan = parse_update_plan_args("s-1", &args, 1234).expect("유효한 플랜이어야 합니다");
        assert_eq!(plan.steps.len(), 3);
        assert_eq!(plan.steps[1].status, PlanStepStatus::InProgress);

        let resp = build_update_plan_function_response(&plan);
        assert_eq!(resp["completedCount"], 1);
        assert_eq!(resp["totalCount"], 3);
        assert_eq!(resp["currentStep"], "step_2: 요약 작성");
        assert_eq!(resp["remainingSteps"].as_array().map(|a| a.len()), Some(2));
    }

    #[test]
    fn parse_update_plan_args_rejects_empty_and_invalid_status() {
        let empty_err = parse_update_plan_args("s-1", &json!({ "steps": [] }), 1)
            .expect_err("빈 단계는 실패해야 합니다");
        assert_eq!(empty_err.code(), "TOOL_TOAST_INVALID_PLAN_ARGS");

        let bad_status = parse_update_plan_args(
            "s-1",
            &json!({ "steps": [{ "id": "s1", "label": "작업", "status": "blocked" }] }),
            1,
        )
        .expect_err("잘못된 상태는 실패해야 합니다");
        assert_eq!(bad_status.code(), "TOOL_TOAST_INVALID_PLAN_ARGS");
    }

    #[test]
    fn normalize_user_message_with_mentions_preserves_and_dedups() {
        let skills = vec!["fin-report".to_string(), "csv-gen".to_string()];
        let (msg, is_plan) =
            normalize_user_message_with_mentions("보고서 작성해줘", Some(true), Some(&skills));
        assert!(is_plan);
        assert_eq!(msg, "@plan @fin-report @csv-gen 보고서 작성해줘");

        let (msg2, is_plan2) =
            normalize_user_message_with_mentions("@plan @fin-report 보고서", Some(true), Some(&skills));
        assert!(is_plan2);
        assert_eq!(msg2, "@csv-gen @plan @fin-report 보고서");
    }
}
