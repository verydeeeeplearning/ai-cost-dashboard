# Graft 코드 탐색 사용 절차

2026-10-04 사용자 요청으로 [Graft](https://github.com/trailhq/Graft) 0.21.1을 개발 의존성에 고정했다. Graft는 코드의 함수·자료형·파일·호출 관계를 분석해 로컬 그래프를 생성한다. 따라서 다음 에이전트는 전체 파일을 반복해서 읽기 전에 코드 위치와 필요한 범위를 확인할 수 있다. [적용 계획](../plans/PLAN_graft-integration.md)이 구현 범위와 검증의 원본이다.

## 설치와 실행

후속 요청에 따라 이 컴퓨터에 이미 설치한 전역 Graft 0.21.1을 저장소별 Codex MCP 서버로 연결했다. 연결 파일은 `.codex/config.toml`이며 전역 Graft의 실행 파일과 이 저장소를 지정한다. [공식 Codex MCP 문서](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)에 따라 신뢰한 저장소의 설정을 사용하고, 사용자 전역 설정은 변경하지 않는다. 컴퓨터별 경로가 들어 있는 연결 파일은 Git에서 제외한다.

Codex에 MCP 도구가 제공되면 코드 위치는 `graft_find_code`, 저장소 구조는 `graft_repo_map`, 파일 API는 `graft_file_api`, 호출 관계는 `graft_trace_calls`, 전체 일치는 `graft_find_all`, 신선도는 `graft_check_freshness`로 확인한다. 서버가 제공하는 도구 목록은 해당 저장소의 그래프를 기준으로 한다. 현재 채팅에 새 서버가 제공되지 않으면 아래 명령을 사용할 수 있으며, 설정을 다시 읽는 새 채팅에서 MCP 연결을 확인한다. 기존 로컬 의존성과 패치는 이 대체 경로를 위해 유지한다.

전역 설치와 로컬 패치는 추출기 캐시 식별자가 다르므로 전역 그래프의 최초 생성도 입력 범위를 지정해야 한다. 이번 연결에서는 전역 CLI로 범위를 지정해 생성했고, 다음 자동 갱신에서도 같은 범위를 유지하는 것을 확인했다. 전역 버전을 변경하거나 전역용 캐시를 새로 생성할 때는 저장소 루트에서 아래 명령을 사용한다. 컴퓨터별 `.codex/config.toml`도 현재 전역 실행 파일과 저장소 경로를 지정해야 한다.

```powershell
$graftGlobalCli = Join-Path $env:APPDATA 'npm/node_modules/@nanonets/graft/dist/cli.js'
$env:DO_NOT_TRACK = '1'
$env:DOTENV_CONFIG_PATH = 'NUL'
$env:DOTENV_CONFIG_QUIET = 'true'
$env:GRAFT_DIR = 'graft'
$env:GRAFT_NO_GITIGNORE = '1'
$env:GRAFT_NO_IGNORE = '1'
node $graftGlobalCli build --only-dir src --only-dir test --only-dir scripts --only-dir api --only-dir next.config.ts --only-dir vitest.config.mts --only-dir playwright.config.ts --only-dir playwright.platform.config.ts --only-dir drizzle.config.ts --only-dir eslint.config.mjs
codex mcp get graft --json
```

저장소 루트에서 기존 버전과 패치를 유지해 설치한다. 일반 `pnpm install --frozen-lockfile`도 사용할 수 있으며, Graft의 설치 hook을 허용하거나 전역 패키지를 설치할 필요는 없다. 현재 사용하지 않는 Swift 파서의 peer 의존성 경고는 TypeScript·TSX·Python 분석의 실행 결과와 구분한다.

```powershell
pnpm install --frozen-lockfile --ignore-scripts
pnpm graft:build
pnpm graft:map
pnpm graft ask "getServerContainer" --source --limit 3
pnpm graft skeleton src/infrastructure/config/server-container.ts
pnpm graft callers getServerContainer --depth 2
pnpm graft grep "getServerContainer" --fixed
pnpm graft:check
```

| 명령 | 사용 목적 |
| --- | --- |
| `build` | 지정한 입력 범위의 그래프와 파일별 목록을 생성한다. 추가 인자는 받지 않는다. |
| `map` | 폴더별 주요 정의와 전체 연결 구조를 확인한다. |
| `ask` | 식별자·질문과 관련 있는 상위 정의와 원문 위치를 조회한다. |
| `skeleton` | 파일의 정의·함수 서명·행 번호를 확인한다. |
| `callers` | 호출자와 영향 범위를 확인한다. `--direction out`은 호출 대상을 조회한다. |
| `grep` | 그래프 입력 파일에서 모든 패턴 일치를 확인한다. |
| `check` | 갱신 없이 신선도를 검사한다. 불일치나 그래프 부재는 종료 코드 1이다. |
| `mcp` | 같은 실행 환경의 로컬 MCP 서버를 시작한다. 현재 Codex 전역 등록은 변경하지 않았다. |

새 checkout에서 `map`, `ask` 등의 첫 조회는 제한한 입력 범위로 그래프를 생성한다. 또한 이후 조회는 작업 트리의 편집을 자동 반영하므로 커밋을 기다릴 필요가 없다. 반면 `check`는 검사만 수행하며, `graph check: STALE`을 반환하면 `pnpm graft:build`를 실행한다. JSON 조회와 MCP의 표준 출력은 첫 그래프 생성 로그와 구분한다.

## 입력 범위와 한계

입력은 `src/`, `test/`, `scripts/`, `api/`와 `next.config.ts`, `vitest.config.mts`, `playwright.config.ts`, `playwright.platform.config.ts`, `drizzle.config.ts`, `eslint.config.mjs`다. `--only-dir` 범위는 그래프의 신선도 기록에 저장되며 자동 갱신도 같은 범위를 사용한다. 따라서 추적 여부와 관계없이 `_DELETE_REVIEW/`, `sources/`, 환경 파일과 입력 범위 밖 자료는 그래프에 포함하지 않는다. 문서, JSON 스냅숏, SQL 마이그레이션, CSS는 기존 `rg` 검색과 직접 읽기를 사용한다.

`ask`는 상위 결과만 반환하므로 모든 사용 위치를 확인하려면 `grep`과 실제 소스를 함께 확인해야 한다. 또한 호출 관계에는 정적 분석으로 추론한 연결이 포함될 수 있으므로 타입 검사와 시험을 대체하지 않는다. 결과가 생략되었거나 확정 근거가 부족하면 표시된 파일·행을 직접 확인한다. 도구가 출력하는 토큰 절감 수치는 파일 전체 읽기와 비교한 추정치이며, 이 프로젝트의 실제 비용·시간 절감 실측으로 표시하지 않는다.

## 로컬 실행과 패치

`scripts/graft.mjs`는 구조 분석 명령만 허용하며 API 키나 모델 호출을 사용하지 않는다. 또한 `DO_NOT_TRACK=1`, `GRAFT_NO_UPKEEP=1`, `GRAFT_TRAIL_AUTOPUSH=0`으로 사용 통계·백그라운드 버전 확인·자동 외부 동기화를 중지한다. dotenv는 빈 장치 파일을 읽으므로 저장소의 환경 파일을 자동으로 읽지 않는다. `graft init`을 실행하거나 전역 Codex 설정·편집 hook을 변경할 필요는 없다.

저장소의 Codex MCP 설정은 이미 설치한 전역 Graft를 직접 실행하며 위 로컬 패치를 사용하지 않는다. 따라서 전역 설치의 기본 버전 확인 동작은 유지한다. 반면 사용 통계와 환경 파일 읽기·자동 Trail 동기화는 연결 설정의 환경 변수로 중지하며, API 키·LLM 요약·외부 코드 전송을 사용하지 않는다.

`patches/@nanonets__graft@0.21.1.patch`에는 변경 2개가 있다. 먼저 사용하지 않는 Go·R·Java·Kotlin·Swift·PHP 파서를 해당 언어를 분석할 때 불러오도록 변경해 Windows 시작 오류를 해결했다. 다음으로 `GRAFT_NO_UPKEEP=1`일 때 자동 유지 관리를 실행하지 않도록 변경했다. pnpm의 `patchedDependencies`와 lockfile이 패치를 적용하며, 버전 갱신 시 패치와 통합 시험을 함께 검토해야 한다. TypeScript·TSX·Python 외 언어의 네이티브 바이너리 호환성은 이번 적용에서 검증하지 않았다.

## 캐시와 복구

`graft/`는 코드 원문 일부와 구조 정보를 포함하는 로컬 캐시이며 제품의 데이터 저장소가 아니다. Git과 Vercel 업로드, 서식 검사에서 제외하며, 웹 앱은 캐시를 참조하지 않는다. 캐시가 없으면 첫 조회나 `pnpm graft:build`로 생성한다. 적용을 되돌릴 때는 Graft의 의존성·스크립트·패치·안내만 제거하고, 기존 정리 변경분과 비활성 검토 자료는 보존한다.

## 적용 검증

2026-10-04 실제 코드 1,547개에서 정의 8,711개와 연결 26,167개를 생성했다. 또한 TypeScript·TSX·Python, 추적 중인 보관 자료 제외, 편집 후 갱신, 외부 요청 차단 상태의 실행, 첫 JSON 출력 보존의 통합 시험 2개가 통과했다. 로컬 MCP는 초기화와 도구 6개 목록, 저장소 지도 조회에 응답했다. 공통 품질 명령 11개와 전체 시험 5,217개, 일반 E2E 252개, 플랫폼 E2E 46개를 통과했고 상세 범위·제외·재실행 기록은 적용 계획의 Notes & Learnings를 따른다.

후속 전역 연결은 Codex 설정 읽기와 실제 전역 MCP 초기화·도구 6개·코드 검색·호출자 조회를 확인했다. 또한 전역 MCP에서 임시 코드 추가·제거를 자동 반영한 뒤에도 입력 범위 밖 파일은 0개다. 연결 파일은 Git과 Vercel 업로드에서 제외하며, 사용자 전역 설정과 설치 파일은 유지한다. 현재 실행 중인 채팅에 새 도구가 이미 제공된 것으로 표시하지 않는다.
