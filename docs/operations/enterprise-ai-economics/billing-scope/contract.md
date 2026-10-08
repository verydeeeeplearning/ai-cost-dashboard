# Billing scope leaf 소비 계약

기준선은 `4100210013e64103328e4c6eef8b3bf8d2f8f419`다. 통합 담당의 공통 UoW, 인증, 감사, composition, SQL, API/UI 등록은 변경하지 않았다. 다음 API는 독립 leaf의 소비 제안이며 통합 담당의 확인과 연결이 남아 있다.

## 조회 API

- `CompareBillingScope({ unitOfWork, hasher }).execute(context, selection, expectedFingerprint?)`는 `BillingScopeComparisonDto`를 반환한다.
- `DrizzleBillingScopeReader(db, projectionReader)`는 새 transaction을 열지 않는다. `db`와 `projectionReader`를 통합 담당이 이미 연 같은 읽기 전용 repeatable read transaction에 결합한다.
- `BillingScopeReadUnitOfWork.readSnapshot(work)`의 포트는 `currentAccess`와 `billingScope`다. 응답 직전 `revalidateReadAccess(request, selection)`을 새 읽기 범위에서 호출한다. 사용자·membership뿐 아니라 해당 고정 입력의 현재 이용권도 통합 adapter가 검사해야 한다.
- `BillingScopeProjectionReader.requiredReadReferences(selection)`, `readProjection(selection)`, `mapRecord(selection, record)`는 통합 담당이 구현한다. 실제 고정 baseline/engine/권리와 mapping의 저장 위치를 leaf가 추측해서 추가하지 않았다.

`selection`은 organizationId, dataMode, serviceId, period, provider, externalAccountId, costKind, mappingRevisionId, join을 가진다. join은 `cost_only` 또는 `cost_outcome_value`다. 원래 billing 테이블에는 dataMode가 없으므로 projection adapter는 조직·자료 mode·서비스에 속한 매핑과 해당 고객/합성 원문의 대응을 증명해야 한다.

`projection`은 plan, outcome, values, counterfactual, syntheticDependency를 가진다. plan은 금액·완전성, 원통화·인식 기준·scopeKey, boundaryRevisionId, definitionRevisionId, 선택한 charge/tax/credit/refund 정책을 고정한다. projection adapter가 baseline 참조와 hash, 이용권, 세금/credit 포함 정책, 반사실 단계의 같은 engine과 고정 입력을 검증한다. 현금에서 기간 원가로 변환하거나 환율을 임의로 대입하지 않는다.

## 응답과 비교 경계

원래 청구 열은 `records[].original`, 추가 업무 매핑은 `records[].mapping`으로 분리된다. recordId/importId/sourceHash/parserVersion과 headImportIds를 반환한다. 원문 CSV와 소수점의 원래 표기는 기존 수입의 원문 근거에 남고, reader는 DB에 저장한 금액을 변환하지 않고 조회한다. 이 leaf는 기존 parser/원문 저장을 변경하지 않는다.

costComparison은 공통 범위 차이만 반환한다. 완전한 연속 UTC 구간만 합산하며 월 행을 일할하지 않는다. 부분·누락·다른 서비스/정의/경계/통화/인식/자료 mode는 해당 비교를 unknown으로 반환한다. 비용 종류는 한 번에 1개만 선택한다. 조직이 다른 projection/mapping은 integrity 오류다.

outcome/value 결합을 선택하면 measurement.read와 value.read를 추가 검사한다. 각 자료는 비용과 같은 서비스·기간·정의·경계여야 한다. `saving=null`과 `realizedRoi.ratio=null`을 유지한다. 범위가 일치해도 실현 ROI는 기존 Economic1 평가의 책임이다. 이 facade의 차액이나 반사실 잔차를 현금 절감·인과 효과로 표시하면 안 된다.

## 정정 및 V14 연결

`billingCorrectionSignalFields(condition, previousImportId, currentImportId, syntheticDependency)`는 검증된 정정 사건의 `review_signal/open` fields를 만든다. 같은 배치면 null이다. 원인 키는 이전/현재 import ID로 결정되며, newEvaluationRunId는 null이고 이전 targetRevisionId를 유지한다.

통합 담당이 실제 교체 포인터와 서비스 매핑을 검증한 뒤 기존 `Observations.revise(context, { scope, expectedRevisionId:null, expectedGeneration:0, fields }, transaction)`에 전달한다. 기존 감사와 findSignal 자연키를 재사용하며 별도 nested transaction을 만들지 않는다. 이 함수만으로 청구 정정과 signal의 원자 연결을 주장하지 않는다. 실제 청구 confirm handler에 이 연결을 추가하는 것은 통합 담당의 작업이다.

## 남은 연결과 미실행

projection reader의 실제 고정 baseline/engine/서비스 매핑/이용권 구현, 공통 snapshot 주입과 현재 이용권 재검사, correction handler 연결, HTTP strict wrapper와 S10/UI의 V11 표시가 남아 있다. 고객 시스템·실제 파일 수입·운영 DB·실인증·push·배포는 실행하지 않았다. 신뢰 가능한 공개 가격/환율을 합성 값으로 교체하지 않았다.