# 상위 Orchestrator·통합 담당 확인 요청

대상 Orchestrator `01a11856-9de6-75b7-a70c-571e8d28803b`, 통합 담당 `01a115b8-b66b-71c7-89b6-02a1af47d0b4`. 현재 환경의 callable 도구에는 cloud_threads/send_message가 없어 다른 스레드로 직접 발송하지 못했다. 이 파일과 최종 handoff가 부모에게 자동 전달되는 요청이다. 외부 메일·채팅은 사용하지 않았다.

## 기존 root·TC CSV·portfolio-state 계약 확인 완료

2026-10-09 부모가 전달한 `8c3207b1`/`e810a4ae`→`ddbd48dd`/`3bfcc377`를 읽기 전용으로 대조했다. root/CSV 제품2파일과 portfolio leaf3파일이 own checkout과 byte-exact다. Next wrapper는 기존 bind factory와 중앙 구성 형태의 차이가 있지만 같은 GET path/DTO를 사용한다. 계약 부재나 DTO 충돌은 아니며 원본 SHA/provenance 확인을 미해결 제품 계약으로 표현한 이전 재요청을 철회한다. 정확한 반환 필드와 차이는 [정정 보고](existing-contract-verification.md)를 따른다. 새 공통 코드나 DTO는 필요하지 않다.

## J07 실제 청구 → 새 native TC 원장 연결

현재 소유 checkout의 `src/infrastructure/http/routes/enterprise-billing-scope-api.ts`에는 admission/mapping/compare만 있다. `BillingMappingFields` (`src/domain/enterprise/billing-scope-mapping.ts`)는 planLedgerRevisionId를 고정한다. 관측 reader는 economic manifest의 costLedger/boundary/outcome이 매핑의 고정 입력과 같아야 한다. 수동 TcaLedgerCommands는 manual_assumption/assumed를 기록하므로 30 USD 청구를 수동으로 복사해 actual TC라고 표시할 수 없다.

아래 조건을 충족하는 **확정된 typed command·DTO·endpoint가 있는지**와 정확한 SHA/export/반환 경로가 필요하다. 새 endpoint를 UI가 임의 등록하지 않았다.

- 입력: scope, 고정 admission ID/hash, billing mapping ID/revision/hash, 현재 bill head를 재확인할 expected fingerprint, 대상 원장의 expectedRevisionId/expectedGeneration. 정확한 필드 이름과 UUID 규칙은 통합 담당이 정한다.
- 서버: 현재 process 권리, admission 원문/parser/artifact, 명시 선택 component·행·economicEventId, 업무/기간/통화/recognition basis를 검증한다. 재시도 Idempotency-Key와 CAS를 함께 적용한다. 정정된 head·fingerprint를 과거 결과로 조용히 재해석하지 않는다.
- 반환: 실제 고정 TCA ledger/boundary/cost line refs와 원문 계보를 갖는 기존 typed TcaLedgerView 또는 통합 담당의 projection DTO. 계산값·result hash·권리는 서버가 생성한다.
- 후속: 같은 billing 서비스/정의/기간의 outcome/labor/quality/value fixture를 명시 연결해 새 TC/Economic/report를 실행한다. 기존 다른 서비스의 측정 fixture를 자동 결합하지 않는다.

이 계약을 받기 전에는 현재 청구 mapping에 고정 outcome/value/Economic ID를 저장·조회하는 UI 보완을 실제 청구 30 USD 기반의 새 TC/Economic 전체 완료로 확대하지 않는다.

## 대형 실행 조율

부모 지시에 따라 새 Next build/브라우저 서버/DB 복사·생성을 실행하지 않았다. 사용자가 삭제한 `.next-platform`은 제품 결함으로 기록하지 않는다. 추가 삭제·Junction unlink·cache 정리도 하지 않았다. 새 prepared browser spec과 추가 quote/revenue native seed는 `ENTERPRISE_UI_J08_FULL_FOLLOWUP=true`에만 활성화한다. 별도 조율 뒤 기존 전용3192·격리DB 경로에서 실행할 수 있다. 실제 고객·운영 인증·승인·지급은 계속 보류한다.
