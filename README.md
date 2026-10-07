# AI Cost Dashboard

AI 도입 대안의 예상 비용, 모델·GPU 가격과 성능, 예산 대비 실적을 비교하는 내부 검토용 웹 서비스다. Next.js 16.3.6, React 19.3.0, TypeScript 6.0.3을 사용하며, HTML 가격표는 Python Scrapling으로 수집한다. 현재 상태와 승인·운영 확인의 남은 항목은 [인수인계](docs/HANDOVER.md)의 상단과 주제별 운영 기록을 확인한다. 이 시작 문서는 상세 계획을 대체하지 않는다.

## 실행 방법

Node.js 22.12.0 이상과 pnpm 10.29.2가 필요하다. `package.json`과 `pnpm-lock.yaml`의 버전을 유지하며, 의존성 설치와 일반 개발 서버 실행은 저장소 루트에서 다음 명령을 사용한다. 기존 환경 파일을 덮어쓰지 않으며, 실제 키는 출력하거나 커밋하지 않는다. 설정 항목은 [.env.example](.env.example), 로그인과 로컬 DB 구성은 [플랫폼 운영 문서](docs/operations/platform-runbook.md#로컬-개발)를 확인한다.

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

로그인·프로젝트 저장 기능을 실행할 때는 별도 터미널의 `pnpm db:local`과 `.env.platform.local`을 사용하는 `pnpm dev:platform`을 따른다. 로컬 DB 설정을 운영 DB 주소로 대체하면 안 된다. Python 수집 함수와 검증의 의존성·실행 방법은 [Scrapling 운영 절차](docs/operations/scrapling-ingestion.md)를 따른다. 생산 빌드는 `pnpm build`, 빌드한 앱의 실행은 `pnpm start`이며, 실제 배포는 별도 승인 대상이다.

## 주요 경로

| 경로 | 역할 |
| --- | --- |
| `src/app/` | App Router 화면과 HTTP 진입점이다. |
| `src/domain/`, `src/application/` | 도메인 규칙, 유스케이스, 외부 기능의 포트다. |
| `src/infrastructure/`, `src/presentation/` | DB·인증·수집 어댑터와 화면 컴포넌트·상태·스타일이다. |
| `src/infrastructure/config/server-container.ts` | 서버 구성 루트다. |
| `api/internal/scraping.py` | Vercel Python HTML 수집 함수다. |
| `test/` | 단위·통합·E2E·Python 시험과 fixture를 관리한다. |
| `scripts/` | 검증, DB 운영, 기준정보 스냅숏 CLI다. |
| `drizzle/` | SQL 마이그레이션과 생성 기록이다. 적용한 원문을 유지한다. |
| `docs/` | 계획·설계·운영·사용 가이드·정리 기록이다. [문서 안내](docs/README.md)를 먼저 확인한다. |
| `sources/` | 초기 문서 추출 자료와 검토 설명이다. 운영 가격의 최신성 증거로 사용하지 않는다. |
| `_DELETE_REVIEW/` | 비활성 검토·복원 자료다. 현재 코드·문서·Agent 지침의 출처로 사용하지 않는다. |

루트의 `DESIGN.md`는 제품 설계 기준이며, 초기 구성안·모듈 후보와 분석 스크립트·셀 JSON은 기존 참조와 재현 경로를 유지한다. 도구가 사용하는 설정과 lockfile도 루트에 유지한다. 상세 역할과 과거 기록의 구분은 [문서 안내](docs/README.md)에 있다.

## 검증 방법

다음 명령은 `package.json`에 정의된 공통 품질 명령이다. 실행 범위와 외부 서비스·파일 생성 등 부작용을 먼저 확인해야 한다. 플랫폼 E2E에는 별도 시험 계정과 환경 설정이 필요하다. `db:check`는 임시 폴더를 정리하고, build·coverage·E2E는 산출물을 갱신하므로, 삭제를 금지한 정리 작업에서는 해당 명령을 그대로 실행하지 않는다.

```powershell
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

추가 명령은 `pnpm test`, `pnpm test:scraping`, `node docs/user-guide/validate-guide.mjs`다. 저장소 정리에서 실제 실행한 범위와 제한은 [정리 기록](docs/maintenance/repository-cleanup/20261003-232638/REPORT.md)에 있다. 전체 품질 게이트와 운영·사용자 확인은 [AGENTS.md](AGENTS.md)와 해당 계획을 따른다. push, 태그, 운영 DB·환경·연동 변경은 명시적 사용자 승인 뒤 수행한다.
