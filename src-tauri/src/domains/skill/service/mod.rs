use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;
use tokio_util::sync::CancellationToken;

use crate::domains::skill::helper::{
    extract_skill_mentions, parse_skill_markdown, serialize_skill_markdown, validate_skill_name,
};
use crate::domains::skill::model::{
    ChatSkillApprovalRequestEvent, SkillApprovalOutcome, SkillConfig,
};
use crate::domains::skill::repository;
use crate::shared::error::AppError;
use crate::shared::state::AppState;
use crate::shared::utils::new_id;

/// 스킬 승인 대기 타임아웃 (5분)
const SKILL_APPROVAL_TIMEOUT_SECS: u64 = 300;

fn resolve_app_skills_dir(app: &AppHandle) -> Result<std::path::PathBuf, AppError> {
    let res_dir = app.path().resource_dir().ok();
    repository::resolve_skills_dir(res_dir.as_deref())
}

/// 전역 스킬 전체 목록과 활성/비활성 상태를 조회합니다.
/// 파일명(`stem`)과 스킬 식별자 `name`을 일치시켜 토글/삭제/조회 불일치를 방지합니다.
#[tracing::instrument(skip(app))]
pub fn get_skills(app: &AppHandle) -> Result<Vec<SkillConfig>, AppError> {
    let started = Instant::now();
    tracing::info!(target: "vellum::skill::service", "get_skills 시작");

    let result = (|| -> Result<Vec<SkillConfig>, AppError> {
        let skills_dir = resolve_app_skills_dir(app)?;
        let disabled = repository::load_disabled_skills(app)?;
        let raw_files = repository::list_skill_files(&skills_dir)?;

        let mut list = Vec::with_capacity(raw_files.len());
        for (stem, raw) in raw_files {
            match parse_skill_markdown(&raw, &stem) {
                Ok((_, description, content)) => {
                    let canonical_name = stem;
                    let enabled = !disabled.contains(&canonical_name);
                    list.push(SkillConfig {
                        name: canonical_name,
                        description,
                        content,
                        enabled,
                    });
                }
                Err(err) => {
                    tracing::warn!(
                        target: "vellum::skill::service",
                        stem = %stem,
                        "스킬 마크다운 파싱 실패로 건너뜁니다: {err}"
                    );
                }
            }
        }
        list.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(list)
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(list) => tracing::info!(
            target: "vellum::skill::service",
            skill_count = list.len(),
            elapsed_ms = elapsed_ms,
            "get_skills 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::skill::service",
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "get_skills 실패: {err}"
        ),
    }
    result
}

/// 설정 모달에서 스킬을 신규 생성하거나 수정합니다 (ID 변경 시 기존 파일 교체 및 활성 상태 승계).
#[tracing::instrument(skip(app, description, content), fields(name = %name, original_name = ?original_name, content_len = content.len()))]
pub fn save_skill_config(
    app: &AppHandle,
    name: &str,
    description: &str,
    content: &str,
    original_name: Option<&str>,
) -> Result<SkillConfig, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::skill::service",
        name = %name,
        original_name = ?original_name,
        content_len = content.len(),
        "save_skill_config 시작"
    );

    let result = (|| -> Result<SkillConfig, AppError> {
        let clean_name = validate_skill_name(name)?;
        let clean_desc = description.trim();
        if clean_desc.is_empty() {
            return Err(AppError::SkillInvalidFormat(
                "스킬 설명(description)이 비어 있습니다.".to_string(),
            ));
        }
        if content.trim().is_empty() {
            return Err(AppError::SkillInvalidFormat(
                "스킬 지침 본문(content)이 비어 있습니다.".to_string(),
            ));
        }

        let skills_dir = resolve_app_skills_dir(app)?;
        let mut disabled = repository::load_disabled_skills(app)?;
        let mut enabled = !disabled.contains(&clean_name);

        if let Some(orig) = original_name.map(str::trim).filter(|s| !s.is_empty()) {
            let clean_orig = validate_skill_name(orig)?;
            if clean_orig != clean_name {
                let was_disabled = disabled.remove(&clean_orig);
                if was_disabled {
                    disabled.insert(clean_name.clone());
                    enabled = false;
                }
                if repository::skill_file_exists(&skills_dir, &clean_orig) {
                    repository::delete_skill_file(&skills_dir, &clean_orig)?;
                }
                repository::save_disabled_skills(app, &disabled)?;
            }
        }

        let markdown = serialize_skill_markdown(&clean_name, clean_desc, content);
        repository::write_skill_file(&skills_dir, &clean_name, &markdown)?;

        Ok(SkillConfig {
            name: clean_name,
            description: clean_desc.to_string(),
            content: content.trim_start_matches('\n').to_string(),
            enabled,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(saved) => tracing::info!(
            target: "vellum::skill::service",
            name = %saved.name,
            enabled = saved.enabled,
            content_len = saved.content.len(),
            elapsed_ms = elapsed_ms,
            "save_skill_config 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::skill::service",
            name = %name,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "save_skill_config 실패: {err}"
        ),
    }
    result
}

/// 전역 스킬 마크다운 파일 및 비활성 목록 기록을 삭제합니다.
#[tracing::instrument(skip(app), fields(name = %name))]
pub fn delete_skill(app: &AppHandle, name: &str) -> Result<(), AppError> {
    let started = Instant::now();
    tracing::info!(target: "vellum::skill::service", name = %name, "delete_skill 시작");

    let result = (|| -> Result<(), AppError> {
        let clean_name = validate_skill_name(name)?;
        let skills_dir = resolve_app_skills_dir(app)?;
        repository::delete_skill_file(&skills_dir, &clean_name)?;

        let mut disabled = repository::load_disabled_skills(app)?;
        if disabled.remove(&clean_name) {
            repository::save_disabled_skills(app, &disabled)?;
        }
        Ok(())
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(()) => tracing::info!(
            target: "vellum::skill::service",
            name = %name,
            elapsed_ms = elapsed_ms,
            "delete_skill 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::skill::service",
            name = %name,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "delete_skill 실패: {err}"
        ),
    }
    result
}

/// 스킬 활성/비활성 상태를 `disabled_skills` 스토어에 토글합니다 (파일 미삭제, 캐시 Prefix 유지).
#[tracing::instrument(skip(app), fields(name = %name, enabled = enabled))]
pub fn toggle_skill(app: &AppHandle, name: &str, enabled: bool) -> Result<SkillConfig, AppError> {
    let started = Instant::now();
    tracing::info!(
        target: "vellum::skill::service",
        name = %name,
        enabled = enabled,
        "toggle_skill 시작"
    );

    let result = (|| -> Result<SkillConfig, AppError> {
        let clean_name = validate_skill_name(name)?;
        let skills_dir = resolve_app_skills_dir(app)?;
        let raw = repository::read_skill_file(&skills_dir, &clean_name)?;
        let (_, description, content) = parse_skill_markdown(&raw, &clean_name)?;

        let mut disabled = repository::load_disabled_skills(app)?;
        if enabled {
            disabled.remove(&clean_name);
        } else {
            disabled.insert(clean_name.clone());
        }
        repository::save_disabled_skills(app, &disabled)?;

        Ok(SkillConfig {
            name: clean_name,
            description,
            content,
            enabled,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(skill) => tracing::info!(
            target: "vellum::skill::service",
            name = %skill.name,
            enabled = skill.enabled,
            elapsed_ms = elapsed_ms,
            "toggle_skill 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::skill::service",
            name = %name,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "toggle_skill 실패: {err}"
        ),
    }
    result
}

/// 활성화된 스킬 목록만 조회합니다 (내장 도구 `list_skills`용).
#[tracing::instrument(skip(app))]
pub fn list_active_skills(app: &AppHandle) -> Result<Vec<SkillConfig>, AppError> {
    let started = Instant::now();
    let result = get_skills(app).map(|all| all.into_iter().filter(|s| s.enabled).collect::<Vec<_>>());
    let elapsed_ms = started.elapsed().as_millis() as u64;
    if let Ok(list) = &result {
        tracing::info!(
            target: "vellum::skill::service",
            active_count = list.len(),
            elapsed_ms = elapsed_ms,
            "list_active_skills 완료"
        );
    }
    result
}

/// 지정된 활성 스킬의 마크다운 본문을 조회합니다 (내장 도구 `read_skill`용).
#[tracing::instrument(skip(app), fields(skill_name = %skill_name))]
pub fn read_active_skill(app: &AppHandle, skill_name: &str) -> Result<SkillConfig, AppError> {
    let started = Instant::now();
    let result = (|| -> Result<SkillConfig, AppError> {
        let clean_name = validate_skill_name(skill_name)?;
        let disabled = repository::load_disabled_skills(app)?;
        if disabled.contains(&clean_name) {
            return Err(AppError::SkillNotFound(format!(
                "비활성화된 스킬입니다: @{clean_name}"
            )));
        }
        let skills_dir = resolve_app_skills_dir(app)?;
        let raw = repository::read_skill_file(&skills_dir, &clean_name)?;
        let (_, description, content) = parse_skill_markdown(&raw, &clean_name)?;
        Ok(SkillConfig {
            name: clean_name,
            description,
            content,
            enabled: true,
        })
    })();

    let elapsed_ms = started.elapsed().as_millis() as u64;
    match &result {
        Ok(skill) => tracing::info!(
            target: "vellum::skill::service",
            skill_name = %skill.name,
            content_len = skill.content.len(),
            elapsed_ms = elapsed_ms,
            "read_active_skill 완료"
        ),
        Err(err) => tracing::error!(
            target: "vellum::skill::service",
            skill_name = %skill_name,
            error_code = %err.code(),
            elapsed_ms = elapsed_ms,
            "read_active_skill 실패: {err}"
        ),
    }
    result
}

/// 사용자 메시지 내 활성 `@스킬명` 멘션을 감지해 Gemini API 전달용 사용자 컨텍스트 앞에 결합합니다.
/// (SQLite 원본 사용자 메시지에는 주입하지 않아 대화 이력 오염과 시스템 프롬프트 캐시 무효화를 방지합니다.)
#[tracing::instrument(skip(app, raw_user_message), fields(message_len = raw_user_message.len()))]
pub fn build_user_message_with_skills(
    app: &AppHandle,
    raw_user_message: &str,
) -> Result<String, AppError> {
    let started = Instant::now();
    let mentions = extract_skill_mentions(raw_user_message);
    if mentions.is_empty() {
        return Ok(raw_user_message.to_string());
    }

    let skills_dir = resolve_app_skills_dir(app)?;
    let disabled = repository::load_disabled_skills(app)?;
    let mut injected_blocks = Vec::new();
    let mut injected_names = Vec::new();

    for mention in mentions {
        if disabled.contains(&mention) || !repository::skill_file_exists(&skills_dir, &mention) {
            continue;
        }
        if let Ok(raw) = repository::read_skill_file(&skills_dir, &mention)
            && let Ok((_, description, content)) = parse_skill_markdown(&raw, &mention)
        {
            injected_names.push(mention.clone());
            injected_blocks.push(format!(
                "[활성 스킬 지침: @{mention}]\n설명: {description}\n{content}"
            ));
        }
    }

    let combined = if injected_blocks.is_empty() {
        raw_user_message.to_string()
    } else {
        format!(
            "{}\n\n[사용자 요청]\n{}",
            injected_blocks.join("\n\n"),
            raw_user_message
        )
    };

    tracing::info!(
        target: "vellum::skill::service",
        injected_skills = ?injected_names,
        output_len = combined.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "build_user_message_with_skills 완료"
    );
    Ok(combined)
}

/// 에이전트 루프 내 `save_skill` 호출 시 사용자 승인 요청 이벤트를 발행하고 `oneshot`으로 대기합니다.
#[tracing::instrument(skip(app, state, content, cancel_token), fields(session_id = %session_id, skill_name = %skill_name, content_len = content.len()))]
pub async fn request_and_wait_skill_approval(
    app: &AppHandle,
    state: &AppState,
    session_id: &str,
    skill_name: &str,
    description: &str,
    content: &str,
    cancel_token: &CancellationToken,
) -> Result<SkillApprovalOutcome, AppError> {
    let started = Instant::now();
    let clean_name = validate_skill_name(skill_name)?;
    let clean_desc = description.trim();
    if clean_desc.is_empty() || content.trim().is_empty() {
        return Err(AppError::SkillInvalidFormat(
            "스킬 설명(description)과 본문(content)이 모두 필요합니다.".to_string(),
        ));
    }

    let skills_dir = resolve_app_skills_dir(app)?;
    let is_overwrite = repository::skill_file_exists(&skills_dir, &clean_name);

    let request_id = new_id();
    let (tx, rx) = oneshot::channel::<bool>();
    {
        let mut approvals = state.skill_approvals.lock().await;
        approvals.insert(request_id.clone(), tx);
    }

    let payload = ChatSkillApprovalRequestEvent {
        request_id: request_id.clone(),
        session_id: session_id.to_string(),
        skill_name: clean_name.clone(),
        description: clean_desc.to_string(),
        content: content.to_string(),
        is_overwrite,
    };

    if let Err(err) = app.emit("chat:skill_approval_request", payload) {
        let mut approvals = state.skill_approvals.lock().await;
        approvals.remove(&request_id);
        return Err(AppError::InternalFailed(format!(
            "스킬 승인 요청 이벤트 발행 실패: {err}"
        )));
    }

    let approved = tokio::select! {
        _ = cancel_token.cancelled() => {
            let mut approvals = state.skill_approvals.lock().await;
            approvals.remove(&request_id);
            tracing::info!(
                target: "vellum::skill::service",
                request_id = %request_id,
                elapsed_ms = started.elapsed().as_millis() as u64,
                "스킬 저장 승인 대기 취소"
            );
            return Err(AppError::ChatStreamInterrupted(
                "스킬 저장 승인 대기 중 실행이 취소되었습니다.".to_string(),
            ));
        }
        _ = tokio::time::sleep(Duration::from_secs(SKILL_APPROVAL_TIMEOUT_SECS)) => {
            let mut approvals = state.skill_approvals.lock().await;
            approvals.remove(&request_id);
            return Err(AppError::SkillIoFailed(
                "스킬 저장 승인 대기 시간이 초과되었습니다.".to_string(),
            ));
        }
        res = rx => res.unwrap_or(false),
    };

    if !approved {
        tracing::info!(
            target: "vellum::skill::service",
            request_id = %request_id,
            skill_name = %clean_name,
            elapsed_ms = started.elapsed().as_millis() as u64,
            "스킬 저장 거절됨"
        );
        return Ok(SkillApprovalOutcome::Rejected);
    }

    let markdown = serialize_skill_markdown(&clean_name, clean_desc, content);
    repository::write_skill_file(&skills_dir, &clean_name, &markdown)?;
    tracing::info!(
        target: "vellum::skill::service",
        request_id = %request_id,
        skill_name = %clean_name,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "스킬 저장 승인 및 디스크 반영 완료"
    );
    Ok(SkillApprovalOutcome::Approved)
}

/// 프론트엔드 `SkillApprovalCard`의 승인/취소 응답을 대기 중인 `oneshot` 채널에 전달합니다.
#[tracing::instrument(skip(state), fields(request_id = %request_id, approved = approved))]
pub async fn resolve_skill_approval(
    state: &AppState,
    request_id: &str,
    approved: bool,
) -> Result<(), AppError> {
    let started = Instant::now();
    let tx_opt = {
        let mut approvals = state.skill_approvals.lock().await;
        approvals.remove(request_id.trim())
    };
    let Some(tx) = tx_opt else {
        return Err(AppError::SkillNotFound(format!(
            "만료되었거나 존재하지 않는 스킬 승인 요청입니다: {request_id}"
        )));
    };
    let _ = tx.send(approved);
    tracing::info!(
        target: "vellum::skill::service",
        request_id = %request_id,
        approved = approved,
        elapsed_ms = started.elapsed().as_millis() as u64,
        "resolve_skill_approval 완료"
    );
    Ok(())
}
