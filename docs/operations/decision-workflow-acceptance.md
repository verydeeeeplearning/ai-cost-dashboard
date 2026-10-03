# 의사결정 흐름 수용 기준 검증

- 기준일: 2026-10-03이다. DW7-1 시작 HEAD는 `7dfc794`, 최신 검증한 제품 코드·시험은 `20dcdd4`다. 이후 기록 커밋은 제품 코드를 바꾸지 않는다.
- 원본: [실행 계획 12절](../plans/PLAN_decision-workflow.md#12-설계-수용-기준의-작업테스트-매핑), [상세 설계](../design/DESIGN_decision-workflow.md)다.
- 범위: UX 12개·CA 16개·SV 14개·QA 9개·MD 24개, 합계 75개다. 자동 시험과 실제 사용자·운영 확인은 별도로 기록한다.
- 본표의 최종 상태는 전체 커버리지·일반/인증 E2E와 DW7의 독립 계산·사용자 여정·화면 검증을 합친 자동 증거다. 실제 AA 무료 호출·운영 활성화/발행을 완료했다. QA07·QA08·QA09는 2026-10-03 사용자 요청으로 보류하며 실제 사용자 확인을 자동 시험으로 대체하지 않는다.

## 재현 명령과 자료

최신 분석 도구 정리의 증거는 제품 코드 `20dcdd4`의 `.data/dw-analysis-nav-{coverage,e2e,platform,http-e2e}.log`다. 공통 품질 명령 11개, 499개 파일·5,194개 시험, 일반 E2E 251개·플랫폼 E2E 46개·고정 HTTP 2개를 통과했다. 주 메뉴 6개와 분석 도구 5개의 경로 교집합이 없고 기존 시나리오/저장/공유 문맥을 보존하는 것을 확인했다. 아래 이전 실행은 당시 증거로 보존한다.

최신 실적 메뉴 보완의 V12·E12·P12·H12는 `.data/dw-actuals-nav-{coverage,e2e,platform,http-e2e}.log`다. 499개 파일·5,193개 시험, 일반 E2E 250개, 플랫폼 E2E 46개와 고정 HTTP 2개를 통과했으며 공통 품질 명령 11개도 통과했다. 메뉴·공통 문맥·인증 메뉴의 프로젝트 미선택/현재 프로젝트/이전 개정 우선순위를 단위 시험으로 확인했다. 실제 클릭은 `test/e2e/platform/public-pages.spec.ts`의 방문자 로그인 안내와 `budget-actuals.spec.ts`의 해당 프로젝트 실적 조회·기간 지정·내보내기로 검증했다. `output/playwright/dw-actuals-nav-production.png`는 실제 운영의 익명 메뉴 이동 확인이다. 아래 V10 등은 앞선 코드의 단계별 증거로 보존한다.

최신 빈 그래프 보완의 V10·E10·P10·H10은 `.data/dw-graph-{coverage,e2e,platform,http-e2e}.log`다. 498개 파일·5,186개 시험, 일반 E2E 250개, 플랫폼 E2E 45개와 고정 HTTP 2개를 통과했으며 공통 품질 명령 11개도 통과했다. `test/unit/presentation/components/model-performance-screen.test.tsx`의 입력 부족·검색 복원·양수 단가 부족 반례와 `test/e2e/model-performance.spec.ts`의 GPQA 빈 초안을 확인했다. `output/playwright/dw-graph-{empty,ready,production}.png`에서 입력 안내·실제 산점도·운영 안내를 직접 확인했다. 수요·가격·성능의 누락을 0이나 예시로 대체하지 않는다. 아래 V9 등은 앞선 코드의 단계별 증거로 보존한다.

최신 실행 V9·E9·P9·H9는 제품 코드 `ab9c0ee`의 `.data/dw-data-reader-gate-{coverage,e2e,platform,http-e2e}.log`다. 각각 498개 파일·5,184개 시험, 일반 E2E 249개, 플랫폼 E2E 45개와 고정 HTTP 2개를 통과했다. 공통 품질 명령 11개도 같은 코드에서 통과했다. 실제 무료 수집·검토 발행과 운영 HTTP 24개·브라우저 4개 화면·DB 읽기 보존 대조는 [데이터 운영 기록](decision-workflow-data-activation.md)과 `.data/dw-data-final-{db,http,browser}.json`을 따른다. 아래 V8 등은 변경 전의 단계별 증거로 보존한다.

최종 실행 V8은 `pnpm test:coverage`의 498개 파일·5,180개이며 `.data/dw7-final-coverage.log`다. E8은 `pnpm test:e2e`의 249개이며 `.data/dw7-final-e2e.log`, P8은 원래 구성의 `pnpm test:e2e:platform` 45개이며 `.data/dw7-final-platform.log`다. H8은 아래 H6과 같은 고정 HTTP 명령을 최종 코드에서 실행한 `.data/dw7-final-http-e2e.log`다. 일반 E2E의 HTTP 조건부 2개를 누락 통과로 계산하지 않는다. 앞선 실행은 반례와 단계별 증거로 보존한다.

| 실행 | 명령과 증거                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 고정 자료                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| V6   | `pnpm test:coverage`: 498개 파일·5,175개 통과, `.data/dw6-7-coverage-final.log`다.                                                                                                                                                                                                                                                                                                                                                                                                          | 각 시험의 기존 합성 자료·로컬 PGlite, 배포 JSON 원문이다. 운영 DB를 사용하지 않는다.                                     |
| E6   | `pnpm test:e2e`: 248개 통과, `.data/dw6-7-e2e.log`다.                                                                                                                                                                                                                                                                                                                                                                                                                                       | 새 브라우저 문맥, 기존 공개 번들, 명시 예시 주소다.                                                                      |
| P6   | `pnpm test:e2e:platform`: 44개 통과, `.data/dw6-7-platform-e2e.log`다.                                                                                                                                                                                                                                                                                                                                                                                                                      | `.env.platform.local`의 기존 시험 사용자와 매 실행 초기화하는 로컬 DB다. 비밀 값은 기록하지 않는다.                      |
| H6   | PowerShell에서 `$env:DECISION_HTTP_E2E='1'; pnpm test:e2e test/e2e/api-candidate.spec.ts --workers=1`: 2개 통과, `.data/dw6-7-http-e2e.log`다.                                                                                                                                                                                                                                                                                                                                              | `test/support/decision-browser-data.ts`의 검증한 형식 3 릴리스·형식 2 성능이다. HTTP 모드 3102에서만 사용한다.           |
| V7   | `pnpm exec vitest run test/integration/db/catalog-publication.test.ts test/integration/infrastructure/decision-scenario-contract.test.ts test/integration/infrastructure/result-document-schema.test.ts test/unit/application/scenario/adopted-mix-evaluation.test.ts test/unit/application/scenario/model-performance-references.test.ts test/unit/application/platform/catalog/normalize-model-rows.test.ts test/integration/infrastructure/http-model-performance-repository.test.ts`다. | `.data/dw7-1-regression.log`에서 7개 파일·85개가 통과했다. 아래 표의 독립 산술·신규 모델 승인·변형·ID 불일치를 포함한다. |

독립 산술 표본은 `adopted-mix-evaluation.test.ts`의 **계획의 1400→720→504→252달러 표본을 실제 조합 가격으로 계산하고 반복 보고·JSON·CSV에 보존한다**다. 한 달, 원본 입력 100M·출력 20M, A 입력/출력 10/20, B 2/4, 캐시 읽기 A/B 1/0.2, 실제 배치 개정 5/10/0.5와 1/2/0.1을 사용한다. A는 flagship, B는 balanced이며 업무 요구는 basic이다. 따라서 기존 하위 등급 라우팅 규칙과 두 모델의 업무 적합성을 함께 만족한다. 최종 기대값은 계산 구현에서 생성하지 않고 1,400·720·504·252로 고정한다. 원본 수요·기준 1,400은 유지하고 매 단계 두 번 계산·보고·JSON 복원·CSV를 확인한다.

추가 검증의 초기 실패는 잘못된 시험 준비의 필드·타입 때문이었다. 제품 결함의 RED로 기록하지 않는다. DW7-1에서 기존 제품 코드를 수정할 결함은 아직 확인하지 않았다.

## 소유 시험

아래 약칭은 이 문서에서만 쓰며 시험 실행을 위한 새 프레임워크가 아니다. 다른 목적의 fixture를 섞지 않는다.

| 약칭         | 실제 파일·고정 fixture                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 새검토       | `test/e2e/new-review.spec.ts`, 새 브라우저·명시 입력이다.                                                                                                                                   |
| 업무         | `test/e2e/workloads.spec.ts`, 빈 초안·명시 참고값이다.                                                                                                                                      |
| GPU초안      | `test/e2e/hardware-draft.spec.ts`, 고정 곡선·아시아 가격이다.                                                                                                                               |
| 모델UI       | `test/e2e/model-performance.spec.ts`, 기존 성능 자료와 URL 보기 상태다.                                                                                                                     |
| 상태         | `test/unit/presentation/state/scenario-store.test.tsx`, 지연 Promise·주입 입력이다.                                                                                                         |
| 저장문맥     | `test/unit/presentation/state/saved-scenario-services.test.tsx`, 저장 개정/프로젝트 참조다.                                                                                                 |
| 개별API      | `test/unit/application/use-cases/apply-api-candidate.test.ts`, `test/support/concrete-api.ts`와 합성 목록이다.                                                                              |
| API가격      | `test/unit/application/scenario/concrete-api-options.test.ts`, 실제 소유자·조건별 PriceRevision이다.                                                                                        |
| 후보HTTP     | `test/e2e/api-candidate.spec.ts`, `test/support/decision-browser-data.ts`다.                                                                                                                |
| 채택계산     | `test/unit/application/scenario/adopted-mix-evaluation.test.ts`, 원본 수요와 독립 산술이다.                                                                                                 |
| 채택제한     | `test/unit/application/scenario/adopted-policy-limits.test.ts`, 실제 캐시/배치 개정·측정 GPU 곡선이다.                                                                                      |
| 채택명령     | `test/unit/application/use-cases/adopt-improvements.test.ts`, 원본 입력·binding 해시다.                                                                                                     |
| 채택미리보기 | `test/unit/application/use-cases/adopted-optimization-preview.test.ts`, 현재 채택 입력과 추가 규칙이다.                                                                                     |
| 채택여정     | `test/e2e/experiments.spec.ts`, 브라우저 저장·재조회·결과 파일이다.                                                                                                                         |
| 인증채택     | `test/e2e/platform/experiments.spec.ts`, PARITY_SCENARIOS·실제 로컬 저장/승인이다.                                                                                                          |
| 비교근거     | `test/unit/application/platform/calculation/decision-comparison-basis.test.ts`, 수요·선택·가격·가정의 독립 해시다.                                                                          |
| 고정계산     | `test/unit/application/platform/use-cases/calculations/calculations.test.ts`, 저장 개정·동일 개정의 실행이다.                                                                               |
| 인증가격     | `test/e2e/platform/price-refresh.spec.ts`, 고정 원본과 새 가격 릴리스다.                                                                                                                    |
| 인증예산     | `test/e2e/platform/budget.spec.ts`, 분리한 로컬 조직·편집자·승인자다.                                                                                                                       |
| 예산HTTP     | `test/integration/http/budgets.test.ts`, 기대 baseline·멱등 재전송·역할이다.                                                                                                                |
| 고정보고UI   | `test/unit/presentation/platform/stored-report-client.test.tsx`, 실제 보고 DTO·늦은 응답이다.                                                                                               |
| 저장충돌     | `test/e2e/platform/save-flow.spec.ts`, 두 편집자의 동일 개정과 CAS다.                                                                                                                       |
| 실적도메인   | `test/unit/domain/platform/billing/budget-actuals.test.ts`, 명시 기간·0/null·부분/진행 중이다.                                                                                              |
| 실적HTTP     | `test/integration/http/billing-actuals.test.ts`, 같은 읽기 자료·수정 배치·자료 지문이다.                                                                                                    |
| 실적UI       | `test/unit/presentation/platform/actuals-page-client.test.tsx`, 고정 baselineId·계정/권한/대상 변경이다.                                                                                    |
| 인증실적     | `test/e2e/platform/budget-actuals.spec.ts`, CSV·매핑·명시 기간·수정/철회 예산이다.                                                                                                          |
| 격리         | `test/e2e/platform/data-integration-isolation.spec.ts`, 두 조직·권한 회수·계약/환율이다.                                                                                                    |
| 입력계약     | `test/integration/infrastructure/decision-scenario-contract.test.ts`, JSON·공용 HTTP parser·로컬 저장·URL codec다.                                                                          |
| 결과계약     | `test/integration/infrastructure/result-document-schema.test.ts`, 실제 생성 문서 1/2와 변조 반례다.                                                                                         |
| 골든         | `test/integration/db/calculation-golden.test.ts`, `test/integration/db/calculation-parity.test.ts`, `test/unit/application/scenario/prepare-scenario-golden.test.ts`, 기존 고정 기대값이다. |
| 화면         | `test/e2e/layout.spec.ts`, `test/e2e/report.spec.ts`, 기존 화면·A4 PDF다.                                                                                                                   |
| 발견         | `test/unit/application/platform/ingestion/execute-run.test.ts`, 원문 모델·페이지 완결성·보류 사유다.                                                                                        |
| 목록3        | `test/integration/infrastructure/model-catalog-v3.test.ts`, 0 단가·미확인 메타데이터·잘못된 개정이다.                                                                                       |
| 원자발행     | `test/integration/db/catalog-publication.test.ts`, 새 모델·대응·대안·가격·manifest·DB/HTTP이다.                                                                                             |
| 모델평가     | `test/unit/application/use-cases/compare-model-performance.test.ts`, 지표 누락·가격 없음·성능 있는 모델이다.                                                                                |
| 변형         | `test/unit/application/platform/catalog/normalize-model-rows.test.ts`, 같은 이름의 preview/날짜/latest/thinking·채널이다.                                                                   |
| 무료가격     | `test/unit/infrastructure/ingestion/openrouter-connector.test.ts`, 무료 모델 목록·가격 fixture다.                                                                                           |
| 발견HTTP     | `test/integration/http/model-discovery-ingestion.test.ts`, Epoch ZIP·모델/성능 후보·원문 해시다.                                                                                            |
| AA           | `test/unit/infrastructure/ingestion/artificial-analysis-free.test.ts`, 무료 응답 fixture·필드 없음·미설정 키·429/4xx다.                                                                     |
| 고정성능     | `test/unit/application/scenario/model-performance-references.test.ts`, 고정 ID/지표/hash·조직 문맥이다.                                                                                     |
| 성능HTTP     | `test/integration/infrastructure/http-model-performance-repository.test.ts`, 실제 형식 2 문서·status·scope·ID다.                                                                            |
| 자료상태     | `test/unit/domain/platform/catalog/model-data-health.test.ts`, 완전 성공 3회 누락·종료·연결률이다.                                                                                          |
| 현재자료     | `test/unit/presentation/state/current-data-watch.test.tsx`, 동일 가격/새 성능·지연 응답이다.                                                                                                |
| 성능버전     | `test/unit/infrastructure/ingestion/epoch-versioned-snapshot.test.ts`, 동일/변경 원문·파서·모델 개정이다.                                                                                   |

## 75개 기준별 증거와 남은 확인

| 기준 | 소유 시험·검증하는 실제 경계                                                        | 자동 실행·남은 확인                                                               |
| ---- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| UX01 | 새검토: 빈 홈·6메뉴·직접 분석 진입 안내다.                                          | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX02 | 업무: 일부 필드가 빈칸이며 잘못된 0으로 채우지 않는다.                              | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX03 | 업무: 참고값은 명시 행동으로 적용한다.                                              | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX04 | 업무: 선택·기준 없이 수요를 가진 후보 화면으로 이동한다.                            | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX05 | GPU초안: 업무 문맥·지역·곡선·운영점을 유지한다.                                     | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX06 | 모델UI: 지표/축/정렬은 URL 보기 상태이고 견적을 바꾸지 않는다.                      | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX07 | 상태: rev/s 우선순위·보기 상태·이전 응답을 검사한다.                                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX08 | 상태: 늦은 A 계산이 B 입력을 덮어쓰지 않는다.                                       | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX09 | 후보HTTP: 기준 변경 취소 후 원본 s가 같다.                                          | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX10 | 저장문맥: 프로젝트 진입 URL에 이전 s/rev가 없다.                                    | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX11 | 업무·개별API: 최초 기준 없이 후보만 계산한다.                                       | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| UX12 | 상태: 탭 문맥 초안을 보존하고 새로고침에서 예시를 생성하지 않는다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA01 | API가격: 업무 A 공급 가격 변경이 다른 업무/기준/원본 소유자를 바꾸지 않는다.        | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA02 | GPU초안·API가격: 지역·조건별 개정을 사용한다.                                       | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA03 | 개별API: 묶음 가격만 있는 모델은 개별 가격으로 적용하지 않는다.                     | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA04 | API가격: 모델/소유자/조직이 다른 가격을 거부한다.                                   | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA05 | 채택계산: 실제 조합 가격·원래 업무/기간 합계와 1400→720→504→252다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA06 | 채택계산: 같은 입력을 반복 평가해 문맥 축소 1회만 반영한다.                         | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA07 | 채택제한: batch cache 가격 없음은 unknown이고 개정 보완 때만 계산한다.              | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA08 | 채택제한: 측정 가동률 0.85를 원본으로 0.75로 1회 환산한다.                          | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA09 | 채택제한: 하위 품질 영향이 조건부 사유에 남는다.                                    | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA10 | 채택미리보기·인증채택: experiments만으로 원본 일반 결과를 바꾸지 않는다.            | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA11 | 채택명령: binding 뒤 수요/단가/규칙 변경을 거부한다.                                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA12 | 채택여정·인증채택: 저장 전 편집→채택→보고/파일→같은 실행 승인이다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA13 | 채택계산: selected와 baseline 평가 역할이 다르고 기준 금액은 원본이다.              | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA14 | 채택계산: 활성 규칙과 불일치하는 후보는 unknown이며 추천에서 빠진다.                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA15 | 비교근거: 수요/선택/가격/가정 해시와 구형/신형 비교 의미다.                         | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| CA16 | 채택제한: 원본 측정 context·실제 GPU 업무 곡선을 검사한다.                          | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV01 | 고정계산·인증가격: 새 개정이 기존 보고 대상/금액을 바꾸지 않는다.                   | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV02 | 고정계산: 같은 개정의 실행을 지정 ID로 읽는다.                                      | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV03 | 인증예산·격리: editor 승인과 approver 편집을 거부한다.                              | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV04 | 저장충돌: CAS에 실패한 편집을 보존하며 강제 덮어쓰지 않는다.                        | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV05 | 예산HTTP·고정보고UI: 검토 때 고정한 expectedBaseline의 409를 자동 승인하지 않는다.  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV06 | 인증채택·실적UI: 승인 응답 baselineId를 링크·조회에서 그대로 사용한다.              | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV07 | 실적도메인·실적UI: 없는 기간/매핑을 0 실적으로 만들지 않는다.                       | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV08 | 실적도메인: 부분·진행 중·미래·미배분의 금액/비교 상태가 다르다.                     | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV09 | 실적HTTP·인증실적: 수정 배치로 실적만 바뀌고 예산은 유지한다.                       | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV10 | 실적UI·인증실적: 철회된 고정 예산도 실적 이력으로 읽는다.                           | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV11 | 격리: 타 조직 ID·계약·개정·실행 접근을 거부한다.                                    | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV12 | 고정성능·격리: 조직/내부 참조 공개 생성·복원·파일 경로를 차단한다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV13 | 격리·실적UI: approver 요약 권한과 원문/매핑 관리 권한을 분리한다.                   | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| SV14 | 실적HTTP·인증실적: old fingerprint 409→재조회→new fingerprint 파일이다.             | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA01 | 골든·입력계약: 기존 입력 3/4/5·공유·계산 기대값을 유지한다.                         | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA02 | 결과계약·인증예산: 결과 1·구형 승인 예산을 그대로 읽는다.                           | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA03 | 입력계약·채택여정·인증채택: 신규 6/2의 저장·복원·계산·파일이다.                     | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA04 | 결과계약·상태: 알 수 없는 형식/고정 참조를 최신값으로 바꾸지 않는다.                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA05 | 화면: 기존 5해상도·화면 측정이다.                                                   | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA06 | 인증예산: 키보드 승인이다.                                                          | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| QA07 | 모델UI·화면: 그래프의 표/문장 대안이다.                                             | 자동 표/문장 대안 통과다. 실제 화면 낭독은 2026-10-03 사용자 요청으로 보류한다.   |
| QA08 | 화면: 임원 요약 A4 1쪽 PDF다.                                                       | 자동 A4/렌더링 통과다. 실제 인쇄는 2026-10-03 사용자 요청으로 보류한다.           |
| QA09 | J01·J02·J03의 실제 사용자 검토다.                                                   | 자동 여정 통과다. 실제 사용자 확인은 2026-10-03 요청으로 보류한다.                |
| MD01 | 발견·발견HTTP: 기존 목록 밖의 무료 원문 모델을 후보로 저장한다.                     | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD02 | 목록3: null 품질/weights를 임의 등급으로 채우지 않는다.                             | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD03 | 원자발행: 모델/대응/대안/가격/manifest가 하나의 거래다.                             | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD04 | 모델평가: 없는 ECI/AA 점수와 그래프 제외 사유를 유지한다.                           | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD05 | 모델평가·개별API: 성능은 유지하며 가격 없음은 비용 미산정이다.                      | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD06 | 변형: 같은 이름의 채널·preview·날짜·latest·thinking을 합치지 않는다.                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD07 | 무료가격: 원문 ID·native/aggregator·무료 0·가격 없음을 구분한다.                    | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD08 | 발견HTTP·원자발행: 원문 모델과 Epoch 성능의 검토/발행 경계다.                       | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD09 | AA: 미설정 키는 호출하지 않고 필드 없음/429/4xx를 구분한다.                         | fixture와 실제 무료 4페이지·689개 모델 조회를 통과했다. 키 값은 기록하지 않는다.  |
| MD10 | 고정성능·성능HTTP·격리: 내부 자료의 scope·캐시·공개 파일을 보호한다.                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD11 | 발견·무료가격: 일부 페이지/파서/429가 완전 성공으로 발행되지 않는다.                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD12 | 자료상태: 완전 성공의 3회 누락·공식 종료만 제공 상태를 바꾼다.                      | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD13 | 현재자료: 새 자료 알림이 현재 입력을 자동 교체하지 않는다.                          | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD14 | 원자발행: 신모델 DB/HTTP 계산·고정 보고·CSV/JSON·같은 실행 승인이다.                | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD15 | 결과계약·고정성능: 과거 결과 1을 읽고 없는 성능을 소급하지 않는다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD16 | 성능버전: 조회 날짜가 아닌 원문/파서/모델 개정으로 새 ID를 만든다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD17 | 성능HTTP: 현재 묶음과 status의 다른 ID는 REFERENCE_DATA_INVALID다.                  | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD18 | 자료상태·원자발행: 연결률 분모/중복과 가격만 재발행을 검사한다.                     | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD19 | 성능버전: ECI 없는 개별 벤치마크와 평가 조건을 보존한다.                            | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD20 | 현재자료: 가격은 같고 성능만 바뀐 알림·늦은 이전 응답을 구분한다.                   | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD21 | 개별API·상태·저장문맥: 저장안/미저장안/부분 초안의 명시 release 전환이다.           | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD22 | 목록3: 계산용 개정이 맞아야 적용하고 0 가격은 유효하다.                             | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD23 | 고정성능·후보HTTP: 성능만 채택할 때 가격/선택/금액은 유지한다.                      | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |
| MD24 | 실적UI·인증실적: billing 없는 사용자도 모델 변경을 열며 청구 API를 호출하지 않는다. | 최종 V8/E8/P8의 자동 경계·통합 검증 통과다. 해당하는 고정 HTTP는 H8에서 확인한다. |

## 후속 증거의 책임

DW7-3 자동 검증은 `test/e2e/layout.spec.ts`의 **새 검토 흐름은 5해상도·2테마·동작 줄이기에서 가로 넘침과 제목 가림 없이 표시된다**와 `test/e2e/platform/save-flow.spec.ts`의 **키보드만으로 수요 입력·후보 적용·개선 채택·프로젝트 저장·고정 실행 승인을 마친다**다. 각각 `.data/dw7-3-layout.log`, `.data/dw7-3-keyboard-print.log`에서 통과했다. 90개 화면 캡처와 저장 요약 A4 1쪽·전체 5쪽 PDF는 `captures/decision-workflow/dw7-3/`에 보존한다. Poppler 렌더링과 대표 화면의 시각 검사에서 가림·잘림이 없었다. QA05·QA06의 자동 증거를 확보했고 QA07·QA08·QA09의 실제 사용자 확인은 대기한다.

DW7-2는 기존 여정 파일을 확장했다. `.data/dw7-2-local.log`의 API/GPU 신규 검토·부분 초안·명시 최초 기준·새로고침·브라우저 저장 8개가 통과했다. `.data/dw7-2-platform-focused.log`의 예산/채택 5개는 두 실제 사용자의 동시 승인 409→현재 승인 재조회→명시 재승인과 받은 baselineId의 실적 진입을 포함한다. 신규 모델 시험의 초기 분류 준비 오류는 해당 파일만 수정하여 `.data/dw7-2-new-model.log`에서 인증 준비와 여정 2개가 통과했다. 과거 저장안·미저장 완전 견적·부분 초안의 세 상태에서 새 모델을 명시적으로 적용하며 기준과 원본 수요를 보존한다. 완전한 원래 플랫폼 구성의 전체 통과는 최종 Quality Gate에서 기록한다.

`.data/dw7-2-project-actuals.log`의 7개(인증 준비 포함)는 고정 보고에서 이전 개정 URL 없이 프로젝트 목록으로 복귀하고, 명시 기간·CSV 확정/매핑·부분 실적·수정 배치·구 지문 거부/새 확인/다운로드·철회 예산의 같은 금액을 확인했다. 단위 회귀 `.data/dw7-2-sibling-reload-green.log`의 4개 파일·35개는 예산·고정 보고·시나리오의 지연 재조회 중 낡은 승인 버튼을 숨긴다. `.data/dw7-2-combination-approval.log`는 독립 252달러 표본을 저장·고정 보고·파일·같은 runId 승인까지 검증했다. 자동 사용자 여정은 QA09의 실제 사용자 확인을 대신하지 않는다.

- DW7-2의 신규 모델·고정 실행·승인/실적·GPU 초안 증거는 기존 소유 시험에서 통과했다.
- DW7-3의 자동 화면·키보드·PDF는 통과했다. 실제 화면 낭독·사용자 인쇄/여정 확인은 결과를 받아 추가 기록한다.
- DW7-4의 원문 ZIP/페이지·중복 예약·권한 회수·공개 캐시·서버 경계와 무료 실측은 통과했다.
- DW7-5의 동일 코드 전체 품질과 [운영 검토](decision-workflow-release-review.md)를 연결했다. 운영 미적용과 수동 확인 대기를 완료로 바꾸지 않는다.
