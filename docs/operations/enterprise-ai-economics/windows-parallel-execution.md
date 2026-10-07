# Windows 통합 기준선과 병렬 파일 소유권

2026-10-07 Windows 로컬 구현에 적용한다. 원본은 `C:/Users/aquap/Desktop/AI Cost Dashboard`, 실제 HEAD는 `0e69175216f334994b85529536b16b333a681824`, 브랜치는 `codex/phase2c-data-integration`이다. 원격 main `512834d`와 Mac PLAN52 코드를 이번 작업의 시작점으로 사용하지 않는다.

원본을 읽기만 하여 Git 저장소를 독립 복사했다. non-ignored tracked/untracked 파일 2,451개의 바이트 SHA256과 삭제 경로를 작업 폴더의 `windows-baseline-manifest.json`에 기록했다. 복사 전후 원본 HEAD와 porcelain 상태가 동일했다. `.env*.local`, `.data`, `.next`, `node_modules` 등 ignored 자료를 복제하지 않았다. 원본의 미커밋 변경만 보존한 별도 커밋은 `8fdb09c38ae216f3b85b9940222d51fd349cbd36`이다. 새 구현과 기존 변경을 이 커밋에 섞지 않았다.

최신 상위 계획, README와 01~05, 실행 원장, 수용 연결표를 기준으로 한다. [55개 정확한 ID·착수/완료 의존성](windows-task-dependencies.csv)과 [계획 파일 해시·worktree 기준선](windows-execution-baseline.json)을 함께 확인한다. 의존성은 실행 원장의 세미콜론 목록을 그대로 보존한다. 준비된 계약을 소비하는 독립 구현과 후속 통합 검증을 구분한다. 공식 진행 기록과 수용 원장은 통합 담당만 수정한다.

저장소와 `src` 아래의 추가 AGENTS, 저장소 `.agents/skills`, Windows Codex `memories/**/memory_summary*`는 발견되지 않았다. 루트 AGENTS, README, 문서 안내, HANDOVER/HANDOFF와 한국어 문체 규칙을 확인했다. 기존 Windows 작업 세션은 idle이었다. 부모가 Mac 조사와 이전 실행의 terminal 상태를 확인했으며 재시작하지 않는다. 다른 작업자의 프로세스를 종료하지 않는다.

## 공통 파일

