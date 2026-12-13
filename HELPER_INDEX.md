# HELPER_INDEX

새로운 보조 함수나 공용 유틸리티를 작성하기 전에 본 문서를 확인하여 중복 구현을 방지하고, 추가 시 `[파일 경로 / 함수명 / 용도 및 사용 시점]`을 기록한다.

---

## 백엔드 (`src-tauri/src/`)

| 파일 경로 | 함수명 | 용도 및 사용 시점 |
| :--- | :--- | :--- |
| `src-tauri/src/shared/utils/mod.rs` | `now_millis` | 현재 Unix Epoch 밀리초 타임스탬프 반환. DB 레코드 `created_at` / `updated_at` 생성 시 사용 |
| `src-tauri/src/shared/utils/mod.rs` | `new_id` | UUID v4 문자열 생성. 세션·메시지 고유 ID 및 백엔드 fallback `traceId` 발급 시 사용 |
| `src-tauri/src/shared/utils/mod.rs` | `mask_sensitive` | 민감 문자열(API 키, `env` 값 등)을 `***`로 마스킹. 로그·DB 저장 전 민감 값 차단 시 사용 |
| `src-tauri/src/domains/session/helper/mod.rs` | `normalize_session_title` | 세션 제목 트림 및 빈 값/누락 시 기본값(`새 대화`) 폴백. `session` 생성 서비스에서 사용 |
| `src-tauri/src/domains/session/helper/mod.rs` | `normalize_workspace_path` | 작업 폴더 경로 트림 및 빈 문자열 `None` 변환. `session` 생성 시 폴백 판별에 사용 |
| `src-tauri/src/domains/session/helper/mod.rs` | `derive_auto_session_title` | 첫 사용자 질문 본문에서 공백 정규화 후 최대 28자 자동 세션 제목 추출. `chat` 첫 메시지 저장 시 사용 |
| `src-tauri/src/domains/tool/helper/mod.rs` | `sanitize_gemini_schema` | Gemini `functionDeclarations.parameters`에서 미지원 JSON Schema 키(`additionalProperties`, `$schema` 등) 재귀 제거 및 `nullable` 변환 |
| `src-tauri/src/shared/utils/mod.rs` | `mask_env_in_text`, `extract_and_mask_secrets`, `restore_secret_placeholders` | 문장 내 평문 토큰(`ghp_`, `AIza`, `tvly-`, `sk-` 등) 및 JSON `env`를 `***` 또는 `{{VELLUM_SECRET_N}}` 플레이스홀더로 분리 마스킹하고 `register_mcp_server` 실행 시에만 원본 복원 |
| `src-tauri/src/domains/chat/helper/mod.rs` | `build_gemini_payload` | Gemini 4 암시적 캐싱 순서(`thinking_level` → `tools` → `system_instruction` → `contents`)로 API 페이로드 조립 |
| `src-tauri/src/domains/chat/helper/mod.rs` | `mask_message_sensitive` | `ChatMessage`의 `content`와 `tool_meta`에 포함된 민감 `env` 값을 `***`로 마스킹 |
| `src-tauri/src/domains/tool/helper/mod.rs` | `resolve_path_within_root` | Path Guard: 요청 경로 정규화 및 활성 작업 폴더 외부 이탈(`../`, 심볼릭 링크) 차단 |
| `src-tauri/src/domains/tool/helper/mod.rs` | `strip_windows_verbatim` | Windows `canonicalize()`의 `\\?\` 접두사를 제거해 일반 절대 경로와 일관되게 비교 |
| `src-tauri/src/domains/tool/helper/mod.rs` | `is_inside_html_reference_dir` | 대상 경로가 읽기 전용 `references/html/` 폴더 내부인지 판별 (`write_file`/`edit_file` 쓰기 차단용) |
| `src-tauri/src/domains/tool/helper/mod.rs` | `resolve_html_reference_dir` | `references/html/` 폴더 탐색 (`current_dir`/프로젝트 루트 우선 → `resource_dir` 폴백) |
| `src-tauri/src/domains/tool/helper/mod.rs` | `resolve_read_only_reference_file` | 읽기 전용 HTML 레퍼런스 폴더 내 단일 파일 경로 검증 (`../` 및 경로 구분자 차단) |
| `src-tauri/src/domains/tool/helper/mod.rs` | `is_previewable_doc_ext`, `is_csv_ext`, `is_xlsx_ext` | `.md` / `.html` / `.csv` / `.xlsx` 확장자 판별. 탐색기 필터링 및 프리뷰 대상 판별 시 사용 |
| `src-tauri/src/domains/tool/helper/xlsx_helper.rs` | `inspect_xlsx`, `read_xlsx_range`, `query_xlsx`, `update_xlsx_cells`, `format_xlsx`, `export_xlsx_sql`, `build_univer_workbook_from_xlsx` | `calamine`/`umya-spreadsheet` 기반 `.xlsx` 6종 도구 실행 및 Univer `IWorkbookData` 호환 JSON 변환(시트당 5,000행 상한) 시 사용 |
| `src-tauri/src/domains/tool/helper/mod.rs` | `is_ignored_dir_name` | `.git`, `node_modules`, `target` 등 기본 제외 디렉토리 판별 |
| `src-tauri/src/domains/tool/helper/mod.rs` | `slice_lines` | 대용량 파일 읽기 시 `start_line`~`end_line` 구간만 추출 |
| `src-tauri/src/clients/http/mod.rs` | `truncate_chars` | 문자 수 기준 문자열 안전 절단 (`Tavily` 스니펫 1,500자 / `fetch` 본문 상한 적용) |
| `src-tauri/src/clients/http/mod.rs` | `extract_clean_text_from_html` | HTML 응답에서 `<script>`/`<style>`/태그를 제거하고 정제된 텍스트 추출 |
| `src-tauri/src/domains/mcp/helper/mod.rs` | `extract_env_keys`, `format_namespaced_tool_name`, `parse_namespaced_tool_name` | 외부 MCP `env` 민감 값 대신 키 목록만 추출하고 `mcp__<server>__<tool>` 네임스페이스 변환·역파싱 시 |
| `src-tauri/src/domains/chat/helper/mod.rs` | `build_gemini_payload_with_contents`, `history_to_gemini_contents`, `mask_secrets_with_values`, `compute_next_context_anchor`, `parse_interview_questions`, `format_interview_summary_message` | 에이전트 루프용 Gemini 페이로드 조립, `env` 실제 값 치환 마스킹, N/M 체크포인트 블록 트리밍, `ask_user_interview` 질문 파싱 및 `[인터뷰 응답]` 요약 포맷팅 시 |
| `src-tauri/src/domains/settings/helper/mod.rs` | `validate_settings`, `normalize_model_display_name`, `resolve_settings_from_raw`, `merge_settings_for_save`, `mask_settings_for_frontend` | 설정 저장 전 모델·반복 상한(5..=30)·컨텍스트 블록(1 <= M < N) 검증, 원시 레코드 기본값 폴백·모델 정규화·키 병합 및 프론트엔드 응답 API 키 `***` 마스킹 시 |

---

## 프론트엔드 (`src/`)

| 파일 경로 | 함수명 | 용도 및 사용 시점 |
| :--- | :--- | :--- |
| `src/shared/utils/format.ts` | `formatTimestamp` | Unix 밀리초 타임스탬프를 한국어 로케일 날짜/시각 문자열로 포맷팅. UI 시각 표시 시 사용 |
| `src/shared/utils/format.ts` | `formatNumber` | 숫자를 천 단위 구분 기호가 포함된 문자열로 포맷팅. 토큰·카운트 표시 시 사용 |
| `src/shared/utils/format.ts` | `maskSensitiveFields` | 객체/배열 내 민감 키(`apiKey`, `env`, `token`, `secret`, `password`)를 `***`로 마스킹. `traceLogger` 로깅 전 호출 |
| `src/features/session/helpers/pathHelper.ts` | `shortenWorkspacePath`, `normalizeFsPath`, `areSameFsPath`, `toRelativeWorkspacePath` | 긴 작업 폴더 경로 축약, Windows `\\?\` 접두사 제거 및 상대 경로/동일 경로 비교 시 사용 |
| `src/features/chat/helpers/chatHelper.ts` | `extractCodeBlocks`, `formatCacheHitSummary`, `parseToolMetaEntries`, `insertPathAtCursor`, `formatMessageWithAttachedFiles` | 마크다운 코드 블록 추출, 캐시 적중 지표 포맷팅, `toolMeta` 파싱, 커서 공백 보정 경로 삽입 및 `[첨부 파일]` 블록 포맷팅 시 사용 |
| `src/features/settings/helpers/mcpConfigHelper.ts` | `parseAndValidateMcpConfigJson`, `parseAndValidateMcpConfigList` | 단일 MCP JSON 및 `{ mcpServers: ... }` 다중 MCP JSON 설정을 파싱 및 스키마 검증할 때 |
| `src/features/preview/helpers/previewTabHelper.ts` | `resolvePreviewKind`, `buildPreviewTab`, `upsertPreviewTab`, `closePreviewTab` | `.md`/`.html` 프리뷰 확장자 판별 및 다중 탭 생성·병합·닫기 상태 계산 시 |
| `src/features/preview/helpers/htmlHighlightHelper.ts` | `injectHtmlHighlightScript`, `postHighlightToIframe` | 원본 `.html` 파일 수정 없이 샌드박스 `iframe`에 하이라이트 스크립트 주입 및 `postMessage` 전송 시 |
| `src/features/preview/helpers/markdownHighlightHelper.ts` | `splitLineByQuery`, `buildMarkdownHighlightLines` | `.md` 프리뷰 하이라이트 라인 매칭, 최초 매치 계산 및 키워드 분할 시 (MarkdownViewer) |
| `src/features/settings/helpers/settingsValidationHelper.ts` | `validateSettingsDraft` | 설정 모달 저장 전 N/M 및 도구 반복 상한 경계값 검증 시 (SettingsModal) |
| `src/features/settings/helpers/skillValidationHelper.ts` | `sanitizeSkillNameInput`, `validateSkillForm` | 스킬 ID 정규화 및 작성/편집 폼 유효성 검증 시 (SkillManagementTab) |
| `src/features/preview/helpers/csvPreviewHelper.ts` | `parseCsvContent`, `filterAndSortCsvRows`, `computeCsvHighlightMatches` | RFC-4180 CSV 파싱, 필터/정렬, 1,000행 페이지네이션 및 하이라이트 페이지 계산 시 (CsvViewer) |
| `src/features/chat/helpers/skillMentionHelper.ts` | `detectMentionAtCaret`, `filterMentionSkills`, `applySkillMentionSelection` | 채팅 입력창 `@스킬명` 멘션 트리거 감지, 활성 스킬 필터링 및 선택 치환 시 (useSkillMention) |
| `src/features/preview/helpers/xlsxHighlightHelper.ts` | `findXlsxHighlightTarget` | `.xlsx` Univer `workbookData`와 `highlight` 정보로 활성화할 시트 ID 및 포커스 셀 좌표 계산 시 (XlsxUniverViewer) |
| `src-tauri/src/domains/chat/helper/mod.rs` | `parse_update_plan_args` | `update_plan` 도구 인자(`id`, `label`, `status`, 최대 20단계) 검증·정규화 시 (chat/service) |
| `src-tauri/src/domains/chat/helper/mod.rs` | `build_update_plan_function_response` | `update_plan` 실행 후 모델에 완료/전체 건수와 남은 단계 요약을 반환할 때 (chat/service) |
| `src-tauri/src/domains/chat/helper/mod.rs` | `normalize_user_message_with_mentions` | `send_chat_message`의 `planMode`/`skills`와 본문 `@plan`/`@스킬명` 멘션을 병합·정규화할 때 (chat/service) |
| `src/features/chat/helpers/skillMentionHelper.ts` | `filterMentionItems` | `@` 팝오버에서 활성 스킬과 내장 `@plan` 모드를 검색어로 함께 필터링할 때 (useSkillMention) |
| `src/features/chat/helpers/skillMentionHelper.ts` | `stripMentionTriggerAtCaret` | 멘션 칩 선택 시 입력창의 `@검색어` 토큰만 제거하고 커서를 복원할 때 (useSkillMention) |
