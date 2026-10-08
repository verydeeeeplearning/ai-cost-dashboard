# 병렬 검증·신규 leaf 소비 계약 — integration-2026-10-08-1

통합 담당이 공통 auth/UoW/audit/composition/schema/SQL/journal/backup와 공식55/180 대장을 소유한다. 부모가 세션을 배정하며 통합 담당은 워커 세션을 생성하지 않는다. 기존 전체 실행은4100210에서 native 종료(exit1,6949pass/1fail/2skip)했고,12px 최소 글자 크기 한 줄은999283eca01c348a1128c31aa399008a3f7a1b0b에서13px로 교정했다. 기존13px oracle은 변경하지 않았다.999283e 전체 gate를 별도 native runner에서 재실행한다.

자동 원장의 공통 후속 구현은 enterprise-integration-source-next, branch codex/windows-enterprise-source-projection, base4100210에서 진행한다. 원본 전체 검증 checkout의 source/config는 수정하지 않는다. 신규 replay source/port/DB reader와 그 시험을 통합 담당이 소유한다. 기존 legacy-plan-source-rows 독립 묶음은 아직 부모 지정 워커가 없으며, 미배정이면 통합 담당이 준비 prototype을 제품 계약으로 연결한다. 이 사실은 T09 작업 배정으로 순수 투영 소유권이 자동 이전됐다는 뜻이 아니다.

## T09 지원료 leaf

소유 제안 경로는 src/domain/tca/support-fee.ts, 관련 domain unit, application DTO/port, 필요 strict parser 및 unnumbered DDL 제안과 owning fixture/report다. 기존 CostLine/CostBoundary/documents/ledger repository/UoW/공통 engine artifact는 변경하지 않는다.

통합의 필수 소비 함수는 calculateSupportFee(policy, input)이다. 도메인 입력은 Decimal 문자열과 CostValue를 쓰며 외부 패키지·DB·클라이언트 금액 계산에 의존하지 않는다. policy는 고정 policy revisionId/currency/지원료 적용 base 범위/명시한 구간 정책과 최소·고정 금액을 담는다. input의 baseLines는 lineRevisionId/economicEventId/cost와 각 행이 의존하는 지원료 policy 참조를 제공한다. 출력은 CostValue 기반 fee와 base, 적용 구간별 base/rate/fee, 선택한 고정 base revision IDs를 반환해야 한다.

구간 적용은 progressive와 whole_base를 혼용하지 않고 policy에 명시한다. 하한 포함·상한 제외, 최종 무제한 구간, 최소료·고정료의 순서를 policy로 고정한다. 지원료를 다시 자기 적용 base에 넣는 직접/간접 순환, 중복 base, 통화 불일치, 구간 중복·공백·음수는 거부한다. unknown base는 확인된 부분과 누락 사유를 보존하고 full support fee로 승격하지 않는다. 구간 경계·최소료·부분합을 제품 함수와 독립 기대값으로 검사한다.

지원료 저장이 필요한 leaf는 typed SupportFeePolicyRevision/Repository 계약과 unnumbered SQL을 제안할 수 있다. common에 field를 임의 추가하지 않는다. 통합은 저장된 base revision/hash 및 policy revision/hash를 검증한 뒤 결과를 새 원천 proof에 연결한다. 기존 manual_assumption CostLine 검증을 완화하거나 지원료를 조직 청구로 표시하지 않는다. source origin과 syntheticDependency를 명시한다. 정확한 최종 DTO/constructor/factory shape와 field 추가 제안은 구현 후 공유하고 통합에서 번호와 소스 artifact를 고정한다.

## EE-DATA-06 billing 범위 facade

이 leaf는 기존 billing 데이터의 org/project/source/import/mapping/정정 범위를 새 service/workload/mode에 안전하게 해석하는 facade다. 엔진 projection·billing 비용행 자동 채택·원천 사건 dedup 저장은 통합 담당의 자동 원장 범위다. 실제 고객 파일·계정·연동은 비활성이다.

