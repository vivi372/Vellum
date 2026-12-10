use std::time::{Duration, Instant};

use reqwest::Client;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::shared::error::AppError;
use crate::shared::utils::mask_sensitive;

/// Gemini HTTP 연결 타임아웃 (초)
const GEMINI_CONNECT_TIMEOUT_SECS: u64 = 15;

/// Gemini SSE 청크 수신 간 유휴 읽기 타임아웃 (초)
const GEMINI_CHUNK_IDLE_TIMEOUT_SECS: u64 = 30;

/// Gemini SSE 응답에서 추출한 단일 `functionCall` 정보
#[derive(Debug, Clone, PartialEq)]
pub struct GeminiFunctionCall {
    pub name: String,
    pub args: Value,
}

/// Gemini SSE 스트리밍 완료 결과
#[derive(Debug, Clone, PartialEq)]
pub struct GeminiStreamResult {
    pub full_text: String,
    pub function_calls: Vec<GeminiFunctionCall>,
    pub raw_model_parts: Vec<Value>,
    pub cached_content_token_count: Option<i64>,
    pub chunk_count: usize,
}

/// SSE `data: ...` 한 줄에서 파싱한 파트 묶음 `(text, function_calls, raw_parts, cached_tokens)`
pub type SseLineParts = (Option<String>, Vec<GeminiFunctionCall>, Vec<Value>, Option<i64>);

/// SSE `data: ...` 한 줄에서 텍스트, `functionCall`, 원본 파트 및 `cachedContentTokenCount`를 추출합니다.
pub fn parse_sse_line_parts(line: &str) -> Option<SseLineParts> {
    let trimmed = line.trim();
    if !trimmed.starts_with("data:") {
        return None;
    }

    let raw_json = trimmed.trim_start_matches("data:").trim();
    if raw_json.is_empty() || raw_json == "[DONE]" {
        return None;
    }

    let parsed: Value = serde_json::from_str(raw_json).ok()?;

    let mut text_acc = String::new();
    let mut function_calls = Vec::new();
    let mut raw_parts = Vec::new();

    if let Some(parts) = parsed
        .pointer("/candidates/0/content/parts")
        .and_then(|v| v.as_array())
    {
        for part in parts {
            if let Some(t) = part.get("text").and_then(|v| v.as_str()) {
                text_acc.push_str(t);
            }
            if let Some(fc) = part.get("functionCall")
                && let Some(name) = fc.get("name").and_then(|v| v.as_str())
            {
                let args = fc.get("args").cloned().unwrap_or_else(|| Value::Object(Default::default()));
                function_calls.push(GeminiFunctionCall {
                    name: name.to_string(),
                    args,
                });
                raw_parts.push(part.clone());
            }
        }
    }

    let text_opt = if text_acc.is_empty() {
        None
    } else {
        Some(text_acc)
    };

    let cached_tokens = parsed
        .pointer("/usageMetadata/cachedContentTokenCount")
        .and_then(|v| v.as_i64());

    if text_opt.is_none() && function_calls.is_empty() && cached_tokens.is_none() {
        return None;
    }

    Some((text_opt, function_calls, raw_parts, cached_tokens))
}

/// SSE `data: ...` 한 줄에서 텍스트 청크와 `cachedContentTokenCount`를 추출합니다.
pub fn parse_sse_line(line: &str) -> Option<(Option<String>, Option<i64>)> {
    let (text_opt, _fcs, _raw, cached_tokens) = parse_sse_line_parts(line)?;
    if text_opt.is_none() && cached_tokens.is_none() {
        return None;
    }
    Some((text_opt, cached_tokens))
}

