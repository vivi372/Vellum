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
| `src-tauri/src/shared/utils/mod.rs` | `mask_env_in_text` | 문자열 내 JSON `env` 및 민감 키(`apiKey`, `secret`, `token`) 값을 `***`로 마스킹. 메시지 저장 및 조회 시 사용 |
| `src-tauri/src/domains/chat/helper/mod.rs` | `build_gemini_payload` | Gemini 4 암시적 캐싱 순서(`thinking_level` → `tools` → `system_instruction` → `contents`)로 API 페이로드 조립 |
| `src-tauri/src/domains/chat/helper/mod.rs` | `mask_message_sensitive` | `ChatMessage`의 `content`와 `tool_meta`에 포함된 민감 `env` 값을 `***`로 마스킹 |

---

## 프론트엔드 (`src/`)

| 파일 경로 | 함수명 | 용도 및 사용 시점 |
| :--- | :--- | :--- |
| `src/shared/utils/format.ts` | `formatTimestamp` | Unix 밀리초 타임스탬프를 한국어 로케일 날짜/시각 문자열로 포맷팅. UI 시각 표시 시 사용 |
| `src/shared/utils/format.ts` | `formatNumber` | 숫자를 천 단위 구분 기호가 포함된 문자열로 포맷팅. 토큰·카운트 표시 시 사용 |
| `src/shared/utils/format.ts` | `maskSensitiveFields` | 객체/배열 내 민감 키(`apiKey`, `env`, `token`, `secret`, `password`)를 `***`로 마스킹. `traceLogger` 로깅 전 호출 |
| `src/features/session/helpers/pathHelper.ts` | `shortenWorkspacePath` | 긴 작업 폴더 경로를 `maxLength` 이내로 앞/뒤 핵심 세그먼트만 남겨 축약 표시. 세션/워크스페이스 UI 표시 시 사용 |
| `src/features/chat/helpers/chatHelper.ts` | `extractCodeBlocks` | 마크다운 본문에서 펜스드 코드 블록(` ``` `) 추출. 채팅/프리뷰 파싱 시 사용 |
| `src/features/chat/helpers/chatHelper.ts` | `formatCacheHitSummary` | 캐시 적중 토큰 수(`cachedContentTokenCount`) 및 적중률 포맷팅. 채팅 상태 지표 표시 시 사용 |
