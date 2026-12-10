# Vellum 프로젝트 에이전트 협업 규칙 및 코드 컨벤션

본 문서는 `04. 구현 마일스톤.md`를 기반으로 Unit 단위 개발 및 검증을 수행할 때 **개발 에이전트**와 **테스터 에이전트(`agy` CLI)**가 반드시 준수해야 하는 협업 규칙과 코드 컨벤션이다.

---

## PART 1. 에이전트 협업 및 2단계 임시 명세 워크플로우

### 1. 역할 구분
* **개발 에이전트:** 마일스톤 확인, 노트북 명세 질의 및 임시 명세 저장/잠금/삭제, 코드 구현·수정(유일한 수정 주체), `HELPER_INDEX.md` 및 `logs/YYYY-MM-DD.md` 기록, `agy` CLI 테스터 호출, 최종 커밋·푸시를 담당한다.
* **테스터 겸 코드리뷰 에이전트 (`agy -p`):** `CURRENT_UNIT_SPEC.md`, `CURRENT_TEST_SPEC.md` 및 아래 **PART 2 코드 컨벤션**을 기준으로 구현 결과와 컨벤션 준수 여부를 직접 검증한다.
  * **직접 수정 및 대안 코드 제시 금지:** 테스터 에이전트는 어떠한 코드도 직접 수정할 수 없으며, `FAIL` 리포트 시 구체적인 대안 코드를 작성하지 않고 문제 위치·현상·원인·수정 방향만 전달한다.
  * **검증 제외 항목:** `HELPER_INDEX.md`와 `logs/YYYY-MM-DD.md`는 개발 에이전트의 작업 기록 규칙이므로 테스터 검증 대상에서 제외한다.

---

### 2. 2단계 임시 명세 질의 및 보호 규칙 (SSOT: NotebookLM MCP)

* **대상 노트북:** `gemini-notebook-mcp`의 **`Vellum`** (`276eaead-e445-491e-a7de-41e75439fda1`)
* **`.gitignore` 포함:** `CURRENT_UNIT_SPEC.md`와 `CURRENT_TEST_SPEC.md`는 모두 임시 작업 파일이므로 루트 `.gitignore`에 반드시 포함하여 실수로 Git 스테이징·커밋되지 않도록 보호한다.

1. **1단계 — 개발 명세 (`CURRENT_UNIT_SPEC.md`):**
   * 개발 에이전트는 `04. 구현 마일스톤.md`에서 현재 진행할 미완료 `Unit N`을 파악한 뒤, 노트북에 **반드시 `"UnitN에 대한 개발명세를 알려주세요"`** 문구만 질의한다(임의의 부가 설명·설계 추측 금지).
   * 내려받은 개발 명세를 프로젝트 루트에 `CURRENT_UNIT_SPEC.md`로 저장하고 즉시 읽기 전용으로 잠근다(Windows: `attrib +R CURRENT_UNIT_SPEC.md` / macOS·Linux: `chmod 444 CURRENT_UNIT_SPEC.md`).

2. **1.5단계 — 구현 전 플랜 수립 및 인터뷰 게이트 (필수):**
   * `CURRENT_UNIT_SPEC.md` 저장·잠금 직후 **절대 바로 코드 작성에 들어가지 않는다.**
   * 먼저 해당 Unit의 구현 계획(Plan)을 제시하고, 모호한 지점·설계 선택·엣지케이스를 사용자에게 질문(`ask_question` 또는 `/plan`·`/grill-me` 안내)하여 **사용자 방향 확정 후에만** 구현을 진행한다.

3. **2단계 — 테스터 검증 명세 (`CURRENT_TEST_SPEC.md`):**
   * 구현이 완료되면 개발 에이전트는 테스터(`agy -p`) 호출 직전에 노트북에 해당 Unit의 검증·리뷰 명세를 질의(`"UnitN에 대한 테스트 명세를 알려주세요"`)하여 내려받는다.
   * 내려받은 검증·리뷰 명세를 프로젝트 루트에 `CURRENT_TEST_SPEC.md`로 저장하고 즉시 읽기 전용으로 잠근 뒤(Windows: `attrib +R CURRENT_TEST_SPEC.md` / macOS·Linux: `chmod 444 CURRENT_TEST_SPEC.md`), 테스터 에이전트를 호출한다.

#### 임시 명세(`CURRENT_UNIT_SPEC.md`, `CURRENT_TEST_SPEC.md`) 표기 해석 규칙
* 본문이나 코드 블록에 `$$...$$`가 포함된 경우, 문서 전달 과정에서 대괄호(`[...]`)가 변환된 표기이므로 문맥에 맞게 원래 형태로 해석한다.
  1. 문장·항목 끝의 숫자(`$$1$$`, `$$4, 5$$` 등)는 출처 각주 번호이므로 무시한다.
  2. Rust 어트리뷰트(`# $$tauri::command$$`, `# $$serde(...)$$`)나 에러 코드 규격(`$$도메인$$_$$UX태그$$_$$상세원인$$`)의 `$$...$$`는 대괄호(`[...]`)로 복원해 적용한다.