/// 바이트 버퍼에서 완전한 개행(`\n`) 단위 SSE 라인을 추출해 텍스트·`functionCall`·캐시 토큰을 파싱합니다.
#[allow(clippy::too_many_arguments)]
pub fn drain_sse_byte_lines_full<F>(
    buffer: &mut Vec<u8>,
    flush_remaining: bool,
    full_text: &mut String,
    function_calls: &mut Vec<GeminiFunctionCall>,
    raw_model_parts: &mut Vec<Value>,
    cached_tokens: &mut Option<i64>,
    chunk_count: &mut usize,
    on_chunk: &mut F,
) where
    F: FnMut(String),
{
    let mut process_line = |line: &str| {
        if let Some((text_opt, fcs, raws, tokens_opt)) = parse_sse_line_parts(line) {
            if let Some(tokens) = tokens_opt {
                *cached_tokens = Some(tokens);
            }
            if let Some(text) = text_opt {
                *chunk_count += 1;
                full_text.push_str(&text);
                on_chunk(text);
            }
            function_calls.extend(fcs);
            raw_model_parts.extend(raws);
        }
    };

    while let Some(newline_idx) = buffer.iter().position(|&b| b == b'\n') {
        let line_bytes: Vec<u8> = buffer.drain(..=newline_idx).collect();
        let line = String::from_utf8_lossy(&line_bytes);
        process_line(&line);
    }

    if flush_remaining && !buffer.is_empty() {
        let line = String::from_utf8_lossy(buffer);
        if !line.trim().is_empty() {
            process_line(&line);
        }
        buffer.clear();
    }
}

/// 바이트 버퍼에서 완전한 개행(`\n`) 단위 SSE 라인을 추출해 파싱하고 청크 콜백을 호출합니다.
pub fn drain_sse_byte_lines<F>(
    buffer: &mut Vec<u8>,
    flush_remaining: bool,
    full_text: &mut String,
    cached_tokens: &mut Option<i64>,
    chunk_count: &mut usize,
    on_chunk: &mut F,
) where
    F: FnMut(String),
{
    let mut unused_fcs = Vec::new();
    let mut unused_parts = Vec::new();
    drain_sse_byte_lines_full(
        buffer,
        flush_remaining,
        full_text,
        &mut unused_fcs,
        &mut unused_parts,
        cached_tokens,
        chunk_count,
        on_chunk,
    );
}

/// HTTP 상태 코드와 본문을 검사해 API 키 오류 여부를 판별합니다.
fn is_invalid_api_key_response(status: reqwest::StatusCode, body: &str) -> bool {
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return true;
    }
    if status.as_u16() == 400 {
        let lower = body.to_ascii_lowercase();
        return lower.contains("api_key_invalid") || lower.contains("api key not valid");
    }
    false
}

