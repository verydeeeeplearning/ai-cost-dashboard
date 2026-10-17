# API 후보 실패 원인의 독립 검토

결론: **이번 실행에서 확인한 직접 원인은 가격 행을 검증하기 전에 cold /models 이동·개발 컴파일이 5초 assertion 시간을 거의 모두 사용한 것입니다.** 비교 화면은 assertion 종료 뒤에야 현재 자료 조회를 시작했습니다. 이 기록으로 Browser Alpha를 제외하는 제품 결함이나 성능 snapshot reader의 결함을 확정할 수 없습니다. 실패는 그대로 남기며, 가격 계약 검증이 완료됐다고 표시하지 않습니다.

대상 실행은 fixture-suites-6f36b3b6-00bc-4dd5-be37-69f022da6ff4의 api 단계입니다. Next dev --webpack, 포트 3301이며 3개 중 2PASS/1FAIL입니다. 읽기 검토 시각은 2026-10-14T00:37:01.650869+00:00입니다. 기존 trace ZIP을 메모리에서 읽었으며 압축 해제본·새 시험·서버·빌드·그래프를 만들지 않았습니다. 이 보고서 외의 소스·시험·기존 증거는 수정하지 않았습니다.

## 1. trace가 좁힌 실패 구간

아래 시각은 동일 trace의 monotonic milliseconds입니다. 서버 벽시계와 섞어 계산하지 않았습니다.

| 사건 | 시각 또는 소요 시간 | 의미 |
| --- | ---: | --- |
| ‘대안 비교’ 클릭 대상 확인 | 4587.117 | href=/models입니다. aria-current=page는 catalog가 같은 업무 단계에 속해서 붙은 표시이며 클릭 차단은 아닙니다. |
| 클릭 수행 종료 | 4627.089 | 클라이언트 링크 클릭이 끝났으나 목적지 React 화면과 자료 준비를 기다리는 의미는 아닙니다. |
| /models RSC 요청 시작 | 4626.061 | 응답 소요 4634.631ms입니다. |
| /models RSC 응답 완료 계산값 | 약 9260.692 | HTTP 200이고 RSC 내용은 models/page.tsx 및 ModelsPage를 연결합니다. catalog로 잘못 연결한 응답이 아닙니다. |
| /models JS 요청 | 9261.708부터 약 9426.133까지 | 개발 컴파일 뒤 실제 목적지 클라이언트 코드가 도착합니다. |
| 첫 가격 assertion | 4634.358부터 9663.466까지 | test/e2e/api-candidate.spec.ts:139의 $2 검증입니다. 5000ms timeout으로 실패했습니다. |
| 비교 화면의 새 /api/catalog/current 요청 | 9665.556 / 9667.606 | 두 요청 모두 assertion 실패 뒤에 시작했습니다. |
| 최종 frame snapshot | 9670.471 | URL=/models, H1=‘모델 성능 비교’, status=‘모델 성능을 계산하는 중이다.’입니다. |
| 위 두 current 응답 완료 계산값 | 약 9780.496 / 9799.148 | fixture의 유효한 snapshot ID를 반환하지만 이미 가격 assertion이 끝난 뒤입니다. |

server.log의 첫 /models 응답 4.6초 및 console의 Fast Refresh done in 4535ms도 이 순서와 맞습니다. network에는 초기 /api/model-performance 요청이 없습니다. 현재 자료를 먼저 읽도록 작성된 코드에서 그 선행 요청 자체가 assertion 뒤에 시작했으므로, 성능 API 미호출만으로 성능 자료가 없었다고 해석할 수 없습니다.

error-context.md는 아직 ‘모델·가격 목록’ 제목과 35개 목록을 보여 줍니다. 반면 같은 trace의 마지막 frame snapshot은 목적지 ‘모델 성능 비교’와 계산 중 상태를 보여 줍니다. 캡처 시점 차이를 구분해야 합니다. 기존 triage의 “오류 snapshot의 목록이 성능 없음 fallback인지”라는 질문은 이번 대사에서 좁혀졌습니다. 목적지 PageHeader가 바뀌기 전의 이전 catalog 화면이며, 최종 snapshot도 fallback이 아니라 loading입니다.

## 2. fixture부터 후보 표까지의 현재 연결

