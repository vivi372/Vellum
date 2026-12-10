use std::collections::HashSet;
use std::time::Instant;

use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;
use tracing::Instrument;

use crate::clients::gemini;
use crate::domains::chat::helper::{build_gemini_payload, mask_message_sensitive};
use crate::domains::chat::model::{
    ChatChunkEvent, ChatDoneEvent, ChatErrorEvent, ChatMessage, GetMessagesResponse,
};
use crate::domains::chat::repository;
use crate::shared::db::DbPool;
use crate::shared::error::AppError;
use crate::shared::state::{ActiveChatStream, AppState};
use crate::shared::store;
use crate::shared::utils::{mask_env_in_text, new_id, now_millis};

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

/// 사용자 메시지를 저장하고 API 컨텍스트 히스토리를 트랜잭션 내에서 조회·준비합니다.
#[tracing::instrument(skip(db, message), fields(session_id = %session_id, message_len = message.len()))]
pub fn save_user_message_and_load_context(
    db: &DbPool,
    session_id: &str,
    message: &str,
) -> Result<Vec<ChatMessage>, AppError> {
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

    let result = (|| -> Result<Vec<ChatMessage>, AppError> {
        let mut conn = db.lock_conn()?;
        let tx = conn.transaction()?;

        let anchor = repository::get_session_anchor(&tx, trimmed_id)?
            .ok_or_else(|| AppError::SessionNotFound(trimmed_id.to_string()))?;

        let now = now_millis();
        let user_msg = ChatMessage {
            id: new_id(),
            session_id: trimmed_id.to_string(),
            role: "user".to_string(),
            content: mask_env_in_text(trimmed_msg),
            tool_meta: None,
            created_at: now,
        };

        repository::insert_message(&tx, &user_msg)?;
        repository::touch_session_updated_at(&tx, trimmed_id, now)?;

        let history = repository::fetch_context_history(&tx, trimmed_id, anchor)?;
        tx.commit()?;
        Ok(history)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(history) => tracing::info!(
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

    let config = match store::get_gemini_store_config(&app) {
        Ok(cfg) => cfg,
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

    let api_key = match config.api_key {
        Some(key) => key,
        None => {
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

    let db_for_save = state.db.clone();
    let sid_for_save = trimmed_id.clone();
    let msg_for_save = message.clone();
    let blocking_save_span = tracing::Span::current();
    let history = tokio::task::spawn_blocking(move || {
        let _guard = blocking_save_span.enter();
        save_user_message_and_load_context(&db_for_save, &sid_for_save, &msg_for_save)
    })
    .await
    .map_err(|e| AppError::InternalFailed(format!("작업 스레드 오류: {e}")))??;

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

    let payload = build_gemini_payload(DEFAULT_THINKING_LEVEL, &[], &config.system_prompt, &history);
    let db = state.db.clone();
    let tokens_map = state.cancellation_tokens.clone();
    let model = config.model.clone();
    let sid_for_task = trimmed_id.clone();
    let span = tracing::info_span!(
        "chat_stream_task",
        trace_id = %trace_id,
        session_id = %sid_for_task,
        run_id = %run_id,
        model = %model
    );

    tokio::spawn(
        async move {
            let task_started = Instant::now();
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

            match stream_res {
                Ok(res) => {
                    if !res.full_text.is_empty() {
                        let db_clone = db.clone();
                        let sid_clone = sid_for_task.clone();
                        let text_clone = res.full_text;
                        let blocking_model_span = tracing::Span::current();
                        let save_res = tokio::task::spawn_blocking(move || {
                            let _guard = blocking_model_span.enter();
                            save_model_message(&db_clone, &sid_clone, &text_clone)
                        })
                        .await;

                        let save_err = match save_res {
                            Ok(Ok(_)) => None,
                            Ok(Err(err)) => Some(err),
                            Err(join_err) => Some(AppError::InternalFailed(format!(
                                "모델 메시지 저장 스레드 오류: {join_err}"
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
                                },
                            );
                            tracing::error!(
                                target: "vellum::service",
                                session_id = %sid_for_task,
                                error_code = %err.code(),
                                elapsed_ms = task_started.elapsed().as_millis() as u64,
                                "모델 메시지 저장 실패: {err}"
                            );
                            return;
                        }
                    }

                    let _ = app.emit(
                        "chat:done",
                        ChatDoneEvent {
                            session_id: sid_for_task.clone(),
                            cached_content_token_count: res.cached_content_token_count,
                        },
                    );
                    tracing::info!(
                        target: "vellum::service",
                        session_id = %sid_for_task,
                        cached_tokens = ?res.cached_content_token_count,
                        elapsed_ms = task_started.elapsed().as_millis() as u64,
                        "스트리밍 태스크 정상 완료"
                    );
                }
                Err(err) => {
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
                        },
                    );
                    tracing::warn!(
                        target: "vellum::service",
                        session_id = %sid_for_task,
                        error_code = %err.code(),
                        elapsed_ms = task_started.elapsed().as_millis() as u64,
                        "스트리밍 태스크 중단/실패: {err}"
                    );
                }
            }
        }
        .instrument(span),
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
