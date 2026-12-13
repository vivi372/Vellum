use std::collections::HashMap;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};

use crate::shared::error::AppError;

/// JSON-RPC 초기화·목록 조회 요청/응답 타임아웃 (초)
const MCP_RPC_TIMEOUT_SECS: u64 = 15;
/// 외부 MCP `tools/call` 도구 실행 타임아웃 (초 — 장시간 원격 질의 대응)
const MCP_TOOL_CALL_TIMEOUT_SECS: u64 = 180;

/// 외부 MCP 서버로부터 수집한 원시 도구 정의
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpRawTool {
    pub name: String,
    pub description: Option<String>,
    pub input_schema: Value,
}

/// `tokio::process::Command` 기반 외부 `stdio` MCP 순수 I/O 클라이언트 어댑터
pub struct McpStdioClient {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    next_id: AtomicU64,
    command_label: String,
    rpc_timeout: Duration,
    tool_call_timeout: Duration,
}

impl McpStdioClient {
    /// 외부 `stdio` MCP 자식 프로세스를 스폰하고 `initialize` 핸드셰이크를 수행합니다.
    pub async fn spawn_and_initialize(
        command: &str,
        args: &[String],
        env: &HashMap<String, String>,
    ) -> Result<Self, AppError> {
        Self::spawn_and_initialize_with_timeouts(
            command,
            args,
            env,
            Duration::from_secs(MCP_RPC_TIMEOUT_SECS),
            Duration::from_secs(MCP_TOOL_CALL_TIMEOUT_SECS),
        )
        .await
    }

    /// 지정된 JSON-RPC 타임아웃으로 외부 `stdio` MCP 프로세스를 스폰하고 초기화합니다.
    pub async fn spawn_and_initialize_with_timeout(
        command: &str,
        args: &[String],
        env: &HashMap<String, String>,
        rpc_timeout: Duration,
    ) -> Result<Self, AppError> {
        Self::spawn_and_initialize_with_timeouts(command, args, env, rpc_timeout, rpc_timeout).await
    }

    /// 초기화·목록 조회 타임아웃과 `tools/call` 실행 타임아웃을 분리해 MCP 프로세스를 스폰합니다.
    async fn spawn_and_initialize_with_timeouts(
        command: &str,
        args: &[String],
        env: &HashMap<String, String>,
        rpc_timeout: Duration,
        tool_call_timeout: Duration,
    ) -> Result<Self, AppError> {
        let started = Instant::now();
        let trimmed_cmd = command.trim();
        if trimmed_cmd.is_empty() {
            return Err(AppError::McpSpawnFailed("실행 명령어가 비어 있습니다.".to_string()));
        }

        let env_keys: Vec<&String> = env.keys().collect();
        tracing::info!(
            target: "vellum::clients::mcp_stdio",
            command = %trimmed_cmd,
            args = ?args,
            env_keys = ?env_keys,
            "외부 stdio MCP 프로세스 스폰 시작"
        );

        let mut cmd = build_stdio_command(trimmed_cmd, args);
        cmd.envs(env)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);

        let mut child = cmd.spawn().map_err(|e| {
            tracing::error!(
                target: "vellum::clients::mcp_stdio",
                command = %trimmed_cmd,
                elapsed_ms = started.elapsed().as_millis() as u64,
                "MCP 프로세스 스폰 실패: {e}"
            );
            AppError::McpSpawnFailed(format!("'{trimmed_cmd}' 실행 실패: {e}"))
        })?;

        let stdin = child.stdin.take().ok_or_else(|| {
            AppError::McpSpawnFailed("자식 프로세스 stdin 파이프 획득 실패".to_string())
        })?;
        let stdout = child.stdout.take().ok_or_else(|| {
            AppError::McpSpawnFailed("자식 프로세스 stdout 파이프 획득 실패".to_string())
        })?;

        let mut client = Self {
            child,
            stdin,
            stdout: BufReader::new(stdout),
            next_id: AtomicU64::new(1),
            command_label: trimmed_cmd.to_string(),
            rpc_timeout,
            tool_call_timeout,
        };

