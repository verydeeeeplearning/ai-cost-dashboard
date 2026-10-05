# TCA 구현계획의 UI·상태·출력·시험 연결 조사

조사일은 2026-10-06이다. 현재 React 소스와 시험 파일을 읽어 기존 연결 지점과 신규 구현 제안을 구분했다. 제품 코드·환경·운영 자료는 변경하지 않았으며, 브라우저·시험·네트워크를 실행하지 않았다. 아래 `파일:행`은 저장소 루트 기준이며, 시안의 통과 기록을 운영 제품의 통과 기록으로 사용하지 않는다.

## 1. 확정 설계와 제품 통합 방향

- 설계는 기존 6개 메뉴를 유지하고, Goodput을 비용·개선의 두 번째 탭으로 둔다. 근거는 `docs/design/tca-clustermax/07-uiux-design.md:95`다. `index.html#costs`, `#efficiency` 등은 시안 주소이며 실제 App Router 주소가 아니다(`07-uiux-design.md:97`).
- 시안의 후보 지정은 비용 원장에 자동 반영되지 않는다. 실제 구현은 동일 범위 대응, 적용 전후 미리보기, 새 계산 실행을 제공해야 한다(`07-uiux-design.md:107`, `:124`, `:125`). HTML·전역 DOM·시안 localStorage를 복사하는 작업으로 정의하면 안 된다.
- 기존 `src/app/layout.tsx:25`의 `RootLayout`은 `ScenarioStoreClient`, `AppShell`, `NavRailClient`, `ContextBarClient`를 결합한다. 공통 틀은 `src/presentation/components/app-shell.tsx:22`이며 본문 바로가기와 `main`을 이미 제공한다. 스타일은 현재 `src/presentation/styles/tokens.css`와 각 React CSS module에 맞춘다.
- 시안의 합성 수치는 수식 fixture로만 사용한다. 4,500만 원, 인력 900만 원, 교육 50만 원, 기간 원가 5,450만 원, 현금 8,200만 원은 설계 검증 예시다(`07-uiux-design.md:50`). 이를 일반 방문자나 조직의 실제 값으로 초기화하면 안 된다.

## 2. 6개 메뉴의 정확한 현행 연결 지점

| 메뉴 | 현행 라우트·파일·기호 | TCA 통합 제안 |
| --- | --- | --- |
| 검토 홈 | `/`; `src/app/summary-page.tsx:22` `SummaryPage`; 초안은 `ReviewHome`, 준비 입력은 `DecisionSummaryScreen`이다(`:32`, `:74`). | 신규 TCA 결과가 있을 때 확인된 비용·전체 TCA 산정 상태·미확인 항목·다음 행동을 요약한다. 기존 빈 초안에서는 예시 비용을 만들지 않는다. 기존 `composeDecisionSummary` 연결은 `:16`이다. |
| 업무·조건 | `/workloads`; `src/presentation/components/workloads-screen.tsx:18` `WorkloadsScreen`; 기준 조합 확인은 `:309`다. | 비용 경계·결과 정의의 작성 진입을 제공한다. 화면 초안과 적용 입력을 구분하며, 최초 기준 설정 확인 동작을 유지한다. 기간·통화·업무 범위를 별도 화면별 복사본으로 만들지 않는다. |
| 대안 비교 | 주 링크 `/models`; 하위 `/models`, `/catalog`, `/hardware`를 같은 메뉴로 분류한다(`src/presentation/components/nav-rail.tsx:25`). `src/app/hardware/hardware-page.tsx:23`의 `services`, `:27`의 `draftServices`, `:196`의 `HardwarePage`가 기존 GPU 비교 진입점이다. | 공급 상품·지역·계약·네트워크·지원·별도 운영 공수·비교 가능 조건을 기존 하드웨어 비교에 하위 보기로 통합한다. `src/presentation/components/hardware-comparison-screen.tsx:55`의 `HardwareComparisonServices`와 `:114`의 컴포넌트에 신규 DTO·적용 미리보기를 연결한다. API 후보와 GPU 상품은 데이터 의미가 다르므로 동일한 가격 행으로 합치지 않는다. |
| 비용·개선 | 주 링크 `/mix`; 하위 `/mix`, `/experiments`, `/crossover`다(`nav-rail.tsx:34`). `src/app/mix/mix-page.tsx:9`의 `services`가 `calculateScenario`와 `buildDeploymentMix`를 연결하고, `:14`의 `MixPage`가 store를 사용한다. | 권장 구현은 `/mix` 안의 상단 보기 `tab=tca`, `tab=goodput`을 추가하고, 기존 조합 편집 진입을 유지하는 것이다. 이는 신규 제안이며 현행 쿼리 계약이 아니다. Goodput은 TCA 다음 탭으로 둔다. 탭 기본값 변경은 기존 `/mix?s=…`, `/mix?rev=…` 회귀를 포함해 결정한다. 신규 전용 경로를 선택한다면 아래 라우트 등록 항목도 반드시 갱신한다. |
| 검토·승인 | `/report/brief`, `/report`, `/calculations/[runId]/report`; `src/app/report/report-page.tsx:19` `ReportPage`가 현재 입력 보고서를 만들며, `:27`에서 저장한 실행 보고서로 연결한다. 고정 실행 승인은 `src/app/calculations/[runId]/report/stored-report-client.tsx:118`이다. | 현재 계산 보고서와 고정 실행 보고서 모두 TCA 경계·미확인 비용·조건 차이·가정·Goodput 분모를 표시한다. 승인 요청은 확인한 `runId`만 사용한다. 시안 메모 저장을 실제 승인으로 연결하지 않는다. |
| 실적·변경 | 프로젝트가 없으면 `/projects`, 있으면 `/projects/[projectId]/actuals`다(`nav-rail.tsx:229` `stationHref`). 프로젝트 문맥은 `src/app/shell-client.tsx:84`의 `useRouteContext`가 경로 또는 `savedRevision.projectId`에서 얻는다. | `src/app/projects/[projectId]/actuals/actuals-page-client.tsx:60`의 `ActualsPageClient`를 확장한다. 현재 `actuals`와 `changes` 탭을 유지하고(`:67`), 업무 결과·측정 계획·가치 증빙 보기를 추가한다. 현행 청구 읽기 권한이 없는 사용자에게 측정 계획 작성을 허용할지는 신규 권한 계약을 따로 정해야 한다. |

