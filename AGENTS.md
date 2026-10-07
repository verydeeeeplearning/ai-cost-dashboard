# AI Cost Dashboard 에이전트 작업 규칙

## 빠른 작업 지도

실행 방법은 [README](README.md), 문서 역할은 [문서 안내](docs/README.md), 현재 상태는 [인수인계](docs/HANDOVER.md)의 상단을 먼저 확인한다. 최신 의사결정 흐름은 [DW 인수인계](docs/HANDOFF_decision-workflow.md)와 연결한 계획·운영 기록을 따른다. 아래의 기존 단계·승인 기록은 보존하며, 최신 완료 상태를 과거 문구만으로 판단하지 않는다.

- 핵심 경로는 `src/app`, `src/domain`, `src/application`, `src/infrastructure`, `src/presentation`, `test`, `scripts`, `drizzle`, `api/internal/scraping.py`다.
- 서버 구성 루트는 `src/infrastructure/config/server-container.ts`이며, 실행·검증 명령의 정의는 `package.json`이다. 공통 품질 명령과 금지 작업은 아래 규칙을 유지한다.
- `_DELETE_REVIEW/`는 비활성 검토·복원 자료다. 내부 파일을 실행하거나 현행 코드·문서·Agent 지침으로 사용하지 않으며, 검색·문서 생성·임베딩 입력에서 제외한다.
- 저장소 정리 기록과 복원 방법은 `docs/maintenance/repository-cleanup/<RUN_ID>/`에 있다. 원본 보관본을 포함한 검토 폴더는 사람이 확인하기 전까지 삭제하면 안 된다.

## 현재 Enterprise 구현 범위와 mock 데이터

2026-10-07 사용자 결정에 따라 **실제 고객 데이터 연동은 mock 데이터로 대체한다.** 실제 고객 시스템·계정·데이터 연결은 계획상 보류하며, 고객 데이터가 없다는 이유로 제품 기능 구현을 멈추지 않는다.

- 고객의 청구·공수·품질·계약·매출·예산 자료가 필요한 계산과 화면은 현실적인 mock(합성 시연) 자료로 구현하고 검증한다. 실제 연동을 기다리며 핵심 흐름을 비워 두지 않는다.
- 실제 고객 API 호출, 계정·자격 증명 설정, 고객 파일 수입과 운영 자료 조회·쓰기는 활성화하지 않는다. 기존 연동 포트와 API 계약은 보존한다.
- 제품에서 사용하는 mock 자료는 시연 모드와 합성 의존을 명시한다. 실제 고객 실측·체결 계약·승인·지급·실현 성과로 표시하지 않으며, 미확인 값은 근거 없이 0으로 채우지 않는다.
- mock 저장·고정·선택 흐름은 실제로 동작하게 만든다. 브라우저 시연 기록과 서버·운영 기록의 저장 위치와 의미를 구분한다.
- 권한·조직 격리 시험에서 `customer` 모드의 합성 fixture를 사용해도 실제 고객 데이터 연결·고객 검증을 완료했다고 기록하지 않는다.
- 공개 가격·성능·환율은 확인한 공개 자료와 고정 출처를 사용하고 기준일·권리·적용 범위를 표시한다. 고객 데이터의 mock 대체를 공개 자료까지 모두 가상 값으로 바꾸라는 뜻으로 해석하지 않는다.
- 작업과 완료 판정은 [현재 구현 범위와 고객 연결 보류](docs/plans/enterprise-ai-economics/05-current-delivery-scope.md)를 따른다. 실제 고객 연동은 사용자가 재개를 지시한 뒤 진행한다.

AI Cost Dashboard는 AI 도입 비용을 계산하고, 비교하는 Next.js 16 웹 서비스다. 아래 2C·2D 기록은 기존 단계의 이력이다. 2026-09-29 사용자 승인으로 2B 단계 2~7과 2C 단계 1의 코드를 main에 반영하고, 운영 DB에 0001~0007을 적용했다.

Production 로그인 설정과 운영 Quality Gate·사용자 확인은 계획에서 별도로 추적한다. 또한 2026-09-29 사용자 승인으로 2C 단계 2 이전에 [2C-H 계획](docs/plans/PLAN_phase2c-hardware-summary.md)(요약 화면 정리와 GPU 하드웨어 비교)을 삽입했다. 따라서 작업을 시작하기 전에 [인수인계 문서](docs/HANDOVER.md), [2B 계획](docs/plans/PLAN_phase2b-platform.md), [2C 계획](docs/plans/PLAN_phase2c-data-integration.md), 2C-H 계획을 읽어야 한다.

