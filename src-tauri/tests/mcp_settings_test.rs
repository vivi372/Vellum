// Unit 4 외부 stdio MCP 브릿지, 도구 스키마 결정론적 정렬 및 설정 검증 통합 테스트

use std::collections::HashMap;
use std::time::Duration;

use serde_json::{Value, json};
use vellum_lib::clients::mcp_stdio::{McpRawTool, McpStdioClient};
use vellum_lib::domains::mcp::helper::{extract_env_keys, format_namespaced_tool_name};
use vellum_lib::domains::mcp::service::{
    shutdown_all_mcp_servers, spawn_and_register_mcp, stop_and_unregister_mcp,
};
use vellum_lib::domains::settings::helper::{
    mask_settings_for_frontend, merge_settings_for_save, resolve_settings_from_raw,
    validate_settings,
};
use vellum_lib::domains::settings::model::{AppSettings, RawSettingsRecord};
use vellum_lib::domains::tool::service::{
    builtin_tool_definitions, merge_and_sort_tool_schemas,
};
use vellum_lib::shared::db::DbPool;
use vellum_lib::shared::error::AppError;
use vellum_lib::shared::state::AppState;
use vellum_lib::shared::store::{
    DEFAULT_CONTEXT_LIMIT_N, DEFAULT_CONTEXT_TRIM_BLOCK_M, DEFAULT_MAX_TOOL_LOOP_COUNT,
    DEFAULT_STATIC_SYSTEM_PROMPT, MODEL_DISPLAY_HYDROGEN, MODEL_DISPLAY_NEON,
};

async fn create_test_state() -> AppState {
    let pool = DbPool::new_in_memory().expect("테스트용 인메모리 SQLite 연결 실패");
    AppState::new(pool)
}

fn build_mock_mcp_js(tool_names: &[&str]) -> String {
    let tools_json: Vec<String> = tool_names
        .iter()
        .map(|name| {
            format!(
                r#"{{ name: '{name}', description: '{name} desc', inputSchema: {{ type: 'object', properties: {{ echo: {{ type: 'string' }} }} }} }}"#
            )
        })
        .collect();
    let tools_array = tools_json.join(", ");

    format!(
        r#"
const readline = require('readline');
const rl = readline.createInterface({{ input: process.stdin, crlfDelay: Infinity }});
rl.on('line', (line) => {{
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (req.method === 'initialize') {{
    process.stdout.write(JSON.stringify({{
      jsonrpc: '2.0',
      id: req.id,
      result: {{ protocolVersion: '2024-11-05', capabilities: {{ tools: {{}} }}, serverInfo: {{ name: 'mock', version: '1.0' }} }}
    }}) + '\n');
  }} else if (req.method === 'tools/list') {{
    process.stdout.write(JSON.stringify({{
      jsonrpc: '2.0',
      id: req.id,
      result: {{ tools: [{tools_array}] }}
    }}) + '\n');
  }} else if (req.method === 'tools/call') {{
    process.stdout.write(JSON.stringify({{
      jsonrpc: '2.0',
      id: req.id,
      result: {{ content: [{{ type: 'text', text: 'echo:' + (req.params?.arguments?.echo || '') }}] }}
    }}) + '\n');
  }}
}});
"#
    )
}