`WORKFLOW_ROUTES`는 `src/presentation/components/nav-rail.tsx:25`에 있고, `NextStepLink`는 `:245`에 있다. 신규 경로를 만들면 주 메뉴 수를 늘리지 않고 해당 `paths`에 추가해야 한다. 또한 `src/app/saved-scenario-services.ts:27`의 `SCENARIO_ROUTES`, `scripts/check-static-routes.mjs:4`의 정적 경로 목록, `test/e2e/layout.spec.ts`의 대상 경로를 함께 갱신해야 한다. `/mix`와 `/hardware`의 하위 보기로 구현하면 기존 경로 경계를 재사용할 수 있다.

## 3. 공통 상태와 URL·저장 경계

| 경계 | 실제 근거 | 구현계획에 포함할 항목 |
| --- | --- | --- |
| 초안·준비 입력·오류 | `src/presentation/state/scenario-store.tsx:36` `ScenarioLoadState`; `:74` `ScenarioStore`; `:137` `ScenarioStoreProvider` | TCA 초안이 불완전해도 기존 워크로드 비교를 막지 않는다. 새 비용 경계가 없는 기존 시나리오는 기존 계산을 유지하고, 전체 TCA는 미산정으로 표시한다. |
| 전체 화면 공통 입력 | `scenario-store.tsx:384` `setScenario`; `:376` `setDecisionDraft`; `:119` `viewOf` | 계산에 영향을 주는 입력과 탭·정렬·행 펼침을 분리한다. 표시 필터가 계산 범위를 변경하는 경우에는 비용 경계 ID를 변경해야 하며, 단순 표시 필터는 계산 해시를 바꾸면 안 된다. 설계 근거는 `02-tca-ledger.md:158`이다. |
| URL 복원·뒤로 이동 | `src/app/scenario-store-client.tsx:38` `LocationObserver`; `scenario-store.tsx:235` `syncLocation` | 직접 링크·새로고침·뒤로 가기에서 탭과 적용 입력을 함께 복원한다. 현재 모델·하드웨어 URL 상태 구현은 `src/app/models/models-page.tsx:58`, `src/app/hardware/hardware-page.tsx:177`에 있다. 새 탭 인자는 명시적인 parser/codec와 상한을 둔다. |
| 공유 문자열 | `src/app/app-services.ts:96` `encodeShareState`; `:105` `buildShareUrl`; `:148` `screenQuery`; `:50` `SCREEN_STATE_PARAMS` | 현재 공유 URL은 `hw`, `mp`만 화면 상태로 보존한다. 새로운 화면 상태를 공유하려면 명시적으로 확장한다. 단순 화면 탭을 `ScenarioInput`에 넣어 개정·계산 해시를 변경하면 안 된다. |
| 저장 개정·브라우저 임시 보관 | `src/app/saved-scenario-services.ts:24` `PENDING_SAVE_KEY`, `:25` `DRAFT_PREFIX`, `:26` `BACKUP_PREFIX`; `:97` `readOwnedInput`; `:106` `writeOwnedInput` | 현재 저장 개정본 초안·충돌 백업은 소유자를 구분한 sessionStorage다. 시안의 브라우저 localStorage를 그대로 이식하면 계정 격리·공유 범위가 달라진다. 신규 민감 원문과 관측 결과를 URL이나 익명 localStorage에 넣지 않는다. |
| 고정 실행과 편집 분리 | `saved-scenario-services.ts:143`의 `readOnly`; `:151`의 경로 확인; `scenario-store.tsx:181` `writeCurrent` | 고정 `/calculations/...`나 프로젝트 페이지 주소에 현재 편집 입력을 덮어쓰지 않는다. `rev`는 저장 개정본, `runId`는 실행을 가리킨다. |
| 변경 여부·복원 | `scenario-store.tsx:334`의 해시 비교·임시 저장; `:474` `adoptRevision`; `:496` `restoreDraft`; `:430` `startComparison`, `:462` `restoreComparison` | 적용 전 미리보기·취소는 원본 보존 비교 흐름을 참고한다. 늦은 응답이 새 입력·다른 계정·다른 프로젝트를 덮어쓰지 않게 request identity를 확인한다. `resetKey` 변경으로 로컬 폼을 재시작하는 기존 계약을 유지한다. |

