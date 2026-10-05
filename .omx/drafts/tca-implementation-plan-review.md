# TCA·ClusterMAX 구현계획 독립 검토

결론: **APPROVED**

검토 범위는 계획 문서와 근거 문서의 의미 검증이다. 제품 구현, 외부 웹 조회, 브라우저 실행, 제품 시험은 수행하지 않았다. 확인 원본은 `docs/plans/PLAN_tca-clustermax-implementation.md`, `docs/plans/tca-clustermax/WORK_PACKAGES.md`, `docs/plans/tca-clustermax/acceptance-implementation.csv`, `docs/design/tca-clustermax/06-contracts-and-verification.md`, `docs/design/tca-clustermax/07-uiux-design.md`, `.omx/drafts/tca-implementation-data-map.md`, `.omx/drafts/tca-implementation-ui-map.md`이다. 코드 연결점은 핵심 파일 존재와 일부 현재 분기만 독립 확인했다.

## 중대한 결함

중대한 결함은 발견하지 못했다.

## 확인 결과

- 범위: 작업 패키지는 7개 단계와 52개 작업을 포함하고, 추적표는 header 제외 90개 수용 기준을 포함한다. 추적표의 `owner_task`는 모두 존재하는 작업 ID를 가리키며, 시험 파일·증거 필드와 `not_started` 상태가 모두 채워져 있다.
- 의존 관계: 52개 작업의 `선행 작업` 참조에는 누락된 작업 ID가 없고, 의미상 순환 의존도 확인되지 않았다. 고수준 단계도 TC1 계약·권한 → TC2 근거/수집 및 TC3 TCA → TC4/TC5 → TC6 → TC7로 이어져 승인 전제나 운영 확인을 앞당기지 않는다.
- 4개 영역 보존: 계획은 TCA 원장·공급 상품/ClusterMAX·Goodput·실적/가치의 도메인, 저장, API, 화면, 권한, 보고/CSV를 모두 다룬다. TC7은 범위 축소가 아니라 고정 실행·승인·보고·공유 통합과 회귀 증거 단계로 정의되어 있다.
- 현재 공개 자료와 기존 연동만 보유한 상태: 계획은 공개 단가·공개 벤치마크·수동 큐레이션·합성 fixture와 실제 청구/성과/가치를 구분한다. 미입수 자료를 0원, 0%, 실현 ROI, 실측 성공률로 승격하지 않도록 TC6-2, TC6-5~TC6-9, C10, UX10~UX11에 방어가 걸려 있다.
- 버전과 보안: ScenarioInput7, ResultDocument3, EconomicEvaluationResult1을 parser, normalizer, hash, engine, reader, export, 공유 차단까지 연결하도록 되어 있다. 현재 코드에도 `engineVersionOf`, Result version 2 분기, 공유 codec, 권한 enum 등 해당 위험 지점이 실제로 존재한다.
- stable project workload mapping: 현재 workload template key를 직접 재사용하지 않고 `project_workloads` UUID와 revision mapping을 추가하는 계획이다. TC1-4와 TC3-5가 과거 JSON·해시 불변, 교차 조직/프로젝트 FK, 자동 재연결 금지를 검증한다.
- read-only transaction 재사용 금지: 현재 `actuals-repository.ts`의 `useReadSnapshot`이 `repeatable read, read only`임을 전제로, 경제성 평가 저장은 별도 read/write snapshot 포트와 원자 저장을 요구한다. TC6-8 RED에도 read-only tx 저장 반례가 있다.
- release/write gate/rollback: TC1-5, 계획 7.3, TC7-7이 reader 선배포, writer 차단, 시험 환경 제한 활성화, 운영 승인 뒤 적용, rollback 시 reader 유지와 writer off를 분리한다. 계획 작성 자체를 운영 승인으로 해석하지 않는다고 명시되어 있다.
- UI 경로와 kind/state: 제품 경로는 `/hardware`, `/mix?tab=tca`, `/mix?tab=goodput`, `/projects/[projectId]/actuals`를 기본안으로 잡고, 시안 hash/localStorage/합성 수치가 운영 구현 원본이 아니라고 분리한다. measurement/value 권한과 `preview/validated/confirmed/rejected/superseded`, value review state가 작업 단위에 반영되어 있다.
- 테스트와 완료 기준: 각 작업은 기존 연결 파일, 신규 제안 파일, RED/GREEN/REFACTOR 완료 증거를 갖는다. 공통 품질 명령, 5개 해상도와 320px/200% 확대, 성능 p95 300ms, 조직 격리, 공개 공유 canary, 백업/복원까지 계획되어 있다.
- 추정 현실성: 인원·착수일·병행 가능 시간이 없으므로 날짜를 확정하지 않는 선택은 타당하다. 다만 실행자는 각 TC 작업 착수 시 계획의 지시에 따라 1~4시간 단위의 검증 가능한 하위 작업으로 실제 분해해야 한다. 현재 52개 상위 작업을 각각 1~4시간으로 끝낼 수 있다고 오해하면 안 되지만, 원문 계획은 그 오해를 명시적으로 금지한다.

## 승인 조건

현재 계획은 구현 착수용으로 승인 가능하다. 별도 REVISE가 필요한 중대한 누락은 없다. 실행 시에는 TC1에서 capability/write gate, 버전 호환 golden, 권한 projection, project workload mapping을 먼저 고정한 뒤 TC2/TC3 병행으로 들어가는 것이 안전하다.
