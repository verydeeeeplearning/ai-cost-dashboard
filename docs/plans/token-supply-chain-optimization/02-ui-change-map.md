# Token Supply Chain UI 변경 지도와 구현 계획

2026-10-13 작성. 설계 개정2의 핵심9·표현7·신규 API4·planned AC64/retired16을 따릅니다. **모든 작업은 planned이며 구현/시험 결과가 아닙니다.** 원본은 [범위 수정](../../design/token-supply-chain-optimization/09-enterprise-scope-reduction.md), [화면 계약](../../design/token-supply-chain-optimization/02-screen-and-interaction-design.md), [수용 기준](../../design/token-supply-chain-optimization/acceptance.json)입니다.

확인 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 경로 접두어 A=`src/app/enterprise`, P=`src/presentation/enterprise`, C=`src/presentation/components`, I=`src/infrastructure/api-client`, D=`src/application/enterprise/dtos`, T=`test/unit/presentation/enterprise`입니다. 경로는 접두어+파일명입니다.
## 1. 현행 연결과 보존할 경계

PUBLIC은 Main 세 화면을 사용합니다. `A/public-analysis-services.ts`의 whitelist/credentials omit/public scope를 유지하고 회사 API는 분리합니다. mp/hw/source/tab은 조회 상태입니다.

`D/decision-workspace.ts`는 version 1, 기존 상세는 G03/G04, `A/decision-workspace-analysis.tsx`의 종류는 cost_graphs/sensitivity입니다. 새 TSO 결과는 명시 버전 fragment로 추가하고 기존 번호/enum을 다른 의미로 쓰지 않습니다. PageClient의 현재 permissions·identityKey 재생성, customer의 EnterpriseCustomerPage 분기와 로그인 합성 demo scope를 유지합니다. slug demo를 API UUID로 보내지 않습니다.

## 2. 화면·route·현재 파일 지도

route 기준은 `/enterprise/[organizationId]`이며 각 route의 실제 page는 `A/[organizationId]/.../page.tsx`입니다. URL은 유지합니다. X01은 공유 제약 안건에서, EVIDENCE는 상세로 사용합니다.

| 책임·route | 기존 page/client/screen | 현재 reader·입력과 예정 변경 |
| --- | --- | --- |
| PUBLIC `/analysis` | `A/[organizationId]/analysis/page.tsx`, `A/public-analysis-client.tsx`, `A/public-analysis-services.ts`; `C/model-performance-screen.tsx`, `C/hardware-comparison-screen.tsx`, `C/catalog-screen.tsx` | 고정 공개 snapshot/release·참고 ScenarioInput. 읽기 선택→회사 preview→초안 저장 추가. |
| D01 `/decision-home` | `A/decision-home-page-client.tsx`, `A/decision-home-client.tsx`, `P/decision-home-screen.tsx` | `I/decision-home-api-client.ts`의 read/detail/manage와 기존 work item DTO. 고정 pin 변경 원인/영향/다음 안건 목록 보강. |
| D02 `/decision-cases/[caseId]/workspace` | `A/decision-workspace-page-client.tsx`, `A/decision-workspace-client.tsx`, `P/decision-workspace-screen.tsx`, `A/decision-workspace-analysis.tsx` | `I/decision-workspace-api-client.ts`, `I/decision-analysis-api-client.ts`, `D/decision-workspace.ts`. versioned 비교/등록 결과/정책/원가 연결. |
| D03 `/decision-cases/[caseId]/review` | `A/decision-review-page-client.tsx`, `A/decision-review-client.tsx`, `P/decision-review-screen.tsx`; `A/decision-workspace-record.tsx`, `A/decision-workspace-review-requests.tsx`, `A/decision-investment-commands.tsx` | `I/decision-review-view-api-client.ts`, `D/decision-review.ts`. 고정 ID/fingerprint/actions→기존 검토/선택/한도/예산. |
| X01 `/portfolios/[portfolioId]/decision` | `A/[organizationId]/portfolios/[portfolioId]/decision/page.tsx`, `A/decision-portfolio-page-client.tsx`, `A/decision-portfolio-client.tsx`, `P/decision-portfolio-screen.tsx` | `I/decision-portfolio-api-client.ts`, `D/decision-portfolio.ts`. 기존 조합/sharedroot/현금·자원·필수 인력/고정 선택 재사용. `/portfolios/[portfolioId]`의 demo redirect도 보존합니다. |
| D04 `/decision-cases/[caseId]/follow-up` | `A/decision-followup-page-client.tsx`, `A/decision-followup-client.tsx`, `P/decision-followup-screen.tsx` | `I/decision-followup-view-api-client.ts`, `D/decision-followup.ts`와 comparison DTO. decisionRecordId/configuration/적용 범위/동일 cohort joint·비용 연결. |
| EVIDENCE 별도 필수 route 없음 | `P/decision-workspace-screen.tsx`의 DecisionWorkspaceDetail, `P/decision-analysis-graphs.tsx`, `C/side-drawer.tsx` | 현재 권리로 같은 evaluation/revision/item의 typed 근거 조회·초점 복원. |