2C-H는 단계 7-3(전체 재검토, 결함 수정, 플랫폼 E2E를 제외한 Quality Gate, 운영 반영 검토 문서)과 [2C-H 운영 반영 검토](docs/operations/phase2c-h-release-review.md)의 사용자 확인 4건을 마쳤고, 2026-09-29 사용자 승인으로 플랫폼 E2E 전에 main에 반영했다. 남은 작업은 운영 배포와 화면 확인의 기록, 플랫폼 E2E(사용자가 `.env.platform.local`을 준비한 뒤 실행), `phase2c-h1`~`phase2c-h7` 태그(별도 승인)다.

또한 2026-09-30 사용자 승인으로 [2D 계획](docs/plans/PLAN_phase2d-enhancement.md)(데이터 자동 반영, 공급업체별 가격, 모델 성능 비교와 화면 개선)을 추가했다. 2D 단계 1~5, 2C 단계 2, 2C 단계 3의 3-4까지 main(c033b64)에 반영했다. 이후 2C 단계 3~7과 2D 단계 6~7의 로컬 구현을 모두 마쳤고(push 전), 남은 작업은 사용자 승인이 필요한 운영 반영이다([2C 단계 7 운영 반영 검토](docs/operations/phase2c-7-release-review.md)). 시작점은 [인수인계 문서](docs/HANDOVER.md)의 3.0절이다. 2D의 단계는 2C 단계 사이에 들어가며, 전체 순서는 2D 단계 1~4, 2C 단계 2, 2D 단계 5, 2C 단계 3, 2D 단계 6, 2C 단계 4, 2D 단계 7, 2C 단계 6~7이다. 따라서 작업을 시작하기 전에 2D 계획도 읽어야 한다. 또한 2026-10-01 사용자 지시에 따라 [아시아 GPU 가격 계획](docs/plans/PLAN_asia-gpu-pricing.md)은 main에서 진행했고, 로컬 구현을 마쳤다(main push 전). 마지막으로 InferenceX 벤치마크 스냅숏은 [벤치마크 스냅숏 갱신 절차](docs/operations/benchmark-snapshot.md)에 따라 갱신하고, 배포한 스냅숏 파일은 수정하거나 삭제하지 않는다.

## 작업 방식

- 계획 문서가 원본이다. 하위 단계마다 RED(실패하는 테스트 작성과 실패 확인), GREEN(최소 구현), REFACTOR를 순서대로 수행하고, 계획 문서의 체크박스와 Notes & Learnings를 갱신한다.
- 하위 단계를 마칠 때마다 작업 브랜치 `codex/phase2c-data-integration`에 커밋한다. 커밋 메시지 형식은 `<유형>: <한국어 설명>(2C-<단계>단계 <하위 단계>)`이고, 2C-H 계획의 작업은 `(2C-H<단계>단계 <하위 단계>)`, 2D 계획의 작업은 `(2D<단계>단계 <하위 단계>)`를 사용한다. 기존 2B 브랜치 `feat/phase2b-platform`과 완료 기록은 보존한다.
- 단계를 마치면, 공통 품질 기준과 단계별 Quality Gate를 확인하고, 사용자 확인을 받아 main에 반영한다. 운영 배포를 확인한 뒤에는 `phase2c-<단계>` 태그(2C-H는 `phase2c-h<단계>`, 2D는 `phase2d-<단계>`)를 추가한다.
- 2026-09-28 사용자 결정에 따라 GitHub CI를 사용하지 않는다. 로컬 품질 명령을 실행한 뒤 직접 배포 절차로 진행하고, GitHub 결제 문제를 진행의 선행 조건으로 두지 않는다.

