use std::time::Instant;

use tauri::{AppHandle, State};
use tracing::Instrument;

use crate::domains::tool::model::ReadPreviewFileResponse;
use crate::domains::tool::service;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// 프리뷰 패널 수동 새로고침 및 좌측 탐색기 클릭 직접 파일 읽기 Tauri IPC 커맨드
#[tauri::command]
pub async fn read_preview_file(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
    session_id: Option<String>,
    trace_id: Option<String>,
) -> Result<ReadPreviewFileResponse, AppError> {
    let tid = trace_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let span = tracing::info_span!(
        "ipc_read_preview_file",
        trace_id = %tid,
        path = %path,
        session_id = ?session_id
    );

    async move {
        let started = Instant::now();
        tracing::info!(
            target: "vellum::controller",
            trace_id = %tid,
            path = %path,
            session_id = ?session_id,
            "read_preview_file 진입"
        );

        let result = service::read_preview_file_with_app(&app, &state, session_id, path).await;
        let elapsed_ms = started.elapsed().as_millis() as u64;

        match &result {
            Ok(res) => tracing::info!(
                target: "vellum::controller",
                trace_id = %tid,
                file_name = %res.file_name,
                content_len = res.content.len(),
                elapsed_ms = elapsed_ms,
                "read_preview_file 응답 완료"
            ),
            Err(err) => tracing::error!(
                target: "vellum::controller",
                trace_id = %tid,
                error_code = %err.code(),
                elapsed_ms = elapsed_ms,
                "read_preview_file 실패: {err}"
            ),
        }
        result
    }
    .instrument(span)
    .await
}
