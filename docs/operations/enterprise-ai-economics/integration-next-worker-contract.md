# 통합 담당의 병렬 소비 계약 (2026-10-08)

기반 HEAD 3b74f812a54b847bb261129433e5376e04bac100. 원본 output/ 보존. 관측 UoW와 residual contract 시험은 통합 미커밋이며 worker 범위 밖이다.

## 완료
계획 실행 producer API: 3b74f812. legacy-plan-ledger-api-contract.md와 legacy-plan-ledger-api/README.md 참고. 동일 tx 실제 PGlite HTTP→복원→저장→TC freeze 3파일27시험, type/lint/format/artifact/architecture pass. native 8 artifacts Git bytes SHA256 대사 완료. Next/TCP/browser는 미실행. UI 소비를 즉시 시작할 수 있다.
V3/V4 followup 7ead62b→b98d7dc 통합, native artifact_sha256 57개 Git bytes 일치. 전역 수용 상태는 자동 승격하지 않았다.

## T08 기존 담당에게 맡길 좁은 범위
소유 허용: src/domain/tca/cost-line.ts, src/infrastructure/persistence/tca-ledger-schema.ts; 이 두 파일과 직접 관련된 전용 신규 tests/docs/helper만. 통합 작업자는 현재 두 파일을 수정하지 않는다.
기반 charge-units c02c657 leaf를 사용하여 CostLineRevision schemaVersion=2의 명시 quantity unit/dimension, rate denominator unit/dimension, 고정 전환 방향/factor/revisionId/payloadHash/채택 개정 계약을 정의한다. v1 wire/parser/hash/golden은 그대로 유지하고 단위를 추론하지 않는다. v2 originalAmount는 calculateChargeAmount 결과와 일치해야 하며 unknown은 알려진 0으로 바꾸지 않는다. 변환 adopted 플래그 자체는 고객 입력을 신뢰하지 않는다고 명시하고 실제 scoped 채택 조회는 integration 책임으로 남긴다. 기존 parser export가 v1/v2를 명시 dispatch하게 하되 old v1 strict extra-field rejection을 유지한다. 40자 초과 computed Money 저장은 명시 unknown/지원 불가 경계로 다루며 문자열 truncate나 Number 전환은 금지한다.
소유 제외: evaluate-ledger/engine artifact/registry, repository/SQL/journal/schema index/UoW/backup/composition/API/UI, decisions/investments/source-rights. 통합은 현 current TCA979 및 projection92 보존 archive를 고정한 뒤 이 소비 변경을 통합한다. worker는 엔진 artifact를 재생성하지 않는다. DB insert/read 및 scoped conversion evidence/rights/adoption, SQL, API/UI 연결은 통합 담당이 이어서 구현한다.
전용 v1/v2 roundtrip, 변조/금액 불일치/누락 단위/GB-GiB·FX/40자 경계, 기존 strict v1 golden 시험 및 type/scoped lint/format를 반환한다. 완료 상태를 parser/domain 범위와 실제 DB/HTTP/unrun으로 분리한다.

## 진행 중
통합 소유 decisions.ts/investments.ts에 canonical binding/current rights/source state를 신규 명령·preview 최종조회·성공 replay에 연결 중. evidence provider 담당의 decision-evaluation.comparison / commercial-contract-repository.evidence 제품 패치와 중복하지 않는다.
관측 fixed evaluation target 등록의 current read/process 구분은 별도 통합 수정 중이다.

## 남은 기능
지원 요금 typed 정책 저장/소비; billing 실제 fixed projection/counterfactual와 확인→후속 signal; tail/readiness 소비; raw parser/mapping/보존 만료 기능; UI/Next 실 사용자 흐름·180개 정확 판정; 이후 고정 HEAD whole gate. 실제 고객/운영 DB/외부 발송 보류는 유지한다.


G04 판정 대사: acceptance-task-map.csv의 concrete_oracle는 같은 측정 행 p99 검사와 평균-only의 p99 충족 미확인이며 dataset_mode=synthetic_or_legacy_golden이다. 실제 공개 p99 양성이 필수라는 문장은 해당 원래 수용 기준에 없다. 합성 양성·위반/실제 공개 결측을 분리하고 source parser/consumer/UI를 연결한 뒤 판정한다. 현재 UI/consumer 완료를 선언하지 않는다.
