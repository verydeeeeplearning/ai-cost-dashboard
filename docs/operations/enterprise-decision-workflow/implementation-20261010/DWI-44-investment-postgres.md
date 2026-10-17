# DWI-44 투자 예산 PostgreSQL 경합

운영 연결 대신 root가 준비한 localhost PostgreSQL 시험 포트에서 고유한 `dwi44_` DB를 새로 만들었습니다. 기존 DB·자료는 삭제하지 않았습니다. 현재 migration의 해시를 확인하고 기존 공급 입력→고정 TCA→선택→양수 승인 명령 fixture를 그대로 사용합니다.

## 실제 실패와 수정

`dwi44-investment-concurrency-red-04`에서 서로 다른 PostgreSQL pid의 잠금 대기를 확인한 뒤, 각각 승인 한도 전액을 요청한 예약 두 건이 모두 HTTP 201을 반환했습니다. 한도가 중복 사용되는 실제 실패입니다. 잠금 이전에 시작한 repeatable read snapshot은 앞 요청의 commit 이후에도 오래된 배정 합계를 읽었습니다.

`lockCurrentAuthorization`의 기존 write 전용 잠금을 같은 portfolio 행의 실제 row version 갱신으로 바꿨습니다. `current_revision_id`를 자기 값으로 갱신하며 고정 개정·generation·updated_at는 변경하지 않습니다. 기다린 요청은 기존 UoW의 40001 재시도로 새 snapshot에서 합계를 확인합니다. 도메인 한도 계산·DDL·저장 hash는 변경하지 않았습니다.

호출자는 승인·예약/연결/해제·분할의 쓰기 경로뿐입니다. 메서드 첫 줄의 `requireInvestmentWrite`도 유지합니다. 읽기 snapshot이나 읽기 캐시는 이 갱신을 실행하지 않습니다.

## 확인 결과

- `dwi44-investment-concurrency-green-05`: 실제 pid별 Lock barrier 이후 성공 예약 1건과 승인 한도 이내 합계를 확인했습니다. 동일 키의 병렬 재전송은 같은 저장 응답을 반환하고 링크·배정·감사를 추가하지 않습니다. 해제 후 감사 실패 500은 링크·배정·감사를 rollback하고 같은 키의 정상 재시도는 성공합니다. 현재 역할을 회수한 뒤 저장 응답을 재전송하면 403입니다. portfolio identity 전체와 고정 revision hash는 유지됩니다. 실행 시간은 132.19초입니다.
- `dwi44-investment-budget-commands-green-07`: 실제 PG에서 정상 분할→정확한 고정 mapping의 프로젝트 예산 연결→두 부분 해제를 확인했습니다. 예산 기준선을 다시 승인하지 않으며 status/snapshot과 portfolio identity 전체를 유지합니다. 실행 시간은 142.93초입니다.
- `dwi44-investment-concurrency-green-08`: 강화한 같은 경합 시험이 다시 통과했습니다. 두 번째 요청의 HTTP 422 `VALIDATION_FAILED`와 write callback 재실행을 확인했습니다. 일시적인 500을 한도 거절로 오인하지 않았습니다. 실행 시간은 144.92초입니다.
- `dwi44-investment-type-02`, `dwi44-investment-source-type-04`: 전체 타입 검사가 통과했습니다.
- `dwi44-investment-final-lint-09`: 담당 변경 파일의 lint가 통과했습니다.

red01은 고정 비용보다 작은 초기 승인 한도의 준비 실패입니다. red02~03은 새 route에서 명시 fixture clock을 빠뜨린 준비 실패입니다. green06은 기준선 전체금액과 다른 분할액의 연결이 정상 기각된 시험 준비 실패입니다. 이 기록을 경합 결함이나 구현 성공으로 집계하지 않습니다. 모두 로그를 보존했습니다.

이 기록은 투자 예산의 시험 범위입니다. root의 상품 수정·합성 매출 경합 기록과 함께 확인하되, 전체 DWI-44의 모든 제품 경합이 완료됐다고 표시하지 않습니다. 실제 고객 계정·지급·운영 배포·외부 전송은 수행하지 않았습니다.
