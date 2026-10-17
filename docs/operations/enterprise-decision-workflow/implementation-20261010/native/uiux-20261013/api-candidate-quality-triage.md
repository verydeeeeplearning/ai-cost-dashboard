# API 후보 가격 브라우저 실패 조사

2026-10-14 읽기 전용 조사입니다. 제품·시험 수정, 재시험, 서버 조작은 하지 않았습니다. 현재 전체 QA 실행을 유지했습니다.

## 실제 실행과 실패

실행은 `output/token-supply-chain-final-quality-20261013/native/fixture-suites-6f36b3b6-00bc-4dd5-be37-69f022da6ff4`입니다. `api/stage-start.json`은 Next dev webpack·포트3301을 기록하고 `api/stage-proof.json`은 ready=true, transportVerified=true, exitCode=1을 기록합니다. 이전 전용 문맥의 404와 달리 실제 Next 경로를 읽은 실행입니다. API 단계는 3개 중 2PASS/1FAIL입니다.

`fixture-api.log`의 실패는 `test/e2e/api-candidate.spec.ts:46`의 첫 시험이며 실제 stack은 `:139:29`입니다.

```text
expect(locator).toContainText(expected) failed
Locator: table "모델별 성능과 비용" → row → rowheader "Browser Alpha"
Expected substring: "$2"
Timeout: 5000ms
Error: element(s) not found
```

즉 가격이 다른 값인 실패가 아니라 해당 비교 표/행을 찾지 못한 실패입니다. :124~133의 모델 목록 $2/$10·수집 가격·적용일 미확인·자동 견적 제외·출처 URL 확인을 지난 뒤, :134의 ‘대안 비교’ 링크를 누르고 실패했습니다. 해당 시험의 browser 폴더에 `error-context.md`와 `trace.zip`이 있습니다. 오류 캡처는 35개 모델의 ‘모델 목록’ 표와 빈 검토 문맥을 표시하고 Browser Alpha 비교 행은 없습니다. 이를 가격 계산의 오산이라고 기록하면 안 됩니다.

trace.zip은 메모리로 읽었으며 새로 압축을 풀어 저장하지 않았습니다. network에는 `/models?_rsc=...` 200, models JS/CSS, catalog/current 및 fixture release data/prices 요청이 있습니다. 해당 실패 trace에서 `/api/model-performance/...` 요청은 발견하지 못했습니다. console에는 page-error가 없고 Fast Refresh rebuilding과 `done in 4535ms`가 있습니다. server.log도 첫 `/models`를 4.6초(컴파일4.6초), 다음 시나리오 지정 `/models?s=...`를 220ms로 기록합니다. 최초 개발 컴파일·Fast Refresh와 navigation/state 생명주기가 관측 후보입니다. 단지 5초 timeout을 늘리는 방식으로 원인을 확정하거나 PASS를 만들 수는 없습니다.

## fixture와 현재 계약

- `test/e2e/api-candidate.spec.ts:20`의 fixture는 catalog와 model-performance HTTP를 가로챕니다. 첫 시험은 모델 qualityTier/weights를 null로 만들고 실제 관측 가격 input 0.000002/output 0.00001 USD를 제공합니다. effectiveFrom=null, effectiveDateStatus=unknown이며 기존 API deployment option을 제거합니다. 따라서 표시 가격 $2/$10을 보이되 계산 가능한 견적으로 승격하지 않는 시험입니다.
- `test/support/decision-browser-data.ts:169` 이후 current.data에는 같은 fixture priceReleaseId와 modelPerformanceSnapshotId가 있습니다. 다른 두 시험은 같은 기본 HTTP fixture를 사용하며 실제 시나리오/부분 초안의 적용·보고서 경로를 통과했습니다. 첫 시험만 실제 deployment option 제거·미분류/null metadata·빈 초안과 catalog→models navigation을 함께 사용합니다.
- `src/app/models/models-page.tsx:113`은 draft도 ModelPerformanceScreen에 전달합니다. :42 이후 draftServices는 executeDraftVersioned와 기존 catalog/current 서비스를 사용합니다. 빈 초안을 정식 시나리오로 자동 바꾸는 계약은 없습니다.
- `src/presentation/components/model-performance-screen.tsx:242`는 탐색 release를 고정한 뒤 compareVersionedModelPerformance를 호출합니다. :432 이후 성능 snapshot 없음 오류에서만 CatalogScreen 대체 경로를 제공합니다. 이번 오류 snapshot의 모델 목록이 이 분기의 결과인지, navigation 중 이전 catalog가 다시 그려진 것인지는 현재 자료만으로 확정하지 못했습니다.
- `src/application/use-cases/compare-model-performance.ts:146` 이후 executeDraft는 수요가 준비되지 않아도 browse로 이동하며, :201 이후 browse는 탐색 release의 catalog와 snapshot을 읽고 `costBasis: model_listing` 후보를 만듭니다. 수요/분류가 없다는 이유로 관측 가격 표시까지 없애는 정책은 아닙니다.
- `src/infrastructure/reference-data/current-data.ts:70`은 HTTP current 응답의 data와 네 ID를 검증합니다. `src/infrastructure/reference-data/http-model-performance-repository.ts:90`은 current snapshot ID를 읽고 status/document를 검증합니다. `src/app/app-services.ts:16`의 HTTP/bundled 설정과 같은 문맥을 사용해야 합니다. 올바른 가격을 표시하려고 묶인 release·snapshot·hash를 바꾸면 안 됩니다.

