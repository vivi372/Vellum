use std::collections::{HashMap, HashSet};
use std::time::Instant;

use serde_json::{Value, json};
use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;
use tracing::Instrument;

use crate::clients::gemini;
use crate::domains::chat::helper::{
    build_gemini_payload_with_contents, build_update_plan_function_response,
    compute_next_context_anchor, format_interview_summary_message, history_to_gemini_contents,
    mask_message_sensitive, mask_secrets_with_values, normalize_user_message_with_mentions,
    parse_interview_questions, parse_update_plan_args,
};
use crate::domains::chat::model::{
    ChatChunkEvent, ChatDoneEvent, ChatErrorEvent, ChatInterviewRequestPayload, ChatMessage,
    ChatPlanUpdatedPayload, ChatPreviewTriggerEvent, ChatToolStatusEvent, GetMessagesResponse,
    InterviewQuestion, ResolveInterviewRequest, RetrySnapshot, SessionPlan, ToolMetaEntry,
};
use crate::domains::chat::repository;
use crate::domains::mcp::service::{self as mcp_service, McpApprovalOutcome};
use crate::domains::session::repository as session_repository;
use crate::domains::settings::helper as settings_helper;
use crate::domains::settings::repository as settings_repository;
use crate::domains::skill::model::SkillApprovalOutcome;
use crate::domains::skill::service as skill_service;
use crate::domains::tool::service as tool_service;
use crate::shared::db::DbPool;
use crate::shared::error::AppError;
use crate::shared::state::{ActiveChatStream, AppState, PendingInterview};
use crate::shared::store;
use crate::shared::utils::{
    extract_and_mask_secrets, mask_env_in_text, new_id, now_millis, restore_secret_placeholders,
};

/// 기본 메시지 페이지 크기
pub const DEFAULT_PAGE_LIMIT: usize = 20;

/// 최대 허용 메시지 페이지 크기
pub const MAX_PAGE_LIMIT: usize = 100;

/// 기본 Gemini 4 thinking_level
const DEFAULT_THINKING_LEVEL: &str = "low";