#[tokio::test]
async fn test_stdio_mcp_spawn_tools_call_reconnect_and_shutdown() {
    let state = create_test_state().await;
    let mock_v1 = build_mock_mcp_js(&["zebra_tool", "alpha_tool"]);

    let mut env = HashMap::new();
    env.insert("MOCK_SECRET".to_string(), "super-secret-token".to_string());

    let status = spawn_and_register_mcp(
        &state,
        "mock_alpha".to_string(),
        "node".to_string(),
        vec!["-e".to_string(), mock_v1],
        env.clone(),
    )
    .await
    .expect("목 MCP 서버 스폰 및 등록 실패");

    assert_eq!(status.server_name, "mock_alpha");
    assert!(status.enabled);
    assert_eq!(status.tools, vec!["zebra_tool", "alpha_tool"]);

    // tool_cache가 내장 10종 + 외부 2종(총 12종)으로 정렬되었는지 확인
    let cached_names: Vec<String> = {
        let cache = state.tool_cache.lock().await;
        cache
            .iter()
            .filter_map(|v| v.get("name").and_then(|n| n.as_str()).map(str::to_string))
            .collect()
    };
    assert_eq!(cached_names.len(), 23);
    assert!(cached_names.contains(&"mcp__mock_alpha__alpha_tool".to_string()));
    assert!(cached_names.contains(&"mcp__mock_alpha__zebra_tool".to_string()));

    // 실제 tools/call 호출 확인
    let call_result = {
        let servers = state.mcp_servers.lock().await;
        let server = servers.get("mock_alpha").expect("등록된 서버 누락");
        let mut client = server.client.lock().await;
        client
            .call_tool("alpha_tool", json!({ "echo": "hello_vellum" }))
            .await
            .expect("tools/call 실패")
    };
    assert!(call_result.to_string().contains("echo:hello_vellum"));

    // 동일 serverName 재연결 시 기존 프로세스를 먼저 종료·회수한 뒤 새 도구를 등록하는지 확인
    let mock_v2 = build_mock_mcp_js(&["v2_only_tool"]);
    let status_v2 = spawn_and_register_mcp(
        &state,
        "mock_alpha".to_string(),
        "node".to_string(),
        vec!["-e".to_string(), mock_v2],
        env,
    )
    .await
    .expect("동일 serverName 재연결 실패");
    assert_eq!(status_v2.tools, vec!["v2_only_tool"]);
    assert_eq!(state.mcp_servers.lock().await.len(), 1);
    assert_eq!(state.tool_cache.lock().await.len(), 22);

    // 중지 및 회수 후 tool_cache가 내장 21종으로 복원되는지 확인
    stop_and_unregister_mcp(&state, "mock_alpha")
        .await
        .expect("MCP 서버 중지 실패");
    assert!(state.mcp_servers.lock().await.is_empty());
    assert_eq!(state.tool_cache.lock().await.len(), 21);

    shutdown_all_mcp_servers(&state).await;
}

#[tokio::test]
async fn test_stdio_mcp_invalid_command_crash_and_timeout() {
    let state = create_test_state().await;

    // 1) 존재하지 않는 실행 파일
    let err = spawn_and_register_mcp(
        &state,
        "broken".to_string(),
        "definitely_nonexistent_vellum_mcp_binary_12345".to_string(),
        vec![],
        HashMap::new(),
    )
    .await
    .expect_err("존재하지 않는 실행 파일은 실패해야 합니다");
    assert_eq!(err.code(), "MCP_MODAL_SPAWN_FAILED");
    assert!(matches!(err, AppError::McpSpawnFailed(_)));

    // 2) 실행 직후 크래시 종료되는 서버
    let crash_err = spawn_and_register_mcp(
        &state,
        "crasher".to_string(),
        "node".to_string(),
        vec!["-e".to_string(), "process.exit(1);".to_string()],
        HashMap::new(),
    )
    .await
    .expect_err("크래시 종료 서버는 실패해야 합니다");
    assert_eq!(crash_err.code(), "MCP_MODAL_SPAWN_FAILED");
    assert!(state.mcp_servers.lock().await.is_empty());

    // 3) initialize 무응답 타임아웃 검증
    let timeout_err = match McpStdioClient::spawn_and_initialize_with_timeout(
        "node",
        &[
            "-e".to_string(),
            "setInterval(() => {}, 10000);".to_string(),
        ],
        &HashMap::new(),
        Duration::from_millis(150),
    )
    .await
    {
        Ok(_) => panic!("무응답 서버는 타임아웃으로 실패해야 합니다"),
        Err(err) => err,
    };
    assert_eq!(timeout_err.code(), "MCP_MODAL_SPAWN_FAILED");

    // 4) initialize 성공 후 tools/list 무응답 타임아웃 검증
    let init_only_js = r#"
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: { protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'hang', version: '1.0' } }
    }) + '\n');
  }
});
"#;
    let mut hang_client = McpStdioClient::spawn_and_initialize_with_timeout(
        "node",
        &["-e".to_string(), init_only_js.to_string()],
        &HashMap::new(),
        Duration::from_millis(150),
    )
    .await
    .expect("initialize 자체는 성공해야 합니다");
    let list_err = hang_client
        .list_tools()
        .await
        .expect_err("tools/list 무응답은 타임아웃 에러여야 합니다");
    assert_eq!(list_err.code(), "MCP_TOAST_PROTOCOL_FAILED");
    let _ = hang_client.shutdown().await;
}