## 3. 변경 작업과 상태·다음 행동

모든 작업은 planned입니다. 서버의 Decimal 원값/단위·비용 상태·직접 joint·적격성/actions를 표시하며 UI에서 원가·확률·순위를 재계산하지 않습니다.

| 작업·단계 | 화면·자료·다음 행동 | 보호할 상태·현재 기준 | 기존 시험(T 접두어) |
| --- | --- | --- | --- |
| UI-01 / DP1 | D02의 업무/정책 별도 열·등록 평가·표본·누락. 기존 outcome kind=requirement와 measurement/fact/evidence binding 사용. 미확인은 확인 조건·담당 또는 제한된 고정으로 연결 | 불가/unknown/해당 평가 확인 구분. 새 pack/holdout 운영 UI 없음. A001~008/A018/A020/A049~052 | `decision-workspace-screen.test.tsx` |
| UI-02 / DP1 | F07의 모든 시도·검색/tool·검수·cache/reasoning·credit/대사 비용을 공통 표로 통합. 원장 상세·검토안 고정으로 연결 | 집계만 있어도 비용/직접 joint 범위의 단위 원가 제공. 원인 분해만 partial. 중복 합산 금지. A025~031/A074 | `decision-workspace-model-costs.test.tsx`, `decision-analysis-graphs.test.tsx` |
| UI-03 / DP2 | PUBLIC 고정 모델/endpoint·GPU recipe/가격을 허용 업무·안건으로 전달. 조건 차이 확인→N01 preview→명시 N02 저장 | 필터/선택은 무쓰기. 현재 권리·개정/편집 권한 재검사. 실패/409에도 선택 보존. A009~012/A065~069 | `public-analysis-client.test.tsx`, `public-analysis-services.test.ts` |
| UI-04 / DP2 | D02 비교표→필수 위반/unknown→변수→저장/분석/고정. N06 typed job과 N07 receipt의 evaluation/fingerprint로 D03 이동 | 편집 조건/이전 결과 구분. 새 계산 전 옛 결과 고정 금지. 취소·실패·늦은 완료의 scope/hash/요청 세대 확인. A012/A067/A070/A072/A073 | `decision-workspace-analysis.test.tsx` |
| UI-05 / DP2 | D01 고정 pin 변경·원인·영향·담당/기한 목록과 D03 고정 평가/명령 연결. 기존 알림·검토/선택/투자/예산 사용 | 읽음≠처리 완료, 공개 갱신 전체 알림 없음. 현재 action·고정 대상·통화/basis/한도 재확인. A047/A053~056 | `decision-home-client.test.tsx`, `decision-header-tools.test.tsx`, `decision-investment-commands.test.tsx` |
| UI-06 / DP3 | 관련 용량 안건의 수요·필요/확보/부족·선언 공급안·GPU/TCA·전력·약정/현금. 공유 제약은 기존 X01로 연결 | 평균/peak≠p99/배정. 정수 칩·국내 요금 partial·임대 전력·FX·잔여 의무·기간 원가/현금 구분. A033~039/A041~048 | `decision-workspace-gpu.test.tsx`, `decision-workspace-electricity.test.tsx`, `decision-portfolio-client.test.tsx` |
| UI-07 / DP3 | D04 고정 configuration·실제 적용/부분 적용·같은 cohort joint/채택·누락/청구 지연·공수/현금→유지/확대/변경 새 안건 | 승인/계획/호출≠적용. expected 불변·비교 조건 차이·정정 유지, 자동 인과 ROI 없음. A057~060/A074/A076 | `decision-followup-client.test.tsx`, `decision-followup-screen.test.tsx` |