필수 read 소비 포트는 EnterpriseBillingScopeReader.read(scope, billingImportId)다. 반환 typed view는 원본 import/row/hash/mapping 고정 참조, 명시적인 mode 분류 proof, 대상 project/service/workload 고정 revision refs와 기간·통화·원천 상태를 포함해야 한다. 구형 billing record에 mode가 없다고 요청 mode를 자동 붙이지 않는다. 명시적인 합성 시연 분류가 없는 자료는 null/미분류로 남기고, 같은 이름·금액으로 업무나 과거 기간을 자동 연결하지 않는다. 하나의 원본을 다른 조직/mode/업무로 전용하는 반례를 검증한다.

현재 head와 고정 refs는 별도로 반환한다. 정정 이후 과거 fixed comparison은 같은 원문/hash를 복원하고 새 비교는 current 분류/권리를 다시 확인한다. readSnapshot 조회는 쓰기·자동 확정·관측 signal을 만들지 않는다. 명시적 classify/confirm 명령이 필요하면 leaf port/DTO/unnumbered DDL/실제 동일tx fixture를 제안한다. callback은 동일 tx.audit에 등록하며 실패 전체 rollback 규칙을 유지한다. common UoW·audit-action·numbered SQL·Next wrappers는 통합이 연결한다.

기존 EnterpriseObservationUnitOfWork와 exported createEnterpriseReadPorts/createEnterpriseTransactionalPorts로 같은 transaction을 사용하는 조립이 가능하다. 기존 measurement/value/revenue/economic DTO를 복제하지 않는다. 최종 facade API와 신규 port field를 알려 주면 통합이 root factory·backup·HTTP·브라우저 교차 검증에 붙인다.

## 검증 leaf

evidence V1/V2, UI V6/V7은 기존 공통 DTO와 실제 저장/출력 경로를 소비한다. 부족한 공통 기능을 fixture의 권한 우회·원천 생략·인메모리 재구현으로 숨기지 않고 RED+정확한 파일/계약을 반환한다. source correction/withdrawal/read·process·internal_report 축을 분리한다. raw artifact는 bytes/SHA-256과 실제 native 명령·시각·exit를 기록하고 최종 보고에서 local actual/mock/public/customer-deferred를 구분한다.

현재 S09/P01은 서버 report와 네 형식 receipt/export 및 실제 Chromium 증거가 있다. 일반적인 미연결 설명을 반복하지 않는다. 전체 J01~J10와 자료군별 교집합/공개 canary는 남은 exact oracle로 다룬다. 공식 수용 판정과 진행 대장은 통합 담당만 변경한다.

## 수신한 최종 leaf 소비 계약

지원료c412244fa43b32a96dc90c7ac6dc946fe1ec7641의 실제 API는calculateSupportCharge(SupportChargeInput),parseSupportChargePolicy이며 앞의calculateSupportFee 제안 이름을 대체한다. [최종 계약](../enterprise-ai-economics/support-charge/production-contract.md)을 확인했다. 통합은 같은 transaction에서 인식 후 모수·전이 의존·고정 정책·FX·현재 접근을 확인하고result.cost를maintenance_support/maintenance로 저장한다. quantity×rate로 이 금액을 다시 곱하지 않는다. 정책 wrapper·manifest·API/UI는 통합 구현이 남아 있다.

청구8bfac33105790d86eb80a0c14391ae15c344615a의 실제 계약은CompareBillingScope.execute와DrizzleBillingScopeReader(db,projectionReader),billingCorrectionSignalFields다. [최종 계약](../enterprise-ai-economics/billing-scope/contract.md)을 확인했다. 공통 readSnapshot의 동일tx에 reader를 결합하고fresh currentAccess와고정 입력의 현재 이용권을 응답 직전 확인한다. 원래 청구에는dataMode가 없으므로 명시적 fixed mapping proof를 통합에서 연결한다. 민감 홈설정 읽기 거절은 다시 시도하거나 우회하지 않는다. 정정신호는 실제confirm의 동일tx에연결하고 HTTP/UI 검증을 추가한다.

999283e 전체 gate는2026-10-08 02:29:13UTC에exit1로 끝났다. 6950시험PASS/0FAIL/2SKIP, application64분기 부족이며V8/2495rawsource불변을보존했다. 소스고정을해제하고위 두커밋을통합하되이 결과를후속코드의최종gate로전용하지않는다.
