use std::time::{Duration, Instant};

use reqwest::Client;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::shared::error::AppError;
use crate::shared::utils::mask_sensitive;

/// Gemini HTTP 연결 타임아웃 (초)
const GEMINI_CONNECT_TIMEOUT_SECS: u64 = 15;

/// Gemini 초기 응답 헤더 수신 대기 타임아웃 (초 — thinking 모델 대용량 생성 대응)
const GEMINI_RESPONSE_WAIT_TIMEOUT_SECS: u64 = 120;

/// Gemini SSE 청크 수신 간 유휴 읽기 타임아웃 (초)
const GEMINI_CHUNK_IDLE_TIMEOUT_SECS: u64 = 90;

/// 일시적 과부하(429/5xx) 응답 시 최대 재시도 횟수 및 지수 백오프 대기 시간(초)
const GEMINI_MAX_RETRIES: u32 = 3;
const GEMINI_RETRY_BACKOFF_SECS: [u64; 3] = [1, 2, 4];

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

/// 일시적 서버 과부하 또는 요청 제한(`429`, `500`, `502`, `503`, `504`) 상태 코드인지 판별합니다.
pub fn is_retryable_status(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 429 | 500 | 502 | 503 | 504)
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

    let mut response_opt: Option<reqwest::Response> = None;
    for attempt in 0..=GEMINI_MAX_RETRIES {
        let send_fut = tokio::time::timeout(
            Duration::from_secs(GEMINI_RESPONSE_WAIT_TIMEOUT_SECS),
            client
                .post(&url)
                .header("x-goog-api-key", api_key)
                .header("Content-Type", "application/json")
                .json(payload)
                .send(),
        );

        let resp = tokio::select! {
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

        let status = resp.status();
        if status.is_success() {
            response_opt = Some(resp);
            break;
        }

        let body = resp.text().await.unwrap_or_default();
        let preview: String = body.chars().take(200).collect();
        if is_invalid_api_key_response(status, &body) {
            tracing::error!(
                target: "vellum::clients::gemini",
                status = %status,
                elapsed_ms = started.elapsed().as_millis() as u64,
                "Gemini API 키 인증 오류: {preview}"
            );
            return Err(AppError::ChatApiKeyMissing(format!(
                "API 키 인증 실패 (HTTP {status})"
            )));
        }

        if is_retryable_status(status) && attempt < GEMINI_MAX_RETRIES {
            let wait_secs = GEMINI_RETRY_BACKOFF_SECS[attempt as usize];
            tracing::warn!(
                target: "vellum::clients::gemini",
                status = %status,
                attempt = attempt + 1,
                max_retries = GEMINI_MAX_RETRIES,
                wait_secs = wait_secs,
                "Gemini API 일시적 과부하 응답으로 지수 백오프 재시도를 대기합니다: {preview}"
            );
            tokio::select! {
                biased;
                _ = cancel_token.cancelled() => {
                    return Err(AppError::ChatStreamInterrupted("사용자에 의해 중단되었습니다.".to_string()));
                }
                _ = tokio::time::sleep(Duration::from_secs(wait_secs)) => {}
            }
            continue;
        }

        tracing::error!(
            target: "vellum::clients::gemini",
            status = %status,
            attempt = attempt + 1,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "Gemini API 비정상 응답: {preview}"
        );
        return Err(AppError::ChatStreamInterrupted(format!(
            "Gemini API 오류 (HTTP {status}): {preview}"
        )));
    }

    let mut response = response_opt.ok_or_else(|| {
        AppError::ChatStreamInterrupted("Gemini API 응답을 수신하지 못했습니다.".to_string())
    })?;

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

/// 비스트리밍 단문 생성(`generateContent`)으로 짧은 요약·제목 텍스트를 생성합니다.
pub async fn generate_short_text(
    api_key: &str,
    model: &str,
    prompt: &str,
) -> Result<String, AppError> {
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    );
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(GEMINI_CONNECT_TIMEOUT_SECS))
        .build()
        .map_err(|e| AppError::ChatStreamInterrupted(format!("HTTP 클라이언트 생성 실패: {e}")))?;

    let payload = serde_json::json!({
        "contents": [
            {
                "role": "user",
                "parts": [{ "text": prompt }]
            }
        ],
        "generationConfig": {
            "maxOutputTokens": 1024,
            "temperature": 0.3
        }
    });

    let resp = tokio::time::timeout(
        Duration::from_secs(20),
        client
            .post(&url)
            .header("x-goog-api-key", api_key)
            .header("Content-Type", "application/json")
            .json(&payload)
            .send(),
    )
    .await
    .map_err(|_| AppError::ChatStreamInterrupted("제목 요약 응답 대기 시간 초과".to_string()))?
    .map_err(|e| AppError::ChatStreamInterrupted(format!("제목 요약 요청 실패: {e}")))?;

    if !resp.status().is_success() {
        return Err(AppError::ChatStreamInterrupted(format!(
            "제목 요약 API 오류 (HTTP {})",
            resp.status()
        )));
    }

    let json_body: Value = resp
        .json()
        .await
        .map_err(|e| AppError::ChatStreamInterrupted(format!("제목 요약 파싱 실패: {e}")))?;

    let parts = json_body
        .pointer("/candidates/0/content/parts")
        .and_then(|v| v.as_array());

    let mut text = String::new();
    if let Some(parts) = parts {
        for part in parts {
            let is_thought = part
                .get("thought")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            if !is_thought
                && let Some(t) = part.get("text").and_then(|v| v.as_str())
            {
                text.push_str(t);
            }
        }
    }

    let text = text.trim().to_string();
    if text.is_empty() {
        let finish_reason = json_body
            .pointer("/candidates/0/finishReason")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown");
        tracing::warn!(
            target: "vellum::clients::gemini",
            model = %model,
            finish_reason = %finish_reason,
            parts_count = parts.map(|p| p.len()).unwrap_or(0),
            "제목 요약 응답 텍스트가 비어 있습니다"
        );
    }

    Ok(text)
}