## 4. 공개 선택 caller와 Main 회귀

ModelPerformanceScreen의 onStateChange는 URL 상태입니다. adoptPerformance/applyApiCandidate/onScenarioChange/onComparisonChange, Hardware의 applyHardwareOption/onScenarioChange, Catalog의 vendorChoice 콜백은 Main 입력/조합 변경입니다. 이를 N01/N02로 교체하지 않습니다.

**신규 제안:** 공통 화면에 선택적 읽기 이벤트(예: onEvidenceSelection)를 제공해 model_endpoint/gpu_recipe의 고정 참조·조건을 부모로 보냅니다. 모델 ID만으로 endpoint/price/offer를 확정하지 않습니다. PUBLIC 부모의 **제안** `A/public-evidence-transfer.tsx`에서 허용 업무/안건을 선택하고 별도 인증 PlatformApiClient로 N01/N02를 호출합니다. 공개 fetcher에 회사 쓰기를 추가하지 않습니다. 공용 DTO/client 이름은 API 담당과 확정합니다.

한 선택 클릭은 이벤트 한 번, 명시 저장은 N02 한 번입니다. 렌더/effect·지표/정렬/범례 변경으로 저장하지 않습니다. 옛 source callback은 무시하며 Main은 새 prop을 생략합니다. 회귀 호출자는 `src/app/models/models-page.tsx`, `src/app/hardware/hardware-page.tsx`, `src/app/catalog/catalog-page.tsx`입니다. 기존 `test/unit/presentation/components/model-performance-screen.test.tsx`, `hardware-comparison-screen.test.tsx`(같은 폴더), `test/unit/presentation/vendor-price-table.test.tsx`, `test/e2e/model-performance.spec.ts`, `test/e2e/hardware-apply.spec.ts`에 1회 이벤트·무쓰기·기존 적용을 대사합니다.

## 5. 표현·스타일·출력 재사용

기존 여섯 표현은 Workspace G03 비용/G04 품질, AnalysisGraphs G01 추이/G02 워터폴/G05 민감도, Review G06 지급입니다. TSO 번호와 합치지 않습니다. TSO-G01은 Main 공개 표현, G02는 적격성 표, G07은 원가/워터폴, G09는 용량/부하, G11은 공급 방식/기존 민감도, G12는 지급, G15는 결과/관측 표입니다. 필요한 그래프 또는 동등한 표를 사용합니다.

`P/decision-analysis-graphs.tsx`의 Figure/표·onCheckAccess, Workspace의 CostValueCell/Detail과 Review 지급 표현을 재사용합니다. 기존 props와 새 fragment 의미가 다르면 **제안** `A/decision-supply-chain-comparison.tsx`에서 공통 표를 쓰고 기존 cost_graphs/sensitivity는 유지합니다.

스타일은 `P/enterprise-shell.tsx`·`enterprise-shell.module.css`·`acp-decision-review.module.css`·`decision-workspace.module.css`·`decision-analysis-graphs.module.css`·`decision-portfolio-screen.module.css`·`screens.module.css`, `C/period-cost-chart.module.css`·`acp-theme.ts`·`acp-header-tools.tsx`를 재사용합니다(각 목록은 같은 P/C 폴더). Main ECharts·Enterprise SVG/표·기존 테마를 유지합니다.

