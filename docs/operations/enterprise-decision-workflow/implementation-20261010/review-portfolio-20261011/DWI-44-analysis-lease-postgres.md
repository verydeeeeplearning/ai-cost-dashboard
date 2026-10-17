# DWI-44 실제 PostgreSQL 분석 작업 경합

격리 localhost PostgreSQL의 서로 다른 연결에서 정상 저장 workflow 평가와 기존 analysis job 명령을 실행했습니다. 새 migration·도메인 계산·제품 잠금 수정 없이 기존 workflow row CAS와 snapshot 재시도를 검증했습니다. 생성 DB 두 개는 각각 순차 사용한 뒤 연결만 닫았으며 자료는 보존했습니다.

`dwi44-analysis-lease-pg-red-01`은 첫 검증 명령 이름입니다. 실제 결과는 처음부터 2건 GREEN이며 제품 결함 RED가 있었다고 기록하지 않습니다. 시험은 63.07초입니다.

- 첫 worker가 claim 개정과 감사를 저장한 transaction을 barrier로 유지하고, 별도 PostgreSQL pid의 실제 Lock 대기를 확인했습니다. 두 번째 연결은 기존 재시도로 새 snapshot을 읽어 실행하지 않았습니다. executor A는 1회, B는 0회이며 receipt 한 개가 저장됐습니다.
- 완료 작업의 두 재전송은 같은 receipt를 반환하고 job 개정·감사·결과를 추가하지 않았습니다. 현재 membership을 viewer로 회수한 뒤 오래된 admin actor의 재전송도 FORBIDDEN으로 거부됐습니다.
- lease 만료 뒤 새 worker가 attempt 2로 완료했습니다. 늦게 돌아온 이전 worker는 저장 receipt를 덮어쓰거나 감사를 추가하지 않았습니다.
- 실제 결과 insert 후 오류를 주입했습니다. claim 개정·감사만 남고 completed 개정·감사·receipt는 함께 rollback됐습니다. 만료 뒤 재시도로 정상 완료했습니다.

현재 소유 검증 파일은 `test/integration/db/enterprise/decision-analysis-job-concurrency.test.ts`입니다. 실제 고객·운영 DB·외부 시스템은 사용하지 않았습니다. 전체 DWI-44 완료 원장은 root가 투자·상품 경합과 함께 판단합니다. 최종 format21·lint24가 통과했습니다. 전체 type23의 담당 오류는 없으며 root routing RED 오류는 root 통합 타입에서 재확인합니다.