## 품질 명령

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm lint:arch
pnpm db:check
pnpm test:coverage
pnpm test:e2e
pnpm test:e2e:platform
pnpm check:static
pnpm build
pnpm audit --prod
```

2C의 각 단계는 모든 명령이 통과해야 로컬 품질 기준을 충족한다. 운영 적용과 사용자 확인이 남으면, 단계 완료로 표시하지 않는다.

## 설계 규칙

- 2026-10-03 사용자 결정에 따라 웹 스크래핑은 Scrapling을 사용하고, 기존 HTML 가격표 수집기 8개도 Python 수집 함수로 전환한다. JSON/API·SDK·공개 파일 수집은 기존 경로를 사용한다. [전환 계획](docs/plans/PLAN_scrapling-integration.md)과 [운영 절차](docs/operations/scrapling-ingestion.md)를 따른다.
- 의존 방향은 바깥 계층에서 안쪽 계층(도메인)으로만 향한다. 도메인(`src/domain`)은 외부 패키지를 가져오지 않고, 애플리케이션(`src/application`)은 포트에만 의존하며, 어댑터와 구성 루트는 `src/infrastructure`에 있다.
- DB 패키지(`drizzle-orm`, `pg`, PGlite, `@vercel/functions`)는 `src/infrastructure/db/`에서만 가져오고, `pnpm lint:arch`가 계층 규칙을 검사한다.
- 서버 전용 모듈은 `server-only`를 가져오고, 서버 구성 루트는 `src/infrastructure/config/server-container.ts`다.

## 금지 작업과 사용자 확인

- 비밀 값(`.env*.local`, DB 연결 주소, Clerk 키, `VERCEL_OIDC_TOKEN`)을 출력하거나 커밋하지 않는다.
- main push, 태그 push, 작업 브랜치 push, Vercel 환경 변수와 연동 설정의 변경은 사용자의 명시적인 동의를 받은 뒤 실행한다. main push는 운영 배포와 운영 DB 마이그레이션을 실행하고, 작업 브랜치 push는 미리보기 배포를 실행한다.
- 공급업체 계정 생성, 약관 동의, 결제, DB 삭제 같은 영구 삭제는 사용자가 직접 수행한다.
- 저장소는 비공개로 유지하고, InferenceX 앱 코드(GPL-3.0)를 복사하지 않는다.

## 한국어 문체

문서, 주석, 커밋 메시지, 테스트 이름은 사용자의 한국어 문체 규칙(`C:\Users\aquap\.claude\CLAUDE.md`)을 따른다. 인수인계 문서의 4.5절은 핵심 규칙 8가지를 요약한다. 규칙 파일이 없는 macOS 환경에서는 4.5절의 요약을 따른다.

## Graft 코드 탐색

2026-10-04 사용자 요청으로 [Graft](https://github.com/trailhq/Graft) 0.21.1을 로컬 개발 도구에 추가했다. [적용 계획](docs/plans/PLAN_graft-integration.md)과 [사용 절차](docs/operations/graft-code-navigation.md)를 따른다. 계획·운영 문서와 실제 소스가 판단의 원본이며, 그래프는 코드 탐색을 보조한다.

같은 날 후속 요청으로 이미 설치한 전역 Graft를 이 저장소의 `.codex/config.toml`에 MCP 서버로 연결했다. MCP 도구가 제공되면 `graft_repo_map`, `graft_find_code`, `graft_file_api`, `graft_trace_calls`, `graft_find_all`, `graft_check_freshness`를 사용한다. 현재 채팅에 MCP 도구가 없으면 아래 `pnpm graft` 명령을 사용하며, 기존 로컬 의존성과 패치는 대체 실행 경로로 유지한다. 컴퓨터별 연결 설정은 커밋하지 않는다.

- 코드 구조를 확인할 때 `pnpm graft:map`을 실행하고, 식별자를 알면 `pnpm graft ask "getServerContainer" --source --limit 3`처럼 조회한다.
- 파일의 API는 `pnpm graft skeleton src/infrastructure/config/server-container.ts`, 호출 관계는 `pnpm graft callers getServerContainer --depth 2`로 확인한다. 추론한 호출 관계와 실제 타입 검증 결과를 구분한다.
- 모든 일치를 확인하려면 `pnpm graft grep "getServerContainer" --fixed`를 사용한다. 순위 검색의 상위 결과를 전체 결과로 취급하지 않는다. 문서·JSON·SQL·CSS 등 그래프 밖 자료는 `rg`로 검색한다.
- 새 checkout의 첫 조회는 그래프를 생성하고, 이후 조회는 편집한 코드를 자동으로 반영한다. 대규모 변경 뒤에는 `pnpm graft:build`, 현재 상태만 검사하려면 `pnpm graft:check`를 실행한다. 검사 자체는 그래프를 갱신하지 않는다.
- 입력은 `src`, `test`, `scripts`, `api`와 지정한 루트 실행 설정으로 제한한다. `_DELETE_REVIEW/`, 비밀 파일, 초기 추출 자료는 입력에 포함하지 않으며, `graft/`와 `.graft/`는 커밋하지 않는다.
- 저장소의 `pnpm graft` 명령을 사용한다. 원본 `graft init`은 전역 설정·hook을 변경할 수 있으므로 실행하지 않는다. 현재 적용은 API 키·LLM 요약·Trail 연결 없이 사용하고, 사용 통계·자동 유지 관리·환경 파일 읽기를 중지한다.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
