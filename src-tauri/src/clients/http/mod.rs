use std::time::{Duration, Instant};

use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::shared::error::AppError;
use crate::shared::utils::mask_sensitive;

/// 외부 HTTP 요청 타임아웃 (초)
const HTTP_TIMEOUT_SECS: u64 = 15;

/// Tavily 검색 결과 스니펫 최대 길이 (문자 수)
pub const TAVILY_MAX_SNIPPET_CHARS: usize = 1_500;

/// `fetch` 응답 원시 바이트 수신 상한 (256 KB, 메모리 폭주 방지)
pub const FETCH_MAX_RAW_BYTES: usize = 256 * 1024;

/// `fetch` 응답 정제 본문 최대 길이 (문자 수)
pub const FETCH_MAX_CONTENT_CHARS: usize = 12_000;

/// Tavily 웹 검색 단일 결과 항목
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TavilySearchItem {
    pub title: String,
    pub url: String,
    pub content: String,
}

#[derive(Deserialize)]
struct TavilyApiResponse {
    #[serde(default)]
    results: Vec<TavilyRawItem>,
}

#[derive(Deserialize)]
struct TavilyRawItem {
    #[serde(default)]
    title: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    content: String,
}

/// 문자열을 최대 `max_chars` 글자까지 안전하게 절단합니다.
pub fn truncate_chars(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    let truncated: String = input.chars().take(max_chars).collect();
    format!("{truncated}...")
}

/// HTML 문자열에서 `<script>`/`<style>`과 태그를 제거하고 공백을 정리한 텍스트를 추출합니다.
pub fn extract_clean_text_from_html(html: &str) -> String {
    let mut out = String::with_capacity(html.len().min(FETCH_MAX_CONTENT_CHARS));
    let lower = html.to_ascii_lowercase();
    let bytes = html.as_bytes();
    let lower_bytes = lower.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if lower_bytes[i..].starts_with(b"<script") {
            if let Some(end) = lower[i..].find("</script>") {
                i += end + "</script>".len();
                out.push(' ');
                continue;
            }
            break;
        }
        if lower_bytes[i..].starts_with(b"<style") {
            if let Some(end) = lower[i..].find("</style>") {
                i += end + "</style>".len();
                out.push(' ');
                continue;
            }
            break;
        }
        if bytes[i] == b'<' {
            if let Some(close) = html[i..].find('>') {
                i += close + 1;
                out.push(' ');
                continue;
            }
            break;
        }

        if let Some(ch) = html[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }

    let decoded = out
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'");

    decoded.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Tavily API를 호출해 웹 검색 결과를 반환하는 순수 HTTP 어댑터입니다 (1~10건 범위).
pub async fn tavily_search(
    api_key: &str,
    query: &str,
    max_results: usize,
) -> Result<Vec<TavilySearchItem>, AppError> {
    let started = Instant::now();
    let bounded_results = max_results.clamp(1, 10);
    let masked_key = mask_sensitive(api_key);

    tracing::info!(
        target: "vellum::clients::http",
        query = %query,
        max_results = bounded_results,
        api_key = %masked_key,
        "Tavily 웹 검색 요청 시작"
    );

    let client = Client::builder()
        .timeout(Duration::from_secs(HTTP_TIMEOUT_SECS))
        .build()
        .map_err(|e| AppError::ToolExecutionFailed(format!("HTTP 클라이언트 생성 실패: {e}")))?;

    let res = client
        .post("https://api.tavily.com/search")
        .json(&json!({
            "api_key": api_key,
            "query": query,
            "max_results": bounded_results,
            "include_answer": false
        }))
        .send()
        .await
        .map_err(|e| AppError::ToolExecutionFailed(format!("Tavily 요청 실패: {e}")))?;

    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        let preview = truncate_chars(&body, 200);
        tracing::error!(
            target: "vellum::clients::http",
            status = %status,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "Tavily API 오류 응답: {preview}"
        );
        return Err(AppError::ToolExecutionFailed(format!(
            "Tavily 검색 오류 (HTTP {status}): {preview}"
        )));
    }

    let parsed: TavilyApiResponse = res
        .json()
        .await
        .map_err(|e| AppError::ToolExecutionFailed(format!("Tavily 응답 파싱 실패: {e}")))?;

    let items: Vec<TavilySearchItem> = parsed
        .results
        .into_iter()
        .take(bounded_results)
        .map(|item| TavilySearchItem {
            title: item.title,
            url: item.url,
            content: truncate_chars(&item.content, TAVILY_MAX_SNIPPET_CHARS),
        })
        .collect();

    tracing::info!(
        target: "vellum::clients::http",
        count = items.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "Tavily 웹 검색 완료"
    );

    Ok(items)
}

/// 지정된 웹 URL의 본문을 청크 상한(`FETCH_MAX_RAW_BYTES`)까지 읽어 정제된 텍스트로 반환하는 순수 HTTP 어댑터입니다.
pub async fn fetch_url_text(url: &str) -> Result<String, AppError> {
    let started = Instant::now();
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err(AppError::ToolExecutionFailed(
            "http:// 또는 https:// URL만 조회할 수 있습니다.".to_string(),
        ));
    }

    tracing::info!(
        target: "vellum::clients::http",
        url = %trimmed,
        "외부 URL fetch 시작"
    );

    let client = Client::builder()
        .timeout(Duration::from_secs(HTTP_TIMEOUT_SECS))
        .build()
        .map_err(|e| AppError::ToolExecutionFailed(format!("HTTP 클라이언트 생성 실패: {e}")))?;

    let mut res = client
        .get(trimmed)
        .send()
        .await
        .map_err(|e| AppError::ToolExecutionFailed(format!("URL 요청 실패: {e}")))?;

    let status = res.status();
    if !status.is_success() {
        return Err(AppError::ToolExecutionFailed(format!(
            "URL 응답 오류 (HTTP {status})"
        )));
    }

    let content_type = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    // 초대용량 응답 메모리 폭주 방지를 위해 청크 단위로 상한 바이트까지만 수신
    let mut raw_bytes: Vec<u8> = Vec::new();
    while let Some(chunk) = res
        .chunk()
        .await
        .map_err(|e| AppError::ToolExecutionFailed(format!("응답 청크 수신 실패: {e}")))?
    {
        let remaining = FETCH_MAX_RAW_BYTES.saturating_sub(raw_bytes.len());
        if remaining == 0 {
            break;
        }
        let take_len = chunk.len().min(remaining);
        raw_bytes.extend_from_slice(&chunk[..take_len]);
        if raw_bytes.len() >= FETCH_MAX_RAW_BYTES {
            break;
        }
    }

    let raw = String::from_utf8_lossy(&raw_bytes).into_owned();
    let cleaned = if content_type.contains("html") || raw.trim_start().starts_with('<') {
        extract_clean_text_from_html(&raw)
    } else {
        raw
    };

    let truncated = truncate_chars(&cleaned, FETCH_MAX_CONTENT_CHARS);
    tracing::info!(
        target: "vellum::clients::http",
        url = %trimmed,
        raw_bytes = raw_bytes.len(),
        text_len = truncated.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "외부 URL fetch 완료"
    );

    Ok(truncated)
}