        // MCP initialize 핸드셰이크 수행
        if let Err(err) = client
            .send_request(
                "initialize",
                json!({
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {
                        "name": "Vellum",
                        "version": "0.1.0"
                    }
                }),
            )
            .await
        {
            let _ = client.shutdown().await;
            return Err(AppError::McpSpawnFailed(format!(
                "MCP initialize 핸드셰이크 실패: {err}"
            )));
        }

        if let Err(err) = client
            .send_notification("notifications/initialized", json!({}))
            .await
        {
            let _ = client.shutdown().await;
            return Err(AppError::McpSpawnFailed(format!(
                "MCP initialized 알림 전송 실패: {err}"
            )));
        }

        tracing::info!(
            target: "vellum::clients::mcp_stdio",
            command = %trimmed_cmd,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "외부 stdio MCP 핸드셰이크 완료"
        );
        Ok(client)
    }

    /// 기본 `rpc_timeout`으로 JSON-RPC 2.0 요청을 전송하고 응답을 대기합니다.
    async fn send_request(&mut self, method: &str, params: Value) -> Result<Value, AppError> {
        self.send_request_with_timeout(method, params, self.rpc_timeout)
            .await
    }

    /// 지정된 타임아웃으로 JSON-RPC 2.0 요청을 전송하고 일치하는 `id` 응답을 대기합니다.
    async fn send_request_with_timeout(
        &mut self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, AppError> {
        let req_id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let payload = json!({
            "jsonrpc": "2.0",
            "id": req_id,
            "method": method,
            "params": params
        });

        let mut line = serde_json::to_string(&payload)
            .map_err(|e| AppError::McpProtocolFailed(format!("JSON-RPC 직렬화 실패: {e}")))?;
        line.push('\n');

        self.stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|e| AppError::McpProtocolFailed(format!("stdin 쓰기 실패: {e}")))?;
        self.stdin
            .flush()
            .await
            .map_err(|e| AppError::McpProtocolFailed(format!("stdin 플러시 실패: {e}")))?;

        let read_fut = async {
            let mut buf = String::new();
            loop {
                buf.clear();
                let n = self
                    .stdout
                    .read_line(&mut buf)
                    .await
                    .map_err(|e| AppError::McpProtocolFailed(format!("stdout 읽기 실패: {e}")))?;
                if n == 0 {
                    return Err(AppError::McpProtocolFailed(
                        "MCP 서버가 예기치 않게 종료되었습니다.".to_string(),
                    ));
                }
                let trimmed = buf.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let Ok(msg) = serde_json::from_str::<Value>(trimmed) else {
                    continue;
                };
                if msg.get("id").and_then(|v| v.as_u64()) == Some(req_id) {
                    if let Some(err_obj) = msg.get("error") {
                        return Err(AppError::McpProtocolFailed(format!(
                            "MCP 오류 응답: {err_obj}"
                        )));
                    }
                    return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
                }
            }
        };

        tokio::time::timeout(timeout, read_fut)
            .await
            .map_err(|_| {
                AppError::McpProtocolFailed(format!(
                    "MCP '{method}' 응답 타임아웃 ({timeout:?})"
                ))
            })?
    }

    /// JSON-RPC 2.0 단방향 알림을 전송합니다.
    async fn send_notification(&mut self, method: &str, params: Value) -> Result<(), AppError> {
        let payload = json!({
            "jsonrpc": "2.0",
            "method": method,
            "params": params
        });
        let mut line = serde_json::to_string(&payload)
            .map_err(|e| AppError::McpProtocolFailed(format!("알림 직렬화 실패: {e}")))?;
        line.push('\n');

        self.stdin
            .write_all(line.as_bytes())
            .await
            .map_err(|e| AppError::McpProtocolFailed(format!("알림 쓰기 실패: {e}")))?;
        self.stdin
            .flush()
            .await
            .map_err(|e| AppError::McpProtocolFailed(format!("알림 플러시 실패: {e}")))?;
        Ok(())
    }

    /// `tools/list`를 호출해 서버가 제공하는 도구 스키마 목록을 수집합니다.
    pub async fn list_tools(&mut self) -> Result<Vec<McpRawTool>, AppError> {
        let started = Instant::now();
        let result = self.send_request("tools/list", json!({})).await?;

        let raw_tools = result
            .get("tools")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let mut parsed = Vec::with_capacity(raw_tools.len());
        for item in raw_tools {
            let Some(name) = item.get("name").and_then(|v| v.as_str()).map(str::to_string) else {
                continue;
            };
            let description = item
                .get("description")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            let input_schema = item
                .get("inputSchema")
                .cloned()
                .unwrap_or_else(|| json!({ "type": "object", "properties": {} }));
            parsed.push(McpRawTool {
                name,
                description,
                input_schema,
            });
        }

        tracing::info!(
            target: "vellum::clients::mcp_stdio",
            command = %self.command_label,
            tool_count = parsed.len(),
            elapsed_ms = started.elapsed().as_millis() as u64,
            "MCP tools/list 수집 완료"
        );
        Ok(parsed)
    }

    /// `tools/call`을 호출해 외부 MCP 도구를 실행합니다 (`tool_call_timeout` 적용).
    pub async fn call_tool(&mut self, name: &str, arguments: Value) -> Result<Value, AppError> {
        let started = Instant::now();
        let result = self
            .send_request_with_timeout(
                "tools/call",
                json!({
                    "name": name,
                    "arguments": arguments
                }),
                self.tool_call_timeout,
            )
            .await?;

        tracing::info!(
            target: "vellum::clients::mcp_stdio",
            command = %self.command_label,
            tool_name = %name,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "MCP tools/call 완료"
        );
        Ok(result)
    }

    /// 자식 프로세스를 강제 종료하고 회수해 고아 프로세스 누수를 방지합니다.
    pub async fn shutdown(&mut self) -> Result<(), AppError> {
        let started = Instant::now();
        let _ = self.child.kill().await;
        let _ = self.child.wait().await;
        tracing::info!(
            target: "vellum::clients::mcp_stdio",
            command = %self.command_label,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "외부 stdio MCP 프로세스 종료·회수 완료"
        );
        Ok(())
    }
}