#[test]
fn test_deterministic_tool_schema_sorting_collisions_and_case_tiebreak() {
    let builtins = builtin_tool_definitions();
    assert_eq!(builtins.len(), 21);

    // 내장 도구명(read_file)과 충돌하는 외부 도구 및 다중 서버 간 동일 도구명(ping), 대소문자 타이브레이커 검증
    let external_order_a = vec![
        (
            "beta".to_string(),
            McpRawTool {
                name: "ping".to_string(),
                description: Some("beta ping".to_string()),
                input_schema: json!({ "type": "object" }),
            },
        ),
        (
            "alpha".to_string(),
            McpRawTool {
                name: "read_file".to_string(),
                description: Some("alpha read_file".to_string()),
                input_schema: json!({ "type": "object" }),
            },
        ),
        (
            "Alpha".to_string(),
            McpRawTool {
                name: "ping".to_string(),
                description: Some("Alpha ping".to_string()),
                input_schema: json!({ "type": "object" }),
            },
        ),
        (
            "alpha".to_string(),
            McpRawTool {
                name: "ping".to_string(),
                description: Some("alpha ping".to_string()),
                input_schema: json!({ "type": "object" }),
            },
        ),
    ];

    let mut external_order_b = external_order_a.clone();
    external_order_b.reverse();

    let sorted_a = merge_and_sort_tool_schemas(&builtins, &external_order_a);
    let sorted_b = merge_and_sort_tool_schemas(&builtins, &external_order_b);
    assert_eq!(sorted_a, sorted_b);

    let names: Vec<&str> = sorted_a
        .iter()
        .filter_map(|v| v.get("name").and_then(Value::as_str))
        .collect();

    assert_eq!(
        names,
        vec![
            "ask_user_interview",
            "edit_file",
            "fetch",
            "list_files",
            "list_skills",
            "open_preview",
            "read_file",
            "read_html_reference",
            "read_skill",
            "register_mcp_server",
            "save_skill",
            "search_docs",
            "update_plan",
            "web_search",
            "write_file",
            "xlsx_export_sql",
            "xlsx_format",
            "xlsx_inspect",
            "xlsx_query",
            "xlsx_read_range",
            "xlsx_update_cells",
            "mcp__Alpha__ping",
            "mcp__alpha__ping",
            "mcp__alpha__read_file",
            "mcp__beta__ping",
        ]
    );
}