입력 형식은 현재 `ScenarioInput` 1~6 호환이며, 신규 필드를 사용하지 않으면 구형 의미·해시를 유지한다. 근거는 `src/application/dtos/scenario-input.ts:371`, `:410` `scenarioSchemaVersionOf`, `src/infrastructure/persistence/scenario-schema.ts:318` `SUPPORTED_SCENARIO_VERSIONS`다. UI에서 객체를 새로 조립하는 `scenario-edits.ts`·후보 적용·환율 변경·업무 전환도 신규 필드 보존 시험에 포함해야 한다.

## 4. 근거·수치·접근성의 재사용 지점

- `src/presentation/components/evidence-drawer.tsx:59`의 `EvidenceDrawer`는 `SideDrawer`, 단계별 산식·입력값·환산·계산 기록을 제공한다. 추가 근거를 받는 `children`은 `:50`이다. TCA 비용 행의 포함 관계·배분·원문·수집 시각·버전과 공급 상품의 가격·기술 측정·운영 평가를 구분한 섹션을 연결할 수 있다. 근거 상세의 실제 필드 계약은 `07-uiux-design.md:113`이다.
- `src/presentation/components/scroll-region.tsx:127`의 `ScrollRegion`은 이름 있는 표 스크롤 영역을 제공하고, `:26`의 `useKeyboardScroll`이 넘침에 따른 키보드 초점을 관리한다. 좁은 화면에서 이름·금액·단위를 생략하지 않고 표 안에서만 스크롤하도록 재사용한다.
- `src/presentation/components/platform/platform-tabs.tsx:6`의 `PlatformTabs`는 화살표·Home·End 탐색과 roving tabIndex를 제공한다. 실제 프로젝트 탭은 `ActualsPageClient`의 `role=tabpanel`과 연결한다. URL 동기화는 현재 탭 컴포넌트의 기능이 아니므로 상위 화면에 추가해야 한다.
- 기존 계산 화면은 이전 결과를 보존하면서 현재 요청과 일치하는 오류·계산 상태를 구분한다(`src/presentation/components/mix-builder.tsx:116`, `src/presentation/components/hardware-comparison-screen.tsx:293`). TCA/Goodput도 변경 중인 입력과 이전 금액을 동일 최신 결과처럼 표시하지 않도록 같은 패턴을 적용한다.
- Goodput의 공개 기술 측정과 업무 결과 가정을 구분하며, 0 분모는 ‘산출 불가’, 자료 없음은 ‘자료 미입수’로 표시한다. 작은 양수는 ‘1원 미만’으로 표시하고 결과 건수 정밀도를 별도로 정의한다(`07-uiux-design.md:60`, `:62`, `:135`). 기존 GPU 처리량을 업무 성공률로 곱해 완성된 Goodput으로 표시하면 안 된다.