## 원9dff 실행과 대사

원 baseline은 `output/token-supply-chain-final-quality-20261013/native/9dff610b-30d1-41a9-a0f1-1f75df77e66d`입니다. `main-e2e.log:8`은 같은 첫 시험을 `-`로 기록합니다. `playwright-results.json:110` 이후 같은 제목의 expectedStatus/result는 **skipped**, duration=0이며 `DECISION_HTTP_E2E !== 1` 조건의 설명이 붙어 있습니다. JSON의 spec.ok=true는 시험이 통과했다는 의미가 아닙니다.

따라서 원9dff에는 해당 fixture 계약의 양성 실행 증거가 없습니다. 현재 FAIL을 baseline PASS→FAIL의 새 회귀라고 판정할 수 없습니다. 동시에 baseline에서 건너뛴 시험이라는 이유로 제품의 기존 결함이라고 확정하거나 실패를 면제할 수 없습니다. 현재 분류는 **전용 fixture 실행으로 처음 확인한 미해결 실패·발생 시점 미확정**입니다. UI 개선이 이 가격 계약을 깨뜨렸다는 소스/동일 fixture의 전후 비교도 아직 없습니다.

## 최소 수리와 범위 경계

먼저 현재 QA 종료 뒤 승인된 단일 실행에서 첫 models 경로를 준비한 조건과 cold navigation 조건을 대조하고, catalog→models의 current bundle/초안/탐색 release/snapshot 및 실제 model-performance 요청을 확인해야 합니다. 이는 선택적 원인 분리 제안이며 이번 조사에서 실행하지 않았습니다. 기다림을 늘리거나 fixture를 정식 시나리오로 바꿔 원래 빈 초안 계약을 없애는 시험 수정은 해결이 아닙니다.

원인이 개발 Fast Refresh 또는 fixture 유지/현재 묶음 전달이라면 해당 경계의 최소 수리를 검토할 수 있습니다. 원인이 빈 초안의 표시 reader 누락이라면 기존 관측 가격 표시와 미확인 이유를 그대로 연결하는 최소 수리 후보입니다. **현재는 어느 수정도 확정할 근거가 부족하므로 제품 patch를 제안 확정하지 않습니다.** 관련 검증 위치는 `test/unit/presentation/components/model-performance-screen.test.tsx`와 `test/unit/application/use-cases/list-model-catalog-v2.test.ts`, 기존 첫 E2E입니다.

가격·적용일·품질·weights 추정, unknown→확정 변환, 자동 계산/후보 적용, 비교 endpoint·새 고객 연결, 성능 최적화, 광범위 UI 재구현은 이 실패의 최소 수리에 포함하지 않습니다. 관측 가격·고정 hash·현재 접근을 유지하고 원래 수용 조건을 만족해야 합니다. 조사 중 Graft freshness는 NO GRAPH/meaning 미완으로 반환됐으며 신규 graph/deep build를 실행하지 않고 실제 소스와 rg 결과를 읽었습니다.
