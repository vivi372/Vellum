import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Folder,
  FolderOpen,
  PanelRight,
  PanelRightClose,
  Plus,
  Trash2,
  Settings,
  ChevronRight,
  ChevronDown,
  Square,
  ArrowUp,
  X,
  RefreshCw,
  Check,
  Terminal,
  FileText,
  FileCode,
  Eye,
  EyeOff,
  Cpu,
  Database,
  Plug,
  Menu,
  Clock,
  Sliders,
  ShieldAlert,
  Loader2,
  FolderClosed,
  Sun,
  Moon,
} from 'lucide-react';

/**
 * ============================================================================
 * Vellum Brand Monogram SVG
 * Matches the exact geometry, stroke proportions, and Indigo-Sky accent
 * of the official Vellum wordmark (supports Light & Dark themes).
 * ============================================================================
 */
const VellumMark = ({ className = 'w-5 h-5', darkMode = false }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    fill="none"
    className={className}
    aria-label="Vellum Mark"
  >
    <defs>
      {darkMode ? (
        <linearGradient id="vellum-ui-grad-dark" x1="32" y1="56" x2="51" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      ) : (
        <linearGradient id="vellum-ui-grad-light" x1="32" y1="56" x2="51" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      )}
    </defs>
    <path
      d="M 22.5 8 L 32 32"
      stroke={darkMode ? '#818CF8' : '#4F46E5'}
      strokeWidth="6.5"
      strokeLinecap="round"
      opacity={darkMode ? '0.28' : '0.24'}
    />
    <path d="M 13 8 L 32 56" stroke={darkMode ? '#F8FAFC' : '#0F172A'} strokeWidth="6.8" strokeLinecap="round" />
    <path
      d="M 32 56 L 51 8"
      stroke={darkMode ? 'url(#vellum-ui-grad-dark)' : 'url(#vellum-ui-grad-light)'}
      strokeWidth="6.8"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * ============================================================================
 * Full Vellum Wordmark Logo SVG (Light & Dark typography marks)
 * ============================================================================
 */
const VellumLogo = ({ className = 'h-8 w-auto', darkMode = false }) => {
  const strokeInk = darkMode ? '#F8FAFC' : '#0F172A';
  const foldStroke = darkMode ? '#818CF8' : '#4F46E5';
  const foldOpacity = darkMode ? '0.28' : '0.22';
  const gradId = darkMode ? 'vellum-grad-dark' : 'vellum-grad-light';
  const dotFill = darkMode ? '#38BDF8' : '#4F46E5';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 320 100"
      fill="none"
      className={className}
      aria-label="Vellum"
    >
      <defs>
        {darkMode ? (
          <linearGradient id="vellum-grad-dark" x1="46" y1="74" x2="65" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#818CF8" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        ) : (
          <linearGradient id="vellum-grad-light" x1="46" y1="74" x2="65" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4F46E5" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
        )}
      </defs>
      <path d="M 36.5 26 L 46 50" stroke={foldStroke} strokeWidth="6.5" strokeLinecap="round" opacity={foldOpacity} />
      <path d="M 27 26 L 46 74" stroke={strokeInk} strokeWidth="6.8" strokeLinecap="round" />
      <path d="M 46 74 L 65 26" stroke={`url(#${gradId})`} strokeWidth="6.8" strokeLinecap="round" />
      <path
        d="M 84 58 L 114 58 A 16 16 0 1 0 111 68.7"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M 132 26 L 132 74" stroke={strokeInk} strokeWidth="6.5" strokeLinecap="round" />
      <path d="M 150 26 L 150 74" stroke={strokeInk} strokeWidth="6.5" strokeLinecap="round" />
      <path
        d="M 169 42 L 169 60 A 15 14 0 0 0 199 60 M 199 42 L 199 74"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 219 42 L 219 74 M 219 55 A 14.5 13 0 0 1 248 55 L 248 74 M 248 55 A 14.5 13 0 0 1 277 55 L 277 74"
        stroke={strokeInk}
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="292" cy="70.75" r="3.4" fill={dotFill} />
    </svg>
  );
};

/**
 * ============================================================================
 * Built-in Reference Catalog & Workspace Data (FR-02-8, FR-03, FR-04)
 * ============================================================================
 */
const WORKSPACE_CANDIDATES = [
  '~/projects/vellum-docs',
  '~/projects/tauri-agent',
  '~/notes/research-2026',
  '~/workspace/design-specs',
];

const TEMPLATE_HTML_MAP = {
  executive_dashboard: {
    fileName: 'executive_dashboard.html',
    type: 'html',
    summary:
      '의사결정 및 비용·성능 비교 분석 성격을 감지하여 `references/html/executive_dashboard.html` 레퍼런스 패턴을 기준으로 대시보드 보고서를 생성했습니다.',
    content: `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; border-radius: 0 !important; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif;
      background: #FAFAF9;
      color: #0F172A;
      padding: 28px;
      line-height: 1.6;
    }
    .banner {
      background: #0F172A;
      color: #F8FAFC;
      padding: 24px 28px;
      border: 1px solid #0F172A;
      margin-bottom: 20px;
    }
    .eyebrow {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #38BDF8;
      margin-bottom: 6px;
    }
    h1 { font-size: 22px; font-weight: 600; letter-spacing: -0.02em; }
    .sub { font-size: 13px; color: #94A3B8; margin-top: 4px; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      border: 1px solid #E4E4E0;
      background: #FFFFFF;
      margin-bottom: 20px;
    }
    .kpi {
      padding: 18px 20px;
      border-right: 1px solid #E4E4E0;
    }
    .kpi:last-child { border-right: none; }
    .kpi-label {
      font-family: ui-monospace, monospace;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #475569;
    }
    .kpi-val { font-size: 24px; font-weight: 600; margin: 6px 0 2px; }
    .kpi-delta { font-family: ui-monospace, monospace; font-size: 11px; color: #047857; }
    .panel {
      background: #FFFFFF;
      border: 1px solid #E4E4E0;
      padding: 20px;
      margin-bottom: 20px;
    }
    .panel-title {
      font-family: ui-monospace, monospace;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #475569;
      padding-bottom: 10px;
      border-bottom: 1px solid #E4E4E0;
      margin-bottom: 14px;
    }
    .bar-row { margin-bottom: 12px; }
    .bar-meta { display: flex; justify-content: space-between; font-size: 12.5px; margin-bottom: 5px; }
    .bar-track { width: 100%; height: 10px; background: #F3F3F0; border: 1px solid #E4E4E0; }
    .bar-fill { height: 100%; background: #4F46E5; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #E4E4E0; text-align: left; }
    th { font-family: ui-monospace, monospace; font-size: 10.5px; text-transform: uppercase; color: #475569; background: #FAFAF9; }
  </style>
</head>
<body>
  <div class="banner">
    <div class="eyebrow">EXECUTIVE BENCHMARK · IMPLICIT CACHING</div>
    <h1>Rust 내장 도구 + 암시적 캐싱 비용·성능 비교 분석</h1>
    <div class="sub">외부 MCP 프로세스 스폰 구조 대비 Vellum 네이티브 루프 효율성 평가</div>
  </div>
  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">CACHE HIT RATIO</div>
      <div class="kpi-val">84.2%</div>
      <div class="kpi-delta">+31.4% PREFIX STABILITY</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">TOOL CALL LATENCY</div>
      <div class="kpi-val">4.2ms</div>
      <div class="kpi-delta">-92% VS STDIO SPAWN</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">MONTHLY TOKEN COST</div>
      <div class="kpi-val">-63%</div>
      <div class="kpi-delta">N=20 / M=10 CHECKPOINT</div>
    </div>
  </div>
  <div class="panel">
    <div class="panel-title">PREFIX CACHE HIT RATE BY CONTEXT STRATEGY</div>
    <div class="bar-row">
      <div class="bar-meta"><span>Vellum Checkpoint Block (N=20, M=10)</span><strong>84.2%</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width: 84.2%;"></div></div>
    </div>
    <div class="bar-row">
      <div class="bar-meta"><span>Sliding Window (1-Turn Shift)</span><strong>28.5%</strong></div>
      <div class="bar-track"><div class="bar-fill" style="width: 28.5%; background: #64748B;"></div></div>
    </div>
  </div>
  <div class="panel">
    <div class="panel-title">ARCHITECTURE COMPARISON MATRIX</div>
    <table>
      <thead>
        <tr><th>비교 항목</th><th>A안: 외부 MCP 다중 프로세스</th><th>B안: Vellum Rust 네이티브 내장</th></tr>
      </thead>
      <tbody>
        <tr><td>초기 스폰 오버헤드</td><td>서버당 180~450ms</td><td>0ms (즉시 메모리 함수 호출)</td></tr>
        <tr><td>도구 스키마 캐시 안정성</td><td>서버 재연결 시 순서 변동 위험</td><td>알파벳순 결정론적 정렬 고정</td></tr>
        <tr><td>경로 보안 (Path Guard)</td><td>외부 바이너리별 개별 검증</td><td>Rust 단일 정규화 샌드박스 강제</td></tr>
      </tbody>
    </table>
  </div>
</body>
</html>`,
  },
  research_brief: {
    fileName: 'research_brief.html',
    type: 'html',
    summary:
      '자료 조사 및 리서치 종합 브리핑 성격에 맞춰 `references/html/research_brief.html`의 에디토리얼 2단 구조와 TL;DR 사이드박스를 적용해 정리했습니다.',
    content: `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; border-radius: 0 !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif; background: #FAFAF9; color: #0F172A; padding: 28px; line-height: 1.7; }
    header { border-bottom: 1px solid #0F172A; padding-bottom: 16px; margin-bottom: 22px; }
    .meta { font-family: ui-monospace, monospace; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: #475569; margin-bottom: 6px; }
    h1 { font-family: Georgia, serif; font-size: 26px; font-weight: 500; letter-spacing: -0.02em; }
    .grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: 20px; }
    .article { background: #FFFFFF; border: 1px solid #E4E4E0; padding: 22px; }
    .article h2 { font-size: 15px; font-weight: 600; margin: 14px 0 6px; }
    .article h2:first-child { margin-top: 0; }
    .article p { font-size: 13.5px; color: #1E293B; margin-bottom: 10px; }
    .sidebar { background: #F3F3F0; border: 1px solid #E4E4E0; padding: 18px; }
    .sidebar h3 { font-family: ui-monospace, monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #E4E4E0; padding-bottom: 8px; margin-bottom: 12px; }
    .sidebar li { font-size: 12.5px; margin-left: 16px; margin-bottom: 8px; color: #0F172A; }
    .cite { margin-top: 14px; padding: 10px 12px; background: #FFFFFF; border-left: 2px solid #4F46E5; font-size: 12px; color: #475569; }
  </style>
</head>
<body>
  <header>
    <div class="meta">RESEARCH BRIEFING · LOCAL-FIRST AGENT ARCHITECTURE</div>
    <h1>로컬 퍼스트 데스크톱 에이전트의 경량화 및 캐시 보존 아키텍처</h1>
  </header>
  <div class="grid">
    <div class="article">
      <h2>1. 백엔드 중심 스트리밍 및 루프 격리</h2>
      <p>프론트엔드 웹뷰가 SSE 청크 파싱과 Tool Calling 상태를 직접 관리할 경우 리렌더링 병목과 API 키 노출 위험이 발생합니다. Rust 백엔드(tokio + reqwest)가 에이전트 루프를 전담하고 결정론적 UI 이벤트만 푸시하는 구조가 가장 안정적입니다.</p>
      <h2>2. 암시적 캐싱(Implicit Caching) Prefix 보호</h2>
      <p>동적 작업 경로와 도구 실행 로그를 프롬프트 앞단에서 분리하고, 체크포인트 블록(N=20, M=10) 단위로 컨텍스트를 유지하면 월간 구독 쿼터를 60% 이상 절감할 수 있습니다.</p>
      <div class="cite">출처: Vellum Architecture Requirement Spec v11 (FR-01 ~ FR-03)</div>
    </div>
    <aside class="sidebar">
      <h3>TL;DR KEY TAKEAWAYS</h3>
      <ul>
        <li>API 키는 tauri-plugin-store 로컬 저장소에만 보관</li>
        <li>내장 도구 8종으로 외부 MCP 프로세스 오버헤드 제거</li>
        <li>파일 저장 즉시 백엔드 직접 읽기로 라이브 프리뷰 분할</li>
      </ul>
    </aside>
  </div>
</body>
</html>`,
  },
  project_roadmap: {
    fileName: 'project_roadmap.html',
    type: 'html',
    summary:
      '실행 계획 및 마일스톤 정리 요청에 맞춰 `references/html/project_roadmap.html`의 단계별 스텝 플로우(01 → 02 → 03)와 체크리스트 보드를 구성했습니다.',
    content: `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; border-radius: 0 !important; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Inter", sans-serif; background: #FAFAF9; color: #0F172A; padding: 28px; }
    .eyebrow { font-family: ui-monospace, monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #4F46E5; margin-bottom: 6px; }
    h1 { font-size: 22px; font-weight: 600; margin-bottom: 20px; }
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #E4E4E0; background: #FFFFFF; margin-bottom: 20px; }
    .step { padding: 18px; border-right: 1px solid #E4E4E0; }
    .step:last-child { border-right: none; }
    .step-num { font-family: ui-monospace, monospace; font-size: 12px; color: #4F46E5; font-weight: 600; margin-bottom: 6px; }
    .step h2 { font-size: 14.5px; font-weight: 600; margin-bottom: 6px; }
    .step p { font-size: 12.5px; color: #475569; line-height: 1.55; }
    .checklist { background: #FFFFFF; border: 1px solid #E4E4E0; padding: 18px; }
    .checklist h3 { font-family: ui-monospace, monospace; font-size: 11px; text-transform: uppercase; color: #475569; padding-bottom: 10px; border-bottom: 1px solid #E4E4E0; margin-bottom: 12px; }
    .item { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #F3F3F0; font-size: 13px; }
    .item:last-child { border-bottom: none; }
    .badge { font-family: ui-monospace, monospace; font-size: 10.5px; padding: 2px 6px; border: 1px solid #E4E4E0; }
  </style>
</head>
<body>
  <div class="eyebrow">EXECUTION ROADMAP · VELLUM V1.0</div>
  <h1>Vellum 데스크톱 에이전트 릴리즈 실행 로드맵</h1>
  <div class="steps">
    <div class="step">
      <div class="step-num">PHASE 01 · CORE ENGINE</div>
      <h2>Rust SSE & 내장 도구 8종</h2>
      <p>Gemini 4 스트리밍 수신, CancellationToken 중단 처리, Path Guard 샌드박스 파일 도구 구현</p>
    </div>
    <div class="step">
      <div class="step-num">PHASE 02 · CONTEXT & MCP</div>
      <h2>캐시 체크포인트 & 승인 루프</h2>
      <p>블록 단위 컨텍스트 트리밍(N=20/M=10), 외부 MCP JSON 파싱 및 oneshot 승인 게이트 연동</p>
    </div>
    <div class="step">
      <div class="step-num">PHASE 03 · WORKBENCH UI</div>
      <h2>자동 분할 라이브 프리뷰</h2>
      <p>SQLite 역방향 무한스크롤, 다중 파일 탭 렌더링 및 Tauri 2.0 데스크톱 패키징</p>
    </div>
  </div>
  <div class="checklist">
    <h3>RELEASE VERIFICATION CHECKLIST</h3>
    <div class="item"><span>1. 정적 시스템 프롬프트 및 도구 배열 알파벳순 고정 검증</span><span class="badge">READY</span></div>
    <div class="item"><span>2. 채팅 등록 MCP 서버 env 키 SQLite *** 마스킹 검증</span><span class="badge">READY</span></div>
    <div class="item"><span>3. write_file / edit_file 성공 시 우측 프리뷰 자동 분할 검증</span><span class="badge">IN PROGRESS</span></div>
  </div>
</body>
</html>`,
  },
  spec_reference: {
    fileName: 'spec_reference.md',
    type: 'md',
    summary:
      '기술 명세 및 아키텍처 정리 요청에 맞춰 `references/html/spec_reference.html` 기준의 구조화된 마크다운 기술 명세서를 작성했습니다.',
    content: `# Vellum Rust 백엔드 아키텍처 명세

## 1. 백엔드 전담 처리 원칙
프론트엔드(React + Tailwind CSS)는 순수 렌더링과 사용자 승인 액션 전달에만 집중하며, 모든 에이전트 제어 흐름은 Rust 백엔드가 직접 처리합니다.

- **SSE 스트리밍:** \`reqwest\` 비동기 스트림으로 \`streamGenerateContent?alt=sse\` 청크를 수신해 \`chat:chunk\` 이벤트로 푸시
- **즉시 중단 제어:** \`CancellationToken\` 트리거 시 진행 중인 HTTP 요청과 후속 Tool Calling 루프를 즉시 정지
- **경로 샌드박스:** 모든 로컬 파일 도구는 활성 \`workspace_path\` 하위 경로인지 정규화 검증 후 실행

## 2. 결정론적 도구 스키마 정렬 규칙

| 구분 | 포함 도구 | 정렬 기준 |
| --- | --- | --- |
| Rust 내장 기본 도구 (9종) | \`edit_file\`, \`fetch\`, \`list_files\`, \`read_file\`, \`read_html_reference\`, \`register_mcp_server\`, \`search_docs\`, \`web_search\`, \`write_file\` | 서버명 · 도구명 알파벳순 고정 |
| 사용자 확장 MCP 도구 | 활성화된 STDIO MCP \`tools/list\` 결과 | 동일 알파벳순 병합 정렬 |

> **캐시 Prefix 보호:** Tavily API 키가 미설정된 상태에서도 \`web_search\` 스키마를 배열에 항상 유지하여 암시적 캐싱 적중률을 보호합니다.`,
  },
};