## 5. CSV·보고서·공유·승인·클라이언트 경계

| 항목 | 현재 구현 | 필수 확장 |
| --- | --- | --- |
| 브라우저 현재 입력 CSV·보고서 | `src/app/shell-client.tsx:18`의 `baseServices`, `src/presentation/components/context-bar.tsx:697`의 `exportCsv`, `src/app/report/report-page.tsx:10`의 `services` | 화면·파일이 같은 계산 실행과 비용 경계를 사용해야 한다. TCA 미산정 상태·부분합 범위·가정·근거·Goodput 분자/분모/단위를 파일에서도 유지한다. |
| 결과 문서 버전 | `src/application/dtos/result-document.ts:22`의 v1/v2; `src/application/mappers/result-document.ts:47`의 `toResultDocument`; `src/infrastructure/persistence/result-document-schema.ts:366`의 판별 스키마; `src/application/engine-version.ts:11`의 구형/신규 엔진 버전 | 새 결과 문서/엔진 버전의 처리 위치를 함께 변경한다. 구형 실행에 현재 근거를 주입하지 않는다. v2만 검사하는 분기(`stored-report.tsx:239`, `public-links.ts:236`, `result-table.ts:37`)를 신규 버전 추가 때 빠뜨리지 않는다. |
| 저장 실행 CSV·JSON | `/api/calculations/[runId]/export`; `src/application/platform/use-cases/calculations/export-stored-run.ts:22` `ExportStoredRun`; `src/application/platform/calculation/result-table.ts:33` `resultTableFromDocument`; `src/presentation/components/platform/stored-report.tsx:87` | 저장 문서만 변환하는 현재 원칙을 유지한다. 최신 가격·현재 엔진을 다시 호출해 같은 runId의 파일을 바꾸지 않는다. |
| 공개 공유 | `src/application/platform/use-cases/sharing/public-links.ts:43` `requirePublicReferences`; `:209` `ViewSharedRevision`; `:272` `ExportSharedRevision` | 현재 계약 단가·조직 환율·비공개 성능 참조는 공개 전 거부한다. 신규 TCA 공수·원가·업무 결과·가치의 파생 금액도 공개 권한 검사를 추가해야 한다. 원문 링크만 숨기고 합계·행 수·근거 상태로 우회 노출하면 안 된다. 발급 뒤 조회·CSV 재검사를 유지한다. |
| 실행 접근 | `src/application/platform/use-cases/calculations/calculation-context.ts:28` `requireRun`은 `calculation.read`를 검사한다. | TCA 파생 자료의 추가 권한을 실행 읽기·보고서·CSV·공유 경로에 일관되게 적용한다. 화면 버튼 숨김만으로 처리하지 않는다. |
| 승인 | `src/application/platform/use-cases/budgets/approve-budget-baseline.ts:25` `ApproveBudgetBaseline`; `:44`의 권한, `:46`의 현재 기준 충돌, `:52`의 승인 가능 실행 검사; `src/application/platform/use-cases/budgets/budget-mappers.ts:48` `snapshotOfRun` | 승인 스냅숏은 현재 `document.selected` 금액을 보관한다. 새 TCA 비용 범위·기준·미확인 조건을 승인 계약에 추가하고, 어느 금액을 승인했는지 명시한다. 예산 승인과 가치 승인 상태는 분리한다(`05-actuals-and-value.md:183`). |
| 실적 읽기·내보내기 | `src/app/projects/[projectId]/actuals/actuals-page-client.tsx:148`의 `billing.read`; `:180` 기간 대응; `:191` 실적 API; `src/application/platform/use-cases/billing/budget-actuals.ts:324` `GetBudgetActuals`, `:390` 이후 fingerprint 구성 | 결과·공수·가치 자료는 기존 청구 행에 혼합하지 않는다. 고정 자료 개정과 비교 범위·기간·통화를 유지하고, CSV가 다른 최신 자료로 바뀌지 않게 기존 fingerprint 충돌 계약을 확장한다(`05-actuals-and-value.md:41`). |
| 브라우저/서버 구성 | `src/infrastructure/config/container.ts:132` `createContainer`; `src/infrastructure/config/server-container.ts:1` `server-only`, `:99` `createServerContainer`; `scripts/check-client-bundle.mjs:7`; `scripts/check-static-routes.mjs:22` | 새 서버 저장소·비공개 자료·수집기는 client import graph에 넣지 않는다. 공개 화면의 초기 번들에 대규모 원장 fixture·스냅숏·차트 라이브러리를 포함하지 않는다. 신규 누출 식별자와 지연 로딩 검사도 추가한다. |

