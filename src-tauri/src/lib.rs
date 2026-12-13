// Unit 2 이후 사용 예정인 의존성(reqwest 등) 경고를 억제합니다.
#![allow(unused_crate_dependencies)]

pub mod clients;
pub mod domains;
pub mod shared;

use std::path::Path;
use std::sync::OnceLock;

use tauri::Manager;
use tracing_appender::non_blocking::WorkerGuard;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

use crate::domains::chat::controller::{
    abort_chat, clear_session_plan, get_messages, get_session_plan, resolve_interview,
    retry_chat, send_chat_message,
};
use crate::domains::mcp::controller::{
    connect_mcp_server, delete_mcp_server, get_mcp_servers, resolve_mcp_approval,
    toggle_mcp_server,
};
use crate::domains::session::controller::{
    create_session, delete_session, delete_workspace_item, get_sessions, get_workspace_tree,
    import_workspace_files, move_workspace_item, rename_session, set_draft_workspace,
    set_session_workspace,
};
use crate::domains::settings::controller::{get_settings, update_settings};
use crate::domains::skill::controller::{
    delete_skill, get_skills, resolve_skill_approval, save_skill_config, toggle_skill,
};
use crate::domains::tool::controller::read_preview_file;
use crate::shared::db::DbPool;
use crate::shared::state::AppState;

static LOG_GUARD: OnceLock<WorkerGuard> = OnceLock::new();

/// 전역 `tracing` 로거(콘솔 + `app_data_dir/logs/vellum.log` 일별 롤링 파일)를 초기화합니다.
fn init_tracing(logs_dir: Option<&Path>) {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,vellum=debug"));
    let console_layer = tracing_subscriber::fmt::layer().with_target(true);

    if let Some(dir) = logs_dir
        && std::fs::create_dir_all(dir).is_ok()
    {
        let file_appender = tracing_appender::rolling::daily(dir, "vellum.log");
        let (non_blocking, guard) = tracing_appender::non_blocking(file_appender);
        let _ = LOG_GUARD.set(guard);

        let file_layer = tracing_subscriber::fmt::layer()
            .with_ansi(false)
            .with_target(true)
            .with_writer(non_blocking);

        let _ = tracing_subscriber::registry()
            .with(filter)
            .with(console_layer)
            .with(file_layer)
            .try_init();
        return;
    }

    let _ = tracing_subscriber::registry()
        .with(filter)
        .with(console_layer)
        .try_init();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir().map_err(|e| {
                Box::new(std::io::Error::other(format!(
                    "앱 데이터 경로 조회 실패: {e}"
                )))
            })?;
            let logs_dir = app_data_dir.join("logs");
            init_tracing(Some(&logs_dir));

            let db_path = app_data_dir.join("vellum.db");
            let db_pool = DbPool::new(&db_path).map_err(|e| {
                Box::new(std::io::Error::other(format!(
                    "SQLite 초기화 실패: {e}"
                )))
            })?;

            app.manage(AppState::new(db_pool));

            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let state = app_handle.state::<AppState>();
                crate::domains::tool::service::rebuild_sorted_tool_cache(&state).await;
                crate::domains::mcp::service::initialize_enabled_mcp_servers(&app_handle, &state)
                    .await;
            });

            tracing::info!(
                db_path = %db_path.display(),
                logs_dir = %logs_dir.display(),
                "Vellum 백엔드 초기화 완료"
            );
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            create_session,
            get_sessions,
            delete_session,
            rename_session,
            send_chat_message,
            retry_chat,
            abort_chat,
            get_messages,
            get_session_plan,
            clear_session_plan,
            resolve_interview,
            set_session_workspace,
            set_draft_workspace,
            get_workspace_tree,
            delete_workspace_item,
            move_workspace_item,
            import_workspace_files,
            read_preview_file,
            connect_mcp_server,
            get_mcp_servers,
            toggle_mcp_server,
            delete_mcp_server,
            resolve_mcp_approval,
            get_settings,
            update_settings,
            get_skills,
            save_skill_config,
            delete_skill,
            toggle_skill,
            resolve_skill_approval
        ]);

    match builder.build(tauri::generate_context!()) {
        Ok(app) => {
            app.run(|app_handle, event| {
                if let tauri::RunEvent::Exit = event {
                    let state = app_handle.state::<AppState>();
                    tauri::async_runtime::block_on(
                        crate::domains::mcp::service::shutdown_all_mcp_servers(&state),
                    );
                }
            });
        }
        Err(err) => {
            tracing::error!("Tauri 애플리케이션 초기화 중 치명적 오류 발생: {err}");
        }
    }
}