const INITIAL_MCP_SERVERS = [
  {
    id: 'mcp-1',
    name: 'github-issues',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-github'],
    env: { GITHUB_PERSONAL_ACCESS_TOKEN: '***' },
    enabled: true,
    connected: true,
  },
  {
    id: 'mcp-2',
    name: 'sqlite-analytics',
    command: 'uvx',
    args: ['mcp-server-sqlite', '--db-path', './metrics.db'],
    env: {},
    enabled: false,
    connected: false,
  },
];

const OLDER_HISTORY_MESSAGES = [
  {
    id: 'hist-u-1',
    role: 'user',
    timestamp: '09:12',
    content: 'Antigravity 쿼터랑 분리해서 Gemini 4 Hydrogen 기본으로 쓸 때 암시적 캐싱 기준이 어떻게 돼?',
  },
  {
    id: 'hist-a-1',
    role: 'model',
    model: 'Gemini 4 Hydrogen',
    timestamp: '09:12',
    tools: [
      {
        id: 'hist-tool-1',
        name: 'read_file',
        status: 'done',
        summary: 'read_file 실행 완료: docs/caching_notes.md (1..48)',
        args: { path: 'docs/caching_notes.md', start_line: 1, end_line: 48 },
        output: 'Static system_instruction + deterministic sorted tools array preserves prefix cache.',
      },
    ],
    content:
      '정적 시스템 프롬프트(`system_instruction`)와 알파벳순으로 고정 정렬된 도구 스키마 배열이 앞단 Prefix를 형성합니다.\n\n- 작업 폴더 변경이나 도구 실행 로그는 이 Prefix에 섞이지 않으므로 매 턴 `cachedContentTokenCount` 적중률이 안정적으로 유지됩니다.',
  },
];

const WORKSPACE_FILE_TREES = {
  '~/projects/vellum-docs': [
    {
      type: 'folder',
      name: 'docs',
      path: 'docs',
      children: [
        {
          type: 'file',
          name: 'architecture_summary.md',
          relativePath: 'docs/architecture_summary.md',
          fileType: 'md',
          content: `# Vellum Architecture Summary

## 핵심 설계 원칙
1. **Rust 백엔드 전담 루프:** Gemini SSE 스트리밍, 암시적 캐싱 Prefix 조립, Tool Calling 실행을 백엔드에서 일괄 처리합니다.
2. **Path Guard 샌드박스:** 모든 로컬 파일 접근은 활성 작업 폴더 내부로 정규화 제한됩니다.
3. **결정론적 UI 프리뷰:** 파일 저장 성공 시 백엔드가 본문을 직접 전달해 우측 프리뷰 패널을 자동 분할합니다.`,
        },
        {
          type: 'file',
          name: 'caching_notes.md',
          relativePath: 'docs/caching_notes.md',
          fileType: 'md',
          content: `# Implicit Caching Notes (FR-01-3 / FR-03-3)

- **정적 시스템 프롬프트:** 동적 경로·시각 변수를 배제하여 Prefix 불일치를 방지합니다.
- **체크포인트 블록 트리밍:** 텍스트 대화 상한 \`N=20\` 도달 시에만 앞부분 \`M=10\`개 단위로 잘라냅니다.
- **도구 배열 결정론적 정렬:** 내장 도구 9종과 활성 MCP 도구를 알파벳순으로 항상 동일하게 직렬화합니다.`,
        },
      ],
    },
    {
      type: 'folder',
      name: 'references',
      path: 'references',
      readOnly: true,
      children: [
        {
          type: 'folder',
          name: 'html',
          path: 'references/html',
          readOnly: true,
          children: [
            {
              type: 'file',
              name: 'executive_dashboard.html',
              relativePath: 'references/html/executive_dashboard.html',
              fileType: 'html',
              content: TEMPLATE_HTML_MAP.executive_dashboard.content,
            },
            {
              type: 'file',
              name: 'research_brief.html',
              relativePath: 'references/html/research_brief.html',
              fileType: 'html',
              content: TEMPLATE_HTML_MAP.research_brief.content,
            },
            {
              type: 'file',
              name: 'project_roadmap.html',
              relativePath: 'references/html/project_roadmap.html',
              fileType: 'html',
              content: TEMPLATE_HTML_MAP.project_roadmap.content,
            },
            {
              type: 'file',
              name: 'spec_reference.md',
              relativePath: 'references/html/spec_reference.md',
              fileType: 'md',
              content: TEMPLATE_HTML_MAP.spec_reference.content,
            },
          ],
        },
      ],
    },
    {
      type: 'folder',
      name: 'src',
      path: 'src',
      children: [
        {
          type: 'file',
          name: 'path_guard.rs',
          relativePath: 'src/path_guard.rs',
          fileType: 'code',
          content: `use std::path::{Path, PathBuf};

/// Validates that requested target stays inside active workspace root (FR-02-2).
pub fn resolve_sandboxed_path(workspace_root: &Path, relative: &str) -> Result<PathBuf, String> {
    let canonical_root = workspace_root
        .canonicalize()
        .map_err(|e| format!("Invalid workspace root: {}", e))?;
    let joined = canonical_root.join(relative);
    if !joined.starts_with(&canonical_root) {
        return Err("Path traversal blocked by Vellum Path Guard".into());
    }
    Ok(joined)
}`,
        },
      ],
    },
  ],
};

const DEFAULT_FALLBACK_TREE = [
  {
    type: 'file',
    name: 'README.md',
    relativePath: 'README.md',
    fileType: 'md',
    content: '# Workspace Root\n\n현재 선택된 로컬 작업 디렉토리입니다.',
  },
];

const INITIAL_SESSIONS = [
  {
    id: 'sess-1',
    title: '로컬 도구 캐싱 비용·성능 비교 리포트',
    updatedAt: '방금 전',
    workspacePath: '~/projects/vellum-docs',
    hasMore: true,
    previewOpen: true,
    activeTabId: 'tab-init-1',
    previewTabs: [
      {
        id: 'tab-init-1',
        name: 'executive_dashboard.html',
        relativePath: 'executive_dashboard.html',
        type: 'html',
        content: TEMPLATE_HTML_MAP.executive_dashboard.content,
      },
      {
        id: 'tab-init-2',
        name: 'architecture_summary.md',
        relativePath: 'docs/architecture_summary.md',
        type: 'md',
        content: WORKSPACE_FILE_TREES['~/projects/vellum-docs'][0].children[0].content,
      },
    ],
    messages: [
      {
        id: 'm-1',
        role: 'user',
        timestamp: '10:24',
        content: 'Rust 내장 도구 8종과 암시적 캐싱 적용 전후의 비용·성능 비교 분석 보고서를 HTML로 정리해줘.',
      },
      {
        id: 'm-2',
        role: 'model',
        model: 'Gemini 4 Hydrogen',
        timestamp: '10:24',
        tools: [
          {
            id: 't-1',
            name: 'read_html_reference',
            status: 'done',
            summary: 'read_html_reference 실행 완료: executive_dashboard.html',
            args: { file_name: 'executive_dashboard.html' },
            output: 'Loaded executive_dashboard.html reference template (read-only).',
          },
          {
            id: 't-2',
            name: 'write_file',
            status: 'done',
            summary: 'write_file 실행 완료: executive_dashboard.html',
            args: { path: 'executive_dashboard.html' },
            output: 'Saved 3.4 KB and emitted chat:preview_trigger to split view.',
          },
        ],
        content:
          '의사결정 및 비용·성능 비교 분석 성격에 맞춰 `executive_dashboard.html` 레퍼런스 구조를 기반으로 보고서를 생성했습니다.\n\n- **캐시 적중률 84.2% 달성**: 정적 시스템 프롬프트와 알파벳순 도구 스키마 고정으로 앞단 Prefix가 보호됩니다.\n- **도구 실행 지연 92% 단축**: 외부 MCP 프로세스 스폰 없이 Rust 네이티브 함수로 즉시 실행됩니다.',
      },
    ],
  },
  {
    id: 'sess-2',
    title: 'Tavily 검색 쿼터 최적화 전략',
    updatedAt: '어제',
    workspacePath: '~/projects/vellum-docs',
    hasMore: false,
    previewOpen: false,
    activeTabId: null,
    previewTabs: [],
    messages: [
      {
        id: 'm-201',
        role: 'user',
        timestamp: '어제 18:10',
        content: 'Tavily 무료 티어 월 1,000건 한도 안에서 web_search랑 fetch를 어떻게 조합해서 호출해?',
      },
      {
        id: 'm-202',
        role: 'model',
        model: 'Gemini 4 Hydrogen',
        timestamp: '어제 18:10',
        tools: [
          {
            id: 't-201',
            name: 'search_docs',
            status: 'done',
            summary: 'search_docs 실행 완료: FR-02-1 web_search',
            args: { query: 'Tavily 1000 fetch' },
            output: 'Matched FR-02-1: default 5 results, max 1500 chars snippet, deep read via fetch.',
          },
        ],
        content:
          '`web_search`는 기본 5건·스니펫 1,500자 상한으로 1회만 호출해 후보 URL을 추린 뒤, 심층 본문이 필요한 핵심 URL 1~2개만 내장 `fetch` 도구(무료 직접 HTTP 요청)로 이어서 조회합니다.\n\n> API 키가 비어 있는 경우에도 `tools` 배열에는 `web_search` 스키마를 유지해 캐시 Prefix 일치를 보장합니다.',
      },
    ],
  },
  {
    id: 'sess-3',
    title: '외부 MCP 서버 stdio 연동 승인 테스트',
    updatedAt: '2일 전',
    workspacePath: '~/projects/vellum-docs',
    hasMore: false,
    previewOpen: false,
    activeTabId: null,
    previewTabs: [],
    messages: [
      {
        id: 'm-301',
        role: 'user',
        timestamp: '2일 전',
        content: 'npx -y @modelcontextprotocol/server-filesystem ./notes 명령어로 MCP 서버 연결해줘',
      },
      {
        id: 'm-302',
        role: 'model',
        model: 'Gemini 4 Neon',
        timestamp: '2일 전',
        tools: [],
        content:
          '외부 OS 바이너리(`npx`)를 실행하는 요청이므로 `register_mcp_server` 실행 전 사용자 승인을 대기하고 있습니다.',
        mcpApproval: {
          id: 'mcp-init-req',
          serverName: 'local-notes-fs',
          command: 'npx',
          args: ['-y', '@modelcontextprotocol/server-filesystem', './notes'],
          env: [{ key: 'FS_WATCH_TOKEN', maskedValue: 'fs_••••••••••••' }],
          status: 'pending',
        },
      },
    ],
  },
];