---

### 3. 테스터 에이전트 검증 및 핑퐁 횟수 제한 (최대 4회)

1. 구현 완료 및 `CURRENT_TEST_SPEC.md` 준비 후 `agy -p` 비대화형 모드(권한 대기 방지 옵션 포함)로 테스터 에이전트를 호출한다.
2. 테스터 에이전트는 루트의 `CURRENT_UNIT_SPEC.md`, `CURRENT_TEST_SPEC.md`, 그리고 본 문서의 **PART 2 코드 컨벤션**을 기준으로 직접 파일 열람, 테스트 실행, 정적 검사를 수행하여 `PASS` 또는 `FAIL`을 판정한다.
3. 개발 에이전트와 테스터 에이전트 간의 **수정 → 재검증 핑퐁 횟수는 최대 4회로 제한**하며, 재검증 시에는 `--conversation` (`-r`) 옵션으로 기존 테스터 세션을 재사용한다.
4. **4회 이내에 `PASS`를 받지 못한 경우**, 추가 수정 및 재검증을 임의로 계속하지 않고 **즉시 루프를 중단**한다. 이후 누적된 `FAIL` 리포트와 미해결 원인을 정리하여 사용자에게 보고하고 다음 지시를 요청한다.

---

### 4. Unit 완료 및 마무리 절차

테스터 에이전트로부터 `PASS` 판정을 받으면 아래 순서로 마무리한다.

1. `04. 구현 마일스톤.md`에서 완료한 `Unit N` 항목을 체크(`- [x]`)한다.
2. 루트의 `CURRENT_UNIT_SPEC.md`와 `CURRENT_TEST_SPEC.md` 모두 읽기 전용 속성을 해제한 뒤(Windows: `attrib -R` / macOS·Linux: `chmod 644`) **반드시 삭제**한다.
3. `logs/YYYY-MM-DD.md`에 변경 내역, 실행 커맨드 이력, `git diff --stat` 및 핵심 변경 diff 요약을 기록한다.
4. 변경 사항을 **한글 커밋 메시지**로 Git 커밋 및 푸시한다.

---

## PART 2. 코드 컨벤션 및 개발 규칙 v2

> **적용 기준:** 개발 에이전트는 아래 모든 규칙을 **필수 준수**한다. 테스터 에이전트는 아래 규칙을 **코드리뷰 시 준수 여부 검증 기준**으로만 사용한다(단, `HELPER_INDEX.md` 및 `logs/YYYY-MM-DD.md` 작성 여부는 테스터 검증에서 제외).

### 1. 작업·보안·문서화 규칙

* **한글 작성 원칙:** 모든 코드 주석과 Git 커밋 메시지는 반드시 **한글**로 작성한다.
* **민감 키 접근·노출 금지:**
  * Gemini API 키 및 외부 MCP `env` 민감 값은 `tauri-plugin-store`를 통해 백엔드에서만 참조하며, SQLite(`messages`, `tool_meta`), 프론트엔드 응답, 실행 로그에는 반드시 `***`로 마스킹한다.
* **공통/보조 함수 인덱스 관리 (`HELPER_INDEX.md`):**
  * 백엔드 `helper/` 및 프론트엔드 `helpers/`, `shared/utils/`에 함수를 추가할 때마다 프로젝트 루트의 `HELPER_INDEX.md`에 **[파일 경로 / 함수명 / 용도 및 사용 시점]**을 기록한다.
  * 새로운 보조 함수를 작성하기 전 반드시 `HELPER_INDEX.md`를 먼저 확인하여 중복 함수 구현을 방지한다.
* **일일 작업 로그 기록 (`logs/YYYY-MM-DD.md`):**
  * **저장 위치:** 모든 일일 작업 로그는 `logs/YYYY-MM-DD.md` 경로에 날짜별로 생성하여 기록한다.
  * **작성 시점 및 내용:** 작업 지시에 따른 구현·수정 단위가 종료될 때마다 무엇을 어떻게 수정했는지 변경 내역과 실행한 커맨드 이력을 정리하고, 변경 사항을 한눈에 파악할 수 있도록 간략한 `git diff` 요약(`git diff --stat` 및 핵심 변경 diff 발췌)을 함께 기록한다.

### 2. 아키텍처 경계 및 관심사 분리

* **Backend 단방향 계층 호출:** `controller → service → repository / clients` 순서만 허용한다.
  * `controller`는 `#[tauri::command]` 진입점으로서 입력 역직렬화와 `service` 호출만 담당하며, SQLite, `tauri-plugin-store`, `clients`에 직접 접근하지 않는다.
  * `repository`에는 비즈니스 분기 및 **트랜잭션 제어(`BEGIN`/`COMMIT` 등)**를 작성하지 않는다. 트랜잭션 경계(세션 삭제, 턴 종료 시 메시지·도구 로그·`context_anchor_at` 일괄 저장 등)는 반드시 `service`에서 열고 닫으며, `repository`는 전달받은 커넥션/트랜잭션으로 쿼리만 실행한다.
  * `clients`(`gemini`, `mcp_stdio`, `http`, `fs`)는 도메인 규칙(Path Guard, 승인 대기, 캐싱)을 알지 못하는 순수 I/O 어댑터 역할만 수행한다.