출력은 `A/decision-csv-download.tsx`, `I/enterprise-derived-csv-api-client.ts`, `I/enterprise-review-export-api-client.ts`, `A/server/server-review-output-client.tsx`, `P/frozen-server-review-report.tsx`와 기존 `src/app/api/organizations/[organizationId]/enterprise/reviews/[reportKind]/[runId]/print/route.ts`를 재사용합니다. 인증·취소·고정 hash/헤더·현재 출력 권리를 확인합니다. synthetic-server의 localSyntheticToken을 로그인 화면에 가져오지 않으며 새 report reader가 준비되기 전 DOM으로 제한 값을 인쇄하지 않습니다.

## 6. API 선행 조건과 파일 소유권

| 경계 | 서버/계약 선행 | UI 소유·충돌 처리 |
| --- | --- | --- |
| 선택 전달 | typed union·N01 hash/차이/unknown·N02 멱등/CAS/개정 | 공통 세 화면 선택 prop/PUBLIC은 UI 한 명이 통합. Main 회귀 포함 |
| 비교/고정 | versioned fragment·직접 joint/원가·N06 status/receipt·N07 evaluation/fingerprint/actions | DTO/codec/API client는 계약 담당, D02 Client/Screen/Analysis는 UI 담당. fixture 확정 뒤 연결 |
| 승인/관측/출력 | 현재 action·고정 pin 영향·같은 cohort/configuration·권리 projection | 기존 D01/D03/D04/X01 reader 사용. 새 역할/optimizer/효과 계산 없음 |
| 셸/fixture | 테마·권한 context·새 payload | shell/header/theme/공통 fixture는 통합 한 명 소유, 화면별 파일/시험은 담당 소유. 미커밋 변경 보존 |

PageGate·현재 permissions/identityKey/capability를 재사용합니다. 예산/출처 권한은 별도이며 고객/환경 설정은 활성화하지 않습니다. AbortController·scope/개정으로 옛 응답을 막고 401/403/404는 상세/파생값을 비웁니다. 409는 차이/재조회/새 초안, 결과 불명은 같은 멱등 key 상태를 확인합니다. drawer/guide/theme는 편집값·대상·조회 위치를 보존합니다.

## 7. 브라우저 여정과 완료 증거

**제안** `test/e2e/token-supply-chain-ui/flows.spec.ts`는 기존 Playwright/로그인 합성 context를 재사용합니다. 후속 검증 여정입니다.

| 여정 | 행동·실패 경계 | 기존 시험 |
| --- | --- | --- |
| 공개→고정→D03 | 선택·회사 조건 차이·무쓰기 preview·명시 저장·고정/fingerprint 재조회; source/중복 클릭/409/늦은 응답 | `T/public-analysis-client.test.tsx`, `T/decision-workspace-client.test.tsx`, `T/decision-review-page.test.tsx` |
| 원가/공급 | 불합격·unknown·joint0·집계/상세 partial·정수 GPU/전력·약정 cash/X01 한도 | `test/e2e/enterprise-ui-v6v7/public-api-candidates.spec.ts`, `tca-lineage.spec.ts`(같은 폴더) |
| 권한/적용/출력 | 조직/권리 회수·CSV/print/cache·승인/applied·cohort/정정/TTL | `test/e2e/enterprise-evidence-followup/security.spec.ts`, `test/e2e/enterprise-ui-exports/exports.spec.ts` |
| 접근성/Main | 320/390px·200%·키보드/Escape/초점·표 fallback·양 테마/인쇄·Main 적용/URL | `test/e2e/enterprise-ui-v6v7/keyboard-fields.spec.ts`, `native-zoom.spec.ts`(같은 폴더); `test/unit/presentation/components/side-drawer.test.tsx`, `chart-theme.test.tsx`, `chart-theme-adapters.test.tsx`(같은 폴더) |

DP4는 공통 A065~080과 파일·fixture/manifest·API 원값·브라우저 관찰·잔여 제한을 대사합니다. DAG/RAG 튜닝/곡선/scheduler/minimax/검증 계획 UI는 범위 밖입니다. 제품 코드·시험·빌드·브라우저·서버·DB·고객 연결·push는 실행하지 않았으며 고객 과업·효과도 미검증입니다.
