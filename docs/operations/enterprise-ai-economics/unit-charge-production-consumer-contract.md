# T08 단위 계산·저장 독립 범위

2026-10-08 재개 시 통합 담당은 아래 파일을 수정하지 않았다. 부모가 기존 charge-units 담당에게 이 범위를 배정할 수 있다. 중복 worker를 만들지 않는다.

- `src/domain/tca/cost-line.ts`: v1 보존과 명시적인 v2 비용행 계약·검증.
- `src/infrastructure/persistence/tca-ledger-schema.ts`: v1 strict reader 보존과 v2 typed 복원·hash 대사.
- `src/infrastructure/db/repositories/tca-ledger-store.ts`: 비용행 insert/get/unsupported 검사 및 그 private helper만. 지원료, ledger/head/CAS, current evidence guard는 보존한다.
- 신규 단위 helper·전용 fixture/시험과 `docs/operations/enterprise-ai-economics/unit-charge-production/`의 번호 없는 SQL 제안.

저장하는 quantity의 dimension/unit과 단가의 denominator dimension/unit은 명시적으로 연결한다. 변환 계수·방향·고정 근거와 결과 originalAmount를 대사하며, 누락·다른 차원·지원 정밀도 초과는 값을 추정하거나 자릿수를 잘라 저장하지 않는다. 근거가 필요한 변환은 고정 org/mode/business-service applicability와 기존 evidence 사슬에 포함한다. caller의 observed 라벨을 근거로 채택하지 않는다. 기존 source/FX/resource/support 참조 검사는 우회하지 않는다.

v2 DTO와 포트 생성자, 저장된 예제, 번호 없는 SQL diff를 먼저 전달한다. 통합 담당은 numbered migration/journal/schema index/backup, TC manifest/current rights, HTTP/UI composition, 새 engine artifact와 finite dispatcher를 맡는다. 기존 비용행 v1과 과거 고정 run JSON/hash/fingerprint, 모든 golden 및 95fe/979/953·92/aaa 보관 bundle는 바꾸지 않는다. `9a4f9a06`에는 동일 transaction 청구 hook가 있고, TC953/계획aaa는 `61603e90`에서 독립 복원을 검증했다.

단위 계산·저장·strict 재조회·금액 변조·wrong unit/denominator·고정 conversion evidence·rollback을 격리 정식 migration PGlite에서 검증한다. 원래 fixture의 evidence를 비워 우회하지 않는다. 전사 whole gate와 전체180 기준은 통합 후 별도로 판정한다. 실제 고객 및 운영 DB는 계속 보류다.
