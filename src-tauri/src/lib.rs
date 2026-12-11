// Unit 2 이후 사용 예정인 의존성(reqwest 등) 경고를 억제합니다.
#![allow(unused_crate_dependencies)]

pub mod clients;
pub mod domains;
pub mod shared;

use tauri::Manager;
use tracing_subscriber::EnvFilter;

use crate::domains::chat::controller::{abort_chat, get_messages, send_chat_message};
use crate::domains::mcp::controller::{
    connect_mcp_server, resolve_mcp_approval, toggle_mcp_server,
};
use crate::domains::session::controller::{
    create_session, delete_session, get_sessions, get_workspace_tree, set_session_workspace,
};
use crate::domains::settings::controller::{get_settings, update_settings};
use crate::domains::skill::controller::{
    delete_skill, get_skills, resolve_skill_approval, save_skill_config, toggle_skill,
};
use crate::domains::tool::controller::read_preview_file;
use crate::shared::db::DbPool;
use crate::shared::state::AppState;

/// 전역 `tracing` 로거를 초기화합니다. (중복 초기화 시 안전하게 무시)
fn init_tracing() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,vellum=debug"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .try_init();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_tracing();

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

            tracing::info!(db_path = %db_path.display(), "Vellum 백엔드 초기화 완료");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            create_session,
            get_sessions,
            delete_session,
            send_chat_message,
            abort_chat,
            get_messages,
            set_session_workspace,
            get_workspace_tree,
            read_preview_file,
            connect_mcp_server,
            toggle_mcp_server,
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