| 소스 위치 | 확인한 연결 |
| --- | --- |
| test/e2e/api-candidate.spec.ts:20, :103 | page.route는 catalog/current, release data/prices, model-performance 경계를 가로챕니다. 첫 시험의 나중 catalog handler가 먼저 적용돼 변형한 data/prices와 동일 f.current를 반환합니다. |
| test/support/decision-browser-data.ts:169 | f.current.data는 browser-decision-release와 null이 아닌 mperf-epoch snapshot ID를 함께 반환합니다. 실제 trace의 6개 성공 current 응답 모두 같은 값입니다. |
| src/app/app-services.ts:16, :94 | HTTP 모드 container를 쓰며, /catalog의 query 없는 첫 방문은 현재 priceReleaseId로 빈 DecisionDraft를 만듭니다. 정식 시나리오를 임의로 만들지 않습니다. |
| src/app/shell-client.tsx:84 및 src/presentation/components/nav-rail.tsx:29, :317 | draft 상태의 링크는 /models입니다. 현재 단계 표시가 있어도 Link는 stationHref를 사용합니다. trace도 정확히 /models 요청을 기록합니다. |
| src/app/models/models-page.tsx:42, :111 | draft는 ModelPerformanceScreen과 executeDraftVersioned에 연결됩니다. 적용일·수요를 채워 ready로 바꾸지 않습니다. |
| src/presentation/components/model-performance-screen.tsx:242 | 현재 release ID를 먼저 await한 뒤 compareVersionedModelPerformance를 호출합니다. 이번 최종 snapshot은 이 선행 조회가 진행 중인 시점입니다. |
| src/application/use-cases/compare-model-performance.ts:111, :141, :192 | versioned snapshot을 확인한 뒤 빈 draft는 browse로 갑니다. browse는 catalog와 snapshot을 읽고 전체 후보를 costBasis=model_listing으로 반환합니다. |
| src/infrastructure/reference-data/http-model-performance-repository.ts:90 | current의 snapshot ID로 /snapshots/ID/status와 본문을 읽습니다. fixture는 /status에는 정확한 ID·public scope·withdrawal=null을, 본문에는 해당 snapshot을 반환합니다. 이 단계가 실행됐다는 trace는 없습니다. |
| src/application/use-cases/compare-model-performance.ts:205, :547 | settings.weights가 없으면 null weights 모델도 후보에 남습니다. qualityTier=null이나 계산 가격 없음은 reasons를 만들지만 후보를 삭제하지 않습니다. observedPrices도 candidate DTO에 보존합니다. |
| src/presentation/view-models/model-performance-table.ts:45 | candidates에서 rows를 만들며 score·계산 가격이 없는 행도 남깁니다. 빈 search와 미설정 weights는 Browser Alpha를 제외하지 않습니다. |
| src/presentation/components/model-performance-screen.tsx:793, :862, :888 | 후보 표는 기본 chart 보기에서도 렌더링합니다. 계산 가격이 없으면 observedPrices의 $2/$10과 ‘수집 가격’을 표시하며 혼합·요청 비용은 ‘계산 조건 확인 필요’로 표시합니다. |

fixture의 초기 model-performance/status 및 본문 계약에서 Browser Alpha를 버릴 직접 원인은 찾지 못했습니다. 현재 /api/model-performance/current polling 요청에도 fixture가 snapshot 본문을 반환하도록 되어 있어 heads 계약과는 다릅니다. 다만 이 polling은 calculated.source가 생긴 뒤에만 실행되고 실패는 available 갱신을 건너뜁니다. 이번 시험은 calculated가 생기기 전에 종료했으므로 polling 응답 형식을 이번 행 누락의 원인으로 삼으면 안 됩니다.

## 3. 최소 수리 제안

현재 근거로 확정할 제품 patch는 없습니다. 우선 **test/e2e/api-candidate.spec.ts:134에서 클라이언트 이동과 목적지 자료 준비를 각각 명시적으로 확인하는 시험 동기화 수리**가 가장 좁습니다. 가격·계약 assertion은 그대로 보존합니다. 다음은 실행하지 않은 제안입니다.

```ts
await page.getByRole('link', { name: '대안 비교', exact: true }).click()
await expect(page).toHaveURL(/\/models(?:\?|$)/, { timeout: 15_000 })
const table = page.getByRole('table', { name: '모델별 성능과 비용' })
await expect(table).toBeVisible()
const performance = table
  .getByRole('row')
  .filter({ has: page.getByRole('rowheader', { name: 'Browser Alpha', exact: true }) })
await expect(performance).toContainText('$2')
// 기존 $10, 수집 가격, 계산 조건 확인 필요 검증도 그대로 유지합니다.
```

15초는 개발 cold navigation에만 적용하는 제안값이며 제품 응답 성능의 통과 기준이 아닙니다. 이 값은 승인된 기존 실행 상한과 맞춰 확정해야 합니다. 목적지 table 준비는 별도로 확인해 이동 실패·자료 조회 실패·가격 행 실패를 구분합니다. 임의 sleep이나 전체 assertion timeout 확대, /models로 page.goto하여 원래 catalog→compare 이동을 생략하는 방법은 제안하지 않습니다.