/// OS별 실행 커맨드(Windows의 `.cmd`/`.bat` 래퍼 포함)를 해석해 `tokio::process::Command`를 생성합니다.
fn build_stdio_command(trimmed_cmd: &str, args: &[String]) -> Command {
    #[cfg(windows)]
    {
        let resolved_cmd = resolve_windows_command_path(trimmed_cmd);
        let lower = resolved_cmd.to_ascii_lowercase();
        let mut cmd = if lower.ends_with(".cmd") || lower.ends_with(".bat") {
            let mut c = Command::new("cmd");
            c.arg("/C").arg(&resolved_cmd).args(args);
            c
        } else {
            let mut c = Command::new(&resolved_cmd);
            c.args(args);
            c
        };
        // Windows에서 백그라운드 콘솔 창 깜빡임 방지 (CREATE_NO_WINDOW)
        cmd.creation_flags(0x0800_0000);
        cmd
    }

    #[cfg(not(windows))]
    {
        let mut cmd = Command::new(trimmed_cmd);
        cmd.args(args);
        cmd
    }
}

/// Windows에서 `npx` 등 확장자 없는 명령어를 `PATH`에서 `.exe`/`.cmd`/`.bat` 순으로 탐색합니다.
#[cfg(windows)]
fn resolve_windows_command_path(trimmed_cmd: &str) -> String {
    let path_obj = std::path::Path::new(trimmed_cmd);
    if path_obj.is_absolute()
        || trimmed_cmd.contains('\\')
        || trimmed_cmd.contains('/')
        || path_obj.extension().is_some()
    {
        return trimmed_cmd.to_string();
    }

    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            for ext in ["exe", "cmd", "bat"] {
                let candidate = dir.join(format!("{trimmed_cmd}.{ext}"));
                if candidate.is_file() {
                    return candidate.to_string_lossy().to_string();
                }
            }
        }
    }

    trimmed_cmd.to_string()
}