## 6. 실제 시험 파일과 단계별 회귀 사례

아래는 기존 시험을 확장할 위치다. 신규 기능 시험명·파일은 별도로 만들 수 있지만 기존 파일을 신규 TCA 시험이 이미 존재하는 근거로 표시하면 안 된다. 각 단계는 실패하는 핵심 시험을 먼저 작성한 뒤 구현하고, 현재 결과를 보존하는 회귀를 통과시킨다.

| 단계 | 기존 시험·행 근거 | 추가할 핵심 사례 |
| --- | --- | --- |
| TC1 호환·권한 | `test/integration/infrastructure/decision-scenario-contract.test.ts:131`, `:155`, `:202`; `test/unit/application/platform/calculation/decision-result-version.test.ts:40`; `test/unit/presentation/state/saved-scenario-services.test.tsx:57`, `:81`, `:128`; `test/e2e/platform/data-integration-isolation.spec.ts:73`; `test/e2e/platform/cross-organization.spec.ts:8` | 형식 1~6의 해시·금액 유지, 새 필드 보존, 결과/엔진 버전 일치, 신규 경로 저장 복원, 다른 계정 초안 차단, 조직·역할 회수 뒤 응답/CSV/합계 차단, 공개 파생 정보 차단. |
| TC2 근거 | `test/unit/presentation/components/evidence-drawer.test.tsx:31`, `:59`, `:165`; `test/e2e/hardware-apply.spec.ts:121`, `:139`; `test/e2e/report.spec.ts:313` | 사용자 가정·공개 측정·운영 평가의 구분, 포함 관계와 원문·수집 시각·버전, 오래된 자료, 권한 없는 근거, Escape와 호출 초점 복원, 모바일 상세. |
| TC3 TCA | `test/e2e/workloads.spec.ts:64`, `:102`; `test/unit/presentation/state/saved-scenario-store.test.tsx:53`; `test/e2e/new-review.spec.ts:22`; `test/e2e/report.spec.ts:76`, `:132`; `test/e2e/decision-summary.spec.ts:152` | 비용 부분 입력/빈값/음수 공수/잘못된 수치의 기존 값 보존, 확인된 부분합과 전체 미산정, 현금/기간 원가의 별도 조회, 포함 중복 제거, 배분·미배분 합계 보존, 입력 취소, 새로고침·뒤로 가기·CSV·보고서 동일 범위. |
| TC4 공급 후보 | `test/e2e/hardware-draft.spec.ts:3`, `:86`; `test/e2e/hardware-apply.spec.ts:35`, `:93`, `:182`; `test/unit/presentation/view-models/hardware-screen-state.test.ts:8`, `:53` | 지역·기간·네트워크·지원·측정 조건 불일치, 비교 가능 행만 비교, 미확인 공수 유지, 후보 적용 전후 미리보기·취소, 확정 적용의 새 실행 생성, 기존 API/GPU 적용 경로 유지, 가정/공개 평가를 실측 업무 품질로 승격하지 않음. |
| TC5 Goodput | `test/e2e/experiments.spec.ts`; `test/e2e/platform/experiments.spec.ts:79`; `test/unit/presentation/view-models/decimal-text.test.ts`; `test/e2e/layout.spec.ts:1963` | 요청 0·통과율 0·100·음수·100 초과·빈 입력, 작은 양수 단가·소수 결과, 재시도 비용 유지와 고유 결과 분모, 원장 경계 ID 불일치, 계산 중 과거 금액 표지, 가정 초기화·되돌리기, 화면/CSV/고정 보고서 동일 분자·분모. |
| TC6 실적·가치 | `test/unit/presentation/platform/actuals-page-client.test.tsx:94`, `:113`, `:133`, `:146`, `:172`; `test/e2e/platform/budget-actuals.spec.ts:58`; `test/integration/http/billing-actuals.test.ts`; `test/integration/application/platform/billing-actuals.test.ts`; `test/unit/application/mappers/actuals-export.test.ts` | 자료 없음은 0원/0%가 아님, 측정 계획 작성·편집·권한·검증 오류, 비용 기준/기간/업무/통화 불일치, 공통 API 범위만 비교, 자료 변경 충돌, 철회 기준 이력, 가치 목표를 관측·실현으로 승격하지 않음, 예산 승인과 가치 반려 분리. |
| TC7 통합 | `test/e2e/platform/save-flow.spec.ts:33`, `:196`, `:220`, `:265`, `:287`; `test/e2e/platform/budget.spec.ts:12`, `:183`; `test/unit/presentation/platform/stored-report-client.test.tsx:92`, `:118`, `:239`, `:276`, `:299`; `test/e2e/platform/public-links.spec.ts:15`; `test/e2e/platform/publication-refresh.spec.ts:43` | 키보드로 업무→후보→원장→Goodput→저장→고정 보고서→승인→실적 계획을 완료한다. 저장/승인 재시도·충돌·계정 전환·늦은 응답·과거 고정 실행·발행 변경·공개 공유 폐기·CSV 일치를 검증한다. |