수리 후에는 부모가 같은 첫 E2E를 같은 fixture·query 없는 빈 draft·cold /models 조건으로 실행해야 합니다. URL 이동, 성능 snapshot/status 실제 요청, 후보 표 준비와 기존 네 표시 assertion을 확인해야 합니다. 시험 결과를 기다리지 않고 PASS로 표시할 수 없습니다. 비교 표가 준비된 뒤에도 Browser Alpha만 누락된다면 그때 후보 DTO→rows→표의 최소 수리를 검토합니다. 현재 기록으로 그 단계까지 실패를 전가하지 않습니다.

기존 test/unit/presentation/components/model-performance-screen.test.tsx:454는 빈 draft가 전체 후보·미확인 이유를 유지하고 적용 버튼을 만들지 않는 시험입니다. test/unit/application/use-cases/compare-model-performance.test.ts:110과 :380도 빈 draft와 미분류 후보의 보존을 검증하도록 작성돼 있습니다. 이 조사에서는 실행하지 않았으며 소스에 시험이 있다는 사실을 이번 E2E 통과 증거로 사용하지 않습니다. 처음 수리는 이 유스케이스나 가격 계산식·고정 hash·공개 snapshot·engine pin을 변경할 이유가 없습니다.

## 4. 회귀와 완료 판정의 한계

원 baseline 9dff의 첫 시험은 skipped이며 duration=0입니다. 따라서 과거 PASS에서 지금 FAIL로 바뀐 회귀라는 증거가 없습니다. 동시에 skipped 이력은 이번 FAIL을 면제하지 않습니다.

UI baseline.json의 보존본과 현재 src/presentation/components/nav-rail.tsx 및 model-performance-screen.tsx의 SHA는 각각 동일합니다. 조사한 models-page/app-services/compare use case/fixture는 이 UI baseline의 보존 목록에 없어 사고 전후 동일성을 주장하지 않습니다. 이 자료만으로 이번 UI 변경이 가격 계약을 깨뜨렸다고 확정할 근거는 없습니다. 분류는 **전용 fixture 실행에서 처음 확인한 cold navigation 동기화 실패이며, 완료 후 가격 표시 계약은 아직 미검증**입니다.

전체 QA는 이미 종료됐고 api exitCode=1을 유지합니다. 최소 시험 수리 제안의 실행 결과, API 단계 재통과 및 전체 품질 완료를 이 보고서에서 주장하지 않습니다.

## 5. 읽은 원자료의 SHA-256

경로 기준은 해당 실행의 api 폴더입니다.

| 원자료 | SHA-256 |
| --- | --- |
| browser\api-candidate-미분류-최신-모델의-수-6a608-교에-표시하고-적용일·계산-가격을-추정하지-않는다-chromium\trace.zip | `9ce4166fa81c4170c8bf1ed5df905c0e8a01c74bc5cd25081db9d07cfd4893bd` |
| browser\api-candidate-미분류-최신-모델의-수-6a608-교에-표시하고-적용일·계산-가격을-추정하지-않는다-chromium\error-context.md | `b4067acfea996bad00f0e3eb59a4c5b5ab4a719109bfb0fe73434eaba60d9dfb` |
| playwright-results.json | `f5435abac6713dd91e7c43cdc6302f08cb83f1ca6786a8a5f164ba64f276d3ee` |
| server.log | `20f29d3f55e96838f88ba5cecd058907119fe65a812dc74289901bfa2674e5e8` |
| stage-start.json | `3a33a974d87c3bffdb2d5d5a6c834931a0c80655c478cf275710379515d33c3a` |
| stage-proof.json | `14f884b291a6cdbf12cbb3e9ced65a2322b473c5fc2a270427e2a97e80124ca6` |

주요 현재 소스 SHA-256은 다음과 같습니다.

| 소스 | SHA-256 |
| --- | --- |
| test/e2e/api-candidate.spec.ts | `52d16adc2a63fe160c6180a16f6dfecbf21e06de746671d4cf4f71ebb8036016` |
| test/support/decision-browser-data.ts | `0406ca00672c38d34e75d0b9c3ce8be7b345c82b0585aac5752e38d80893bd95` |
| src/app/models/models-page.tsx | `1802747c2172ab99fbc3b0eb1d818380dc970e10756d6d52999173e7e51ed3ac` |
| src/app/app-services.ts | `b767b6f80d9eda1fa88be019d3cf9f88979e04f535270db985e4f221e967c9b7` |
| src/presentation/components/nav-rail.tsx | `c2a5a48122cf2cde208c5f1f7098473afeb3f2566a4a65786a09a0437e4fcb6d` |
| src/presentation/components/model-performance-screen.tsx | `f5c90183b9f5fcdfece2b582ac4f4775fe43b3fd5f69c3030a02dfbfb995f9b4` |
| src/application/use-cases/compare-model-performance.ts | `29b565db54ec0fc68cc875811891f095b69f4700f5408161fbc94f997f73e621` |
| src/infrastructure/reference-data/http-model-performance-repository.ts | `a633838295ec083ff27c2e4cb810b135188035594b2f39f039318f845ef6fbea` |