/**
 * ============================================================================
 * Editorial Markdown Renderer
 * ============================================================================
 */
const EditorialMarkdown = ({ content }) => {
  const blocks = content.split('\n\n');

  const renderInline = (text) => {
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="font-mono text-[13px] bg-[var(--v-subtle)] text-[var(--v-ink)] px-1.5 py-0.5 rounded-none border border-[var(--v-border)]"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="font-semibold text-[var(--v-ink)]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-4 text-[15px] leading-[1.75] text-[var(--v-ink)]">
      {blocks.map((block, index) => {
        const trimmed = block.trim();
        if (!trimmed) return null;

        if (trimmed.startsWith('```')) {
          const lines = trimmed.split('\n');
          const lang = lines[0].replace('```', '').trim() || 'text';
          const code = lines.slice(1, lines[lines.length - 1] === '```' ? -1 : undefined).join('\n');
          return (
            <div
              key={index}
              className="border border-[var(--v-border)] bg-[var(--v-subtle)] rounded-none overflow-hidden my-3"
            >
              <div className="px-3 py-1 border-b border-[var(--v-border)] flex items-center justify-between bg-[var(--v-canvas)]">
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--v-muted)]">{lang}</span>
              </div>
              <pre className="p-3.5 overflow-x-auto font-mono text-[12.5px] leading-relaxed text-[var(--v-ink)]">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        if (trimmed.includes('|') && trimmed.split('\n').length >= 3 && trimmed.split('\n')[1].includes('---')) {
          const rows = trimmed.split('\n').map((r) =>
            r
              .split('|')
              .map((c) => c.trim())
              .filter(Boolean)
          );
          const headers = rows[0];
          const bodyRows = rows.slice(2);
          return (
            <div
              key={index}
              className="overflow-x-auto border border-[var(--v-border)] rounded-none bg-[var(--v-paper)] my-3"
            >
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--v-border)] bg-[var(--v-canvas)]">
                    {headers.map((h, i) => (
                      <th
                        key={i}
                        className="px-3 py-2 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] font-medium"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bodyRows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b last:border-b-0 border-[var(--v-border)]">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-[var(--v-ink)]">
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (trimmed.startsWith('>')) {
          return (
            <blockquote
              key={index}
              className="border-l-2 border-[var(--v-ink)] pl-4 py-1 text-[14px] text-[var(--v-muted)] bg-[var(--v-subtle)]/70 rounded-none"
            >
              {renderInline(trimmed.replace(/^>\s?/, ''))}
            </blockquote>
          );
        }

        if (trimmed.startsWith('# ')) {
          return (
            <h1
              key={index}
              className="font-vellum-serif text-2xl font-normal tracking-[-0.02em] text-[var(--v-ink)] pb-2 border-b border-[var(--v-border)]"
            >
              {trimmed.slice(2)}
            </h1>
          );
        }

        if (trimmed.startsWith('## ')) {
          return (
            <h2
              key={index}
              className="font-vellum-serif text-lg font-medium tracking-[-0.01em] text-[var(--v-ink)] pt-2"
            >
              {trimmed.slice(3)}
            </h2>
          );
        }

        if (trimmed.startsWith('### ')) {
          return (
            <h3 key={index} className="text-[15px] font-semibold text-[var(--v-ink)] pt-1">
              {trimmed.slice(4)}
            </h3>
          );
        }

        const lines = trimmed.split('\n');
        if (lines.every((l) => /^(-|\*|\d+\.)\s/.test(l.trim()))) {
          const isOrdered = /^\d+\./.test(lines[0].trim());
          return (
            <ul
              key={index}
              className={`space-y-1.5 pl-5 ${isOrdered ? 'list-decimal' : 'list-disc'} marker:text-[var(--v-faint)]`}
            >
              {lines.map((line, lIdx) => (
                <li key={lIdx} className="pl-1">
                  {renderInline(line.trim().replace(/^(-|\*|\d+\.)\s+/, ''))}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={index} className="whitespace-pre-line">
            {renderInline(trimmed)}
          </p>
        );
      })}
    </div>
  );
};

/**
 * ============================================================================
 * Collapsible Inline Tool Execution Bar (FR-02-1 & Anti-AI Guardrail)
 * ============================================================================
 */
const ToolStatusBar = ({ tool }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 bg-[var(--v-subtle)] hover:bg-[var(--v-subtle-hover)] border border-[var(--v-border)] rounded-none px-3 py-1.5 text-left transition-colors duration-150 ease-out"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
          )}
          <span className="font-mono text-[11.5px] text-[var(--v-ink)] truncate">{tool.summary}</span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] shrink-0">
          {tool.status === 'running' ? 'RUNNING' : 'LOCAL'}
        </span>
      </button>

      {expanded && (
        <div className="border-x border-b border-[var(--v-border)] bg-[var(--v-paper)] px-3.5 py-2.5 rounded-none font-mono text-[11.5px] space-y-2">
          <div>
            <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] mb-1">Arguments</div>
            <pre className="text-[var(--v-ink)] bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none p-2 overflow-x-auto">
              {JSON.stringify(tool.args, null, 2)}
            </pre>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] mb-1">
              Output (SQLite UI Log Only)
            </div>
            <pre className="text-[var(--v-ink-body)] whitespace-pre-wrap break-all">{tool.output}</pre>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * ============================================================================
 * MCP External Server Approval Card (FR-02-3 & FR-02-6)
 * ============================================================================
 */
const McpApprovalCard = ({ approval, onResolve }) => {
  const [showEnvDetail, setShowEnvDetail] = useState(false);

  return (
    <div className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-4 my-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--v-border)]">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[var(--v-ink)]" />
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-ink)]">
            EXTERNAL MCP PROCESS APPROVAL
          </span>
        </div>
        <span
          className={`font-mono text-[10px] uppercase tracking-[0.05em] px-1.5 py-0.5 border rounded-none ${
            approval.status === 'approved'
              ? 'border-[var(--v-emerald)] text-[var(--v-emerald)] bg-[var(--v-emerald-bg)]'
              : approval.status === 'rejected'
              ? 'border-[var(--v-red)] text-[var(--v-red)] bg-[var(--v-red-bg)]'
              : 'border-[var(--v-accent)] text-[var(--v-accent)] bg-[var(--v-accent-tint)]'
          }`}
        >
          {approval.status === 'approved'
            ? 'CONNECTED · MASKED'
            : approval.status === 'rejected'
            ? 'REJECTED'
            : 'AWAITING ONESHOT'}
        </span>
      </div>

      <div className="space-y-3 font-mono text-[12px]">
        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-2">
          <span className="text-[var(--v-muted)] text-[11px] uppercase tracking-[0.04em]">Server Name</span>
          <span className="text-[var(--v-ink)] font-medium">{approval.serverName}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-2">
          <span className="text-[var(--v-muted)] text-[11px] uppercase tracking-[0.04em]">Command</span>
          <code className="bg-[var(--v-subtle)] border border-[var(--v-border)] px-2.5 py-1.5 rounded-none text-[var(--v-ink)] break-all">
            {approval.command} {approval.args.join(' ')}
          </code>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-1 sm:gap-2 items-start">
          <span className="text-[var(--v-muted)] text-[11px] uppercase tracking-[0.04em] pt-0.5">Env Keys</span>
          <div>
            <button
              type="button"
              onClick={() => setShowEnvDetail((s) => !s)}
              className="flex items-center gap-1.5 text-[11px] text-[var(--v-ink-body)] hover:text-[var(--v-ink)] transition-colors duration-150"
            >
              {showEnvDetail ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              <span>
                {approval.env.length}개 환경변수 감지됨 (저장 시 SQLite <code className="text-[var(--v-ink)]">***</code> 마스킹)
              </span>
            </button>
            {showEnvDetail && (
              <div className="mt-2 bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none p-2 space-y-1">
                {approval.env.map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--v-ink)]">{item.key}</span>
                    <span className="text-[var(--v-muted)]">
                      {approval.status === 'approved' ? '*** (MASKED IN SQLITE)' : item.maskedValue}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {approval.status === 'pending' ? (
        <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[var(--v-border)]">
          <button
            type="button"
            onClick={() => onResolve(approval.id, 'rejected')}
            className="px-3.5 py-1.5 text-[12px] font-medium border border-[var(--v-border)] text-[var(--v-ink-body)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-canvas)] hover:text-[var(--v-ink)] bg-[var(--v-paper)] rounded-none transition-colors duration-150 ease-out"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => onResolve(approval.id, 'approved')}
            className="px-3.5 py-1.5 text-[12px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] text-white border border-[#4F46E5] rounded-none transition-colors duration-150 ease-out"
          >
            연결 승인
          </button>
        </div>
      ) : (
        <div className="mt-3 pt-2.5 border-t border-[var(--v-border)] text-[11.5px] font-mono text-[var(--v-muted)]">
          {approval.status === 'approved'
            ? '✓ tokio::process::Command 스폰 완료 및 외부 MCP 도구 목록 동기화됨'
            : '× 사용자 요청으로 외부 프로세스 연결이 취소되었습니다.'}
        </div>
      )}
    </div>
  );
};

/**
 * ============================================================================
 * Settings Modal (UI/UX Spec 2.5 — 3 Tabs)
 * ============================================================================
 */
const SettingsModal = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  mcpServers,
  onToggleMcpServer,
  onSaveMcpJson,
  darkMode,
}) => {
  const [activeTab, setActiveTab] = useState('api');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showTavilyKey, setShowTavilyKey] = useState(false);
  const [mcpJsonText, setMcpJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (isOpen) {
      const serialized = mcpServers.reduce((acc, srv) => {
        acc[srv.name] = {
          command: srv.command,
          args: srv.args,
          ...(Object.keys(srv.env || {}).length > 0 ? { env: srv.env } : {}),
        };
        return acc;
      }, {});
      setMcpJsonText(JSON.stringify({ mcpServers: serialized }, null, 2));
      setJsonError('');
      setSavedNotice('');
    }
  }, [isOpen, mcpServers]);

  if (!isOpen) return null;

  const handleApplyMcpJson = () => {
    try {
      const parsed = JSON.parse(mcpJsonText);
      if (!parsed.mcpServers || typeof parsed.mcpServers !== 'object') {
        setJsonError('최상위 키로 "mcpServers" 객체가 필요합니다.');
        return;
      }
      onSaveMcpJson(parsed.mcpServers);
      setJsonError('');
      setSavedNotice('MCP JSON 설정이 저장 및 알파벳순 정렬되었습니다.');
      setTimeout(() => setSavedNotice(''), 2500);
    } catch (err) {
      setJsonError(`JSON 파싱 오류: ${err.message}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Vellum 환경 설정"
    >
      <div className="bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none w-full max-w-2xl max-h-[86vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="h-12 px-5 bg-[var(--v-paper)] border-b border-[var(--v-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <VellumLogo className="h-7 w-auto" darkMode={darkMode} />
            <span className="h-3.5 w-px bg-[var(--v-border)]" />
            <h2 className="font-mono text-[11.5px] uppercase tracking-[0.05em] font-medium text-[var(--v-ink)]">
              SETTINGS
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] hidden sm:inline">
              · TAURI-PLUGIN-STORE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] border border-transparent hover:border-[var(--v-border)] rounded-none transition-colors duration-150"
            aria-label="설정 닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Tab Bar (No scrollbar) */}
        <div className="flex border-b border-[var(--v-border)] bg-[var(--v-canvas)] px-5 shrink-0 overflow-hidden">
          {[
            { id: 'api', label: 'API 및 모델', icon: Cpu },
            { id: 'agent', label: '에이전트 및 토큰 제어', icon: Sliders },
            { id: 'mcp', label: '외부 MCP 서버 관리', icon: Plug },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2.5 text-[12px] sm:text-[12.5px] font-medium border-b-2 rounded-none -mb-px whitespace-nowrap transition-colors duration-150 ${
                  isActive
                    ? 'border-[var(--v-accent)] text-[var(--v-ink)] bg-[var(--v-paper)]'
                    : 'border-transparent text-[var(--v-muted)] hover:text-[var(--v-ink)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Settings Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'api' && (
            <>
              <div className="space-y-4">
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5">
                    Gemini API Key (Antigravity 분리 프로젝트 전용)
                  </label>
                  <div className="flex border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] bg-[var(--v-paper)] rounded-none transition-colors duration-150">
                    <input
                      type={showGeminiKey ? 'text' : 'password'}
                      value={settings.geminiApiKey}
                      onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
                      placeholder="AIzaSy..."
                      className="flex-1 px-3 py-2 text-[13px] font-mono text-[var(--v-ink)] placeholder:text-[var(--v-faint)] bg-transparent outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGeminiKey((v) => !v)}
                      className="px-3 border-l border-[var(--v-border)] rounded-none text-[var(--v-muted)] hover:text-[var(--v-ink)]"
                      aria-label="Gemini API 키 표시 전환"
                    >
                      {showGeminiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11.5px] text-[var(--v-muted)]">
                    로컬 저장소(tauri-plugin-store)에 보관되며 Rust 백엔드만 직접 참조합니다.
                  </p>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5">
                    Tavily Search API Key (내장 web_search 전용)
                  </label>
                  <div className="flex border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] bg-[var(--v-paper)] rounded-none transition-colors duration-150">
                    <input
                      type={showTavilyKey ? 'text' : 'password'}
                      value={settings.tavilyApiKey}
                      onChange={(e) => onUpdateSettings({ tavilyApiKey: e.target.value })}
                      placeholder="tvly-..."
                      className="flex-1 px-3 py-2 text-[13px] font-mono text-[var(--v-ink)] placeholder:text-[var(--v-faint)] bg-transparent outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTavilyKey((v) => !v)}
                      className="px-3 border-l border-[var(--v-border)] rounded-none text-[var(--v-muted)] hover:text-[var(--v-ink)]"
                      aria-label="Tavily API 키 표시 전환"
                    >
                      {showTavilyKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11.5px] text-[var(--v-muted)]">
                    무료 티어 월 1,000건 한도. 미설정 상태에서도 캐시 Prefix 유지를 위해 도구 스키마는 고정됩니다.
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--v-border)]">
                <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-2.5">
                  주력 Gemini 4 모델 선택
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      id: 'Gemini 4 Hydrogen',
                      badge: '경량 기본',
                      quota: 'RPM 1K · TPM 2M · RPD 10K',
                      desc: '빠른 로컬 문서 편집 및 일상 워크플로우',
                    },
                    {
                      id: 'Gemini 4 Neon',
                      badge: '플래그쉽',
                      quota: 'RPM 1K · TPM 2M · RPD 무제한',
                      desc: '심층 리서치 · 복잡한 아키텍처 설계',
                    },
                  ].map((m) => {
                    const selected = settings.model === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateSettings({ model: m.id })}
                        className={`text-left p-3.5 border rounded-none transition-colors duration-150 ${
                          selected
                            ? 'bg-[var(--v-paper)] border-[var(--v-accent)]'
                            : 'bg-[var(--v-canvas)] border-[var(--v-border)] hover:border-[var(--v-border-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[13.5px] font-semibold text-[var(--v-ink)]">{m.id}</span>
                          <span
                            className={`font-mono text-[10px] px-1.5 py-0.5 border rounded-none ${
                              selected
                                ? 'border-[var(--v-accent)] text-[var(--v-accent)] bg-[var(--v-accent-tint)]'
                                : 'border-[var(--v-border)] text-[var(--v-muted)]'
                            }`}
                          >
                            {m.badge}
                          </span>
                        </div>
                        <div className="font-mono text-[10.5px] text-[var(--v-muted)] mb-1.5">{m.quota}</div>
                        <div className="text-[12px] text-[var(--v-ink-body)]">{m.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--v-border)]">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
                    정적 시스템 프롬프트 (Static System Instruction)
                  </label>
                  <span className="font-mono text-[10px] text-[var(--v-emerald)] bg-[var(--v-emerald-bg)] border border-[var(--v-emerald-border)] px-1.5 py-0.5 rounded-none">
                    IMPLICIT CACHING PROTECTED
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={settings.systemPrompt}
                  onChange={(e) => onUpdateSettings({ systemPrompt: e.target.value })}
                  className="w-full p-3 bg-[var(--v-paper)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none text-[13px] leading-relaxed text-[var(--v-ink)] outline-none resize-y transition-colors duration-150"
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--v-muted)]">
                  암시적 캐싱 Prefix 일치율을 유지하기 위해 현재 시각·작업 폴더 경로 등 동적 변수는 포함하지 마세요.
                </p>
              </div>
            </>
          )}

          {activeTab === 'agent' && (
            <div className="space-y-6">
              <div className="bg-[var(--v-paper)] border border-[var(--v-border)] p-4 rounded-none space-y-4">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[var(--v-ink)]">체크포인트 기반 컨텍스트 관리</h3>
                  <p className="text-[12px] text-[var(--v-muted)] mt-0.5">
                    도구 로그는 제외하고 텍스트 대화(user/model)만 유지하며, 상한 도달 시에만 블록 단위로 앞부분을 잘라 캐시 적중을 극대화합니다.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5">
                      텍스트 대화 상한 (N)
                    </label>
                    <input
                      type="number"
                      min={6}
                      max={100}
                      value={settings.contextLimitN}
                      onChange={(e) => onUpdateSettings({ contextLimitN: Number(e.target.value) || 20 })}
                      className="w-full px-3 py-2 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[13px] text-[var(--v-ink)] outline-none transition-colors duration-150"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)] mb-1.5">
                      블록 트리밍 단위 (M)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={50}
                      value={settings.trimBlockM}
                      onChange={(e) => onUpdateSettings({ trimBlockM: Number(e.target.value) || 10 })}
                      className="w-full px-3 py-2 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[13px] text-[var(--v-ink)] outline-none transition-colors duration-150"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[var(--v-paper)] border border-[var(--v-border)] p-4 rounded-none space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[13.5px] font-semibold text-[var(--v-ink)]">최대 Tool Calling 연속 횟수 상한</h3>
                    <p className="text-[12px] text-[var(--v-muted)]">무한 루프 및 월간 크레딧 낭비 방지 (권장 15~20회)</p>
                  </div>
                  <span className="font-mono text-[14px] font-semibold text-[var(--v-accent)]">
                    {settings.maxToolCalls}회
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={30}
                  value={settings.maxToolCalls}
                  onChange={(e) => onUpdateSettings({ maxToolCalls: Number(e.target.value) })}
                  className="w-full accent-[#4F46E5]"
                />
              </div>

              <div className="bg-[var(--v-paper)] border border-[var(--v-border)] p-4 rounded-none space-y-2.5">
                <label className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
                  기본 작업 폴더 (default_workspace_path)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={settings.defaultWorkspacePath}
                    onChange={(e) => onUpdateSettings({ defaultWorkspacePath: e.target.value })}
                    className="flex-1 px-3 py-2 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[12.5px] text-[var(--v-ink)] outline-none transition-colors duration-150"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx =
                        (WORKSPACE_CANDIDATES.indexOf(settings.defaultWorkspacePath) + 1) %
                        WORKSPACE_CANDIDATES.length;
                      onUpdateSettings({ defaultWorkspacePath: WORKSPACE_CANDIDATES[nextIdx] });
                    }}
                    className="px-3 py-2 text-[12px] font-medium text-[var(--v-ink)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-canvas)] bg-[var(--v-paper)] rounded-none transition-colors duration-150"
                  >
                    폴더 변경
                  </button>
                </div>
                <p className="text-[11.5px] text-[var(--v-muted)]">
                  새 채팅방(workspace_path가 NULL) 진입 시 대기 없이 즉시 연결되는 Path Guard 루트 경로입니다.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'mcp' && (
            <div className="space-y-5">
              <div className="bg-[var(--v-subtle)] border border-[var(--v-border)] p-3.5 rounded-none text-[12.5px] text-[var(--v-ink-body)] flex items-start gap-2.5">
                <Database className="w-4 h-4 text-[var(--v-ink)] shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[var(--v-ink)]">Rust 네이티브 내장 도구 8종 기본 활성화:</strong>{' '}
                  <span className="font-mono text-[11.5px] text-[var(--v-ink)]">
                    list_files, read_file, write_file, edit_file, search_docs, web_search, fetch, read_html_reference
                  </span>
                  는 별도 MCP 프로세스 없이 백엔드에 내장되어 자동 실행됩니다.
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
                  등록된 STDIO 외부 MCP 서버 ({mcpServers.length})
                </div>
                <div className="border border-[var(--v-border)] divide-y divide-[var(--v-border)] bg-[var(--v-paper)] rounded-none">
                  {mcpServers.map((srv) => (
                    <div key={srv.id} className="px-3.5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-1.5 h-1.5 rounded-none ${
                              srv.enabled ? 'bg-[var(--v-emerald)]' : 'bg-[var(--v-faint)]'
                            }`}
                          />
                          <span className="font-mono text-[13px] font-medium text-[var(--v-ink)]">{srv.name}</span>
                          <span
                            className={`font-mono text-[10px] uppercase ${
                              srv.enabled ? 'text-[var(--v-emerald)]' : 'text-[var(--v-muted)]'
                            }`}
                          >
                            {srv.enabled ? 'CONNECTED' : 'DISABLED'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-[var(--v-muted)] truncate mt-0.5">
                          {srv.command} {srv.args.join(' ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleMcpServer(srv.id)}
                        className={`px-2.5 py-1 font-mono text-[11px] border rounded-none transition-colors duration-150 ${
                          srv.enabled
                            ? 'bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] border-[var(--v-btn-primary-bg)]'
                            : 'bg-[var(--v-canvas)] text-[var(--v-muted)] border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:text-[var(--v-ink)]'
                        }`}
                      >
                        {srv.enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--v-muted)]">
                    STDIO MCP JSON 설정 편집기
                  </label>
                  <button
                    type="button"
                    onClick={handleApplyMcpJson}
                    className="px-3 py-1 text-[11.5px] font-medium bg-[#4F46E5] hover:bg-[#4338CA] text-white rounded-none transition-colors duration-150"
                  >
                    JSON 저장 및 적용
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={mcpJsonText}
                  onChange={(e) => setMcpJsonText(e.target.value)}
                  spellCheck={false}
                  className="w-full p-3 bg-[var(--v-paper)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[12px] leading-relaxed text-[var(--v-ink)] outline-none transition-colors duration-150"
                />
                {jsonError && (
                  <div className="text-[12px] text-[var(--v-red)] font-mono flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{jsonError}</span>
                  </div>
                )}
                {savedNotice && (
                  <div className="text-[12px] text-[var(--v-emerald)] font-mono flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    <span>{savedNotice}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-[var(--v-paper)] border-t border-[var(--v-border)] flex items-center justify-between shrink-0">
          <span className="font-mono text-[11px] text-[var(--v-muted)]">
            Vellum v0.11 · Tauri 2.0 Local Workbench
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-[12.5px] font-medium bg-[var(--v-btn-primary-bg)] hover:bg-[var(--v-btn-primary-hover)] text-[var(--v-btn-primary-text)] rounded-none transition-colors duration-150"
          >
            완료
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * ============================================================================
 * Simulated Native Folder Dialog (tauri-plugin-dialog)
 * ============================================================================
 */
const WorkspacePickerModal = ({ isOpen, currentPath, onSelect, onClose }) => {
  const [customPath, setCustomPath] = useState(currentPath);

  useEffect(() => {
    setCustomPath(currentPath);
  }, [currentPath, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--v-border)] flex items-center justify-between bg-[var(--v-canvas)]">
          <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--v-ink)]">
            SELECT WORKSPACE ROOT (PATH GUARD)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-none text-[var(--v-muted)] hover:text-[var(--v-ink)] hover:bg-[var(--v-subtle)] transition-colors duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="space-y-1.5">
            {WORKSPACE_CANDIDATES.map((path) => {
              const active = path === currentPath;
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => {
                    onSelect(path);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 border rounded-none font-mono text-[12px] text-left transition-colors duration-150 ${
                    active
                      ? 'border-[var(--v-accent)] bg-[var(--v-accent-tint)] text-[var(--v-ink)]'
                      : 'border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-canvas)] text-[var(--v-ink-body)]'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FolderOpen className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
                    <span className="truncate">{path}</span>
                  </span>
                  {active && <span className="text-[10px] text-[var(--v-accent)]">ACTIVE</span>}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[var(--v-border)]">
            <label className="block font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)] mb-1.5">
              직접 경로 입력
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                className="flex-1 px-2.5 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] focus:border-[var(--v-border-hover)] rounded-none font-mono text-[12px] text-[var(--v-ink)] outline-none transition-colors duration-150"
              />
              <button
                type="button"
                onClick={() => {
                  if (customPath.trim()) {
                    onSelect(customPath.trim());
                    onClose();
                  }
                }}
                className="px-3 py-1.5 text-[12px] font-medium bg-[var(--v-btn-primary-bg)] hover:bg-[var(--v-btn-primary-hover)] text-[var(--v-btn-primary-text)] rounded-none transition-colors duration-150"
              >
                적용
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * ============================================================================
 * Main Application Component: Vellum Desktop AI Workstation
 * ============================================================================
 */
export default function App() {
  useEffect(() => {
    const linkId = 'vellum-google-fonts';
    if (!document.getElementById(linkId)) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=Noto+Serif+KR:wght@400;500&display=swap';
      document.head.appendChild(link);
    }
  }, []);

  const [darkMode, setDarkMode] = useState(false);
  const [sessions, setSessions] = useState(INITIAL_SESSIONS);
  const [activeSessionId, setActiveSessionId] = useState('sess-1');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [cachePopoverOpen, setCachePopoverOpen] = useState(false);

  const [settings, setSettings] = useState({
    geminiApiKey: 'AIzaSyD-vellum-isolated-quota-key-9821',
    tavilyApiKey: 'tvly-dev-monthly-1000-quota-key',
    model: 'Gemini 4 Hydrogen',
    systemPrompt:
      'You are Vellum, a concise local desktop agent for document engineering and structured research. Always keep answers grounded in workspace files and cite references/html templates when generating HTML reports.',
    contextLimitN: 20,
    trimBlockM: 10,
    maxToolCalls: 18,
    defaultWorkspacePath: '~/projects/vellum-docs',
  });

  const [mcpServers, setMcpServers] = useState(INITIAL_MCP_SERVERS);

  const [cacheTelemetry, setCacheTelemetry] = useState({
    cachedContentTokenCount: 18420,
    promptTokenCount: 21880,
    hitRatio: 84.2,
    savedCalls: 14,
  });

  const [inputValue, setInputValue] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [iframeRefreshKey, setIframeRefreshKey] = useState(0);

  const [sessionsAccordionOpen, setSessionsAccordionOpen] = useState(true);
  const [explorerAccordionOpen, setExplorerAccordionOpen] = useState(true);
  const [expandedFolders, setExpandedFolders] = useState({
    docs: true,
    references: true,
    'references/html': true,
    src: false,
  });
  const [insertedPathFeedback, setInsertedPathFeedback] = useState(null);

  const timelineRef = useRef(null);
  const composerTextareaRef = useRef(null);
  const cursorPosRef = useRef({ start: 0, end: 0 });
  const streamCancelRef = useRef(false);
  const streamTimersRef = useRef([]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];
  const activePreviewTab = activeSession?.previewTabs.find((t) => t.id === activeSession.activeTabId);

  useEffect(() => {
    return () => {
      streamTimersRef.current.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    if (timelineRef.current) {
      timelineRef.current.scrollTop = timelineRef.current.scrollHeight;
    }
  }, [activeSessionId]);

  useEffect(() => {
    const el = composerTextareaRef.current;
    if (!el) return;
    const minHeight = 68;
    const maxHeight = 220;
    el.style.height = 'auto';
    const measured = Math.max(el.scrollHeight, minHeight);
    if (measured > maxHeight) {
      el.style.height = `${maxHeight}px`;
      el.style.overflowY = 'auto';
    } else {
      el.style.height = `${measured}px`;
      el.style.overflowY = 'hidden';
    }
  }, [inputValue]);

  const updateSession = useCallback((sessionId, updater) => {
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? updater(s) : s)));
  }, []);

  const loadOlderMessages = useCallback(() => {
    if (!activeSession || !activeSession.hasMore || loadingOlder) return;
    setLoadingOlder(true);

    const container = timelineRef.current;
    const prevScrollHeight = container ? container.scrollHeight : 0;
    const prevScrollTop = container ? container.scrollTop : 0;

    setTimeout(() => {
      updateSession(activeSession.id, (sess) => ({
        ...sess,
        hasMore: false,
        messages: [...OLDER_HISTORY_MESSAGES, ...sess.messages],
      }));
      setLoadingOlder(false);

      requestAnimationFrame(() => {
        if (timelineRef.current) {
          const newScrollHeight = timelineRef.current.scrollHeight;
          timelineRef.current.scrollTop = prevScrollTop + (newScrollHeight - prevScrollHeight);
        }
      });
    }, 320);
  }, [activeSession, loadingOlder, updateSession]);

  const handleTimelineScroll = (e) => {
    if (e.currentTarget.scrollTop <= 18 && activeSession?.hasMore && !loadingOlder) {
      loadOlderMessages();
    }
  };

  const handleCreateSession = () => {
    const newId = `sess-${Date.now()}`;
    const newSession = {
      id: newId,
      title: '새 문서 작업',
      updatedAt: '방금 전',
      workspacePath: settings.defaultWorkspacePath,
      hasMore: false,
      previewTabs: [],
      activeTabId: null,
      previewOpen: false,
      messages: [],
    };
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newId);
    setSidebarOpenMobile(false);
  };

  const handleDeleteSession = (e, id) => {
    e.stopPropagation();
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fallback = {
          id: `sess-${Date.now()}`,
          title: '새 문서 작업',
          updatedAt: '방금 전',
          workspacePath: settings.defaultWorkspacePath,
          hasMore: false,
          previewTabs: [],
          activeTabId: null,
          previewOpen: false,
          messages: [],
        };
        setActiveSessionId(fallback.id);
        return [fallback];
      }
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleWorkspaceChange = (newPath) => {
    updateSession(activeSession.id, (s) => ({
      ...s,
      workspacePath: newPath,
    }));
  };

  const handleResolveMcpApproval = (approvalId, decision) => {
    updateSession(activeSession.id, (sess) => ({
      ...sess,
      messages: sess.messages.map((msg) => {
        if (msg.mcpApproval && msg.mcpApproval.id === approvalId) {
          if (decision === 'approved') {
            setMcpServers((prev) => {
              if (prev.some((srv) => srv.name === msg.mcpApproval.serverName)) return prev;
              return [
                ...prev,
                {
                  id: `mcp-${Date.now()}`,
                  name: msg.mcpApproval.serverName,
                  command: msg.mcpApproval.command,
                  args: msg.mcpApproval.args,
                  enabled: true,
                  connected: true,
                  env: msg.mcpApproval.env.reduce((acc, item) => ({ ...acc, [item.key]: '***' }), {}),
                },
              ];
            });
          }
          return {
            ...msg,
            mcpApproval: {
              ...msg.mcpApproval,
              status: decision,
            },
          };
        }
        return msg;
      }),
    }));
  };

  const togglePreviewPanel = () => {
    updateSession(activeSession.id, (s) => ({
      ...s,
      previewOpen: !s.previewOpen,
    }));
  };

  const handleClosePreviewTab = (e, tabId) => {
    e.stopPropagation();
    updateSession(activeSession.id, (s) => {
      const nextTabs = s.previewTabs.filter((t) => t.id !== tabId);
      const nextActive =
        s.activeTabId === tabId ? (nextTabs.length > 0 ? nextTabs[nextTabs.length - 1].id : null) : s.activeTabId;
      return {
        ...s,
        previewTabs: nextTabs,
        activeTabId: nextActive,
        previewOpen: nextTabs.length > 0 ? s.previewOpen : false,
      };
    });
  };

  const handleExplorerOpenFile = (fileNode) => {
    const targetPath = fileNode.relativePath || fileNode.name;
    updateSession(activeSession.id, (s) => {
      const existing = s.previewTabs.find(
        (tab) => tab.relativePath === targetPath || tab.name === fileNode.name
      );
      if (existing) {
        return {
          ...s,
          previewOpen: true,
          activeTabId: existing.id,
        };
      }
      const newTabId = `tab-direct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      return {
        ...s,
        previewOpen: true,
        activeTabId: newTabId,
        previewTabs: [
          ...s.previewTabs,
          {
            id: newTabId,
            name: fileNode.name,
            relativePath: targetPath,
            type: fileNode.fileType || (fileNode.name.endsWith('.html') ? 'html' : 'md'),
            content: fileNode.content || '',
            directRead: true,
          },
        ],
      };
    });
    setSidebarOpenMobile(false);
  };

  const handleInsertRelativePath = (e, relativePath) => {
    e.stopPropagation();
    const textarea = composerTextareaRef.current;
    const start =
      textarea && typeof textarea.selectionStart === 'number'
        ? textarea.selectionStart
        : cursorPosRef.current.start;
    const end =
      textarea && typeof textarea.selectionEnd === 'number'
        ? textarea.selectionEnd
        : cursorPosRef.current.end;

    const before = inputValue.slice(0, start);
    const after = inputValue.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const token = `${needsLeadingSpace ? ' ' : ''}${relativePath}${needsTrailingSpace ? ' ' : ''}`;

    const nextValue = `${before}${token}${after}`;
    const nextCaret = before.length + token.length;

    setInputValue(nextValue);
    cursorPosRef.current = { start: nextCaret, end: nextCaret };
    setInsertedPathFeedback(relativePath);
    setTimeout(() => {
      setInsertedPathFeedback((prev) => (prev === relativePath ? null : prev));
    }, 900);

    requestAnimationFrame(() => {
      if (composerTextareaRef.current) {
        composerTextareaRef.current.focus();
        composerTextareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const toggleFolderNode = (folderPath) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderPath]: !prev[folderPath],
    }));
  };

  const currentWorkspacePath = activeSession.workspacePath || settings.defaultWorkspacePath;
  const baseExplorerTree = WORKSPACE_FILE_TREES[currentWorkspacePath] || DEFAULT_FALLBACK_TREE;

  const collectTreePaths = (nodes) => {
    const set = new Set();
    nodes.forEach((n) => {
      if (n.type === 'file') {
        set.add(n.relativePath);
        set.add(n.name);
      } else if (n.children) {
        collectTreePaths(n.children).forEach((p) => set.add(p));
      }
    });
    return set;
  };

  const existingTreePaths = collectTreePaths(baseExplorerTree);
  const dynamicRootFiles = activeSession.previewTabs
    .filter((tab) => !existingTreePaths.has(tab.relativePath || tab.name))
    .map((tab) => ({
      type: 'file',
      name: tab.name,
      relativePath: tab.relativePath || tab.name,
      fileType: tab.type,
      content: tab.content,
    }));

  const mergedExplorerTree = [...baseExplorerTree, ...dynamicRootFiles];
  const workspaceFolderLabel = currentWorkspacePath.split('/').filter(Boolean).pop() || 'workspace';

  const renderExplorerNodes = (nodes, depth = 0) =>
    nodes.map((node) => {
      if (node.type === 'folder') {
        const isOpen = !!expandedFolders[node.path];
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleFolderNode(node.path)}
              style={{ paddingLeft: `${10 + depth * 12}px` }}
              className="w-full pr-2.5 py-1 flex items-center justify-between gap-1.5 text-left hover:bg-[var(--v-subtle)] text-[var(--v-ink)] rounded-none transition-colors duration-150"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {isOpen ? (
                  <ChevronDown className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
                ) : (
                  <ChevronRight className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
                )}
                {isOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
                ) : (
                  <FolderClosed className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
                )}
                <span className="font-mono text-[11.5px] truncate">{node.name}</span>
              </span>
              {node.readOnly && (
                <span className="font-mono text-[9px] uppercase tracking-[0.04em] text-[var(--v-muted)] border border-[var(--v-border)] px-1 rounded-none shrink-0">
                  RO
                </span>
              )}
            </button>
            {isOpen && node.children && <div>{renderExplorerNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const isPreviewActive =
        activeSession.previewOpen &&
        activePreviewTab &&
        (activePreviewTab.relativePath === node.relativePath || activePreviewTab.name === node.name);
      const justInserted = insertedPathFeedback === node.relativePath;

      return (
        <div
          key={node.relativePath}
          onClick={() => handleExplorerOpenFile(node)}
          style={{ paddingLeft: `${22 + depth * 12}px` }}
          title={`${node.relativePath} — 클릭하여 우측 프리뷰에서 즉시 열기`}
          className={`group pr-2 py-1 flex items-center justify-between gap-1.5 cursor-pointer rounded-none transition-colors duration-150 ${
            isPreviewActive
              ? 'bg-[var(--v-canvas)] text-[var(--v-ink)] font-medium border-l-2 border-l-[var(--v-accent)]'
              : 'text-[var(--v-ink-body)] hover:bg-[var(--v-subtle)] hover:text-[var(--v-ink)]'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {node.fileType === 'html' ? (
              <FileCode className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
            )}
            <span className="font-mono text-[11.5px] truncate">{node.name}</span>
          </span>

          <button
            type="button"
            onClick={(e) => handleInsertRelativePath(e, node.relativePath)}
            title={`입력창 커서 위치에 "${node.relativePath}" 삽입`}
            aria-label={`${node.relativePath} 상대 경로 삽입`}
            className={`p-0.5 border rounded-none shrink-0 transition-all duration-150 ${
              justInserted
                ? 'opacity-100 border-[#4F46E5] bg-[#4F46E5] text-white'
                : 'opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 border-transparent hover:border-[var(--v-border-hover)] bg-[var(--v-paper)] text-[var(--v-muted)] hover:text-[var(--v-ink)]'
            }`}
          >
            {justInserted ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          </button>
        </div>
      );
    });

  const handleStopStreaming = () => {
    streamCancelRef.current = true;
    streamTimersRef.current.forEach(clearTimeout);
    streamTimersRef.current = [];
    setIsStreaming(false);

    updateSession(activeSession.id, (s) => ({
      ...s,
      messages: s.messages.map((m, idx) =>
        idx === s.messages.length - 1 && m.role === 'model'
          ? {
              ...m,
              content: m.content + '\n\n`[Generation aborted via CancellationToken]`',
            }
          : m
      ),
    }));
  };

  const handleSendMessage = (overrideText) => {
    const prompt = (overrideText !== undefined ? overrideText : inputValue).trim();
    if (!prompt || isStreaming) return;

    const targetSessionId = activeSession.id;
    const nowTime = new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      timestamp: nowTime,
      content: prompt,
    };

    const assistantMsgId = `a-${Date.now()}`;
    const assistantPlaceholder = {
      id: assistantMsgId,
      role: 'model',
      model: settings.model,
      timestamp: nowTime,
      tools: [],
      content: '',
    };

    const lower = prompt.toLowerCase();
    const inferTemplateKey = () => {
      if (lower.includes('executive_dashboard') || /대시보드|비용|성과|비교|분석|kpi|리포트|보고서/.test(lower)) {
        return 'executive_dashboard';
      }
      if (lower.includes('research_brief') || /리서치|조사|브리핑|아티클|요약/.test(lower)) {
        return 'research_brief';
      }
      if (lower.includes('project_roadmap') || /로드맵|기획|일정|마일스톤|계획|프로세스/.test(lower)) {
        return 'project_roadmap';
      }
      if (lower.includes('spec_reference') || /명세|스펙|아키텍처|매뉴얼|구조/.test(lower)) {
        return 'spec_reference';
      }
      return null;
    };
    const matchedTemplateKey = inferTemplateKey();
    const isMcpPrompt = lower.includes('mcp') || lower.includes('npx') || lower.includes('uvx');

    updateSession(targetSessionId, (s) => ({
      ...s,
      title: s.messages.length === 0 ? prompt.slice(0, 26) : s.title,
      updatedAt: '방금 전',
      messages: [...s.messages, userMsg, assistantPlaceholder],
    }));

    setInputValue('');
    setIsStreaming(true);
    streamCancelRef.current = false;
    streamTimersRef.current = [];

    requestAnimationFrame(() => {
      if (timelineRef.current) {
        timelineRef.current.scrollTop = timelineRef.current.scrollHeight;
      }
    });

    const t1 = setTimeout(() => {
      if (streamCancelRef.current) return;
      const toolItem = matchedTemplateKey
        ? {
            id: `tool-${Date.now()}`,
            name: 'read_html_reference',
            status: 'done',
            summary: `read_html_reference 실행 완료: ${TEMPLATE_HTML_MAP[matchedTemplateKey].fileName}`,
            args: { file_name: TEMPLATE_HTML_MAP[matchedTemplateKey].fileName },
            output: 'Read-only template fetched from references/html/. Prefix cache preserved.',
          }
        : {
            id: `tool-${Date.now()}`,
            name: 'search_docs',
            status: 'done',
            summary: `search_docs 실행 완료: ${activeSession.workspacePath}`,
            args: { query: prompt.slice(0, 24) },
            output: 'Scanned workspace safely inside Path Guard root (3 relevant snippets).',
          };

      updateSession(targetSessionId, (s) => ({
        ...s,
        messages: s.messages.map((m) => (m.id === assistantMsgId ? { ...m, tools: [...(m.tools || []), toolItem] } : m)),
      }));
    }, 350);

    const t2 = setTimeout(() => {
      if (streamCancelRef.current) return;

      if (matchedTemplateKey) {
        const tpl = TEMPLATE_HTML_MAP[matchedTemplateKey];
        const writeTool = {
          id: `tool-w-${Date.now()}`,
          name: 'write_file',
          status: 'done',
          summary: `write_file 실행 완료: ${tpl.fileName}`,
          args: { path: tpl.fileName },
          output: 'File persisted. Backend directly pushed content via chat:preview_trigger.',
        };

        updateSession(targetSessionId, (s) => {
          const existing = s.previewTabs.find((tab) => tab.name === tpl.fileName);
          const tabId = existing ? existing.id : `tab-${Date.now()}`;
          const nextTabs = existing
            ? s.previewTabs.map((tab) => (tab.id === tabId ? { ...tab, content: tpl.content } : tab))
            : [...s.previewTabs, { id: tabId, name: tpl.fileName, type: tpl.type, content: tpl.content }];

          return {
            ...s,
            previewOpen: true,
            previewTabs: nextTabs,
            activeTabId: tabId,
            messages: s.messages.map((m) =>
              m.id === assistantMsgId ? { ...m, tools: [...(m.tools || []), writeTool] } : m
            ),
          };
        });
      }
    }, 780);

    const responseText = matchedTemplateKey
      ? `${TEMPLATE_HTML_MAP[matchedTemplateKey].summary}\n\n우측 라이브 프리뷰 패널이 자동으로 분할되어 \`${TEMPLATE_HTML_MAP[matchedTemplateKey].fileName}\` 탭이 활성화되었습니다. 백엔드가 파일 저장 직후 본문을 직접 전달하므로 추가 AI 도구 호출 없이 즉시 렌더링됩니다.`
      : isMcpPrompt
      ? '요청하신 외부 MCP 서버 명령어를 파싱해 등록 준비를 마쳤습니다. 로컬 프로세스 스폰 전 아래 승인 카드에서 구성을 확인해 주세요.'
      : `현재 작업 폴더(\`${activeSession.workspacePath}\`) 컨텍스트를 바탕으로 요청을 정리했습니다.\n\n- **정적 Prefix 보호**: 시스템 프롬프트와 알파벳순 도구 스키마가 유지되어 이번 턴에서도 암시적 캐시 적중률이 유지되었습니다.\n- **자동 레퍼런스 매칭**: 채팅으로 보고서, 리서치 브리핑, 실행 로드맵 또는 기술 명세 작성을 요청하시면 AI가 문서 성격에 맞는 레퍼런스를 스스로 선택해 우측 프리뷰에 렌더링합니다.`;

    const chunks = responseText.match(/.{1,12}/gs) || [responseText];
    chunks.forEach((chunk, idx) => {
      const timer = setTimeout(() => {
        if (streamCancelRef.current) return;
        updateSession(targetSessionId, (s) => ({
          ...s,
          messages: s.messages.map((m) => (m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m)),
        }));
        if (timelineRef.current) {
          timelineRef.current.scrollTop = timelineRef.current.scrollHeight;
        }

        if (idx === chunks.length - 1) {
          if (isMcpPrompt) {
            updateSession(targetSessionId, (s) => ({
              ...s,
              messages: s.messages.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      mcpApproval: {
                        id: `mcp-req-${Date.now()}`,
                        serverName: 'custom-stdio-mcp',
                        command: 'npx',
                        args: ['-y', '@modelcontextprotocol/server-filesystem'],
                        env: [{ key: 'MCP_ACCESS_TOKEN', maskedValue: 'tok_••••••••••••' }],
                        status: 'pending',
                      },
                    }
                  : m
              ),
            }));
          }
          setCacheTelemetry((prev) => ({
            cachedContentTokenCount: prev.cachedContentTokenCount + 420,
            promptTokenCount: prev.promptTokenCount + 490,
            hitRatio: Number((((prev.cachedContentTokenCount + 420) / (prev.promptTokenCount + 490)) * 100).toFixed(1)),
            savedCalls: prev.savedCalls + 1,
          }));
          setIsStreaming(false);
        }
      }, 950 + idx * 24);
      streamTimersRef.current.push(timer);
    });

    streamTimersRef.current.push(t1, t2);
  };

  const handleSaveMcpJson = (mcpServersObj) => {
    const sortedNames = Object.keys(mcpServersObj).sort();
    const updated = sortedNames.map((name, idx) => {
      const cfg = mcpServersObj[name];
      return {
        id: `mcp-json-${idx}-${name}`,
        name,
        command: cfg.command || 'npx',
        args: Array.isArray(cfg.args) ? cfg.args : [],
        env: cfg.env || {},
        enabled: true,
        connected: true,
      };
    });
    setMcpServers(updated);
  };

  const handleToggleMcpServer = (id) => {
    setMcpServers((prev) =>
      prev.map((srv) => (srv.id === id ? { ...srv, enabled: !srv.enabled, connected: !srv.enabled } : srv))
    );
  };

  return (
    <div
      data-theme={darkMode ? 'dark' : 'light'}
      className="vellum-theme-root h-screen w-full bg-[var(--v-canvas)] text-[var(--v-ink)] flex flex-col overflow-hidden select-auto font-vellum-sans transition-colors duration-150"
    >
      {/* Custom Editorial Theme Tokens, Typography & Arrowless Thin Scrollbar Helpers */}
      <style>{`
        .vellum-theme-root[data-theme="light"] {
          --v-canvas: #FAFAF9;
          --v-paper: #FFFFFF;
          --v-subtle: #F3F3F0;
          --v-subtle-hover: #EAEAE5;
          --v-border: #E4E4E0;
          --v-border-hover: #B8B8B2;
          --v-ink: #0F172A;
          --v-ink-body: #1E293B;
          --v-muted: #475569;
          --v-faint: #64748B;
          --v-accent: #4F46E5;
          --v-accent-tint: rgba(79, 70, 229, 0.06);
          --v-btn-primary-bg: #0F172A;
          --v-btn-primary-text: #FFFFFF;
          --v-btn-primary-hover: #1E293B;
          --v-emerald: #047857;
          --v-emerald-bg: rgba(5, 150, 105, 0.08);
          --v-emerald-border: #A7F3D0;
          --v-red: #DC2626;
          --v-red-bg: rgba(220, 38, 38, 0.06);
          --v-scroll-thumb: #D6D6D1;
          --v-scroll-thumb-hover: #94A3B8;
        }
        .vellum-theme-root[data-theme="dark"] {
          --v-canvas: #111113;
          --v-paper: #18181B;
          --v-subtle: #222226;
          --v-subtle-hover: #2B2B31;
          --v-border: #2C2C32;
          --v-border-hover: #484852;
          --v-ink: #F8FAFC;
          --v-ink-body: #E2E8F0;
          --v-muted: #A1A1AA;
          --v-faint: #71717A;
          --v-accent: #818CF8;
          --v-accent-tint: rgba(129, 140, 248, 0.12);
          --v-btn-primary-bg: #F8FAFC;
          --v-btn-primary-text: #0F172A;
          --v-btn-primary-hover: #E2E8F0;
          --v-emerald: #34D399;
          --v-emerald-bg: rgba(52, 211, 153, 0.10);
          --v-emerald-border: rgba(52, 211, 153, 0.30);
          --v-red: #F87171;
          --v-red-bg: rgba(248, 113, 113, 0.10);
          --v-scroll-thumb: #323238;
          --v-scroll-thumb-hover: #52525B;
        }
        .font-vellum-serif {
          font-family: 'Newsreader', 'Noto Serif KR', Georgia, serif;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
          text-rendering: optimizeLegibility;
        }
        .font-vellum-sans {
          font-family: 'Inter', 'Pretendard', -apple-system, BlinkMacSystemFont, sans-serif;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
          text-rendering: optimizeLegibility;
        }
        .font-mono {
          font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }
        input,
        textarea {
          user-select: text !important;
          -webkit-user-select: text !important;
        }
        input:focus,
        textarea:focus {
          outline: none !important;
          box-shadow: none !important;
        }
        @supports not selector(::-webkit-scrollbar) {
          .vellum-theme-root,
          .vellum-theme-root * {
            scrollbar-width: thin;
            scrollbar-color: var(--v-scroll-thumb) transparent;
          }
        }
        ::-webkit-scrollbar {
          width: 5px;
          height: 5px;
        }
        ::-webkit-scrollbar-button {
          display: none;
          width: 0;
          height: 0;
        }
        ::-webkit-scrollbar-track {
          background: transparent;
        }
        ::-webkit-scrollbar-thumb {
          background: var(--v-scroll-thumb);
          border-radius: 0px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: var(--v-scroll-thumb-hover);
        }
      `}</style>

      {/* =====================================================================
          1. TOP WORKSPACE & TELEMETRY BAR (UI/UX Spec 2.1, FR-04, FR-01-4)
         ===================================================================== */}
      <header className="h-11 bg-[var(--v-canvas)] border-b border-[var(--v-border)] px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 z-30">
        {/* Left: Mobile Sidebar Toggle + Brand Mark */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpenMobile((o) => !o)}
            className="md:hidden p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] border border-transparent hover:border-[var(--v-border)] rounded-none"
            aria-label="사이드바 열기"
          >
            <Menu className="w-4 h-4" />
          </button>

          <div className="flex items-center shrink-0">
            <VellumMark className="w-4 h-4 sm:hidden" darkMode={darkMode} />
            <VellumLogo className="hidden sm:block h-8 w-auto" darkMode={darkMode} />
          </div>
        </div>

        {/* Right: Dark Mode Toggle + Model Switcher + Cache Badge + Preview Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Dark / Light Theme Toggle */}
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="flex items-center gap-1.5 px-2 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 rounded-none font-mono text-[10.5px] tracking-[0.04em] text-[var(--v-ink)] transition-colors duration-150"
            title={darkMode ? '라이트 모드로 전환' : '다크 모드로 전환'}
            aria-label={darkMode ? '라이트 모드로 전환' : '다크 모드로 전환'}
          >
            {darkMode ? (
              <Sun className="w-3.5 h-3.5 text-[#38BDF8]" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[var(--v-muted)]" />
            )}
            <span className="hidden sm:inline">{darkMode ? 'DARK' : 'LIGHT'}</span>
          </button>

          {/* Model Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setModelMenuOpen((v) => !v);
                setCachePopoverOpen(false);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 rounded-none font-mono text-[11px] text-[var(--v-ink)] transition-colors duration-150"
            >
              <span className="w-1.5 h-1.5 bg-[var(--v-accent)] rounded-none" />
              <span className="hidden sm:inline">{settings.model}</span>
              <span className="sm:hidden">{settings.model.includes('Neon') ? 'Neon' : 'Hydrogen'}</span>
              <ChevronDown className="w-3 h-3 text-[var(--v-muted)]" />
            </button>

            {modelMenuOpen && (
              <div className="absolute right-0 mt-1 w-60 bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none z-40 divide-y divide-[var(--v-border)] overflow-hidden">
                {['Gemini 4 Hydrogen', 'Gemini 4 Neon'].map((modelName) => (
                  <button
                    key={modelName}
                    type="button"
                    onClick={() => {
                      setSettings((s) => ({ ...s, model: modelName }));
                      setModelMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-[var(--v-subtle)] flex items-center justify-between transition-colors duration-150"
                  >
                    <div>
                      <div className="font-mono text-[11.5px] font-medium text-[var(--v-ink)]">{modelName}</div>
                      <div className="font-mono text-[10px] text-[var(--v-muted)]">
                        {modelName.includes('Neon') ? 'Flagship · Unlimited RPD' : 'Lightweight · 10K RPD'}
                      </div>
                    </div>
                    {settings.model === modelName && <Check className="w-3.5 h-3.5 text-[var(--v-accent)]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Cache Hit Badge + On-Click Telemetry Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setCachePopoverOpen((v) => !v);
                setModelMenuOpen(false);
              }}
              className="flex items-center gap-1.5 px-2 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 rounded-none font-mono text-[10.5px] tracking-[0.04em] text-[var(--v-emerald)] transition-colors duration-150"
              title="암시적 캐싱 적중 지표 상세 보기"
            >
              <span className="w-1.5 h-1.5 bg-[var(--v-emerald)] rounded-none" />
              <span className="hidden sm:inline">CACHE HIT</span>
              <span>{cacheTelemetry.hitRatio}%</span>
            </button>

            {cachePopoverOpen && (
              <div className="absolute right-0 mt-1 w-64 bg-[var(--v-paper)] border border-[var(--v-border)] rounded-none p-3.5 z-40 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--v-border)]">
                  <span className="font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--v-muted)]">
                    IMPLICIT CACHE TELEMETRY
                  </span>
                  <span className="font-mono text-[10px] text-[var(--v-emerald)]">ACTIVE</span>
                </div>
                <div className="space-y-1.5 font-mono text-[11.5px]">
                  <div className="flex justify-between">
                    <span className="text-[var(--v-muted)]">cachedContentTokens</span>
                    <span className="text-[var(--v-ink)] font-medium">
                      {cacheTelemetry.cachedContentTokenCount.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--v-muted)]">promptTokens</span>
                    <span className="text-[var(--v-ink)]">{cacheTelemetry.promptTokenCount.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--v-muted)]">Checkpoint Rule</span>
                    <span className="text-[var(--v-ink)]">
                      N={settings.contextLimitN} / M={settings.trimBlockM}
                    </span>
                  </div>
                </div>
                <div className="pt-2 border-t border-[var(--v-border)] text-[11px] text-[var(--v-muted)] leading-snug">
                  정적 시스템 프롬프트 및 정렬된 도구 배열 Prefix가 유지되고 있습니다.
                </div>
              </div>
            )}
          </div>

          {/* Right Live Preview Panel Manual Toggle */}
          <button
            type="button"
            onClick={togglePreviewPanel}
            className={`flex items-center gap-1.5 px-2.5 py-1 border rounded-none font-mono text-[11px] transition-colors duration-150 ${
              activeSession.previewOpen
                ? 'bg-[var(--v-btn-primary-bg)] text-[var(--v-btn-primary-text)] border-[var(--v-btn-primary-bg)]'
                : 'bg-[var(--v-paper)] text-[var(--v-muted)] border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/60 hover:text-[var(--v-ink)]'
            }`}
            title="우측 라이브 프리뷰 패널 토글"
          >
            {activeSession.previewOpen ? (
              <PanelRightClose className="w-3.5 h-3.5" />
            ) : (
              <PanelRight className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">PREVIEW</span>
            {activeSession.previewTabs.length > 0 && (
              <span
                className={`text-[10px] px-1 rounded-none ${
                  activeSession.previewOpen
                    ? 'bg-current/15 text-current'
                    : 'bg-[var(--v-subtle)] text-[var(--v-ink)]'
                }`}
              >
                {activeSession.previewTabs.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* =====================================================================
          BODY SHELL: Left Sidebar + Center Chat + Right Live Preview Panel
         ===================================================================== */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {sidebarOpenMobile && (
          <div
            className="fixed inset-0 bg-black/40 z-30 md:hidden"
            onClick={() => setSidebarOpenMobile(false)}
          />
        )}

        {/* ===================================================================
            2. LEFT SIDEBAR (Sessions Top Accordion + Explorer Bottom Accordion)
           =================================================================== */}
        <aside
          className={`${
            sidebarOpenMobile ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          } fixed md:static inset-y-0 left-0 z-40 w-60 bg-[var(--v-paper)] border-r border-[var(--v-border)] flex flex-col shrink-0 transition-transform duration-150 ease-out`}
        >
          {/* New Conversation Button */}
          <div className="p-2.5 border-b border-[var(--v-border)] shrink-0">
            <button
              type="button"
              onClick={handleCreateSession}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] text-[var(--v-ink)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] rounded-none text-[12.5px] font-medium transition-colors duration-150 ease-out"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>새 대화</span>
            </button>
          </div>

          {/* Stacked Top/Bottom Accordions Container */}
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* TOP ACCORDION: SESSIONS */}
            <div className={`flex flex-col min-h-0 ${sessionsAccordionOpen ? 'flex-1' : 'shrink-0'}`}>
              <button
                type="button"
                onClick={() => setSessionsAccordionOpen((o) => !o)}
                className="w-full px-2.5 py-1.5 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] border-b border-[var(--v-border)] flex items-center justify-between text-left shrink-0 transition-colors duration-150"
              >
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--v-ink)]">
                  {sessionsAccordionOpen ? (
                    <ChevronDown className="w-3 h-3 text-[var(--v-muted)]" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-[var(--v-muted)]" />
                  )}
                  <span>SESSIONS</span>
                </span>
                <span className="font-mono text-[10px] text-[var(--v-muted)]">{sessions.length}</span>
              </button>

              {sessionsAccordionOpen && (
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {sessions.map((session) => {
                    const isActive = session.id === activeSession.id;
                    return (
                      <div
                        key={session.id}
                        onClick={() => {
                          setActiveSessionId(session.id);
                          setSidebarOpenMobile(false);
                        }}
                        className={`group relative px-2.5 py-2 cursor-pointer border rounded-none transition-colors duration-150 ${
                          isActive
                            ? 'bg-[var(--v-canvas)] border-[var(--v-border)] border-l-2 border-l-[var(--v-accent)]'
                            : 'bg-[var(--v-paper)] border-transparent hover:bg-[var(--v-canvas)] hover:border-[var(--v-border)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-[12.5px] truncate ${
                                isActive ? 'font-medium text-[var(--v-ink)]' : 'text-[var(--v-ink-body)]'
                              }`}
                            >
                              {session.title}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1 font-mono text-[10px] text-[var(--v-muted)]">
                              <Clock className="w-2.5 h-2.5 shrink-0" />
                              <span>{session.updatedAt}</span>
                              {session.previewTabs.length > 0 && (
                                <span className="text-[var(--v-accent)]">· {session.previewTabs.length} files</span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => handleDeleteSession(e, session.id)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-[var(--v-muted)] hover:text-[var(--v-red)] rounded-none transition-opacity duration-150"
                            title="세션 삭제"
                            aria-label="세션 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* BOTTOM ACCORDION: WORKSPACE EXPLORER */}
            <div
              className={`flex flex-col min-h-0 border-t border-[var(--v-border)] ${
                explorerAccordionOpen ? 'flex-1' : 'shrink-0'
              }`}
            >
              <div
                onClick={() => setExplorerAccordionOpen((o) => !o)}
                className="w-full px-2.5 py-1.5 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] border-b border-[var(--v-border)] flex items-center justify-between gap-1.5 cursor-pointer shrink-0 transition-colors duration-150"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {explorerAccordionOpen ? (
                    <ChevronDown className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 text-[var(--v-muted)] shrink-0" />
                  )}
                  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--v-ink)] shrink-0">
                    EXPLORER
                  </span>
                  <span className="font-mono text-[10px] text-[var(--v-muted)] truncate">
                    · {workspaceFolderLabel}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setWorkspacePickerOpen(true);
                  }}
                  title="작업 폴더 변경"
                  className="p-0.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none shrink-0"
                >
                  <Folder className="w-3 h-3" />
                </button>
              </div>

              {explorerAccordionOpen && (
                <div className="flex-1 overflow-y-auto py-1.5">{renderExplorerNodes(mergedExplorerTree, 0)}</div>
              )}
            </div>
          </div>

          {/* Sidebar Bottom: MCP Status Summary & Settings Trigger */}
          <div className="p-2.5 border-t border-[var(--v-border)] bg-[var(--v-paper)] space-y-2 shrink-0">
            <div className="px-2 py-1.5 bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none flex items-center justify-between font-mono text-[10.5px]">
              <span className="text-[var(--v-muted)]">RUST TOOLS + MCP</span>
              <span className="text-[var(--v-ink)] font-medium">
                8 + {mcpServers.filter((s) => s.enabled).length} ACTIVE
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="w-full flex items-center justify-between px-2.5 py-2 bg-[var(--v-canvas)] hover:bg-[var(--v-subtle)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] rounded-none text-[12.5px] text-[var(--v-ink)] transition-colors duration-150"
            >
              <span className="flex items-center gap-2">
                <Settings className="w-3.5 h-3.5 text-[var(--v-muted)]" />
                <span>환경 설정</span>
              </span>
              <span className="font-mono text-[10px] text-[var(--v-muted)]">API · MCP</span>
            </button>
          </div>
        </aside>

        {/* ===================================================================
            3 & 4. MAIN WORKSPACE SHELL (Auto-Split Chat + Live Preview)
           =================================================================== */}
        <main
          className={`flex-1 min-w-0 grid ${
            activeSession.previewOpen ? 'grid-cols-1 lg:grid-cols-[minmax(380px,45%)_1fr]' : 'grid-cols-1'
          } overflow-hidden`}
        >
          {/* -----------------------------------------------------------------
              3. CENTER CHAT AREA
             ----------------------------------------------------------------- */}
          <section className="flex flex-col min-w-0 min-h-0 bg-[var(--v-canvas)]">
            <div ref={timelineRef} onScroll={handleTimelineScroll} className="flex-1 overflow-y-auto">
              <div
                className={`mx-auto w-full transition-all duration-150 ease-out ${
                  activeSession.previewOpen ? 'max-w-none px-5 sm:px-6' : 'max-w-3xl px-5 sm:px-8'
                } pt-6 pb-8`}
              >
                {activeSession.hasMore && (
                  <div className="mb-6 pb-4 border-b border-dashed border-[var(--v-border)] flex items-center justify-between">
                    <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
                      SQLITE CURSOR · OLDER MESSAGES AVAILABLE
                    </span>
                    <button
                      type="button"
                      onClick={loadOlderMessages}
                      disabled={loadingOlder}
                      className="px-2.5 py-1 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)] rounded-none font-mono text-[10.5px] text-[var(--v-ink)] transition-colors duration-150"
                    >
                      {loadingOlder ? 'LOADING...' : '↑ 이전 대화 기록 불러오기'}
                    </button>
                  </div>
                )}

                {activeSession.messages.length === 0 ? (
                  <div className="py-16 sm:py-24 space-y-6">
                    <div className="space-y-3">
                      <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--v-muted)]">
                        LOCAL WORKBENCH · READY
                      </div>
                      <h1 className="font-vellum-serif text-3xl sm:text-[34px] font-normal tracking-[-0.02em] leading-tight text-[var(--v-ink)]">
                        어떤 로컬 문서나 리서치를
                        <br />
                        정리해 볼까요?
                      </h1>
                      <p className="text-[14.5px] text-[var(--v-muted)] max-w-lg leading-relaxed">
                        현재 활성 경로{' '}
                        <code className="font-mono text-[12.5px] text-[var(--v-ink)] bg-[var(--v-subtle)] px-1.5 py-0.5 border border-[var(--v-border)] rounded-none">
                          {activeSession.workspacePath}
                        </code>{' '}
                        내 파일은 Rust 내장 도구로 즉시 읽고 편집하며, 생성된{' '}
                        <span className="font-mono text-[12.5px] text-[var(--v-ink)]">.md / .html</span> 문서는 우측 패널로 자동 분할됩니다.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 max-w-xl">
                      {[
                        {
                          title: '비용 · 성능 비교 분석 보고서',
                          desc: '핵심 지표와 비교 표를 포함한 리포트 작성',
                          prompt: '로컬 도구 캐싱 비용과 성능 비교 분석 보고서를 작성해줘',
                        },
                        {
                          title: '로컬 에이전트 리서치 브리핑',
                          desc: '자료 조사 및 핵심 요약 브리핑 정리',
                          prompt: '로컬 퍼스트 데스크톱 에이전트 아키텍처 리서치 브리핑을 정리해줘',
                        },
                        {
                          title: '릴리즈 실행 로드맵 구성',
                          desc: '단계별 진행 흐름과 체크리스트 정리',
                          prompt: 'Vellum v1.0 릴리즈 실행 로드맵과 체크리스트를 작성해줘',
                        },
                        {
                          title: '백엔드 기술 명세 정리',
                          desc: '시스템 구조 및 모듈 규칙 마크다운 문서화',
                          prompt: '로컬 백엔드 아키텍처 기술 명세 문서를 정리해줘',
                        },
                      ].map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSendMessage(item.prompt)}
                          className="p-3.5 bg-[var(--v-paper)] border border-[var(--v-border)] hover:border-[var(--v-border-hover)] hover:bg-[var(--v-subtle)]/50 rounded-none text-left transition-colors duration-150"
                        >
                          <div className="text-[13.5px] font-medium text-[var(--v-ink)]">{item.title}</div>
                          <div className="text-[12px] text-[var(--v-muted)] mt-1">{item.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-0">
                    <div className="pb-5 mb-6 border-b border-[var(--v-border)]">
                      <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-1">
                        SESSION TRANSCRIPT · {activeSession.workspacePath}
                      </div>
                      <h1 className="font-vellum-serif text-xl sm:text-2xl font-medium tracking-[-0.01em] text-[var(--v-ink)]">
                        {activeSession.title}
                      </h1>
                    </div>

                    {activeSession.messages.map((msg) => (
                      <article key={msg.id} className="mb-6">
                        {msg.role === 'user' ? (
                          <div className="pb-5 border-b border-[var(--v-border)]">
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--v-muted)]">
                                YOU
                              </span>
                              <span className="font-mono text-[10.5px] text-[var(--v-muted)]">{msg.timestamp}</span>
                            </div>
                            <div className="text-[15px] font-medium leading-[1.7] text-[var(--v-ink)] whitespace-pre-wrap max-w-[68ch]">
                              {msg.content}
                            </div>
                          </div>
                        ) : (
                          <div className="py-2">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2">
                                <VellumMark className="w-3.5 h-3.5" darkMode={darkMode} />
                                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--v-ink)]">
                                  VELLUM
                                </span>
                                <span className="font-mono text-[10.5px] text-[var(--v-muted)]">
                                  / {msg.model || settings.model}
                                </span>
                              </div>
                              <span className="font-mono text-[10.5px] text-[var(--v-muted)]">{msg.timestamp}</span>
                            </div>

                            {msg.tools && msg.tools.length > 0 && (
                              <div className="mb-3.5">
                                {msg.tools.map((tool) => (
                                  <ToolStatusBar key={tool.id} tool={tool} />
                                ))}
                              </div>
                            )}

                            <div className="max-w-[68ch]">
                              {msg.content ? (
                                <EditorialMarkdown content={msg.content} />
                              ) : (
                                <span className="inline-flex items-center gap-2 font-mono text-[12px] text-[var(--v-muted)]">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--v-accent)]" />
                                  <span>Streaming SSE chunks from Rust backend...</span>
                                </span>
                              )}
                            </div>

                            {msg.mcpApproval && (
                              <div className="max-w-[68ch]">
                                <McpApprovalCard
                                  approval={msg.mcpApproval}
                                  onResolve={handleResolveMcpApproval}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* BOTTOM PROMPT COMPOSER */}
            <div className="shrink-0 bg-[var(--v-canvas)]">
              <div
                className={`mx-auto w-full transition-all duration-150 ease-out ${
                  activeSession.previewOpen ? 'max-w-none px-5 sm:px-6' : 'max-w-3xl px-5 sm:px-8'
                } pt-2 pb-5`}
              >
                <div
                  onClick={(e) => {
                    if (!e.target.closest('button')) {
                      composerTextareaRef.current?.focus();
                    }
                  }}
                  className="bg-[var(--v-paper)] border border-[var(--v-border)] focus-within:border-[var(--v-border-hover)] rounded-none p-3 cursor-text transition-colors duration-150"
                >
                  <textarea
                    ref={composerTextareaRef}
                    rows={3}
                    value={inputValue}
                    onChange={(e) => {
                      setInputValue(e.target.value);
                      cursorPosRef.current = {
                        start: e.target.selectionStart,
                        end: e.target.selectionEnd,
                      };
                    }}
                    onSelect={(e) => {
                      cursorPosRef.current = {
                        start: e.currentTarget.selectionStart,
                        end: e.currentTarget.selectionEnd,
                      };
                    }}
                    onKeyUp={(e) => {
                      cursorPosRef.current = {
                        start: e.currentTarget.selectionStart,
                        end: e.currentTarget.selectionEnd,
                      };
                    }}
                    onClick={(e) => {
                      cursorPosRef.current = {
                        start: e.currentTarget.selectionStart,
                        end: e.currentTarget.selectionEnd,
                      };
                    }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="로컬 문서 작업, HTML 보고서 작성, 또는 외부 MCP 연결 명령어를 입력하세요..."
                    className="block w-full min-h-[68px] resize-none bg-transparent text-[14px] leading-relaxed text-[var(--v-ink)] placeholder:text-[var(--v-faint)] outline-none"
                  />

                  <div className="flex items-center justify-between gap-2 pt-2 mt-1.5 border-t border-[var(--v-subtle)]">
                    <div className="flex items-center gap-2.5 font-mono text-[10.5px] text-[var(--v-muted)] min-w-0 truncate">
                      <span className="text-[var(--v-ink)] font-medium truncate">{settings.model}</span>
                      <span className="hidden sm:inline">·</span>
                      <span className="text-[var(--v-emerald)] hidden sm:inline">
                        CACHED {cacheTelemetry.cachedContentTokenCount.toLocaleString()} TOKENS
                      </span>
                    </div>

                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={handleStopStreaming}
                        className="flex items-center gap-1.5 px-3 py-1 bg-[var(--v-paper)] border border-[var(--v-red)] text-[var(--v-red)] hover:bg-red-600 hover:text-white rounded-none font-mono text-[11px] font-medium transition-colors duration-150"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>STOP</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSendMessage()}
                        disabled={!inputValue.trim()}
                        className="flex items-center gap-1.5 px-3 py-1 bg-[var(--v-btn-primary-bg)] hover:bg-[#4F46E5] hover:text-white disabled:bg-[var(--v-subtle)] disabled:text-[var(--v-muted)] text-[var(--v-btn-primary-text)] rounded-none font-mono text-[11px] font-medium transition-colors duration-150"
                      >
                        <span>SEND</span>
                        <ArrowUp className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* -----------------------------------------------------------------
              4. RIGHT LIVE PREVIEW PANEL (UI/UX Spec 2.4 — Auto-Split & Tabs)
             ----------------------------------------------------------------- */}
          {activeSession.previewOpen && (
            <section className="flex flex-col min-w-0 min-h-0 bg-[var(--v-paper)] border-t lg:border-t-0 lg:border-l border-[var(--v-border)]">
              {/* Multi-File Tab Bar (h-10, flush Chrome-style tabs) */}
              <div className="h-10 bg-[var(--v-canvas)] border-b border-[var(--v-border)] flex items-stretch justify-between shrink-0">
                <div className="flex items-stretch h-full overflow-x-auto min-w-0">
                  {activeSession.previewTabs.length === 0 ? (
                    <span className="self-center px-3 font-mono text-[11px] text-[var(--v-muted)]">
                      NO OPEN ARTIFACTS
                    </span>
                  ) : (
                    activeSession.previewTabs.map((tab) => {
                      const isActive = tab.id === activeSession.activeTabId;
                      return (
                        <div
                          key={tab.id}
                          onClick={() =>
                            updateSession(activeSession.id, (s) => ({
                              ...s,
                              activeTabId: tab.id,
                            }))
                          }
                          className={`group h-full flex items-center gap-2 px-3 border-r border-[var(--v-border)] rounded-none cursor-pointer shrink-0 transition-colors duration-150 ${
                            isActive
                              ? 'bg-[var(--v-paper)] text-[var(--v-ink)] border-b-2 border-b-[var(--v-accent)]'
                              : 'bg-[var(--v-canvas)] text-[var(--v-muted)] hover:bg-[var(--v-subtle)]/70 hover:text-[var(--v-ink)]'
                          }`}
                        >
                          {tab.type === 'html' ? (
                            <FileCode className="w-3.5 h-3.5 text-[var(--v-accent)] shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[var(--v-muted)] shrink-0" />
                          )}
                          <span className="font-mono text-[11.5px] max-w-[160px] truncate">{tab.name}</span>
                          <button
                            type="button"
                            onClick={(e) => handleClosePreviewTab(e, tab.id)}
                            className="p-0.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none"
                            aria-label={`${tab.name} 탭 닫기`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Right Preview Actions: Refresh & Close Panel */}
                <div className="flex items-center gap-1 px-2 border-l border-[var(--v-border)] h-full shrink-0 bg-[var(--v-canvas)]">
                  <button
                    type="button"
                    onClick={() => setIframeRefreshKey((k) => k + 1)}
                    className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none"
                    title="프리뷰 새로고침"
                    aria-label="프리뷰 새로고침"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePreviewPanel}
                    className="p-1.5 text-[var(--v-muted)] hover:text-[var(--v-ink)] rounded-none"
                    title="프리뷰 패널 닫기"
                    aria-label="프리뷰 패널 닫기"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Preview Rendering Canvas */}
              <div className="flex-1 min-h-0 overflow-hidden bg-[var(--v-canvas)]">
                {!activePreviewTab ? (
                  <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                    <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-2">
                      LIVE PREVIEW CANVAS
                    </div>
                    <p className="font-vellum-serif text-lg text-[var(--v-ink)] mb-1">
                      생성된 문서가 여기에 렌더링됩니다
                    </p>
                    <p className="text-[12.5px] text-[var(--v-muted)] max-w-xs">
                      에이전트가 <code className="font-mono text-[var(--v-ink)]">.md</code> 또는{' '}
                      <code className="font-mono text-[var(--v-ink)]">.html</code> 파일을 저장하면 자동으로 탭이 열립니다.
                    </p>
                  </div>
                ) : activePreviewTab.type === 'html' ? (
                  <iframe
                    key={`${activePreviewTab.id}-${iframeRefreshKey}`}
                    title={activePreviewTab.name}
                    sandbox="allow-scripts"
                    srcDoc={activePreviewTab.content.replace(
                      '</head>',
                      `<style>::-webkit-scrollbar{width:5px;height:5px}::-webkit-scrollbar-button{display:none;width:0;height:0}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:#D6D6D1}</style></head>`
                    )}
                    className="w-full h-full border-0 bg-[#FAFAF9]"
                  />
                ) : activePreviewTab.type === 'code' ? (
                  <div className="h-full overflow-y-auto bg-[var(--v-paper)] px-6 py-6">
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-4 pb-2 border-b border-[var(--v-border)] flex items-center justify-between">
                      <span>SOURCE PREVIEW · {activePreviewTab.relativePath || activePreviewTab.name}</span>
                      <span className="text-[var(--v-accent)]">DIRECT RUST READ · NO AI</span>
                    </div>
                    <pre className="p-4 bg-[var(--v-canvas)] border border-[var(--v-border)] rounded-none font-mono text-[12.5px] leading-relaxed text-[var(--v-ink)] overflow-x-auto">
                      <code>{activePreviewTab.content}</code>
                    </pre>
                  </div>
                ) : (
                  <div className="h-full overflow-y-auto bg-[var(--v-paper)] px-7 py-8">
                    <div className="max-w-2xl mx-auto">
                      <div className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--v-muted)] mb-4 pb-2 border-b border-[var(--v-border)] flex items-center justify-between">
                        <span>MARKDOWN PREVIEW · {activePreviewTab.relativePath || activePreviewTab.name}</span>
                        <span>{activePreviewTab.directRead ? 'DIRECT RUST READ · NO AI' : 'READ-ONLY RENDER'}</span>
                      </div>
                      <EditorialMarkdown content={activePreviewTab.content} />
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Modals */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        mcpServers={mcpServers}
        onToggleMcpServer={handleToggleMcpServer}
        onSaveMcpJson={handleSaveMcpJson}
        darkMode={darkMode}
      />

      <WorkspacePickerModal
        isOpen={workspacePickerOpen}
        currentPath={activeSession.workspacePath || settings.defaultWorkspacePath}
        onSelect={handleWorkspaceChange}
        onClose={() => setWorkspacePickerOpen(false)}
      />
    </div>
  );
}