/// Gemini 4 `streamGenerateContent?alt=sse` 엔드포인트에 스트리밍 요청을 보내는 순수 I/O 어댑터입니다.
pub async fn stream_generate_content<F>(
    api_key: &str,
    model: &str,
    payload: &Value,
    cancel_token: CancellationToken,
    mut on_chunk: F,
) -> Result<GeminiStreamResult, AppError>
where
    F: FnMut(String),
{
    let started = Instant::now();
    let masked_key = mask_sensitive(api_key);
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse"
    );

    tracing::info!(
        target: "vellum::clients::gemini",
        model = %model,
        api_key = %masked_key,
        connect_timeout_secs = GEMINI_CONNECT_TIMEOUT_SECS,
        idle_timeout_secs = GEMINI_CHUNK_IDLE_TIMEOUT_SECS,
        "Gemini SSE 요청 시작"
    );

    let client = Client::builder()
        .connect_timeout(Duration::from_secs(GEMINI_CONNECT_TIMEOUT_SECS))
        .build()
        .map_err(|e| AppError::ChatStreamInterrupted(format!("HTTP 클라이언트 생성 실패: {e}")))?;

    let send_fut = tokio::time::timeout(
        Duration::from_secs(GEMINI_CHUNK_IDLE_TIMEOUT_SECS),
        client
            .post(&url)
            .header("x-goog-api-key", api_key)
            .header("Content-Type", "application/json")
            .json(payload)
            .send(),
    );

    let mut response = tokio::select! {
        biased;
        _ = cancel_token.cancelled() => {
            tracing::info!(
                target: "vellum::clients::gemini",
                elapsed_ms = started.elapsed().as_millis() as u64,
                "Gemini SSE 연결 전 취소됨"
            );
            return Err(AppError::ChatStreamInterrupted("사용자에 의해 중단되었습니다.".to_string()));
        }
        res = send_fut => {
            let inner = res.map_err(|_| {
                AppError::ChatStreamInterrupted("Gemini API 응답 대기 시간이 초과되었습니다.".to_string())
            })?;
            inner.map_err(|e| {
                tracing::error!(
                    target: "vellum::clients::gemini",
                    elapsed_ms = started.elapsed().as_millis() as u64,
                    "Gemini HTTP 요청 실패: {e}"
                );
                AppError::ChatStreamInterrupted(format!("네트워크 요청 실패: {e}"))
            })?
        }
    };

    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        let preview: String = body.chars().take(200).collect();
        tracing::error!(
            target: "vellum::clients::gemini",
            status = %status,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "Gemini API 비정상 응답: {preview}"
        );
        if is_invalid_api_key_response(status, &body) {
            return Err(AppError::ChatApiKeyMissing(format!(
                "API 키 인증 실패 (HTTP {status})"
            )));
        }
        return Err(AppError::ChatStreamInterrupted(format!(
            "Gemini API 오류 (HTTP {status}): {preview}"
        )));
    }

    let mut byte_buffer: Vec<u8> = Vec::new();
    let mut full_text = String::new();
    let mut function_calls: Vec<GeminiFunctionCall> = Vec::new();
    let mut raw_model_parts: Vec<Value> = Vec::new();
    let mut cached_tokens: Option<i64> = None;
    let mut chunk_count: usize = 0;

    loop {
        let next_chunk = tokio::select! {
            biased;
            _ = cancel_token.cancelled() => {
                tracing::info!(
                    target: "vellum::clients::gemini",
                    chunk_count = chunk_count,
                    text_len = full_text.len(),
                    elapsed_ms = started.elapsed().as_millis() as u64,
                    "Gemini SSE 스트리밍 중 취소됨"
                );
                return Err(AppError::ChatStreamInterrupted("사용자에 의해 중단되었습니다.".to_string()));
            }
            chunk_res = tokio::time::timeout(
                Duration::from_secs(GEMINI_CHUNK_IDLE_TIMEOUT_SECS),
                response.chunk(),
            ) => {
                let inner = chunk_res.map_err(|_| {
                    tracing::error!(
                        target: "vellum::clients::gemini",
                        chunk_count = chunk_count,
                        elapsed_ms = started.elapsed().as_millis() as u64,
                        "Gemini SSE 유휴 읽기 타임아웃"
                    );
                    AppError::ChatStreamInterrupted("SSE 스트림 유휴 시간이 초과되었습니다.".to_string())
                })?;
                inner.map_err(|e| {
                    tracing::error!(
                        target: "vellum::clients::gemini",
                        chunk_count = chunk_count,
                        elapsed_ms = started.elapsed().as_millis() as u64,
                        "Gemini SSE 청크 수신 오류: {e}"
                    );
                    AppError::ChatStreamInterrupted(format!("스트림 수신 오류: {e}"))
                })?
            }
        };

        let Some(bytes) = next_chunk else {
            break;
        };

        byte_buffer.extend_from_slice(&bytes);
        drain_sse_byte_lines_full(
            &mut byte_buffer,
            false,
            &mut full_text,
            &mut function_calls,
            &mut raw_model_parts,
            &mut cached_tokens,
            &mut chunk_count,
            &mut on_chunk,
        );
    }

    drain_sse_byte_lines_full(
        &mut byte_buffer,
        true,
        &mut full_text,
        &mut function_calls,
        &mut raw_model_parts,
        &mut cached_tokens,
        &mut chunk_count,
        &mut on_chunk,
    );

    if !full_text.is_empty() {
        raw_model_parts.insert(0, serde_json::json!({ "text": full_text }));
    }

    tracing::info!(
        target: "vellum::clients::gemini",
        model = %model,
        chunk_count = chunk_count,
        text_len = full_text.len(),
        function_call_count = function_calls.len(),
        cached_tokens = ?cached_tokens,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "Gemini SSE 스트리밍 완료"
    );

    Ok(GeminiStreamResult {
        full_text,
        function_calls,
        raw_model_parts,
        cached_content_token_count: cached_tokens,
        chunk_count,
    })
}