통합 담당의 worktree는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`, branch는 `codex/windows-enterprise-integration`, 서버 포트는 3180이다. 다음 파일은 통합 담당 단독 소유다.

- `src/domain/enterprise/context.ts`, `revision.ts`, 공통 계보 계약, Decimal/Money/CostValue 및 플랫폼 권한·오류·감사 사전.
- `src/application/enterprise/ports/enterprise-unit-of-work.ts`, `current-access-reader.ts`, `fixed-reference-reader.ts`, 공통 context·평가 형식 DTO와 capabilities.
- `src/infrastructure/db/enterprise-unit-of-work.ts`, 공통 DB fixture/backup/migrate, schema/index, numbered SQL과 `drizzle/meta/*`.
- `src/infrastructure/config/server-container.ts`, `src/infrastructure/http/routes/enterprise-composition.ts`, 공통 HTTP route helper/응답과 PlatformApiClient.
- 공통 shell/nav/root layout/query 문맥, `docs/plans/enterprise-ai-economics/*`, `implementation-progress.md`, 수용 기준·실행 원장.

worker는 필요한 공통 변경의 코드 또는 계약 제안을 보고한다. 통합 담당이 한 번 적용하고 계약 커밋을 전달한다. numbered migration은 worker가 생성하지 않는다. 기능별 leaf schema/포트와 HTTP factory는 worker가 수정할 수 있다. thin Next API route의 composition 등록은 통합 담당이 연결한다.

## 독립 작업 4개

각 worktree는 실제 생성됐으며 기준선은 모두 `8fdb09c38ae216f3b85b9940222d51fd349cbd36`이다. 별도 실행 세션은 부모가 생성한다. 서버 포트와 DB 폴더는 아래 지정값을 사용하고, `.env` 또는 운영 DB를 복사하지 않는다.

| 묶음 | ID | worktree / branch | 포트 / 로컬 DB |
| --- | --- | --- | --- |
| evidence | E02-1~E02-6 | `task/enterprise-evidence`, `codex/windows-enterprise-evidence` | 3181 / `.data/evidence` |
| investments | E04-1~E04-8, E05-1~E05-7 | `task/enterprise-investments`, `codex/windows-enterprise-investments` | 3182 / `.data/investments` |
| observations | E06-1~E06-6 | `task/enterprise-observations`, `codex/windows-enterprise-observations` | 3183 / `.data/observations` |
| ui | E07-2~E07-8, E08-4 브라우저 증거 지원 | `task/enterprise-ui`, `codex/windows-enterprise-ui` | 3184 / `.data/ui` |

### evidence

기존 context/revision/source-rights/evidence-source/lineage와 `evidence-unit-of-work.ts` 계약에서 착수한다. source-rights와 evidence-source, `evidence-*` leaf 포트, `record-applicability.ts`, `review-source-rights.ts`, 신규 evidence 전용 DTO/유스케이스/HTTP factory, `enterprise-evidence` schema/repository/parser 및 전용 시험·fixture를 소유한다. 공통 lineage 타입 변경은 통합 담당에 요청한다. 공개 기준자료는 실제 고정 자료를 사용하며 권리·확인일·적용 범위를 보존한다. 고객 연결은 보류한다.

```powershell
pnpm exec vitest run test/unit/application/enterprise/evidence-review.test.ts test/unit/infrastructure/persistence/enterprise-evidence-schema.test.ts test/integration/db/enterprise/evidence-repository.test.ts
```

### investments

기존 resources/contracts/allocations/portfolio/authorization/budget-link leaf 포트와 엄격 parser, 추가 SQL 0027, 이미 구현한 배부·현금·자본·NPV 계산에서 착수한다. 해당 도메인 leaf 파일, portfolio 평가 DTO와 evaluate-portfolio, 신규 investment 전용 유스케이스/HTTP factory, `enterprise-investment` parser, `enterprise-resource/portfolio/commercial-contract/budget-link-repository.ts`, `investment-repository-support.ts` 및 전용 시험·fixture를 소유한다. 공통 UoW 등록은 통합 담당이 고정한다. 선택·승인·예산 연결·지급을 다른 사건으로 유지한다. 실제 지급·체결·구매·조직 승인 환경은 활성화하지 않는다.

```powershell
pnpm exec vitest run test/integration/db/enterprise/investment-allocation.test.ts test/integration/db/enterprise/investment-budget-links.test.ts test/integration/db/enterprise/investment-contracts.test.ts test/integration/db/enterprise/investment-portfolios.test.ts test/integration/db/enterprise/investment-resources.test.ts test/unit/infrastructure/enterprise/investment-schema.test.ts
```

### observations

기존 outcome-definition/measurement/dataset의 타입·저장 포트, context/revision 및 선택 기록 읽기 계약에서 착수한다. `measurement*`, `outcome-definition.ts`, `workload-requirement.ts` leaf 도메인/포트/parser/repository와 신규 observation/value/follow-up/commercial-plan/revenue 전용 domain/DTO/포트/유스케이스/HTTP factory/DB leaf schema와 전용 시험·fixture를 소유한다. 상품 매출 parser를 비용 청구 parser로 재명명하지 않는다. 소스·평가·결정·투자 공통 파일은 변경하지 않는다. 새 저장 포트/테이블은 즉시 제안하고 numbered SQL과 UoW는 통합 담당이 연결한다. synthetic customer fixture의 권한 시험을 실제 고객 연결 완료로 기록하지 않는다.

```powershell
pnpm exec vitest run test/integration/db/enterprise/measurement-repository.test.ts
```

새 수입·정정·부분 범위·가치 중복·조건 신호·상품/매출 시험은 실제 생성된 경로로 추가 실행한다.

### ui

기존 11개 실제 화면과 `demo-screens/portfolio-screen/screen-context/demo-review` DTO, demo-review 저장 포트, BrowserDemoReviewRepository에서 착수한다. `src/presentation/enterprise/*` 중 shell 제외 화면·스타일·상태/폼/drawer/dialog/report, demo 전용 app clients, demo screen data/economics/portfolio/review, demo DTO와 browser demo persistence, 화면 page 파일과 전용 컴포넌트·E2E 시험을 소유한다. 공통 root/shell/nav/인증 query와 customer activation은 통합 담당 소유다. 보호 고객 진입의 보류 화면을 유지한다. 시연 저장·고정·선택·실적 fixture 미리보기/확정/정정·상품 조건을 실제 조작으로 연결하고 합성 및 브라우저 저장 위치를 명시한다. 공통 숫자 수식은 도메인/애플리케이션을 소비한다. E04~E06의 새 계약이 오기 전에는 기준선의 도메인과 별도 typed mock adapter로 개발할 수 있고 backend 통합 완료로 판정하지 않는다.

```powershell
pnpm exec vitest run test/unit/presentation/enterprise test/unit/application/enterprise/demo-economics.test.ts test/unit/application/enterprise/demo-portfolio.test.ts test/unit/infrastructure/enterprise/browser-demo-review-repository.test.ts
```

11개 경로의 실제 브라우저, 뒤로가기/새로고침/취소/재시도/충돌/빈 상태/권한과 5개 해상도·320/768 경계·200% 확대·키보드·출력을 실행 ID·fixture·viewport와 함께 기록한다. 기존 시안과 구성 승인은 유지하고 새로운 receipt를 수동 생성하지 않는다.

## 검증과 인계

각 worker는 기존 관련 회귀와 새 RED/GREEN을 수행하고 `pnpm typecheck`, 지정 파일 ESLint·Prettier, `pnpm lint:arch`를 실행한다. 로컬 코드만 커밋하고 commit·실제 파일·명령·환경·종료코드·fixture·기대/실제·수용 ID·미실행 항목을 전용 보고 파일로 전달한다. 공식 상태는 통합 담당이 증거를 확인한 뒤 갱신한다. 기능 완료를 시험 개수로 환산하지 않는다.

Windows sandbox의 기본 pnpm cache 접근 제한은 전역 설정을 바꾸지 않고, 필요하면 자동 승인 검토를 거친 `pnpm install --offline --frozen-lockfile`로 격리 폴더에 설치한다. 다운로드와 의존성 버전 변경은 하지 않는다. 원본 의존성 폴더의 파일 접근은 일부 ACL로 제한돼 직접 복사는 완료되지 않았다. 원본 작업 파일은 보존했다.

통합 담당은 E01/E03/E07-1/E08을 이어가며 thin route/UoW/권한·감사·reader/backup/SQL을 통합한다. 실제 고객 CUSTOMER-01~05, 운영 DB 변경·자격증명·외부 발송/유료 모델·main push/merge/배포는 승인 범위에 포함하지 않는다.
