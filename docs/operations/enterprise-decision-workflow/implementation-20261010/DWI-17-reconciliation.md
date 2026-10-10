# DWI-17 계획 비용과 확정 청구의 대사 계약

2026-10-11에 명시적 수량 범위를 사용하는 순수 대사 계약과 현재 고정 fact를 조회하는 HTTP를 추가했습니다. DWI-17은 `in_progress`입니다. 수량 범위를 저장하거나 D02·D04·G01·G03·G07 화면이 이 결과를 소비하는 연결은 아직 없습니다.

## 명시적 범위가 있는 계산 계약

`reconcileDecisionCosts`는 조직·mode·원천·업무·경제 사건·기간·시간대·통화·인식 기준이 같은 행만 묶습니다. 금액 유사성을 사용하지 않습니다. 원천의 `sourceHash`·`sourceRevision`과 전체 입력을 고정하는 호출자의 지문을 유지해야 합니다. 정정 사슬을 선택하는 기능은 기존 `resolveDecisionFactLineage`와 `ReadDecisionServiceInputs`를 사용합니다. 순수 대사 함수에는 현재 개정으로 판정한 행만 전달합니다.

별도 `DecisionCostCoverage` 계약은 동일 모집단의 수량 좌표 `[start,end)`와 단위, `uniform_quantity/1` 정책, 금액 최소 단위를 요구합니다. 이 정책은 해당 범위의 균등 단가가 명시됐다는 뜻입니다. 전체 사용량·청구 금액에서 범위를 만들거나 정액 청구를 임의로 나누지 않습니다. 기존 fact schemaVersion 1과 고정 비용 엔진은 변경하지 않았습니다.

모든 경계점으로 범위를 나눠 확정 청구가 없는 구간은 `uncovered`, 하나인 구간은 `covered`, 두 개 이상 겹치거나 추정이 겹치는 구간은 `ambiguous`로 반환합니다. 기존 `allocateResourceCost`의 유리수 가중치·최대잔여 배부로 각 원천 금액을 보존합니다. 새로운 별도 총액 엔진이나 금액 반올림 함수를 만들지 않았습니다. credit·환불은 수량을 덮지 않는 음수 조정으로 남깁니다. 모호함이 있으면 합계와 확정·잔여·대체 추정 금액은 `null`입니다.

합성 산술 시험에서 추정100건/100원과 확정60건/72원은 미확정40건/40원, 대체 추정60원, 확정72원, 현재 부분합112원입니다. 맞닿는 두 청구는 중복이 아니며, 겹치는 청구의 공통 범위는 모호함으로 남깁니다. 이 성공은 **명시적 범위를 준 순수 시험**의 결과입니다. 현재 저장 원천이나 고객 자료의 수량 범위를 확인한 결과가 아닙니다.

## 현재 저장 원천의 HTTP 경계

`GET /api/organizations/:organizationId/enterprise/services/:serviceId/cost-reconciliation`은 `dataMode`, `start`, `end`, `timeZone`으로 조회합니다. 본문이나 query로 금액·수량 범위를 받지 않습니다. 현재 권한과 서비스 개정을 다시 확인하고 `private, no-store`로 응답합니다. 조회는 원장·평가·감사·승인 행을 쓰지 않습니다.

`ReadDecisionCostReconciliation`은 실제 `ReadDecisionServiceInputs`가 읽은 현재 원천·정정 사슬·고정 매핑을 소비합니다. 문제가 없고 배부가 확인된 현재 행에서 선택한 서비스·개정의 배부 금액을 사용합니다. `amountScope`는 `selected_service_allocation`이며 `sourceAllocations`는 원천총액·매핑·서비스 배부·미배부를 구분합니다. 전체 원천 청구를 해당 서비스 비용으로 표시하지 않습니다.

현재 billing fact의 데이터에는 `economicEventKey`, `usageRecordKey`, 금액·통화·인식 기준·추정 여부가 있습니다. strict schema와 usage의 전체 수량에는 청구가 덮는 좌표·부분 수량 범위가 없습니다. 따라서 현재 HTTP의 `coverage`는 `null`이며, `MISSING_EXPLICIT_COVERAGE`와 `EXPLICIT_QUANTITY_COVERAGE_NOT_STORED`를 반환합니다. credit만 남아도 전체 대사 금액을 확정하지 않습니다. `knownAmount`와 잔여·대체·확정 금액은 `null`, `persisted:false`, `wholeTca:false`입니다.

실제 격리 SQL/HTTP 시험은60% 배부에서 원천100원→서비스60원, 원천60원→서비스36원, 전체 정정72원→서비스43원, credit -5원→서비스 -3원을 확인합니다. 원천 정정 후 지문과 현재 행은 바뀌며 이전 응답은 보존됩니다. **이 HTTP 시험은100건 중40건을 실제 저장 자료에서 대사했다는 증거가 아닙니다.** 과거 저장 평가·승인의 불변성은 DWI-08·16 통합 회귀에서 별도로 확인합니다.

## 남은 연결과 검증

고정 수량 coverage의 저장·무결성·현재 접근 검증, 명시 범위를 제공하는 합성 feed/reader, 현재 비용 원장 투영·새 평가 저장, D02·D04·G01·G03·G07 소비와 동일 정책 버전 검증이 남아 있습니다. 과거 고정 평가를 새 대사 결과로 덮어쓰지 않아야 합니다. 새 범위를 자동으로 만드는 추정이나 고객 연결을 활성화하지 않았습니다.

RED/GREEN와 실행 명령은 `native/dwi17-reconcile-*-result.json` 및 같은 이름의 로그에 보관합니다. 전체 빌드·브라우저·실제 PostgreSQL·운영 DB·배포·push는 실행하지 않았습니다. 기존 시연 서버와 자료를 보존했습니다.