#[test]
fn test_mcp_helpers_and_settings_validation_fallback_merge_and_masking() {
    let mut env = HashMap::new();
    env.insert("GITHUB_TOKEN".to_string(), "secret_1".to_string());
    env.insert("API_KEY".to_string(), "secret_2".to_string());
    assert_eq!(extract_env_keys(&env), vec!["API_KEY", "GITHUB_TOKEN"]);
    assert_eq!(
        format_namespaced_tool_name("github", "create_issue"),
        "mcp__github__create_issue"
    );

    // 빈 스토어(Empty State) 기본값 폴백 검증
    let fallback = resolve_settings_from_raw(RawSettingsRecord::default());
    assert_eq!(fallback.model, MODEL_DISPLAY_HYDROGEN);
    assert_eq!(fallback.system_prompt, DEFAULT_STATIC_SYSTEM_PROMPT);
    assert_eq!(fallback.max_tool_loop_count, DEFAULT_MAX_TOOL_LOOP_COUNT);
    assert_eq!(fallback.context_limit_n, DEFAULT_CONTEXT_LIMIT_N);
    assert_eq!(fallback.context_trim_block_m, DEFAULT_CONTEXT_TRIM_BLOCK_M);
    assert_eq!(fallback.gemini_api_key, None);

    // 구형 모델 ID("gemini-4-neon") 및 손상된 범위 값 폴백 검증
    let legacy_raw = RawSettingsRecord {
        selected_model: Some("gemini-4-neon".to_string()),
        max_tool_loop_count: Some(999),
        context_limit_n: Some(10),
        context_trim_block_m: Some(10),
        ..Default::default()
    };
    let legacy_resolved = resolve_settings_from_raw(legacy_raw);
    assert_eq!(legacy_resolved.model, MODEL_DISPLAY_NEON);
    assert_eq!(legacy_resolved.max_tool_loop_count, DEFAULT_MAX_TOOL_LOOP_COUNT);
    assert_eq!(legacy_resolved.context_limit_n, DEFAULT_CONTEXT_LIMIT_N);
    assert_eq!(legacy_resolved.context_trim_block_m, DEFAULT_CONTEXT_TRIM_BLOCK_M);

    // API 키 보존("***" / None) 및 삭제("") 병합 검증
    let existing = RawSettingsRecord {
        gemini_api_key: Some("real-gemini-secret".to_string()),
        tavily_api_key: Some("real-tavily-secret".to_string()),
        ..Default::default()
    };
    let incoming_keep_and_omit = AppSettings {
        gemini_api_key: Some("***".to_string()),
        tavily_api_key: None,
        model: MODEL_DISPLAY_HYDROGEN.to_string(),
        system_prompt: "test".to_string(),
        default_workspace_path: "C:/workspace".to_string(),
        max_tool_loop_count: 15,
        context_limit_n: 20,
        context_trim_block_m: 10,
    };
    let merged_keep = merge_settings_for_save(&existing, &incoming_keep_and_omit);
    assert_eq!(merged_keep.gemini_api_key.as_deref(), Some("real-gemini-secret"));
    assert_eq!(merged_keep.tavily_api_key.as_deref(), Some("real-tavily-secret"));

    let incoming_delete = AppSettings {
        gemini_api_key: Some("".to_string()),
        tavily_api_key: Some("new-tavily-key".to_string()),
        ..incoming_keep_and_omit.clone()
    };
    let merged_delete = merge_settings_for_save(&existing, &incoming_delete);
    assert_eq!(merged_delete.gemini_api_key, None);
    assert_eq!(merged_delete.tavily_api_key.as_deref(), Some("new-tavily-key"));

    // 마스킹 검증
    let valid = AppSettings {
        gemini_api_key: Some("AIzaSecret".to_string()),
        tavily_api_key: None,
        ..incoming_keep_and_omit
    };
    assert!(validate_settings(&valid).is_ok());

    let masked = mask_settings_for_frontend(valid.clone());
    assert_eq!(masked.gemini_api_key.as_deref(), Some("***"));
    assert_eq!(masked.tavily_api_key, None);

    let mut max_loop_100 = valid.clone();
    max_loop_100.max_tool_loop_count = 100;
    assert!(validate_settings(&max_loop_100).is_ok());

    let resolved_100 = resolve_settings_from_raw(RawSettingsRecord {
        max_tool_loop_count: Some(100),
        ..Default::default()
    });
    assert_eq!(resolved_100.max_tool_loop_count, 100);

    // 유효성 검증 실패 케이스
    let mut bad_loop = valid.clone();
    bad_loop.max_tool_loop_count = 101;
    let err = validate_settings(&bad_loop).expect_err("범위 초과 시 실패해야 합니다");
    assert_eq!(err.code(), "SETTINGS_MODAL_INVALID_CONFIG");

    let mut bad_ctx = valid.clone();
    bad_ctx.context_limit_n = 10;
    bad_ctx.context_trim_block_m = 10;
    let err2 = validate_settings(&bad_ctx).expect_err("M >= N 이면 실패해야 합니다");
    assert_eq!(err2.code(), "SETTINGS_MODAL_INVALID_CONFIG");

    let mut bad_model = valid;
    bad_model.model = "Unknown Model".to_string();
    let err3 = validate_settings(&bad_model).expect_err("알 수 없는 모델은 실패해야 합니다");
    assert_eq!(err3.code(), "SETTINGS_MODAL_INVALID_CONFIG");
}
