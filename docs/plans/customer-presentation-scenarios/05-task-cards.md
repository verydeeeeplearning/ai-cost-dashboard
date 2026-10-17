# 05 상세 작업 카드

7단계·28개 작업·84개 수용 기준입니다. 최신 상태는 task-ledger.json과 아래 카드에 기록합니다. 구현·검증 중이며 전체 완료가 아닙니다. 단계별 독립 병렬 실행을 요구하지 않습니다. 의존 작업이 제공하는 계약과 정상 경로를 확인한 뒤 진행합니다. 비단순 제품 변경은 RED→GREEN→REFACTOR를 적용하고 문서·단순 문구는 의미/표시 확인을 합니다.

## CDP-01. 기준선·기존 변경 보호

단계: P1. 선행: 없음. 상태: verified_local.

기존 확인/수정 대상: [HANDOFF.md](../../../HANDOFF.md), [package.json](../../../package.json), [PLAN_uiux-layout-screen-audit-20261015.md](../../../docs/plans/PLAN_uiux-layout-screen-audit-20261015.md). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 최신 통합 HEAD와 미커밋, 실행 중 서버·DB·출력, 소유 파일을 기록하고 기존 실패를 분리합니다.

**RED 또는 선행 검토:** 기준선 누락이나 보호 파일 변경을 검출하는 문서 검사부터 준비합니다.

**GREEN·정리:** 기존 기록을 다시 쓰지 않고 이번 작업의 manifest와 로그 경로만 추가합니다.

**수용 기준:**

- [x] CDA-001: 통합 HEAD·작업 트리 변경·설정 원문 해시·보호 산출물·실행 프로세스의 기준선이 남습니다.
- [x] CDA-002: 128GB 전체 상한(2026-10-17 사용자 승인)·16GiB 여유·DB 8개/각512MiB·서버 예약1GiB를 현재 실측과 대조합니다.
- [x] CDA-003: 기존 전체 품질 미완료와 이번 작업 시작 상태를 구분하고 원본 Desktop 소스를 덮어쓰지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-02. 기존 기능과 60개 사례의 지원 여부 대사

단계: P1. 선행: CDP-01. 상태: in_progress.