* **Frontend 도메인 격리 & 관심사 철저 분리:**
  * `features/`(`chat`, `session`, `preview`, `settings`) 간 직접 import를 금지한다. 교차 공유가 필요하면 `shared/`로 올린다.
  * 각 Feature 내부의 디렉토리 구조(`components/`, `hooks/`, `api/`, `types/`, `helpers/`)에 따라 UI 렌더링, 상태/이벤트 구독 훅, Tauri IPC 호출, 타입, 보조 함수의 책임을 철저히 분리하여 구현한다.
  * 백엔드 에러(`{ code, message }`)의 UX 태그(`MODAL`, `TOAST`) 기반 노출 분기는 `shared/api/` 공통 `invoke` 래퍼에서 일괄 처리한다.
* **JSX 인라인 복잡 로직 금지 (No Inline Complex Logic):**
  * JSX 내부에서 **3줄 이상의 화살표 함수**나 **복잡한 중첩 삼항 연산자** 작성을 절대 금지한다.
  * 조건부 UI는 사전에 계산된 변수(`const isStreaming = status === 'streaming';`)나 상단 핸들러 함수로 추출하여 JSX를 선언적이고 평평하게 유지한다.
* **Helper / Util 분리 기준:** 중복 함수뿐만 아니라 단일 파일에서만 사용되더라도 파일 내 함수 개수가 과도하게 많아질 경우, 도메인 내부 `helper/`(`helpers/`) 또는 전역 `shared/utils/` 폴더에 별도 파일로 분리한다.

### 3. 로깅 및 종단간 추적성 (`traceId`)

* **단일 IPC·루프 생애주기 추적:** Frontend의 Tauri `invoke` 호출 시점부터 Backend의 `controller → service → repository / clients` 및 비동기 Tool Calling 루프·Tauri 이벤트(`chat:chunk`, `chat:tool_status`, `chat:done` 등) 발행까지 동일한 `traceId`를 전파하여 로그를 기록한다.
* **계층별 로깅 역할:**
  * **Frontend (`shared/api/`, `shared/logger/`):** 공통 `invoke` 래퍼에서 호출마다 고유한 `traceId`를 생성·주입하고, 요청/응답 및 UX 태그 기반 에러 처리 로그를 남긴다.
  * **Backend `controller`:** IPC 진입 시 전달받은 `traceId`(미존재 시 신규 발급)를 `tracing` 스팬에 바인딩하고 진입/응답 로그를 기록한다.
  * **Backend `service`:** `#[tracing::instrument]` 등 횡단 관심사 패턴으로 메서드 실행 전·후 및 에이전트 루프 단계·캐시 적중 토큰(`cachedContentTokenCount`) 로그를 기록한다.
  * **Backend `repository`:** 실행되는 SQLite 쿼리 로그를 기록한다.
* **로그 필수 포함 항목 및 보안 수칙:** 위 계층의 실행 로그에는 **매개변수 값**, **리턴 값**, **실행 시간**을 반드시 포함한다. 단, API 키와 `env` 민감 키는 반드시 `***`로 마스킹하고, 대용량 파일 본문이나 SSE 청크 전체는 길이/요약 형태로 축약해 기록한다.

### 4. 런타임 안정성, 보안 & 리소스 제약

* **패닉 금지 (Rust):** 프로덕션 코드에서 `.unwrap()`, `.expect()`, `panic!()` 사용을 금지한다. 모든 오류는 `shared/error/`의 공통 Error Enum(`[도메인]_[UX태그]_[상세원인]`)으로 변환해 전파한다.
* **보안 경계 및 외부 통신 제어:**
  * 내장 파일 도구 5종 및 프리뷰 읽기는 실행 전 반드시 `domains/tool/`의 **Path Guard** 검증을 거쳐 활성 작업 폴더 외부 경로 이탈(`../` 등)을 차단한다.
  * Gemini SSE 스트리밍(`clients/gemini/`) 및 `fetch` 도구(`clients/http/`) 등 모든 외부 HTTP 호출에는 **타임아웃**을 명시하고, `fetch` 응답은 토큰 낭비 방지를 위해 본문 길이 상한을 적용한다.
  * 에이전트 Tool Calling 루프는 설정된 연속 호출 상한(기본 15~20회)을 초과할 수 없으며, `CancellationToken` 취소 시 진행 중인 스트림과 후속 루프를 즉시 종료한다.
* **데스크톱 리소스 및 UI 응답성 보호:**
  * `search_docs` 등 디스크/CPU 집중 작업은 Tokio 비동기 워커를 막지 않도록 `tokio::task::spawn_blocking`으로 격리한다.
  * 외부 `stdio` MCP 자식 프로세스(`clients/mcp_stdio/`)는 서버 비활성화 또는 앱 종료 시 고아 프로세스가 남지 않도록 명확히 종료·회수한다.