/// 커서 기반 페이징으로 세션의 메시지 목록을 조회합니다 (`env` 마스킹 및 `hasMore`/`nextCursor` 계산).
#[tracing::instrument(skip(db), fields(session_id = %session_id, limit = ?limit, before_created_at = ?before_created_at))]
pub fn get_messages(
    db: &DbPool,
    session_id: &str,
    limit: Option<usize>,
    before_created_at: Option<i64>,
) -> Result<GetMessagesResponse, AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim();
    tracing::info!(
        target: "vellum::service",
        session_id = %trimmed_id,
        limit = ?limit,
        before_created_at = ?before_created_at,
        "get_messages 서비스 시작"
    );

    let resolved_limit = limit.unwrap_or(DEFAULT_PAGE_LIMIT).clamp(1, MAX_PAGE_LIMIT);

    let result = (|| -> Result<GetMessagesResponse, AppError> {
        if trimmed_id.is_empty() {
            return Err(AppError::SessionNotFound("빈 세션 ID".to_string()));
        }

        let conn = db.lock_conn()?;
        if repository::get_session_anchor(&conn, trimmed_id)?.is_none() {
            return Err(AppError::SessionNotFound(trimmed_id.to_string()));
        }

        let mut rows = repository::fetch_messages_page(
            &conn,
            trimmed_id,
            resolved_limit + 1,
            before_created_at,
        )?;

        let mut has_more = rows.len() > resolved_limit;
        if has_more {
            rows.truncate(resolved_limit);
            // 동일 created_at 경계가 잘리지 않도록 경계 타임스탬프의 동률 레코드를 함께 포함합니다.
            if let Some(cutoff_ts) = rows.last().map(|m| m.created_at) {
                let tie_group = repository::fetch_messages_at_timestamp(&conn, trimmed_id, cutoff_ts)?;
                let mut seen_ids: HashSet<String> = rows.iter().map(|m| m.id.clone()).collect();
                for msg in tie_group {
                    if seen_ids.insert(msg.id.clone()) {
                        rows.push(msg);
                    }
                }
                has_more = repository::has_messages_before(&conn, trimmed_id, cutoff_ts)?;
            }
        }

        // 타임라인 표시를 위해 오래된 메시지 → 최신 메시지 순으로 재정렬
        rows.reverse();

        let masked: Vec<ChatMessage> = rows.into_iter().map(mask_message_sensitive).collect();
        let next_cursor = if has_more {
            masked.first().map(|m| m.created_at)
        } else {
            None
        };

        Ok(GetMessagesResponse {
            messages: masked,
            has_more,
            next_cursor,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(res) => tracing::info!(
            target: "vellum::service",
            session_id = %trimmed_id,
            count = res.messages.len(),
            has_more = res.has_more,
            next_cursor = ?res.next_cursor,
            elapsed_ms = elapsed_ms,
            "get_messages 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %trimmed_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "get_messages 서비스 실패: {err}"
        ),
    }

    result
}

/// 사용자 메시지를 저장하고 N/M 체크포인트 블록 트리밍을 적용한 컨텍스트 히스토리를 로드합니다.
#[tracing::instrument(skip(db, message), fields(session_id = %session_id, message_len = message.len(), limit_n = limit_n, trim_block_m = trim_block_m))]
pub fn save_user_message_and_load_context_with_limits(
    db: &DbPool,
    session_id: &str,
    message: &str,
    limit_n: usize,
    trim_block_m: usize,
) -> Result<(String, String, Vec<ChatMessage>), AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim();
    let trimmed_msg = message.trim();

    if trimmed_id.is_empty() {
        return Err(AppError::SessionNotFound("빈 세션 ID".to_string()));
    }
    if trimmed_msg.is_empty() {
        return Err(AppError::ChatInvalidInput(
            "메시지 내용이 비어 있습니다.".to_string(),
        ));
    }

    let result = (|| -> Result<(String, String, Vec<ChatMessage>), AppError> {
        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;

        let anchor = repository::get_session_anchor(&tx, trimmed_id)?
            .ok_or_else(|| AppError::SessionNotFound(trimmed_id.to_string()))?;

        let now = now_millis();
        let masked_user_content = mask_env_in_text(trimmed_msg);
        let user_msg = ChatMessage {
            id: new_id(),
            session_id: trimmed_id.to_string(),
            role: "user".to_string(),
            content: masked_user_content.clone(),
            tool_meta: None,
            created_at: now,
        };

        repository::insert_message(&tx, &user_msg)?;
        repository::touch_session_updated_at(&tx, trimmed_id, now)?;
        let auto_title =
            crate::domains::session::helper::derive_auto_session_title(&masked_user_content);
        if auto_title != "새 대화" {
            session_repository::update_session_title_if_default(&tx, trimmed_id, &auto_title)?;
        }

        let mut history = repository::fetch_context_history(&tx, trimmed_id, anchor)?;
        if let Some(next_anchor) = compute_next_context_anchor(&history, limit_n, trim_block_m) {
            session_repository::update_session_context_anchor(&tx, trimmed_id, next_anchor)?;
            history = history.into_iter().skip(trim_block_m).collect();
        }
        tx.commit()?;
        Ok((user_msg.id, masked_user_content, history))
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok((_, _, history)) => tracing::info!(
            target: "vellum::service",
            session_id = %trimmed_id,
            history_count = history.len(),
            elapsed_ms = elapsed_ms,
            "사용자 메시지 저장 및 컨텍스트 로드 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %trimmed_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "사용자 메시지 저장 및 컨텍스트 로드 실패: {err}"
        ),
    }

    result
}

/// 사용자 메시지를 저장하고 API 컨텍스트 히스토리를 트랜잭션 내에서 조회·준비합니다.
#[tracing::instrument(skip(db, message), fields(session_id = %session_id, message_len = message.len()))]
pub fn save_user_message_and_load_context(
    db: &DbPool,
    session_id: &str,
    message: &str,
) -> Result<Vec<ChatMessage>, AppError> {
    let (_, _, history) = save_user_message_and_load_context_with_limits(
        db,
        session_id,
        message,
        store::DEFAULT_CONTEXT_LIMIT_N as usize,
        store::DEFAULT_CONTEXT_TRIM_BLOCK_M as usize,
    )?;
    Ok(history)
}

/// 에이전트 루프 종료 시 사용자 메시지 재마스킹·도구 로그·모델 응답을 단일 트랜잭션으로 저장합니다.
#[tracing::instrument(skip(db, user_msg_content, tool_logs, model_text, secret_values), fields(session_id = %session_id, tool_count = tool_logs.len(), model_len = model_text.len()))]
pub fn save_turn_completion(
    db: &DbPool,
    session_id: &str,
    user_msg_id: &str,
    user_msg_content: &str,
    tool_logs: &[ToolMetaEntry],
    model_text: &str,
    secret_values: &[String],
) -> Result<(), AppError> {
    save_turn_completion_replacing_error(
        db,
        session_id,
        user_msg_id,
        user_msg_content,
        tool_logs,
        model_text,
        secret_values,
        None,
    )?;
    Ok(())
}

/// 턴 종료 시 기존 오류 안내 메시지 삭제(선택)와 함께 도구 로그·모델 응답을 단일 트랜잭션으로 저장하고 삽입된 모델 메시지 ID를 반환합니다.
#[tracing::instrument(skip(db, user_msg_content, tool_logs, model_text, secret_values), fields(session_id = %session_id, user_msg_id = %user_msg_id, replace_message_id = ?replace_message_id, tool_count = tool_logs.len(), model_len = model_text.len()))]
#[allow(clippy::too_many_arguments)]
pub fn save_turn_completion_replacing_error(
    db: &DbPool,
    session_id: &str,
    user_msg_id: &str,
    user_msg_content: &str,
    tool_logs: &[ToolMetaEntry],
    model_text: &str,
    secret_values: &[String],
    replace_message_id: Option<&str>,
) -> Result<Option<String>, AppError> {
    let started = Instant::now();
    let result = (|| -> Result<Option<String>, AppError> {
        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;
        let mut now = now_millis();

        if let Some(old_id) = replace_message_id {
            repository::delete_message_by_id(&tx, session_id, old_id)?;
        }

        if !secret_values.is_empty() {
            let remasked_user = mask_secrets_with_values(user_msg_content, secret_values);
            repository::update_message_content(&tx, user_msg_id, &remasked_user)?;
        }

        if !tool_logs.is_empty() {
            let raw_meta = serde_json::to_string(tool_logs)
                .map_err(|e| AppError::InternalFailed(format!("tool_meta 직렬화 실패: {e}")))?;
            let masked_meta = mask_secrets_with_values(&raw_meta, secret_values);
            let tool_msg = ChatMessage {
                id: new_id(),
                session_id: session_id.to_string(),
                role: "tool".to_string(),
                content: format!("도구 실행 {}건 완료", tool_logs.len()),
                tool_meta: Some(masked_meta),
                created_at: now,
            };
            repository::insert_message(&tx, &tool_msg)?;
            now += 1;
        }

        let mut inserted_model_id = None;
        if !model_text.trim().is_empty() {
            let masked_model = mask_secrets_with_values(model_text, secret_values);
            let model_msg_id = new_id();
            let model_msg = ChatMessage {
                id: model_msg_id.clone(),
                session_id: session_id.to_string(),
                role: "model".to_string(),
                content: masked_model,
                tool_meta: None,
                created_at: now,
            };
            repository::insert_message(&tx, &model_msg)?;
            inserted_model_id = Some(model_msg_id);
        }

        repository::touch_session_updated_at(&tx, session_id, now)?;
        tx.commit()?;
        Ok(inserted_model_id)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(inserted_id) => tracing::info!(
            target: "vellum::service",
            session_id = %session_id,
            replace_message_id = ?replace_message_id,
            tool_count = tool_logs.len(),
            model_len = model_text.len(),
            inserted_model_id = ?inserted_id,
            elapsed_ms = elapsed_ms,
            "턴 종료 트랜잭션 저장 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %session_id,
            replace_message_id = ?replace_message_id,
            tool_count = tool_logs.len(),
            model_len = model_text.len(),
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "턴 종료 트랜잭션 저장 실패: {err}"
        ),
    }

    result
}

/// 모델 응답 메시지를 트랜잭션 내에서 SQLite에 저장합니다.
#[tracing::instrument(skip(db, content), fields(session_id = %session_id, content_len = content.len()))]
pub fn save_model_message(
    db: &DbPool,
    session_id: &str,
    content: &str,
) -> Result<ChatMessage, AppError> {
    let started = Instant::now();
    let result = (|| -> Result<ChatMessage, AppError> {
        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;
        let now = now_millis();
        let model_msg = ChatMessage {
            id: new_id(),
            session_id: session_id.to_string(),
            role: "model".to_string(),
            content: mask_env_in_text(content),
            tool_meta: None,
            created_at: now,
        };
        repository::insert_message(&tx, &model_msg)?;
        repository::touch_session_updated_at(&tx, session_id, now)?;
        tx.commit()?;
        Ok(model_msg)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(msg) => tracing::info!(
            target: "vellum::service",
            session_id = %session_id,
            message_id = %msg.id,
            elapsed_ms = elapsed_ms,
            "모델 응답 저장 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "모델 응답 저장 실패: {err}"
        ),
    }

    result
}

/// Gemini 4 SSE 스트리밍 태스크를 시작하고 `CancellationToken`을 등록합니다.
#[tracing::instrument(skip(app, state, message), fields(trace_id = %trace_id, session_id = %session_id, message_len = message.len()))]
pub async fn send_chat_message(
    app: AppHandle,
    state: &AppState,
    session_id: String,
    message: String,
    plan_mode: Option<bool>,
    skills: Option<Vec<String>>,
    trace_id: String,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim().to_string();
    tracing::info!(
        target: "vellum::service",
        trace_id = %trace_id,
        session_id = %trimmed_id,
        message_len = message.len(),
        "send_chat_message 서비스 시작"
    );

    let raw_settings = match settings_repository::load_raw_settings(&app, &trace_id) {
        Ok(raw) => raw,
        Err(err) => {
            tracing::error!(
                target: "vellum::service",
                trace_id = %trace_id,
                session_id = %trimmed_id,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "스토어 설정 로드 실패: {err}"
            );
            return Err(err);
        }
    };
    let resolved_settings = settings_helper::resolve_settings_from_raw(raw_settings);

    let api_key = match resolved_settings.gemini_api_key {
        Some(key) if !key.trim().is_empty() => key,
        _ => {
            let err = AppError::ChatApiKeyMissing(
                "설정에서 Gemini API 키를 먼저 등록해 주세요.".to_string(),
            );
            tracing::error!(
                target: "vellum::service",
                trace_id = %trace_id,
                session_id = %trimmed_id,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "Gemini API 키 미설정"
            );
            return Err(err);
        }
    };

    let (normalized_message, is_plan_mode) =
        normalize_user_message_with_mentions(&message, plan_mode, skills.as_deref());
    let (_db_masked, llm_user_message, secret_placeholders) =
        extract_and_mask_secrets(&normalized_message);
    let db_for_save = state.db.clone();
    let sid_for_save = trimmed_id.clone();
    let msg_for_save = normalized_message.clone();
    let limit_n = resolved_settings.context_limit_n as usize;
    let trim_block_m = resolved_settings.context_trim_block_m as usize;
    let blocking_save_span = tracing::Span::current();
    let (user_msg_id, user_msg_content, history) = tokio::task::spawn_blocking(move || {
        let _guard = blocking_save_span.enter();
        save_user_message_and_load_context_with_limits(
            &db_for_save,
            &sid_for_save,
            &msg_for_save,
            limit_n,
            trim_block_m,
        )
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))??;

    {
        let mut snapshots = state.retry_snapshots.lock().await;
        snapshots.remove(&trimmed_id);
    }

    let run_id = new_id();
    let cancel_token = CancellationToken::new();
    {
        let mut tokens = state.cancellation_tokens.lock().await;
        if let Some(prev) = tokens.insert(
            trimmed_id.clone(),
            ActiveChatStream {
                run_id: run_id.clone(),
                token: cancel_token.clone(),
            },
        ) {
            prev.token.cancel();
        }
    }

    let model = store::resolve_gemini_model_id(&resolved_settings.model);
    let system_prompt = resolved_settings.system_prompt.clone();
    let max_loop_count = resolved_settings.max_tool_loop_count;
    let sid_for_task = trimmed_id.clone();

    let mut contents = history_to_gemini_contents(&history);
    let prompt_base = if secret_placeholders.is_empty() {
        user_msg_content.clone()
    } else {
        llm_user_message.clone()
    };
    let effective_with_skills =
        skill_service::build_user_message_with_skills(&app, &prompt_base)
            .unwrap_or_else(|_| prompt_base.clone());
    let effective_user_prompt = if is_plan_mode {
        format!(
            "[플랜 모드 지침]\n먼저 update_plan으로 전체 단계를 등록하고, 각 단계를 시작·완료할 때마다 update_plan으로 상태를 갱신하며 진행하라. 모든 단계가 done이 될 때까지 작업을 임의로 중단하지 마라.\n\n{effective_with_skills}"
        )
    } else {
        effective_with_skills
    };
    if effective_user_prompt != user_msg_content
        && let Some(last_user) = contents
            .iter_mut()
            .rev()
            .find(|item| item.get("role").and_then(|r| r.as_str()) == Some("user"))
    {
        *last_user = json!({
            "role": "user",
            "parts": [{ "text": effective_user_prompt }]
        });
    }

    let span = tracing::info_span!(
        "chat_stream_task",
        trace_id = %trace_id,
        session_id = %sid_for_task,
        run_id = %run_id,
        model = %model,
        is_retry = false
    );

    if history.len() == 1 {
        spawn_first_question_title_summary(
            app.clone(),
            state.db.clone(),
            sid_for_task.clone(),
            api_key.clone(),
            user_msg_content.clone(),
        );
    }

    spawn_agent_loop_task(
        AgentLoopLaunchParams {
            app,
            state: state.clone(),
            sid_for_task,
            run_id,
            cancel_token,
            api_key,
            model,
            system_prompt,
            max_steps: max_loop_count,
            contents,
            user_msg_id,
            user_msg_content,
            captured_secrets: Vec::new(),
            secret_placeholders,
            replace_error_message_id: None,
        },
        span,
    );

    tracing::info!(
        target: "vellum::service",
        trace_id = %trace_id,
        session_id = %trimmed_id,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "send_chat_message 비동기 스트림 시작 완료"
    );
    Ok(())
}

/// 보관된 인메모리 스냅샷을 기반으로 중단/오류 지점부터 에이전트 루프를 재개합니다.
#[tracing::instrument(skip(app, state), fields(trace_id = %trace_id, session_id = %session_id))]
pub async fn retry_chat(
    app: AppHandle,
    state: &AppState,
    session_id: String,
    trace_id: String,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim().to_string();
    tracing::info!(
        target: "vellum::service",
        trace_id = %trace_id,
        session_id = %trimmed_id,
        "retry_chat 서비스 시작"
    );

    let result: Result<(String, u32), AppError> = async {
        if trimmed_id.is_empty() {
            return Err(AppError::ChatInvalidInput(
                "세션 ID가 비어 있어 재시도할 수 없습니다.".to_string(),
            ));
        }

        let snapshot = {
            let snapshots = state.retry_snapshots.lock().await;
            snapshots.get(&trimmed_id).cloned()
        }
        .ok_or_else(|| {
            AppError::ChatRetryUnavailable(
                "재시도 가능한 이전 요청 스냅샷이 없거나 만료되었습니다.".to_string(),
            )
        })?;

        let raw_settings = settings_repository::load_raw_settings(&app, &trace_id)?;
        let resolved_settings = settings_helper::resolve_settings_from_raw(raw_settings);
        let api_key = match resolved_settings.gemini_api_key {
            Some(key) if !key.trim().is_empty() => key,
            _ => {
                return Err(AppError::ChatApiKeyMissing(
                    "설정에서 Gemini API 키를 먼저 등록해 주세요.".to_string(),
                ));
            }
        };

        let run_id = new_id();
        let cancel_token = CancellationToken::new();
        {
            let mut tokens = state.cancellation_tokens.lock().await;
            if let Some(prev) = tokens.insert(
                trimmed_id.clone(),
                ActiveChatStream {
                    run_id: run_id.clone(),
                    token: cancel_token.clone(),
                },
            ) {
                prev.token.cancel();
            }
        }

        let model_name = snapshot.model.clone();
        let remaining_steps = snapshot.remaining_steps;
        let span = tracing::info_span!(
            "chat_stream_task",
            trace_id = %trace_id,
            session_id = %trimmed_id,
            run_id = %run_id,
            model = %model_name,
            is_retry = true
        );

        spawn_agent_loop_task(
            AgentLoopLaunchParams {
                app,
                state: state.clone(),
                sid_for_task: trimmed_id.clone(),
                run_id,
                cancel_token,
                api_key,
                model: snapshot.model,
                system_prompt: resolved_settings.system_prompt,
                max_steps: snapshot.remaining_steps,
                contents: snapshot.contents,
                user_msg_id: snapshot.user_msg_id,
                user_msg_content: snapshot.user_msg_content,
                captured_secrets: snapshot.captured_secrets,
                secret_placeholders: snapshot.secret_placeholders,
                replace_error_message_id: snapshot.last_error_message_id,
            },
            span,
        );

        Ok((model_name, remaining_steps))
    }
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match result {
        Ok((model_name, remaining_steps)) => {
            tracing::info!(
                target: "vellum::service",
                trace_id = %trace_id,
                session_id = %trimmed_id,
                model = %model_name,
                remaining_steps = remaining_steps,
                result = "()",
                elapsed_ms = elapsed_ms,
                "retry_chat 비동기 스트림 재개 완료"
            );
            Ok(())
        }
        Err(err) => {
            tracing::error!(
                target: "vellum::service",
                trace_id = %trace_id,
                session_id = %trimmed_id,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "retry_chat 서비스 실패: {err}"
            );
            Err(err)
        }
    }
}

/// 에이전트 루프 백그라운드 태스크 실행에 필요한 컨텍스트 파라미터
struct AgentLoopLaunchParams {
    app: AppHandle,
    state: AppState,
    sid_for_task: String,
    run_id: String,
    cancel_token: CancellationToken,
    api_key: String,
    model: String,
    system_prompt: String,
    max_steps: u32,
    contents: Vec<Value>,
    user_msg_id: String,
    user_msg_content: String,
    captured_secrets: Vec<String>,
    secret_placeholders: Vec<(String, String)>,
    replace_error_message_id: Option<String>,
}

/// Gemini 스트리밍 + 도구 실행 에이전트 루프를 비동기 태스크로 실행합니다.
fn spawn_agent_loop_task(params: AgentLoopLaunchParams, span: tracing::Span) {
    let AgentLoopLaunchParams {
        app,
        state: state_for_task,
        sid_for_task,
        run_id,
        cancel_token,
        api_key,
        model,
        system_prompt,
        max_steps,
        mut contents,
        user_msg_id,
        mut user_msg_content,
        mut captured_secrets,
        secret_placeholders,
        replace_error_message_id,
    } = params;
    let db = state_for_task.db.clone();
    let tokens_map = state_for_task.cancellation_tokens.clone();

    tokio::spawn(
        async move {
            let task_started = Instant::now();
            let mut tools_schema = state_for_task.tool_cache.lock().await.clone();
            if tools_schema.is_empty() {
                tools_schema = tool_service::rebuild_sorted_tool_cache(&state_for_task).await;
            }
            let mut tool_logs: Vec<ToolMetaEntry> = Vec::new();
            let mut final_text = String::new();
            let mut last_cached_tokens: Option<i64> = None;
            let mut loop_error: Option<AppError> = None;

            for step in 0..=max_steps {
                let remaining_steps = max_steps.saturating_sub(step);
                {
                    let mut snapshots = state_for_task.retry_snapshots.lock().await;
                    snapshots.insert(
                        sid_for_task.clone(),
                        RetrySnapshot {
                            session_id: sid_for_task.clone(),
                            contents: contents.clone(),
                            remaining_steps,
                            model: model.clone(),
                            user_msg_id: user_msg_id.clone(),
                            user_msg_content: user_msg_content.clone(),
                            captured_secrets: captured_secrets.clone(),
                            secret_placeholders: secret_placeholders.clone(),
                            last_error_message_id: replace_error_message_id.clone(),
                        },
                    );
                }

                let step_started = Instant::now();
                let payload = build_gemini_payload_with_contents(
                    DEFAULT_THINKING_LEVEL,
                    &tools_schema,
                    &system_prompt,
                    &contents,
                );
                let app_for_emit = app.clone();
                let sid_for_emit = sid_for_task.clone();

                let stream_res = gemini::stream_generate_content(
                    &api_key,
                    &model,
                    &payload,
                    cancel_token.clone(),
                    move |text| {
                        let _ = app_for_emit.emit(
                            "chat:chunk",
                            ChatChunkEvent {
                                session_id: sid_for_emit.clone(),
                                text,
                            },
                        );
                    },
                )
                .await;

                let res = match stream_res {
                    Ok(ok) => ok,
                    Err(err) => {
                        loop_error = Some(err);
                        break;
                    }
                };

                if let Some(tokens) = res.cached_content_token_count {
                    last_cached_tokens = Some(tokens);
                }
                tracing::info!(
                    target: "vellum::service",
                    session_id = %sid_for_task,
                    step = step,
                    function_call_count = res.function_calls.len(),
                    cached_tokens = ?res.cached_content_token_count,
                    step_elapsed_ms = step_started.elapsed().as_millis() as u64,
                    "에이전트 루프 단계 응답 수신"
                );
                if !res.full_text.is_empty() {
                    if !final_text.is_empty() {
                        final_text.push('\n');
                    }
                    final_text.push_str(&res.full_text);
                }

                if res.function_calls.is_empty() {
                    break;
                }

                if step == max_steps {
                    tracing::warn!(
                        target: "vellum::service",
                        session_id = %sid_for_task,
                        max_steps = max_steps,
                        "도구 호출 연속 상한에 도달하여 에이전트 루프를 종료합니다"
                    );
                    break;
                }

                contents.push(json!({
                    "role": "model",
                    "parts": res.raw_model_parts
                }));

                let mut response_parts: Vec<Value> = Vec::with_capacity(res.function_calls.len());
                for fc in res.function_calls {
                    if cancel_token.is_cancelled() {
                        loop_error = Some(AppError::ChatStreamInterrupted(
                            "사용자에 의해 중단되었습니다.".to_string(),
                        ));
                        break;
                    }

                    let _ = app.emit(
                        "chat:tool_status",
                        ChatToolStatusEvent {
                            session_id: sid_for_task.clone(),
                            tool_name: fc.name.clone(),
                            status: "running".to_string(),
                            summary: None,
                        },
                    );

                    if fc.name == "register_mcp_server" {
                        let server_name = fc
                            .args
                            .get("server_name")
                            .or_else(|| fc.args.get("serverName"))
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string();
                        let command = fc
                            .args
                            .get("command")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string();
                        let args_vec: Vec<String> = fc
                            .args
                            .get("args")
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|v| v.as_str().map(str::to_string))
                                    .collect()
                            })
                            .unwrap_or_default();
                        let env_map: HashMap<String, String> = fc
                            .args
                            .get("env")
                            .and_then(|v| v.as_object())
                            .map(|obj| {
                                obj.iter()
                                    .filter_map(|(k, v)| {
                                        v.as_str().map(|s| {
                                            (
                                                k.clone(),
                                                restore_secret_placeholders(
                                                    s,
                                                    &secret_placeholders,
                                                ),
                                            )
                                        })
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();

                        match mcp_service::request_and_wait_mcp_approval(
                            &app,
                            &state_for_task,
                            &sid_for_task,
                            server_name,
                            command,
                            args_vec,
                            env_map.clone(),
                            &cancel_token,
                        )
                        .await
                        {
                            Ok(McpApprovalOutcome::Approved(status)) => {
                                let new_secrets: Vec<String> = env_map.into_values().collect();
                                captured_secrets.extend(new_secrets.iter().cloned());

                                // 연결 성공 직후 SQLite의 사용자 메시지 원문에서 평문 시크릿을 즉시 마스킹합니다.
                                if !new_secrets.is_empty() {
                                    let remasked =
                                        mask_secrets_with_values(&user_msg_content, &captured_secrets);
                                    if remasked != user_msg_content {
                                        user_msg_content = remasked.clone();
                                        let db_mask = db.clone();
                                        let uid_mask = user_msg_id.clone();
                                        let mask_span = tracing::Span::current();
                                        let _ = tokio::task::spawn_blocking(move || {
                                            let _guard = mask_span.enter();
                                            let conn = db_mask.lock_conn()?;
                                            repository::update_message_content(
                                                &conn, &uid_mask, &remasked,
                                            )
                                        })
                                        .await;
                                    }
                                }

                                tools_schema = state_for_task.tool_cache.lock().await.clone();
                                let out = json!({
                                    "approved": true,
                                    "serverName": status.server_name,
                                    "tools": status.tools
                                });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "completed".to_string(),
                                        summary: Some(format!(
                                            "{} 연결 완료 ({}개 도구)",
                                            status.server_name,
                                            status.tools.len()
                                        )),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: true,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                            Ok(McpApprovalOutcome::Rejected) => {
                                let out = json!({
                                    "approved": false,
                                    "reason": "사용자가 MCP 서버 연결을 거절했습니다."
                                });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some("사용자가 연결을 거절했습니다.".to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                            Err(err) => {
                                if cancel_token.is_cancelled() {
                                    loop_error = Some(err);
                                    break;
                                }
                                let out = json!({ "error": err.to_string() });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some(err.to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                        }
                    } else if fc.name == "ask_user_interview" {
                        let interview_title = fc
                            .args
                            .get("title")
                            .and_then(|v| v.as_str())
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .unwrap_or("작업 방향 확인")
                            .to_string();
                        let questions = parse_interview_questions(&fc.args);
                        match request_and_wait_interview(
                            &app,
                            &state_for_task,
                            &sid_for_task,
                            &interview_title,
                            questions,
                            &cancel_token,
                        )
                        .await
                        {
                            Ok(response_req) => {
                                if response_req.submitted {
                                    if cancel_token.is_cancelled() {
                                        loop_error = Some(AppError::ChatStreamInterrupted(
                                            "사용자에 의해 중단되었습니다.".to_string(),
                                        ));
                                        break;
                                    }
                                    let raw_summary = format_interview_summary_message(
                                        &interview_title,
                                        &response_req.answers,
                                    );
                                    let masked_summary =
                                        mask_secrets_with_values(&raw_summary, &captured_secrets);
                                    let db_save_ans = db.clone();
                                    let sid_ans = sid_for_task.clone();
                                    let summary_for_db = masked_summary.clone();
                                    let ans_span = tracing::Span::current();
                                    let save_ans_res = tokio::task::spawn_blocking(move || {
                                        let _guard = ans_span.enter();
                                        let mut conn = db_save_ans.lock_conn()?;
                                        let tx = conn.transaction()?;
                                        let now = now_millis();
                                        let user_summary_msg = ChatMessage {
                                            id: new_id(),
                                            session_id: sid_ans.clone(),
                                            role: "user".to_string(),
                                            content: summary_for_db,
                                            tool_meta: None,
                                            created_at: now,
                                        };
                                        repository::insert_message(&tx, &user_summary_msg)?;
                                        repository::touch_session_updated_at(&tx, &sid_ans, now)?;
                                        tx.commit()?;
                                        Ok::<(), AppError>(())
                                    })
                                    .await;

                                    match save_ans_res {
                                        Ok(Ok(())) => {}
                                        Ok(Err(err)) => {
                                            tracing::error!(
                                                target: "vellum::service",
                                                session_id = %sid_for_task,
                                                error_code = %err.code(),
                                                "인터뷰 요약 메시지 SQLite 저장 실패: {err}"
                                            );
                                        }
                                        Err(join_err) => {
                                            tracing::error!(
                                                target: "vellum::service",
                                                session_id = %sid_for_task,
                                                "인터뷰 요약 메시지 저장 스레드 오류: {join_err}"
                                            );
                                        }
                                    }

                                    let out = json!({
                                        "submitted": true,
                                        "answers": response_req.answers
                                    });
                                    let _ = app.emit(
                                        "chat:tool_status",
                                        ChatToolStatusEvent {
                                            session_id: sid_for_task.clone(),
                                            tool_name: fc.name.clone(),
                                            status: "completed".to_string(),
                                            summary: Some(format!(
                                                "{} ({}개 응답 제출)",
                                                interview_title,
                                                response_req.answers.len()
                                            )),
                                        },
                                    );
                                    tool_logs.push(ToolMetaEntry {
                                        tool_name: fc.name.clone(),
                                        args: fc.args.clone(),
                                        success: true,
                                        output: out.clone(),
                                    });
                                    response_parts.push(json!({
                                        "functionResponse": {
                                            "name": fc.name,
                                            "response": out
                                        }
                                    }));
                                } else {
                                    let out = json!({
                                        "submitted": false,
                                        "reason": "사용자가 인터뷰를 건너뛰었습니다"
                                    });
                                    let _ = app.emit(
                                        "chat:tool_status",
                                        ChatToolStatusEvent {
                                            session_id: sid_for_task.clone(),
                                            tool_name: fc.name.clone(),
                                            status: "completed".to_string(),
                                            summary: Some("사용자가 인터뷰를 건너뛰었습니다.".to_string()),
                                        },
                                    );
                                    tool_logs.push(ToolMetaEntry {
                                        tool_name: fc.name.clone(),
                                        args: fc.args.clone(),
                                        success: true,
                                        output: out.clone(),
                                    });
                                    response_parts.push(json!({
                                        "functionResponse": {
                                            "name": fc.name,
                                            "response": out
                                        }
                                    }));
                                }
                            }
                            Err(err) => {
                                if cancel_token.is_cancelled() {
                                    loop_error = Some(err);
                                    break;
                                }
                                let out = json!({ "error": err.to_string() });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some(err.to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                        }
                    } else if fc.name == "save_skill" {
                        let skill_name = fc
                            .args
                            .get("name")
                            .or_else(|| fc.args.get("skillName"))
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string();
                        let description = fc
                            .args
                            .get("description")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string();
                        let skill_content = fc
                            .args
                            .get("content")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_string();

                        match skill_service::request_and_wait_skill_approval(
                            &app,
                            &state_for_task,
                            &sid_for_task,
                            &skill_name,
                            &description,
                            &skill_content,
                            &cancel_token,
                        )
                        .await
                        {
                            Ok(SkillApprovalOutcome::Approved) => {
                                let out = json!({
                                    "approved": true,
                                    "skillName": skill_name
                                });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "completed".to_string(),
                                        summary: Some(format!("@{skill_name} 스킬 저장 완료")),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: true,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                            Ok(SkillApprovalOutcome::Rejected) => {
                                let out = json!({
                                    "approved": false,
                                    "reason": "사용자가 스킬 저장을 취소했습니다."
                                });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some("사용자가 저장을 취소했습니다.".to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                            Err(err) => {
                                if cancel_token.is_cancelled() {
                                    loop_error = Some(err);
                                    break;
                                }
                                let out = json!({ "error": err.to_string() });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some(err.to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                        }
                    } else if fc.name == "update_plan" {
                        match execute_update_plan_tool(&app, &db, &sid_for_task, &fc.args).await {
                            Ok((plan, out)) => {
                                let done_cnt = plan
                                    .steps
                                    .iter()
                                    .filter(|s| s.status == crate::domains::chat::model::PlanStepStatus::Done)
                                    .count();
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "completed".to_string(),
                                        summary: Some(format!(
                                            "작업 계획 갱신 ({done_cnt}/{})",
                                            plan.steps.len()
                                        )),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: true,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                            Err(err) => {
                                let out = json!({
                                    "status": "error",
                                    "code": err.code(),
                                    "message": err.to_string(),
                                });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some(err.to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                        }
                    } else {
                        match tool_service::execute_tool_call(
                            &app,
                            &state_for_task,
                            &sid_for_task,
                            &fc.name,
                            &fc.args,
                        )
                        .await
                        {
                            Ok(outcome) => {
                                let status_str = if outcome.success {
                                    "completed"
                                } else {
                                    "failed"
                                };
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: status_str.to_string(),
                                        summary: None,
                                    },
                                );
                                if let Some(preview) = outcome.preview {
                                    let _ = app.emit(
                                        "chat:preview_trigger",
                                        ChatPreviewTriggerEvent {
                                            session_id: sid_for_task.clone(),
                                            path: preview.path,
                                            file_name: preview.file_name,
                                            content: preview.content,
                                            workbook_data: preview.workbook_data,
                                            truncated: preview.truncated,
                                            highlight: preview.highlight,
                                        },
                                    );
                                }
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: outcome.success,
                                    output: outcome.output.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": outcome.output
                                    }
                                }));
                            }
                            Err(err) => {
                                let out = json!({ "error": err.to_string() });
                                let _ = app.emit(
                                    "chat:tool_status",
                                    ChatToolStatusEvent {
                                        session_id: sid_for_task.clone(),
                                        tool_name: fc.name.clone(),
                                        status: "failed".to_string(),
                                        summary: Some(err.to_string()),
                                    },
                                );
                                tool_logs.push(ToolMetaEntry {
                                    tool_name: fc.name.clone(),
                                    args: fc.args.clone(),
                                    success: false,
                                    output: out.clone(),
                                });
                                response_parts.push(json!({
                                    "functionResponse": {
                                        "name": fc.name,
                                        "response": out
                                    }
                                }));
                            }
                        }
                    }
                }

                if loop_error.is_some() {
                    break;
                }

                contents.push(json!({
                    "role": "user",
                    "parts": response_parts
                }));
            }

            // 동일 run_id인 경우에만 원자적으로 맵에서 제거 (교체 취소된 경우 false)
            let is_current_stream = {
                let mut tokens = tokens_map.lock().await;
                match tokens.get(&sid_for_task) {
                    Some(active) if active.run_id == run_id => {
                        tokens.remove(&sid_for_task);
                        true
                    }
                    None => true,
                    Some(_) => false,
                }
            };

            if !is_current_stream {
                tracing::info!(
                    target: "vellum::service",
                    session_id = %sid_for_task,
                    run_id = %run_id,
                    elapsed_ms = task_started.elapsed().as_millis() as u64,
                    "새 요청으로 교체된 이전 스트림 종료(이벤트 발행 생략)"
                );
                return;
            }

            if let Some(err) = loop_error {
                let invoke_err = err.to_invoke_error();
                if !cancel_token.is_cancelled() {
                    let error_reply = format!(
                        "⚠️ 요청을 처리하는 중 오류가 발생했습니다.\n\n- **오류 코드:** `{}`\n- **상세 원인:** {}\n\n잠시 후 다시 시도하거나, 작업 범위가 큰 경우 단계별로 나누어 요청해 주세요.",
                        invoke_err.code, invoke_err.message
                    );
                    let db_clone = db.clone();
                    let sid_clone = sid_for_task.clone();
                    let replace_id_clone = replace_error_message_id.clone();
                    let blocking_err_span = tracing::Span::current();
                    let err_save_res = tokio::task::spawn_blocking(move || {
                        let _guard = blocking_err_span.enter();
                        save_turn_completion_replacing_error(
                            &db_clone,
                            &sid_clone,
                            &user_msg_id,
                            &user_msg_content,
                            &tool_logs,
                            &error_reply,
                            &captured_secrets,
                            replace_id_clone.as_deref(),
                        )
                    })
                    .await;

                    if let Ok(Ok(Some(new_err_msg_id))) = err_save_res {
                        let mut snapshots = state_for_task.retry_snapshots.lock().await;
                        if let Some(snap) = snapshots.get_mut(&sid_for_task) {
                            snap.last_error_message_id = Some(new_err_msg_id);
                        }
                    }
                }
                let _ = app.emit(
                    "chat:error",
                    ChatErrorEvent {
                        session_id: sid_for_task.clone(),
                        code: invoke_err.code,
                        message: invoke_err.message,
                    },
                );
                let _ = app.emit(
                    "chat:done",
                    ChatDoneEvent {
                        session_id: sid_for_task.clone(),
                        cached_content_token_count: None,
                        retry_available: Some(true),
                    },
                );
                tracing::warn!(
                    target: "vellum::service",
                    session_id = %sid_for_task,
                    error_code = %err.code(),
                    elapsed_ms = task_started.elapsed().as_millis() as u64,
                    "에이전트 루프 중단/실패: {err}"
                );
                return;
            }

            {
                let mut snapshots = state_for_task.retry_snapshots.lock().await;
                snapshots.remove(&sid_for_task);
            }

            if !tool_logs.is_empty()
                || !final_text.trim().is_empty()
                || !captured_secrets.is_empty()
                || replace_error_message_id.is_some()
            {
                let db_clone = db.clone();
                let sid_clone = sid_for_task.clone();
                let replace_id_clone = replace_error_message_id.clone();
                let blocking_model_span = tracing::Span::current();
                let save_res = tokio::task::spawn_blocking(move || {
                    let _guard = blocking_model_span.enter();
                    save_turn_completion_replacing_error(
                        &db_clone,
                        &sid_clone,
                        &user_msg_id,
                        &user_msg_content,
                        &tool_logs,
                        &final_text,
                        &captured_secrets,
                        replace_id_clone.as_deref(),
                    )
                })
                .await;

                let save_err = match save_res {
                    Ok(Ok(_)) => None,
                    Ok(Err(err)) => Some(err),
                    Err(join_err) => Some(AppError::InternalFailed(format!(
                        "턴 완료 저장 스레드 오류: {join_err}"
                    ))),
                };

                if let Some(err) = save_err {
                    let invoke_err = err.to_invoke_error();
                    let _ = app.emit(
                        "chat:error",
                        ChatErrorEvent {
                            session_id: sid_for_task.clone(),
                            code: invoke_err.code,
                            message: invoke_err.message,
                        },
                    );
                    let _ = app.emit(
                        "chat:done",
                        ChatDoneEvent {
                            session_id: sid_for_task.clone(),
                            cached_content_token_count: None,
                            retry_available: Some(false),
                        },
                    );
                    tracing::error!(
                        target: "vellum::service",
                        session_id = %sid_for_task,
                        error_code = %err.code(),
                        elapsed_ms = task_started.elapsed().as_millis() as u64,
                        "턴 완료 저장 실패: {err}"
                    );
                    return;
                }
            }

            let _ = app.emit(
                "chat:done",
                ChatDoneEvent {
                    session_id: sid_for_task.clone(),
                    cached_content_token_count: last_cached_tokens,
                    retry_available: Some(false),
                },
            );

            tracing::info!(
                target: "vellum::service",
                session_id = %sid_for_task,
                cached_tokens = ?last_cached_tokens,
                elapsed_ms = task_started.elapsed().as_millis() as u64,
                "에이전트 루프 태스크 정상 완료"
            );
        }
        .instrument(span),
    );
}

/// 첫 질문 전송 시 1회 백그라운드에서 Hydrogen 모델로 10자 이내 세션 제목을 요약해 갱신합니다.
fn spawn_first_question_title_summary(
    app: AppHandle,
    db: DbPool,
    session_id: String,
    api_key: String,
    user_msg_content: String,
) {
    let expected_auto_title =
        crate::domains::session::helper::derive_auto_session_title(&user_msg_content);
    if expected_auto_title == "새 대화" {
        return;
    }

    let user_excerpt: String = user_msg_content.chars().take(400).collect();
    tokio::spawn(async move {
        let db_check = db.clone();
        let sid_check = session_id.clone();
        let expected_check = expected_auto_title.clone();
        let should_summarize = tokio::task::spawn_blocking(move || {
            let Ok(conn) = db_check.lock_conn() else {
                return false;
            };
            session_repository::get_session_by_id(&conn, &sid_check)
                .ok()
                .flatten()
                .map(|s| s.title == expected_check)
                .unwrap_or(false)
        })
        .await
        .unwrap_or(false);

        if !should_summarize {
            return;
        }

        let prompt = format!(
            "다음 첫 질문을 10자 이내의 간결한 한국어 명사구 제목 하나로만 요약해 주세요. 따옴표, 마침표, 마크다운 기호 없이 제목 텍스트만 출력하세요.\n\n첫 질문: {user_excerpt}"
        );
        let raw_summary = match gemini::generate_short_text(
            &api_key,
            store::DEFAULT_GEMINI_MODEL,
            &prompt,
        )
        .await
        {
            Ok(text) => text,
            Err(err) => {
                tracing::warn!(
                    target: "vellum::service",
                    session_id = %session_id,
                    "첫 질문 자동 제목 요약 실패: {err}"
                );
                return;
            }
        };

        let cleaned: String = raw_summary
            .lines()
            .next()
            .unwrap_or_default()
            .trim()
            .trim_matches(|c| matches!(c, '"' | '\'' | '`' | '#' | '*'))
            .trim()
            .chars()
            .take(12)
            .collect();
        if cleaned.is_empty() {
            tracing::warn!(
                target: "vellum::service",
                session_id = %session_id,
                raw_len = raw_summary.len(),
                "첫 질문 자동 제목 요약 결과가 비어 있어 갱신을 건너뜁니다"
            );
            return;
        }
        if cleaned == expected_auto_title {
            return;
        }

        let db_update = db.clone();
        let sid_update = session_id.clone();
        let expected_update = expected_auto_title.clone();
        let cleaned_update = cleaned.clone();
        let updated = tokio::task::spawn_blocking(move || {
            let Ok(mut conn) = db_update.lock_conn() else {
                return 0usize;
            };
            let Ok(tx) = conn.transaction() else {
                return 0usize;
            };
            let rows = session_repository::update_session_title_if_matches(
                &tx,
                &sid_update,
                &expected_update,
                &cleaned_update,
            )
            .unwrap_or(0);
            if rows > 0 {
                let _ = tx.commit();
            }
            rows
        })
        .await
        .unwrap_or(0);

        if updated > 0 {
            tracing::info!(
                target: "vellum::service",
                session_id = %session_id,
                title = %cleaned,
                "첫 질문 기반 자동 세션 제목 요약 완료"
            );
            let _ = app.emit(
                "session:title_updated",
                serde_json::json!({
                    "sessionId": session_id,
                    "title": cleaned,
                }),
            );
        }
    });
}

/// 활성화된 세션의 `CancellationToken`을 트리거해 스트리밍을 즉시 중단합니다.
#[tracing::instrument(skip(state), fields(session_id = %session_id))]
pub async fn abort_chat(state: &AppState, session_id: &str) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim();

    let cancelled = {
        let mut tokens = state.cancellation_tokens.lock().await;
        if let Some(active) = tokens.remove(trimmed_id) {
            active.token.cancel();
            true
        } else {
            false
        }
    };

    tracing::info!(
        target: "vellum::service",
        session_id = %trimmed_id,
        cancelled = cancelled,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "abort_chat 처리 완료"
    );
    Ok(())
}

/// `chat:interview_request` 이벤트를 발행하고 `tokio::sync::oneshot`으로 사용자 인터뷰 응답을 대기합니다.
#[tracing::instrument(skip(app, state, cancel_token, questions), fields(session_id = %session_id, title = %title, question_count = questions.len()))]
pub async fn request_and_wait_interview(
    app: &AppHandle,
    state: &AppState,
    session_id: &str,
    title: &str,
    questions: Vec<InterviewQuestion>,
    cancel_token: &CancellationToken,
) -> Result<ResolveInterviewRequest, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        session_id = %session_id,
        title = %title,
        question_count = questions.len(),
        "request_and_wait_interview 서비스 시작"
    );

    if questions.is_empty() {
        let err = AppError::ChatInterviewInvalid("인터뷰 질문 목록이 비어 있습니다.".to_string());
        tracing::error!(
            target: "vellum::service",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = started.elapsed().as_millis() as u64,
            "request_and_wait_interview 실패: {err}"
        );
        return Err(err);
    }

    let request_id = new_id();
    let (tx, rx) = tokio::sync::oneshot::channel::<ResolveInterviewRequest>();
    {
        let mut pending = state.interview_pending.lock().await;
        pending.insert(
            request_id.clone(),
            PendingInterview {
                session_id: session_id.to_string(),
                questions: questions.clone(),
                sender: tx,
            },
        );
    }

    let payload = ChatInterviewRequestPayload {
        request_id: request_id.clone(),
        session_id: session_id.to_string(),
        title: title.to_string(),
        questions,
    };

    if let Err(err) = app.emit("chat:interview_request", payload) {
        let mut pending = state.interview_pending.lock().await;
        pending.remove(&request_id);
        let wrapped = AppError::InternalFailed(format!("인터뷰 요청 이벤트 발행 실패: {err}"));
        tracing::error!(
            target: "vellum::service",
            session_id = %session_id,
            request_id = %request_id,
            error_code = %wrapped.code(),
            elapsed_ms = started.elapsed().as_millis() as u64,
            "request_and_wait_interview 이벤트 발행 실패: {wrapped}"
        );
        return Err(wrapped);
    }

    tokio::select! {
        biased;
        _ = cancel_token.cancelled() => {
            let mut pending = state.interview_pending.lock().await;
            pending.remove(&request_id);
            tracing::info!(
                target: "vellum::service",
                session_id = %session_id,
                request_id = %request_id,
                elapsed_ms = started.elapsed().as_millis() as u64,
                "인터뷰 대기 중 중단됨"
            );
            Err(AppError::ChatStreamInterrupted("사용자에 의해 중단되었습니다.".to_string()))
        }
        res = rx => {
            let elapsed_ms = started.elapsed().as_millis() as u64;
            match res {
                Ok(ans) => {
                    tracing::info!(
                        target: "vellum::service",
                        session_id = %session_id,
                        request_id = %request_id,
                        submitted = ans.submitted,
                        answer_count = ans.answers.len(),
                        elapsed_ms = elapsed_ms,
                        "request_and_wait_interview 응답 수신 완료"
                    );
                    Ok(ans)
                }
                Err(_) => {
                    let err = AppError::ChatInterviewNotFound(request_id.clone());
                    tracing::error!(
                        target: "vellum::service",
                        session_id = %session_id,
                        request_id = %request_id,
                        error_code = %err.code(),
                        elapsed_ms = elapsed_ms,
                        "request_and_wait_interview 채널 종료 실패: {err}"
                    );
                    Err(err)
                }
            }
        }
    }
}

/// 사용자가 제출하거나 건너뛴 인터뷰 응답을 검증한 뒤 대기 중인 `oneshot` 채널로 전달합니다.
#[tracing::instrument(skip(state, request), fields(request_id = %request.request_id, session_id = %request.session_id, submitted = request.submitted, answer_count = request.answers.len()))]
pub async fn resolve_interview(
    state: &AppState,
    request: ResolveInterviewRequest,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_req_id = request.request_id.trim().to_string();
    let submitted = request.submitted;
    let answer_count = request.answers.len();

    tracing::info!(
        target: "vellum::service",
        request_id = %trimmed_req_id,
        session_id = %request.session_id,
        submitted = submitted,
        answer_count = answer_count,
        "resolve_interview 서비스 시작"
    );

    let result = (async {
        if trimmed_req_id.is_empty() {
            return Err(AppError::ChatInterviewNotFound("빈 요청 ID".to_string()));
        }

        let pending_entry = {
            let mut pending = state.interview_pending.lock().await;
            let Some(entry) = pending.get(&trimmed_req_id) else {
                return Err(AppError::ChatInterviewNotFound(trimmed_req_id.clone()));
            };
            if entry.session_id != request.session_id {
                return Err(AppError::ChatInterviewNotFound(trimmed_req_id.clone()));
            }

            if request.submitted {
                for q in &entry.questions {
                    if q.required == Some(true) {
                        let matched = request
                            .answers
                            .iter()
                            .find(|a| a.question_id == q.id);
                        let has_selected = matched
                            .and_then(|a| a.selected_options.as_ref())
                            .map(|opts| opts.iter().any(|s| !s.trim().is_empty()))
                            .unwrap_or(false);
                        let has_text = matched
                            .and_then(|a| a.text_answer.as_ref())
                            .map(|t| !t.trim().is_empty())
                            .unwrap_or(false);
                        let answered = if q.question_type == "text" {
                            has_text
                        } else {
                            has_selected || has_text
                        };
                        if !answered {
                            return Err(AppError::ChatInterviewInvalid(format!(
                                "필수 질문({})에 응답해 주세요.",
                                q.question
                            )));
                        }
                    }
                }
            }

            pending.remove(&trimmed_req_id)
        };

        let Some(entry) = pending_entry else {
            return Err(AppError::ChatInterviewNotFound(trimmed_req_id.clone()));
        };

        entry
            .sender
            .send(request)
            .map_err(|_| AppError::ChatInterviewNotFound(trimmed_req_id.clone()))?;
        Ok(())
    })
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(()) => tracing::info!(
            target: "vellum::service",
            request_id = %trimmed_req_id,
            submitted = submitted,
            answer_count = answer_count,
            result = "()",
            elapsed_ms = elapsed_ms,
            "resolve_interview 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            request_id = %trimmed_req_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "resolve_interview 서비스 실패: {err}"
        ),
    }

    result
}

/// `update_plan` 내장 도구를 실행해 검증된 플랜을 `sessions.plan_json`에 저장하고 `chat:plan_updated`를 발행합니다.
#[tracing::instrument(skip(app, db, args), fields(session_id = %session_id))]
async fn execute_update_plan_tool(
    app: &AppHandle,
    db: &DbPool,
    session_id: &str,
    args: &Value,
) -> Result<(SessionPlan, Value), AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::service",
        session_id = %session_id,
        "execute_update_plan_tool 서비스 시작"
    );

    let result: Result<(SessionPlan, Value), AppError> = async {
        let plan = parse_update_plan_args(session_id, args, now_millis())?;
        let plan_json = serde_json::to_string(&plan)
            .map_err(|e| AppError::InternalFailed(format!("플랜 직렬화 실패: {e}")))?;

        let db_clone = db.clone();
        let sid_clone = session_id.to_string();
        let span = tracing::Span::current();
        tokio::task::spawn_blocking(move || {
            let _guard = span.enter();
            let mut conn = db_clone.lock_conn()?;
            let tx = conn.transaction()?;
            repository::update_session_plan_json(&tx, &sid_clone, &plan_json)?;
            tx.commit()?;
            Ok::<(), AppError>(())
        })
        .await
        .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))??;

        let _ = app.emit(
            "chat:plan_updated",
            ChatPlanUpdatedPayload {
                session_id: session_id.to_string(),
                plan: Some(plan.clone()),
            },
        );

        let response_value = build_update_plan_function_response(&plan);
        Ok((plan, response_value))
    }
    .await;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok((plan, _)) => tracing::info!(
            target: "vellum::service",
            session_id = %session_id,
            step_count = plan.steps.len(),
            elapsed_ms = elapsed_ms,
            "execute_update_plan_tool 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %session_id,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "execute_update_plan_tool 서비스 실패: {err}"
        ),
    }

    result
}

/// 세션에 저장된 작업 계획(`sessions.plan_json`)을 조회합니다.
#[tracing::instrument(skip(db), fields(session_id = %session_id))]
pub async fn get_session_plan(db: &DbPool, session_id: &str) -> Result<Option<SessionPlan>, AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim().to_string();
    tracing::info!(
        target: "vellum::service",
        session_id = %trimmed_id,
        "get_session_plan 서비스 시작"
    );

    if trimmed_id.is_empty() {
        tracing::info!(
            target: "vellum::service",
            session_id = %trimmed_id,
            has_plan = false,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "get_session_plan 서비스 완료"
        );
        return Ok(None);
    }

    let db_clone = db.clone();
    let sid_for_log = trimmed_id.clone();
    let span = tracing::Span::current();
    let result = tokio::task::spawn_blocking(move || {
        let _guard = span.enter();
        let conn = db_clone.lock_conn()?;
        let raw_opt = repository::get_session_plan_json(&conn, &trimmed_id)?;
        let Some(raw) = raw_opt else {
            return Ok(None);
        };
        let parsed: SessionPlan = serde_json::from_str(&raw)
            .map_err(|e| AppError::DbQueryFailed(format!("저장된 플랜 JSON 파싱 실패: {e}")))?;
        Ok::<Option<SessionPlan>, AppError>(Some(parsed))
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))?;

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(plan) => tracing::info!(
            target: "vellum::service",
            session_id = %sid_for_log,
            has_plan = plan.is_some(),
            elapsed_ms = elapsed_ms,
            "get_session_plan 서비스 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::service",
            session_id = %sid_for_log,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "get_session_plan 서비스 실패: {err}"
        ),
    }

    result
}

/// 세션에 저장된 작업 계획(`sessions.plan_json`)을 초기화하고 `chat:plan_updated`를 발행합니다.
#[tracing::instrument(skip(app, db), fields(session_id = %session_id))]
pub async fn clear_session_plan(
    app: &AppHandle,
    db: &DbPool,
    session_id: &str,
) -> Result<(), AppError> {
    let started = Instant::now();
    let trimmed_id = session_id.trim().to_string();
    tracing::info!(
        target: "vellum::service",
        session_id = %trimmed_id,
        "clear_session_plan 서비스 시작"
    );

    if trimmed_id.is_empty() {
        tracing::info!(
            target: "vellum::service",
            session_id = %trimmed_id,
            result = "()",
            elapsed_ms = started.elapsed().as_millis() as u64,
            "clear_session_plan 서비스 완료"
        );
        return Ok(());
    }

    let db_clone = db.clone();
    let sid_clone = trimmed_id.clone();
    let span = tracing::Span::current();
    let db_result = tokio::task::spawn_blocking(move || {
        let _guard = span.enter();
        let mut conn = db_clone.lock_conn()?;
        let tx = conn.transaction()?;
        repository::clear_session_plan_json(&tx, &sid_clone)?;
        tx.commit()?;
        Ok::<(), AppError>(())
    })
    .await;
    match db_result {
        Ok(Ok(())) => {}
        Ok(Err(err)) => {
            tracing::error!(
                target: "vellum::service",
                session_id = %trimmed_id,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "clear_session_plan 서비스 실패: {err}"
            );
            return Err(err);
        }
        Err(join_err) => {
            let err = AppError::InternalFailed(format!("작업 스레드 오류: {join_err}"));
            tracing::error!(
                target: "vellum::service",
                session_id = %trimmed_id,
                error_code = %err.code(),
                elapsed_ms = started.elapsed().as_millis() as u64,
                "clear_session_plan 서비스 실패: {err}"
            );
            return Err(err);
        }
    }

    let _ = app.emit(
        "chat:plan_updated",
        ChatPlanUpdatedPayload {
            session_id: trimmed_id.clone(),
            plan: None,
        },
    );
    tracing::info!(
        target: "vellum::service",
        session_id = %trimmed_id,
        result = "()",
        elapsed_ms = started.elapsed().as_millis() as u64,
        "clear_session_plan 서비스 완료"
    );
    Ok(())
}