기존 확인/수정 대상: [enterprise-customer-page.tsx](../../../src/app/enterprise-customer-page.tsx), [server-workspace-client.tsx](../../../src/app/enterprise/server-workspace-client.tsx), [decisions.ts](../../../src/application/enterprise/use-cases/decisions.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 60개 사례를 실제 engine·API·DTO·화면·저장 대상과 연결합니다. 없는 연결은 구현 간극으로 기록합니다.

**RED 또는 선행 검토:** 한 개 사례의 API 또는 상세 경로가 빠지면 준비 완료가 되지 않는 연결표 검사를 작성합니다.

**GREEN·정리:** 새 계산기 대신 기존 경로의 입력 전달·조회 누락을 수정할 작업에 연결합니다.

**수용 기준:**

- [ ] CDA-004: CS-A01~J06 모두 재사용 함수·API·화면·필수 입력·저장 대상 또는 명시적 간극을 가집니다.
- [ ] CDA-005: 11개 업무 화면과 D01~D04·X01·X02·분석·출력의 진입 경로를 분류하고 하드코딩 사례를 식별합니다.
- [ ] CDA-006: 지원되지 않는 경우 성공 화면을 만들어 대체하지 않고 관련 작업의 미완료로 추적합니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-03. 사용자 결정과 표시 계약

단계: P1. 선행: CDP-01. 상태: in_progress.

기존 확인/수정 대상: [enterprise-shell.tsx](../../../src/presentation/enterprise/enterprise-shell.tsx), [screens.module.css](../../../src/presentation/enterprise/screens.module.css), [05-current-delivery-scope.md](../../../docs/plans/enterprise-ai-economics/05-current-delivery-scope.md). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 새 사용자 결정에 따라 고객 화면의 시연·합성·mock 표시를 제거할 범위를 정합니다. 데이터 의미·내부 provenance는 유지합니다.

**RED 또는 선행 검토:** 시연 표시는 제거되지만 예상·부분합·미확인·권한 제한은 남는 화면 기대값을 고정합니다.

**GREEN·정리:** 이미 저장한 원문을 일괄 치환하지 않고 표시용 문구만 다룹니다.

**수용 기준:**

- [ ] CDA-007: 배너·제목·목록·상세·오류·인쇄·일반 CSV의 표시 계약과 원본 기술 자료의 범위를 구분합니다.
- [ ] CDA-008: dataMode=demo·syntheticDependency·근거 권리·감사·해시를 변경하지 않습니다.
- [ ] CDA-009: 실제 청구·체결·지급·고객 검증으로 상태를 승격하지 않으며 계획·확정·추정 등 업무 의미를 유지합니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-04. 사례·데이터 계약 고정

단계: P1. 선행: CDP-02, CDP-03. 상태: in_progress.

기존 확인/수정 대상: [decisions.ts](../../../src/application/enterprise/dtos/decisions.ts), [synthetic-company-settings.ts](../../../src/application/enterprise/dtos/synthetic-company-settings.ts), [synthetic-company-settings-schema.ts](../../../src/infrastructure/persistence/synthetic-company-settings-schema.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** catalogKey·datasetVersion·sessionId와 기존 엔티티 참조의 관계를 정의합니다. 60개 사례와 12개 업무의 manifest를 고정합니다.

**RED 또는 선행 검토:** 중복 키·잘못된 조직·없는 대상·호환되지 않는 fixed profile·같은 이름의 다른 ID를 거부하는 계약 검사를 준비합니다.

**GREEN·정리:** 범용 새 도메인과 새 테이블을 기본안으로 추가하지 않습니다.

**수용 기준:**

- [ ] CDA-010: 각 사례는 이름·부서·업무·기간·기준안·변경 조건·기대 결과·경로·현재 권한을 가진 manifest로 정의됩니다.
- [ ] CDA-011: 일반 사례 manifest와 customer-support/v2 전용 profile 계약을 분리하고 기존 고정 schema를 보존합니다.
- [ ] CDA-012: 케이스 수 60·유형 10·업무 12의 중복/누락 검사가 통과하며 모든 상태는 구현 전 planned입니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-05. 조직·업무·기간 자료 구성

단계: P2. 선행: CDP-04. 상태: in_progress.

기존 확인/수정 대상: [services.ts](../../../src/application/enterprise/use-cases/services.ts), [service-outcomes.ts](../../../src/application/enterprise/use-cases/service-outcomes.ts), [enterprise-ui-final-seed.ts](../../../test/support/enterprise-ui-final-seed.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 가상 조직 1개·부서8개·업무12개, 완료 기준·역할·기간을 기존 서비스·조직 계약에 맞춰 준비합니다.

**RED 또는 선행 검토:** 다른 부서·업무·기간의 참조가 섞이거나 실존 개인정보가 들어가면 자료 검사가 실패해야 합니다.

**GREEN·정리:** 공유 기준 자료는 한 번 생성하고 업무별 입력만 분리합니다.

**수용 기준:**

- [x] CDA-013: 12개 업무가 실제 BusinessService와 완료 정의·기간·부서 참조를 가지며 이름만 다른 복제본에 그치지 않습니다.
- [ ] CDA-014: 2026-07~09 관측과 2026-10~12 계획을 분리하고 비교는 같은 기간·단위에서 수행합니다.
- [ ] CDA-015: 표시 이름에는 시연·합성이 없고 내부 생성 근거와 사용 모드는 유지됩니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-06. 공개 가격·성능·환율 참조 고정

단계: P2. 선행: CDP-04. 상태: in_progress.

기존 확인/수정 대상: [reference-data](../../../src/infrastructure/reference-data), [bundled-public-evidence-reader.ts](../../../src/infrastructure/enterprise/bundled-public-evidence-reader.ts), [public-analysis-client.tsx](../../../src/app/enterprise/public-analysis-client.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 현재 사용 가능한 발행 자료에서 모델·공급 옵션·GPU·환율·정책의 참조를 고정합니다.

**RED 또는 선행 검토:** 누락·철회·단위 불일치·캐시/배치 가격 미지원 후보는 금액을 만들지 않도록 검사합니다.

**GREEN·정리:** 기존 공개 reader와 적용 판단을 사용하고 새 외부 수집을 선행 조건으로 만들지 않습니다.

**수용 기준:**

- [ ] CDA-016: 모든 공개 수치는 sourceRef·release/revision·기준일·통화·단위·권리·적용 범위를 가집니다.
- [ ] CDA-017: 확인하지 않은 최신 가격·계약 할인·품질 수치를 사실로 생성하지 않습니다.
- [ ] CDA-018: 기준자료를 바꾼 경우 새 datasetVersion과 평가를 만들며 배포한 snapshot을 수정하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-07. 10개 유형의 입력·관측 구성

단계: P2. 선행: CDP-05, CDP-06. 상태: in_progress.

기존 확인/수정 대상: [operating-time.ts](../../../src/domain/enterprise/operating-time.ts), [resource-allocation.ts](../../../src/domain/enterprise/resource-allocation.ts), [product-unit-economics.ts](../../../src/domain/enterprise/product-unit-economics.ts), [enterprise-operations-fixtures.ts](../../../test/support/enterprise-operations-fixtures.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 60개 사례의 원시 입력을 구성하고 결과는 기존 엔진으로 생성합니다. 6개 공유 자원·8개 계약·6개 투자 조합·4개 상품 조건을 연결합니다.

**RED 또는 선행 검토:** 독립 산식과 맞지 않는 분모·중복 원천·원가/현금 혼합·미확인=0을 실패로 잡습니다.

**GREEN·정리:** 기본 입력에서 의미 있는 축만 바꾸는 builder를 사용하고 무관한 난수는 사용하지 않습니다.

**수용 기준:**

- [ ] CDA-019: 모든 사례의 입력과 결과를 분리하고 seed 결과값의 수동 주입을 금지합니다.
- [ ] CDA-020: 36개 업무×월 관측 묶음에서 비용·건수·토큰·공수가 서로 맞고 실제 trace와 혼동하지 않습니다.
- [ ] CDA-021: 잘못된 파일·중복 수입 사례는 검증 대기 자료로 구성하며 무결성이 깨진 확정 DB를 만들지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-08. 기존 유스케이스를 통한 seed

단계: P2. 선행: CDP-07. 상태: in_progress.

기존 확인/수정 대상: [services.ts](../../../src/application/enterprise/use-cases/services.ts), [decisions.ts](../../../src/application/enterprise/use-cases/decisions.ts), [investments.ts](../../../src/application/enterprise/use-cases/investments.ts), [observations.ts](../../../src/application/enterprise/use-cases/observations.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 참조 순서에 따라 기존 write/validate/confirm/freeze를 호출합니다. 새 seed CLI와 receipt는 계획의 제안 파일입니다.

**RED 또는 선행 검토:** 같은 세션·같은 버전 재실행, 중간 실패·재개, 다른 버전 혼합의 반례를 먼저 작성합니다.

**GREEN·정리:** 기존 UoW·멱등을 이용하고 한 번의 거대한 transaction이나 직접 결과 INSERT를 만들지 않습니다.

**수용 기준:**

- [ ] CDA-022: 빈 전용 DB에서 모든 참조를 생성하고 사례→실제 ID/개정/평가/지문 매핑 receipt를 남깁니다.
- [ ] CDA-023: 같은 세션·버전 seed 재실행에 업무·개정·감사·결과 수가 중복 증가하지 않습니다.
- [ ] CDA-024: 중간 실패 후 커밋한 단계부터 복구하고 불완전한 세션은 고객 진입 대상으로 공개하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-09. 로컬 실행 구성과 API 연결

단계: P3. 선행: CDP-01, CDP-04. 상태: planned.

기존 확인/수정 대상: [server-container.ts](../../../src/infrastructure/config/server-container.ts), [enterprise-composition.ts](../../../src/infrastructure/http/routes/enterprise-composition.ts), [uiux-next-server.ts](../../../test/support/uiux-next-server.ts), [server-workspace-session.ts](../../../src/app/enterprise/server/server-workspace-session.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 전용 loopback 실행에서 기존 Next 경로·HTTP factory·UoW를 사용합니다. 실행 설정과 준비 코드를 테스트 파일에서 분리할 최소 범위를 정합니다.

**RED 또는 선행 검토:** 비전용 origin·잘못된 Host·환경 off·임의 조직 ID에서 준비 자료에 접근하지 못하는 검사를 작성합니다.

**GREEN·정리:** src가 test/support를 import하지 않게 하고 production 경로에 시험용 인증을 삽입하지 않습니다.

**수용 기준:**

- [ ] CDA-025: 실제 Next 페이지→실제 API→전용 DB로 조회·저장이 이어지고 fetch 응답 mock으로 대체하지 않습니다.
- [ ] CDA-026: localhost 전용 토큰·fixture endpoint를 외부 호스트에 노출하지 않으며 고객 보류 flag를 전역 false로 바꾸지 않습니다.
- [ ] CDA-027: 진입 환경은 로컬 시연으로 명시하고 외부 링크 제공은 별도 배포·인증 작업으로 남깁니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-10. 저장과 서버 재시작 복원

단계: P3. 선행: CDP-08, CDP-09. 상태: planned.

기존 확인/수정 대상: [migrate.ts](../../../src/infrastructure/db/migrate.ts), [enterprise-operating-unit-of-work.ts](../../../src/infrastructure/db/enterprise-operating-unit-of-work.ts), [enterprise-ui-v6v7-fixture.ts](../../../test/support/enterprise-ui-v6v7-fixture.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 현재 메모리 fixture와 별도로, 소유 경로가 분명한 디스크 PGlite를 전용 실행 구성에서 사용합니다.

**RED 또는 선행 검토:** 저장→정상 종료→같은 데이터 디렉터리 재시작 뒤 개정·지문·참조가 달라지는 반례를 검사합니다.

**GREEN·정리:** DB 패키지는 infrastructure/db 내부에서만 사용하고 기존 운영 DB와 환경을 재사용하지 않습니다.

**수용 기준:**

- [ ] CDA-028: 브라우저 새로고침뿐 아니라 정상 서버 재시작 후에도 저장한 선택·개정·평가가 유지됩니다.
- [ ] CDA-029: DB 닫힘·예약·실제 저장량을 기록하고 한도 초과 시 불완전 성공으로 진행하지 않습니다.
- [ ] CDA-030: 버전·migration 불일치나 손상 자료는 자동 삭제·재seed하지 않고 원문을 보존하며 설명합니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-11. 다중 사례·세션 참조 분리

단계: P3. 선행: CDP-04, CDP-09. 상태: in_progress.

기존 확인/수정 대상: [server-workspace-session.ts](../../../src/app/enterprise/server/server-workspace-session.ts), [server-operations-panel.tsx](../../../src/app/enterprise/server/server-operations-panel.tsx), [server-product-panel.tsx](../../../src/app/enterprise/server/server-product-panel.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** URL과 저장 참조 key를 session·dataset·organization·mode·service·case·화면 대상별로 분리합니다.

**RED 또는 선행 검토:** 사례 A 저장→B 방문→뒤로→새 탭·다른 세션에서 A의 model ID가 B에 섞이는 회귀를 작성합니다.

**GREEN·정리:** 권한·금액·결과를 브라우저에 복제하지 않고 서버 참조만 보관합니다.

**수용 기준:**

- [ ] CDA-031: 동일 이름의 두 사례와 서로 다른 세션에서도 저장 대상과 목록 선택이 구분됩니다.
- [ ] CDA-032: URL 직접 진입은 같은 대상을 복원하며 세션이 다른 오래된 URL은 다른 자료로 대체하지 않습니다.
- [ ] CDA-033: 예전 단일 사례 storage key는 명시적으로 읽기 호환하거나 이행하며 묵시적으로 새 사례에 적용하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-12. 변경 중 이동·동시 요청 복구

단계: P3. 선행: CDP-11. 상태: planned.

기존 확인/수정 대상: [server-navigation-guard.tsx](../../../src/app/enterprise/server/server-navigation-guard.tsx), [server-workspace-session.ts](../../../src/app/enterprise/server/server-workspace-session.ts), [server-persistent-command-key.ts](../../../src/app/enterprise/server/server-persistent-command-key.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 사례 전환·뒤로가기·재요청에서 draft와 저장 결과를 구분하고 Abort/sequence/CAS를 유지합니다.

**RED 또는 선행 검토:** 느린 A 응답 이후 B 선택, 중복 클릭, 저장 응답 유실, 낡은 generation의 수정으로 실패를 재현합니다.

**GREEN·정리:** 기존 command hook과 navigation guard를 확장하고 별도 상태 저장 라이브러리를 추가하지 않습니다.

**수용 기준:**

- [ ] CDA-034: 이전 사례의 늦은 응답이 현재 입력·결과·저장 참조를 덮어쓰지 않습니다.
- [ ] CDA-035: 응답 유실은 같은 멱등 키로 확인하고 한 번의 의도에 결과·감사가 한 번만 저장됩니다.
- [ ] CDA-036: 미저장 입력 이동과 충돌 복구가 사용자가 이해할 문구로 동작하고 임의 덮어쓰기를 하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-13. 업무·검토 목록과 메뉴 연결

단계: P4. 선행: CDP-08, CDP-09, CDP-11. 상태: in_progress.

기존 확인/수정 대상: [enterprise-shell.tsx](../../../src/presentation/enterprise/enterprise-shell.tsx), [decision-home-client.tsx](../../../src/app/enterprise/decision-home-client.tsx), [screen-context.ts](../../../src/application/enterprise/dtos/screen-context.ts), [server-workspace-client.tsx](../../../src/app/enterprise/server-workspace-client.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 기존 셸에 업무·검토 목록을 연결하고 이름·부서·유형·기간·상태 검색과 페이지 이동을 제공합니다.

**RED 또는 선행 검토:** 첫 20개만 보이거나 목록 선택이 항상 기본 support/assist를 여는 회귀를 작성합니다.

**GREEN·정리:** 새 대시보드나 기존 D01 집계 의미 변경 없이 얇은 사례 조회·목록을 추가합니다.

**수용 기준:**

- [ ] CDA-037: 60개 사례가 검색·필터·페이지 이동으로 모두 발견되고 각 항목에서 연결 대상에 도달합니다.
- [ ] CDA-038: D01의 권한 있는 작업 집계와 전체 사례 목록 수를 혼합하지 않습니다.
- [ ] CDA-039: 모든 업무 메뉴가 기본 대상 선택 또는 목록을 제공하고 ID 입력이나 막힌 고객 연결 안내를 요구하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-14. 공급·공수·전체 비용 화면 연결

단계: P4. 선행: CDP-07, CDP-12, CDP-13. 상태: in_progress.

기존 확인/수정 대상: [decision-workspace-client.tsx](../../../src/app/enterprise/decision-workspace-client.tsx), [server-operations-panel.tsx](../../../src/app/enterprise/server/server-operations-panel.tsx), [server-ledger-tca-panel.tsx](../../../src/app/enterprise/server/server-ledger-tca-panel.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** CS-A/B/C 18개 사례를 기존 비교·운영·원장 화면에서 선택·수정·계산·저장하도록 연결합니다.

**RED 또는 선행 검토:** A/B/C 대표 입력 변경이 화면과 서버 평가에 다른 결과를 만드는지 먼저 검사합니다.

**GREEN·정리:** 기존 엔진·공개 가격·동일 범위 조건을 유지하고 화면의 고정 문구·단계 입력만 parameter화합니다.

**수용 기준:**

- [ ] CDA-040: 18개 사례가 각자의 입력·기간·원천을 표시하며 기본 support 수치를 재사용하지 않습니다.
- [ ] CDA-041: B01~04의 독립 분·호출·토큰 결과가 API와 화면에서 일치합니다.
- [ ] CDA-042: 가격·비용 범위 미지원 사례는 사유와 보완 행동을 표시하고 새 계산 결과로 위장하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-15. 공유·계약·투자 화면 연결

단계: P4. 선행: CDP-07, CDP-12, CDP-13. 상태: in_progress.

기존 확인/수정 대상: [server-investment-panel.tsx](../../../src/app/enterprise/server/server-investment-panel.tsx), [server-investment-workflows-panel.tsx](../../../src/app/enterprise/server/server-investment-workflows-panel.tsx), [server-contract-transition-panel.tsx](../../../src/app/enterprise/server/server-contract-transition-panel.tsx), [decision-portfolio-client.tsx](../../../src/app/enterprise/decision-portfolio-client.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** CS-D/E/F 18개 사례를 원천·배부·계약·조합 화면에 연결하고 실제 조회·개정·미리보기·고정을 사용합니다.

**RED 또는 선행 검토:** 원천 이중 합산, 전환일 응답 혼동, 다른 역할 시간 상계, 50:50 임의 배부를 실패로 재현합니다.

**GREEN·정리:** 고정된 단일 PF-Q4/B-CASH 설명을 현재 대상에 맞춰 바꾸고 기존 정책을 재사용합니다.

**수용 기준:**

- [ ] CDA-043: 18개 사례에서 원천·배부·계약·투자 사이의 같은 ID·개정·금액을 확인할 수 있습니다.
- [ ] CDA-044: D01~03과 F01~03의 수치, 의존·상호 배제·한도 제한이 일치합니다.
- [ ] CDA-045: 선택·승인·예산·지급 상태를 구분하고 연결되지 않은 명령을 완료처럼 표시하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-16. 실적·품질·상품 화면 연결

단계: P4. 선행: CDP-07, CDP-12, CDP-13. 상태: in_progress.

기존 확인/수정 대상: [decision-followup-client.tsx](../../../src/app/enterprise/decision-followup-client.tsx), [server-billing-observation-panel.tsx](../../../src/app/enterprise/server/server-billing-observation-panel.tsx), [server-product-panel.tsx](../../../src/app/enterprise/server/server-product-panel.tsx), [server-product-revenue-panel.tsx](../../../src/app/enterprise/server/server-product-revenue-panel.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** CS-G/H/I 18개 사례에서 원시 관측→검증→확정→평가→정정을 기존 경로로 연결합니다.

**RED 또는 선행 검토:** 단위·모집단·기간 불일치, 중복 청구 표현, 지원비 중복, 정정으로 과거 평가 변경을 실패로 검사합니다.

**GREEN·정리:** 고객지원 전용 자동 feed를 모든 업무에 억지로 확장하지 않고 typed import와 기존 관측 API를 이용합니다.

**수용 기준:**

- [ ] CDA-046: 18개 사례를 조회할 수 있고 결측·비교 제한을 0이나 성공 상태로 채우지 않습니다.
- [ ] CDA-047: CS-I01~04의 예상 매출·원가·범위 이익과 화면·CSV 값이 일치합니다.
- [ ] CDA-048: 정정한 관측으로 만든 새 평가와 이전 고정 평가를 각각 조회할 수 있습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-17. 검토·선택·승인·후속 상태

단계: P5. 선행: CDP-14, CDP-15, CDP-16. 상태: in_progress.

기존 확인/수정 대상: [decision-workspace-review-requests.tsx](../../../src/app/enterprise/decision-workspace-review-requests.tsx), [decision-review-client.tsx](../../../src/app/enterprise/decision-review-client.tsx), [decision-followup-client.tsx](../../../src/app/enterprise/decision-followup-client.tsx), [decision-investment-commands.tsx](../../../src/app/enterprise/decision-investment-commands.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** CS-J 6개를 기존 업무 상태·검토 요청·선택·투자 한도·예산·실행·후속 검토에 연결합니다.

**RED 또는 선행 검토:** 고정 버튼이 선택/승인/지급까지 생성하거나 과거 기록을 수정하는 경로를 실패로 검사합니다.

**GREEN·정리:** 기존 상태 머신과 명령을 사용하고 사례 전용 성공 분기를 만들지 않습니다.

**수용 기준:**

- [ ] CDA-049: CS-J01~06 모두 현재 상태·이전 기록·다음 가능한 행동을 보여줍니다.
- [ ] CDA-050: 읽기 전용 역할과 작성·예산 권한을 기존 action으로 구분하며 정상 권한으로 끝까지 진행할 수 있습니다.
- [ ] CDA-051: 정정·선택·후속 평가는 과거 고정 결과와 명시적으로 연결되고 무단 상태 승격이 없습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-18. 관측 공급과 전용 profile 호환

단계: P5. 선행: CDP-04, CDP-08, CDP-16. 상태: in_progress.

기존 확인/수정 대상: [fixed-synthetic-company-profiles.ts](../../../src/infrastructure/enterprise/fixed-synthetic-company-profiles.ts), [synthetic-company-template-profile.ts](../../../src/infrastructure/enterprise/synthetic-company-template-profile.ts), [prepare-synthetic-company-settings.ts](../../../src/application/enterprise/use-cases/prepare-synthetic-company-settings.ts), [capture-synthetic-company-measurements.ts](../../../src/application/enterprise/use-cases/capture-synthetic-company-measurements.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 고객지원 전용 profile은 해당 사례에만 사용하고 다른 업무는 기존 관측 입력 계약으로 공급합니다. 시연 진행은 명시적 다음 기간 적용으로 제어합니다.

**RED 또는 선행 검토:** 고정 cohort·1000건·role key가 다른 업무를 고객지원 집단으로 해석하는 반례를 작성합니다.

**GREEN·정리:** 필요한 binding을 새 버전으로 추가하되 기존 profile/schema/저장 원문을 완화하거나 재해석하지 않습니다.

**수용 기준:**

- [x] CDA-052: 12개 업무의 관측 공급 방식이 명시되고 profile 지원 여부를 근거 없이 확대하지 않습니다.
- [ ] CDA-053: 동일 기간 feed 반복 적용은 중복 사건을 만들지 않고 다음 기간·정정은 별도 개정입니다.
- [ ] CDA-054: 운영 스케줄러·외부 API·실모델 호출 없이 고객이 확인할 저장 관측과 후속 결과가 생성됩니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-19. 화면 간 이동·근거·출력 연결

단계: P5. 선행: CDP-14, CDP-15, CDP-16, CDP-17. 상태: planned.

기존 확인/수정 대상: [server-review-output-client.tsx](../../../src/app/enterprise/server/server-review-output-client.tsx), [decision-csv-download.tsx](../../../src/app/enterprise/decision-csv-download.tsx), [server-workspace-shell-context.ts](../../../src/app/enterprise/server/server-workspace-shell-context.ts), [enterprise-shell.tsx](../../../src/presentation/enterprise/enterprise-shell.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 11개 화면·D01~D04·X01/X02·분석·기존 출력에서 현재 업무·안건·기간과 고정 참조를 유지합니다.

**RED 또는 선행 검토:** 상세→근거→닫기→뒤로→출력에서 다른 사례 수치가 섞이는 회귀를 작성합니다.

**GREEN·정리:** 기존 report·CSV serializer를 재사용하고 새 보고서 엔진을 만들지 않습니다.

**수용 기준:**

- [ ] CDA-055: 사례마다 목록→상세→비교→근거→저장 결과가 같은 대상·개정으로 이어집니다.
- [ ] CDA-056: 다운로드·인쇄 값은 현재 고정 결과와 일치하고 현재 read/report 권한을 검사합니다.
- [ ] CDA-057: URL 직접 복원·뒤로가기·근거 초점 복귀·과거 개정 열기가 기존 동작을 보존합니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-20. 고객 화면 문구 정리

단계: P5. 선행: CDP-03, CDP-19. 상태: planned.

기존 확인/수정 대상: [enterprise](../../../src/presentation/enterprise), [server](../../../src/app/enterprise/server), [decision-synthetic-sync.tsx](../../../src/app/enterprise/decision-synthetic-sync.tsx). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 표시 계약에 따라 시연·합성·mock·fixture·전용 서버 등 개발 문구와 fixture 이름을 사용자 표현으로 바꿉니다.

**RED 또는 선행 검토:** 권한·미확인 상태를 포함한 화면/인쇄/일반 CSV에서 문구·의미 검사를 먼저 수행합니다.

**GREEN·정리:** 표시 mapper와 명시적 문구 사전을 사용하며 JSON 원문·hash·sourceId 문자열 치환은 하지 않습니다.

**수용 기준:**

- [ ] CDA-058: 고객에게 노출되는 전 화면·목록·빈 상태·오류·툴팁·일반 내보내기에 별도 시연용 표시가 없습니다.
- [ ] CDA-059: 예상·계획·확정·미확인·부분합·접근 제한과 공개 출처·기준일을 보존합니다.
- [ ] CDA-060: 내부 provenance와 기술 원문은 유지하고 사용자 화면에 raw JSON dump로 노출하지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-21. 산술·관계·60개 자료 검증

단계: P6. 선행: CDP-07, CDP-14, CDP-15, CDP-16. 상태: in_progress.

기존 확인/수정 대상: [enterprise](../../../test/unit/domain/enterprise), [enterprise](../../../test/integration/db/enterprise), [actuals-comparison.ts](../../../src/domain/enterprise/actuals-comparison.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 60개 사례의 필수 관계·입력·기대 결과를 독립 oracle와 domain 검사로 대조합니다.

**RED 또는 선행 검토:** 비교 대상 교환, 같은 원천 두 번, 결측→0, 반올림 잔액, 분모 혼동을 삽입해 검사 실패를 확인합니다.

**GREEN·정리:** 이미 있는 금전·분·토큰 도우미를 사용하고 제품 함수를 기대값 산출에 그대로 복제하지 않습니다.

**수용 기준:**

- [ ] CDA-061: 60개 사례 각각 산술 또는 unknown/비교 제한 기대값의 증거를 가집니다.
- [ ] CDA-062: 부서 합계+미배분=원천, 현금과 비용 분리, 기간·통화·단위·원천 중복 대사가 통과합니다.
- [ ] CDA-063: 숫자 oracle는 독립 계산이며 엔진 결과를 그대로 snapshot 정답으로 만들지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-22. API·DB·권한·복구 검증

단계: P6. 선행: CDP-10, CDP-11, CDP-12, CDP-17, CDP-18. 상태: in_progress.

기존 확인/수정 대상: [enterprise](../../../test/integration/http/enterprise), [enterprise](../../../test/integration/db/enterprise), [shared-resource-native-production.test.ts](../../../test/integration/http/shared-resource-native-production.test.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 실제 handler/UoW/PGlite로 각 사례군 저장과 역할·조직·세션·정정·충돌을 검사합니다.

**RED 또는 선행 검토:** 권리 회수·감사 실패·중간 seed 실패·409·응답 유실의 회귀를 보존합니다.

**GREEN·정리:** 기존 통합 fixture를 재사용하고 고객 연결 검증으로 이름을 바꾸지 않습니다.

**수용 기준:**

- [ ] CDA-064: 10개 유형의 정상 저장·조회·수정 경로와 관련 rollback/멱등/현재 권리 검사가 통과합니다.
- [ ] CDA-065: GET 전후 write count 불변과 다른 조직·mode·session 참조의 차단이 확인됩니다.
- [ ] CDA-066: 저장/정정 실패 후 기존 정상 자료가 유지되고 동일 요청 복구가 중복 저장을 만들지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-23. 고객 탐색과 조작 E2E

단계: P6. 선행: CDP-13, CDP-19, CDP-20, CDP-22. 상태: planned.

기존 확인/수정 대상: [enterprise-ui-v6v7](../../../test/e2e/enterprise-ui-v6v7), [uiux](../../../test/e2e/uiux), [uiux-next-server.ts](../../../test/support/uiux-next-server.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 실제 Next 브라우저로 60개 조회와 12개 대표 조작 여정을 실행합니다. fetch/DB 결과를 UI 옆에서 대조합니다.

**RED 또는 선행 검토:** 목록의 마지막 페이지·새 탭·느린 요청·숫자 변경·새로고침·재시작을 실패 시나리오에 포함합니다.

**GREEN·정리:** 기존 Playwright 설정과 named locator를 재사용하고 DOM 내부 state에 결과를 주입하지 않습니다.

**수용 기준:**

- [ ] CDA-067: 60개 사례가 목록에서 발견되고 맞는 화면·입력·결론·근거를 보여준다는 개별 증거가 있습니다.
- [ ] CDA-068: 12개 대표 여정의 입력→API→계산→저장→재방문이 모두 통과합니다.
- [ ] CDA-069: 준비되지 않은 버튼·모든 행이 같은 사례를 여는 링크·정상 요청의 연결 보류 화면이 없습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-24. 표시·반응형·접근성 검증

단계: P6. 선행: CDP-20, CDP-23. 상태: planned.

기존 확인/수정 대상: [visual.spec.ts](../../../test/e2e/uiux/visual.spec.ts), [native-zoom.spec.ts](../../../test/e2e/uiux/native-zoom.spec.ts), [PLAN_uiux-layout-screen-audit-20261015.md](../../../docs/plans/PLAN_uiux-layout-screen-audit-20261015.md). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 11개 업무 화면과 D/X·분석·출력을 긴 이름·큰 금액·미확인·여러 사례에서 확인합니다.

**RED 또는 선행 검토:** 390px·200% 확대·키보드·테마 변경에서 잘림·초점 상실·구분 누락을 먼저 재현합니다.

**GREEN·정리:** 기존 공통 셸·탭·표·drawer를 고치며 미완 UI 개선계획과 겹치는 파일은 합의된 현재 상태를 기준으로 합니다.

**수용 기준:**

- [ ] CDA-070: 1920×1080·2560×1440·1440×900·1536×864·390×844에서 주요 여정을 확인합니다.
- [ ] CDA-071: 밝은/어두운 테마·키보드·실제 200% 확대·현재 사례 표시·검색 초기화가 동작합니다.
- [ ] CDA-072: 표 내부 스크롤과 문서 넘침을 구분하며 중요한 버튼·상태·합계가 잘리거나 숨지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-25. 자료 규모와 응답 시간 확인

단계: P7. 선행: CDP-10, CDP-23. 상태: planned.

기존 확인/수정 대상: [read-decision-home.ts](../../../src/application/enterprise/use-cases/read-decision-home.ts), [decision-home-client.tsx](../../../src/app/enterprise/decision-home-client.tsx), [PLAN_enterprise-home-completion.md](../../../docs/plans/PLAN_enterprise-home-completion.md). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 실제 60개 사례 자료에서 목록·상세·계산·저장의 전후 응답을 같은 조건으로 측정합니다.

**RED 또는 선행 검토:** 전체 사례를 하나의 거대 bootstrap으로 로드하거나 N+1·중복 /api/me가 재발하는 검사를 추가합니다.

**GREEN·정리:** 기존 batch·페이지·권리 검사를 보존하고 500건 상한을 확대하지 않습니다.

**수용 기준:**

- [ ] CDA-073: 상세는 선택 대상만 읽고 목록 기본20개에서 누락·중복 없이 3페이지를 탐색합니다.
- [ ] CDA-074: 같은 소스·DB·환경의 warm 30회에서 목록/상세 p95 2초, 미리보기3초, 저장2초 이하 목표를 평가하며 첫 컴파일은 별도 기록합니다.
- [ ] CDA-075: 동시 5세션에서 혼합·오류가 없고 지연과 자원을 공개합니다. 목표 미달을 통과로 바꾸지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-26. 공통 품질과 기존 회귀

단계: P7. 선행: CDP-21, CDP-22, CDP-23, CDP-24, CDP-25. 상태: planned.

기존 확인/수정 대상: [package.json](../../../package.json), [CURRENT-QA.md](../../../docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/CURRENT-QA.md). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 공통 품질 11개 명령과 Main·Enterprise 관련 회귀를 소유 출력 경로에서 실행합니다.

**RED 또는 선행 검토:** 기존 실패·새 실패·환경 미준비를 구분하고 종료 코드만으로 사용자 여정 통과를 판단하지 않습니다.

**GREEN·정리:** 영향 검사를 먼저 실행하고 변경 뒤 필요한 묶음 게이트만 한 번 정리합니다.

**수용 기준:**

- [ ] CDA-076: typecheck·lint·format:check·lint:arch·db:check·test:coverage·test:e2e·test:e2e:platform·check:static·build·audit --prod 결과를 각각 기록합니다.
- [ ] CDA-077: 실제 Clerk/운영 PG 등 준비되지 않은 범위는 미검증으로 남기고 대역 통과를 대체 증거로 쓰지 않습니다.
- [ ] CDA-078: 기존 55/180·DWI48·UXA78·정렬48 기준의 상태를 자동 완료로 바꾸지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-27. 재시연·복원·세션 교체

단계: P7. 선행: CDP-10, CDP-18, CDP-23. 상태: planned.

기존 확인/수정 대상: [server-workspace-session.ts](../../../src/app/enterprise/server/server-workspace-session.ts), [migrate.ts](../../../src/infrastructure/db/migrate.ts), [enterprise-ui-runtime-paths.ts](../../../test/support/enterprise-ui-runtime-paths.ts). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 운영자용 세션 생성·초기 사례 복제·재시작·자료 버전 복원 절차를 기존 DB 안의 분리 범위로 제공합니다.

**RED 또는 선행 검토:** 작성 중인 세션을 초기화하거나 공개 참조를 지우는 복원 시나리오를 실패로 검사합니다.

**GREEN·정리:** 기존 세션 삭제 대신 새 세션을 생성·전환하고 기존 결과를 보존합니다.

**수용 기준:**

- [ ] CDA-079: 새 세션은 동일 기준 사례를 제공하고 이전 세션의 고객 조작은 그대로 조회됩니다.
- [ ] CDA-080: 재시작·버전 교체·부분 실패 복구를 수행해 현재/이전 세션의 데이터 무혼합을 확인합니다.
- [ ] CDA-081: 오래된 고객 탭은 만료 안내·선택 복구를 제공하고 다른 세션의 같은 이름을 자동 열지 않습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## CDP-28. 최종 인수 기록과 실행 안내

단계: P7. 선행: CDP-26, CDP-27. 상태: planned.

기존 확인/수정 대상: [HANDOFF.md](../../../HANDOFF.md), [README.md](../../../docs/README.md), [05-current-delivery-scope.md](../../../docs/plans/enterprise-ai-economics/05-current-delivery-scope.md). 제안 신규 파일은 [연결 설계](01-baseline-and-architecture.md)의 책임표를 따릅니다.

**구현:** 사례별 현재 상태·실행 명령·사용 경로·자료 버전·증거·미검증·복원 절차를 작성합니다.

**RED 또는 선행 검토:** 60개 사례·84개 기준 중 증거 없는 완료 항목이 있으면 인수를 실패로 처리합니다.

**GREEN·정리:** 계획 원장과 실제 증거만 갱신하고 배포·push·태그를 자동 실행하지 않습니다.

**수용 기준:**

- [ ] CDA-082: 60개 사례와 84개 수용 기준 각각 상태·코드 버전·실행 환경·증거 경로가 연결됩니다.
- [ ] CDA-083: 로컬 고객 시연 준비와 실제 고객 연동·운영 전체 완료·외부 배포를 구분해 보고합니다.
- [ ] CDA-084: 사용자가 기존 화면에서 탐색·비교·저장·재방문하는 실행 안내와 미완료 목록을 확인할 수 있습니다.

제출 증거: 소유 파일 diff/해시, 선행 검토 또는 RED 결과, 해당 구현/표시 결과, 수용 기준별 실제 증거 경로. 제품 시험이 필요한 작업은 정상·실패·복구의 입력과 결과를 함께 남깁니다.

## 원장 갱신 규칙

[task-ledger.json](task-ledger.json)과 [acceptance.csv](acceptance.csv)에 planned → in_progress → implemented_local → verified_local 상태와 실제 증거를 기록합니다. implemented_local은 검증 완료가 아닙니다. 고객 연결·운영 미검증은 별도 필드/보고로 남기며 기존 계획 원장을 일괄 완료 처리하지 않습니다. 파일 경로가 실제 구현에서 달라지면 기존 재사용 책임과 새 경로를 함께 기록합니다.


## Notes & Learnings — 2026-10-16 상품·공개 요금

CDP-06은 일반/캐시/배치14개 가격의 출처·조건·현재 권리 검사까지 진행했습니다. A전체 사례와 GPU·환율·정책의 통합 고정은 남습니다. CDP-07/08/16은 I6사례의 정식 API 저장·매출 정정·계정 환산 미확인과 입력 보완을 확인했습니다. CDP-21/22는 독립 금액·과거 개정·멱등·원문 hash·쓰기/처리 권한을 확인했습니다. UI·CSV·36개 월 관측·전체60개 대사는 미완료이므로 관련 수용 기준을 완료로 바꾸지 않습니다. 상세 RED/GREEN과 소유72개 파일은 구현 기록의 source-checkpoint-03.json을 확인합니다.


## Notes & Learnings — 2026-10-16 비용 경계·원천

CDP-07/08/14/21/22에서 C6사례의 원시 비용을 기존 TCA 저장/preview/freeze에 연결했습니다. 현금·기간 원가·미확인, 명시 범위와 제외, 같은 GPU 사건의 포함 관계, 환율 없는 단위 계산, 현재 공개 근거 이용권과 과거 개정을 구분합니다. C05는 기존 고정 공개 ECB의 정상 준비·수집·reference 경로를 사용합니다(CDP-06). 11개 고정 평가와9파일28회귀를 확인했으며, 화면·CSV·A전체·관측36묶음·전체60개 대사가 남아 관련 기준을 완료로 올리지 않습니다. 소유75개 파일과 RED/GREEN은 source-checkpoint-04.json을 확인합니다.


## Notes & Learnings — 2026-10-16 월간 관측·품질

36개 월간 묶음과 H6사례를 일반 측정 API와 기존 TCA·가치 평가 경로로 구성했습니다. 계획/실적은 같은 기간·모집단의 한 자료에서 개정으로 분리하고, 다른 집단은 별도 완료 정의로 저장합니다. 개별 품질 점수 한도와 집계 합격률을 기존 token-supply-chain/1 계약으로 구분했습니다. CDA-052는12개 업무의 공급 방식·고정 profile 보존과 실제 수입142개/평가72개를 확인해 verified_local로 기록합니다. UI·전체 실적 비교·다음 기간 적용 화면·전체60개 기준은 완료로 올리지 않습니다. 과거 계획 기준일은 자체 가정 원문에 있으며 이번 시스템 등록/평가 시각과 다릅니다. 기간 시작 전 플랫폼 고정은 확인하지 않았습니다.

## Notes & Learnings — 2026-10-16 검토·승인·예산 연결

J01~J06을 일반 안건·평가·검토·선택·투자·실행·권리 명령으로 준비했습니다. J03은 11개 비용 범주의 계획과 장기 전망의 승인 예산을 별도로 저장하고, 명시한 기간 해석을 거쳐 동일 금액을 예약·연결합니다. 원문과 재전송의 현재 처리 권한을 확인합니다. J05는 과거 검토·고정 평가·선택을 보존하고 별도의 후속 확인 요청을 만듭니다. J06은 이전 원문의 권한을 되살리지 않고 새 근거의 새 안건을 준비합니다. 관련 8파일 45시험과 타입·대상 lint·서식·계층이 통과했습니다. 상세 내용은 [검토 상태 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/review-state-implementation.md), 소유 89개 파일은 source-checkpoint-06.json을 따릅니다. 디스크 journal·고객 화면·전체 60개 대사와 공통 품질은 남아 있으며, CDP-17은 in_progress이고 검증 완료 기준은 5/84개를 유지합니다.

## Notes & Learnings — 2026-10-16 월간 비교·청구 표현

G01~G05는 기존 월간 원문에 고정 선택·실행 사건·명시 적용 범위·후속 비교를 연결했습니다. 정정은 부모 비교를 보존하며 결측과 기간 불일치는 계산된 0으로 바꾸지 않습니다. G06은 혼합 CSV를 거부한 뒤 청구 표현만 확정하고 실제 native 원장을 생성합니다. 조직·세션을 포함한 원문의 바이트·파서·행 대조를 추가했으며, 기존 4개 예시와 기존 validator의 다른 조건을 유지했습니다. 추가형 0086과 동일 테이블 구조의 snapshot을 메모리 DB에서 확인했습니다. DB7파일38개 고유 시험과 단위3개, 타입·대상 lint·서식·계층·DB 검사가 통과했습니다. [실적 비교 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/actuals-implementation.md)과 source-checkpoint-07.json을 따릅니다. 소유103개 파일이며 화면·CSV·디스크 실행·전체60개 대사와 공통 품질은 남아 검증 완료는5/84개를 유지합니다.


## 2026-10-16 계약 분석 후속

CDP-07/08/15/21/22에서 기존 계약8개의 정상 인식 정책8개·소비1개·전환 미리보기12개를 연결했습니다. 원본8개 개정을 보존하고 수요별 분기 지급1,500,000/3,000,000원, 선납의 분기 현금4,000,000원과 기간 원가3,000,000원, 계획 잔량80,000건, 날짜별 기간 원가3,000,000/2,000,000/1,000,000원을 확인했습니다. 지난 due 사건을 지급 완료로 바꾸지 않습니다. E03은 기존 의무 해제 근거가 없어 미확인과 확인 부분만 반환하며 중복 기간 대사가 남습니다. E05의 두 공개 환율·E06의 보류 작업·E02의 미사용 금액/환급 소비와 모든 화면 연결은 남습니다. 관련8파일43시험과 최신 증거는 구현 기록 contract-analysis-implementation.md/source-checkpoint-08.json을 따릅니다. 전체5/84기준을 유지합니다.


## 2026-10-16 선납 정상 소비·계약 화면 후속

E02의 고정 지급·인식 정책에서 기존 recognizeContractPrepayment를 정상 API로 소비합니다. 임의 금액/경과월 입력 없이 계약 시간대의 월을 선택하고 경과 원가·미사용 기간 금액·향후 지급·전체 미지급 의무·환급 조건을 구분합니다. 기존 계약 화면과 E02 준비의4개 선납 미리보기에 연결했으며 관련15파일86시험이 통과했습니다. 처리 권리 회수의 반환 직전 차단, 예산 검토자 읽기/뷰어 거부, 화면 이동·늦은 응답과 공통 표 계약을 확인했습니다. 실제 브라우저·전체60개 receipt·새 생산 빌드/전체 품질은 남아 수용 기준5/84개를 유지합니다. prepayment-implementation.md/source-checkpoint-09.json을 따릅니다.


## 2026-10-16 두 고정 환율의 E05 평가 후속

공식 ECB15일 인용과1,547바이트 XML 원문을 확인·보존하고9일 자료와 별도로 정상 출처·수집·native FX를 준비합니다. 같은 USD1,000 지급3개를 하나의 원장 identity/개정2개·평가2개로 고정합니다. 원장 사건 ID·과거 평가·조직 기본 환율을 보존하고15일 처리 권리 회수는 그 자료의 새 계산만 차단합니다. 관련7파일21시험과 정적 검사가 통과했습니다. contract-fx-implementation.md/source-checkpoint-10.json을 따르며 UI·CSV·전체60개 receipt·runtime·공통 품질·수용 기준5/84개의 미완료는 유지합니다.

## Notes & Learnings — 2026-10-16 갱신 기한·보류

E06의 기한 전·경과 조건을 정상 안건·workflow 고정 평가·보류 선택·관측·일반 작업·홈 조회로 연결했습니다. 검토 시작과 실제 마감을 구분하고 기한이 지난 작업은 대기 상태여도 OVERDUE를 유지합니다. 기존 계약 개정·미체결·해지 조건 미확인과 전체 TCA 비교 제한을 보존합니다. +09:00 기한을 저장하기 전 UTC로 정규화해 native hash 오류를 수정했습니다. 재실행·조회 무쓰기·CAS·권리 회수·viewer 거부와 관련 DB6파일10시험·단위4파일23시험이 통과했습니다. [갱신 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/renewal-implementation.md)과 source-checkpoint-11.json을 따릅니다. 장기 시연의 업무 기준일 분리·고객 화면/CSV·전체 receipt/runtime·E03·A전체·J06·전체 품질은 남습니다. 전체 기준5/84개와 작업의 in_progress 상태를 유지합니다.

## Notes & Learnings — 2026-10-16 전환 지급 계획과 의무

E03의 조건부 전환 계획과 의무 미확인을 정상 원장·고정 TCA·workflow 평가에 분리했습니다. 원장 없이 workflow에 초안 비용만 연결한 첫 시도는 COST_SCOPE_UNCONFIRMED였습니다. 기존 보호를 유지하고 대안3개의 원장과 고정 평가를 연결했습니다. 기존10월 지급과 중복 비용의 별칭을 한 번만 합산하고, 운영 중복1개월을 계약의 분기 서비스 기간과 혼동하지 않습니다. 계약 지급 의무나 체결 상태를 바꾸지 않습니다. [전환 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/transition-implementation.md)과 source-checkpoint-12.json을 따릅니다. 고객 화면·전체60개 대사·runtime와 공통 품질이 남으므로 전체5/84기준과 관련 작업의 in_progress를 유지합니다.

## Notes & Learnings — 2026-10-16 공개 API 과금 소비

A01·03·04·05를 정상 가격 조회·조건부 토큰 계산·선택 수치 저장·원장/TCA·workflow 평가로 연결했습니다. 기존 일반 가격과 효력일 보호를 유지합니다. 출처 ID를 근거 ID로 잘못 쓴 초기 요청은 거부됐고, 기존 native 저장 명령으로 실제 근거 문서를 만든 뒤 적용했습니다. 캐시 읽기/쓰기/일반 입력의 비중과 두 TTL, 배치 항목을 대조하며 현재 권리 회수의 새 계산 차단과 과거 읽기를 검증합니다. 관련8파일61시험이 통과했습니다. [API 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/model-api-implementation.md)과 source-checkpoint-13.json을 따릅니다. A02/A06과 기능 적용 조건·고객 화면/CSV·전체 receipt/runtime·전체 품질은 남아 전체5/84기준과 CDP-14의 in_progress를 유지합니다.

## Notes & Learnings — 2026-10-16 A06 응답시간 판정

기존 안건에 응답시간 제약이 없어 기존 평가기·저장·API·표시에 선택적 responseTime과 통계별 ms 상한을 추가했습니다. 평균이나 부분 범위를 p95 전체 응답으로 사용하지 않고 미확인을 유지합니다. A06의 더 낮은 비용 후보도 품질과 응답 기준에 미달할 수 있도록 정상 자료를 저장했습니다. 공통 모델을 쓰는6개 아티팩트의 이전 원문·bundle을 보존하고 정확 버전으로 재현합니다. 핵심71시험과 표시28시험, 타입·대상lint·계층과 source pin 검사를 확인했습니다. [응답시간 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/response-time-implementation.md)과 source-checkpoint-14.json을 따릅니다. A02·기능 조건·고객 화면/전체 receipt/runtime·전체 품질이 남아 전체5/84기준과 CDP-14의 in_progress를 유지합니다.


## 2026-10-16 A02 월·피크 용량 기반

기존 크기 산정과 임대 묶음 계산을 재사용해 정확한 공개 운영점의 월·피크 용량 계약을 추가했습니다. 고정 곡선과 자체 수요/가동률/여유율을 구분하고 피크 누락은 미확인입니다. 관련4파일107시험이 통과했으며 정상 API·공개 가격·native 원문·원장/TCA·workflow·고객 화면 연결은 남습니다. gpu-capacity-foundation.md/source-checkpoint-15.json을 따르고 전체5/84기준을 유지합니다.


### A02 처리량 단위 정정

기존 변환기의 tput_per_gpu는 입력·출력 합산입니다. source-checkpoint-15.json의 출력 전용 계산을 현재 결과로 사용하지 않습니다. 요청 토큰 합계를 맞춘 RED3실패→GREEN108시험과 source-checkpoint-16.json을 따릅니다. 정상 저장/API/고객 화면은 남습니다.


## 2026-10-16 A02 정상 저장·평가 연결

GPU 공개 처리량과 인스턴스 시간 비용을 정상 API·native 근거·원장/TCA·workflow에 연결했습니다. A01~A06의 안건6개·TCA12개·workflow6개를 함께 준비하고 재실행·권리 회수·과거 읽기를 검증했습니다. 공개 EC2 직접비를 관리형 추론 전체 견적이나 고객 품질로 표시하지 않습니다. gpu-cost-implementation.md/source-checkpoint-17.json을 따릅니다. 고객 화면·60개 runtime·전체 품질은 남고 전체5/84기준을 유지합니다.


## 2026-10-16 디스크 저장·재개 기반

준비 기록의 원자적 파일 교체·generation과 전용 DB의 소유/migration 검사·종료/재개를 추가했습니다. 관련6파일31시험에서 실제 서비스 API의 같은 ID·개정·감사 건수와 준비 기록을 복원했습니다. 아직 Next 화면·사용자 선택 저장·전체60개 runtime의 재시작 검증은 아닙니다. presentation-storage-implementation.md/source-checkpoint-18.json을 따르며 전체5/84기준을 유지합니다.


## 2026-10-16 실제 Next 저장과 재시작

A02의 기존 안건 화면→실제 Next API→전용 디스크 DB 경로에서 보류 기록을 저장하고 정상 재시작 뒤 같은 기록·개정·평가·지문을 확인했습니다. 로컬 구성의 참조·환경·생성 파일 경계와 정상 종료/후검사도 확인했습니다. presentation-next-implementation.md와 source-checkpoint-19.json을 따릅니다. 전체60개 receipt·메뉴·12여정·CSV·전체 품질은 미완료이며 전체5/84기준을 유지합니다.


## 2026-10-16 단계별 준비와 재개 기반

기존 seed 명령의 입력 해시·running/done·CAS 진행 보존을 추가했습니다. 실제 자원6개·계약8개/논리12개 연결에서 완료 기록 전 중단·다음 단계 전 중단·멱등 재개를 확인했습니다. 전체60개 adapter와 원시 입력 checksum·주/보조 참조·J06 실제 프로세스 중단은 미완료입니다. seed-coordinator-implementation.md/source-checkpoint-20.json을 따르며 전체5/84기준을 유지합니다.


## 2026-10-16 비용 사례의 고정 원장 참조

비용 사례가 실제 TCA 원장과 개정을 가리키도록 target 종류를 보완했습니다. 현재 이용권과 업무 일치를 검증하며 기존 decision 대상도 보존합니다. 관련5파일33시험·타입·대상lint/서식·계층이 통과했습니다. 원장 화면·보조 참조·전체 adapter는 남고 전체5/84기준을 유지합니다. fixed-targets-implementation.md/source-checkpoint-21.json을 따릅니다.


## 2026-10-16 비용 변형의 평가 참조 보존

6개 비용 사례의 모든 변형을 원장 ID/개정/hash·평가 ID/지문으로 보존하고 파일 재개 뒤 대조했습니다. 원장·경계·평가 scenario/manifest와 업무 범위를 확인하며 금액은 receipt에 복제하지 않습니다. 관련7파일40시험·타입·대상lint/서식·계층이 통과했습니다. cost-bindings-implementation.md/source-checkpoint-22.json을 따르며 전체 실행기·화면은 남고 전체5/84기준을 유지합니다.