시각 회귀는 `test/e2e/layout.spec.ts:12`의 5해상도·2테마·동작 줄이기 검사, `:196`의 좁은 화면, `:2149`의 접근성 검사에 신규 보기들을 추가한다. 인쇄는 `test/e2e/report.spec.ts:159`, `:233`, `:464`를 확장하고, 인증된 캡처는 `test/e2e/platform/verification-captures.spec.ts:11`, 예산 캡처는 `test/e2e/platform/budget.spec.ts:217`을 확장한다. 320px, 긴 공백 없는 업무명, 큰 금액, 화면 200% 확대, 폼 오류, 권한 없음, 로딩, 실패 후 재시도, 스크롤 후 초점 복원을 명시적으로 포함한다. 시안은 화면 낭독기·200% 확대 검증을 완료하지 않았다(`07-uiux-design.md:133`).

실행 명령은 `package.json:28`의 `pnpm test:e2e`, `:29`의 `pnpm test:e2e:platform`, `:36`의 `pnpm check:static`이다. 일반 시험 설정은 `playwright.config.ts:13`, 플랫폼 설정은 `playwright.platform.config.ts:27`이다. 플랫폼 시험은 사용자가 준비한 별도 로컬 환경과 시험 계정을 사용하는 기존 조건을 유지하며 이 조사에서 실행하지 않았다.

## 7. 남은 작은 UI 문제 2개도 구현 범위에 포함

1. **초기화 되돌리기**: 설계가 남긴 미해결 항목은 시안 초기화의 되돌리기다(`07-uiux-design.md:137`). 제품에서는 현재 편집 입력·측정 계획·메모 중 초기화 범위를 명시하고, 직전 상태를 1회 복원하는 로컬 편집 동작을 설계한다. 저장한 개정·고정 실행·승인·서버 계획을 삭제하는 동작으로 확장하지 않는다. 초기화→되돌리기, 초기화→재편집, 계정/프로젝트 전환, 새로고침 후 안내 범위를 시험한다. 현재 원본 보존 비교 흐름은 `scenario-store.tsx:430`을 참고할 수 있으나, 해당 메서드가 초기화 undo를 이미 제공한다고 보고하면 안 된다.
2. **비용 입력 완료 뒤 버튼 문구**: 미입력 상태는 ‘비용 가정 입력’, 일부 입력은 ‘남은 비용 가정 입력’, 전체 입력 뒤는 ‘비용 가정 수정’처럼 실제 행 상태에 맞춰 표시한다. 이는 현행 제품에 존재하는 문구라는 설명이 아니라 구현 제안이다. 표시 금액이 계산돼도 가정이라는 근거 상태를 유지하며, 키보드 초점·접근 가능한 이름·부분 입력 상태를 함께 시험한다. 설계 근거는 `07-uiux-design.md:48`, `:137`이다.

## 8. 구현계획에 먼저 명시할 미결 사항

새 `/tca`·`/providers` 경로를 확정한 운영 설계는 조사 문서에 없다. 따라서 기존 `/mix`·`/hardware`의 하위 보기 사용을 기본 제안으로 기록하고, 실제 경로·탭 URL·기본 보기를 TC1에서 고정해야 한다. 또한 측정 계획을 승인 예산 이전에 저장할 수 있는지, 계획 쓰기 권한을 청구 읽기와 어떻게 분리할지, TCA 승인에서 불완전 비용을 어떤 조건으로 허용할지는 API·권한 계약과 함께 명시해야 한다. 이는 브라우저 추가 조사 없이도 현재 설계와 코드 사이에서 확인되는 구현 결정 항목이다.
