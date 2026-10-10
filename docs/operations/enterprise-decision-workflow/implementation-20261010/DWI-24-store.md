# 변화 신호의 실제 저장 명령 연결

기존 work_item v1과 workflow의 불변 개정·자연키·CAS를 재사용합니다. 0070은 정책·원천 참조·발생 상태를 같은 workflow 개정에 연결하는 sidecar만 추가합니다. 기존 work_item, analysis_job, 0069와 계산 엔진은 바꾸지 않습니다.

Observations의 review_signal 저장 명령과 실제 청구 정정 확정 hook에서 같은 transaction으로 work item과 이력을 저장합니다. 클라이언트 수치·판정 대신 실제 고정 condition/target과 서버 reviewData를 읽습니다. 담당·기한·설명과 in_progress는 현재 work_item에서 보존합니다. 다른 업무 개정과 CAS가 충돌하면 덮어쓰지 않습니다.

원인과 정책은 구분합니다. 기한의 원인은 기한 정의 개정, metric의 원인은 고정 target 개정, 청구 정정의 원인은 실제 confirmedImport ID입니다. 정책은 review_condition 개정·hash와 decision-work-signal/1의 정상 유지 24시간·재발 간격 24시간·정상 샘플 최대 간격 6시간을 고정합니다. SQL은 확정 import·원천 entity/revision/hash·조직·mode·condition/target·정책 hash·발생 상태 전이를 대사합니다.

현재 refs에는 review_signal entity별 최신 revision만 저장합니다. 이전 원문과 refs는 불변 observation/workflow/sidecar 개정에 남깁니다. source revision의 재전송은 전체 이력에서 판정합니다. 한 묶음의 서로 다른 원천 entity 상한은 128개입니다. 반복 개정 수에는 이 상한을 적용하지 않습니다. 새 entity 상한 초과·CAS 충돌·감사 실패는 원자적으로 rollback하며 과거 자료를 삭제하지 않습니다.

상세 GET은 두 번의 새로운 snapshot에서 현재 read 권한을 확인하고 저장하지 않습니다. 보류와 캐시 재전송은 decisions writer capability와 현재 process 권한을 검사합니다. 상세는 전체 parent 원천에 대한 엄격한 접근 경계입니다. 일부 원천 회수 시 상세가 차단되며 D01 목록의 접근 가능한 부분 표시와 D01/D04 UI는 남은 범위입니다.

실제 날짜가 없는 계약 갱신, manual 조건, 서버 판정 자료가 없는 metric은 신호를 만들어 채우지 않습니다. 일반 evidence 정정은 정확한 새 원인 개정을 확인하는 adapter가 없으면 미생성으로 남습니다. 실제 청구 정정의 확정 hook만 확인된 원인 개정을 전달합니다. 자동 정상 해제와 재발은 서버가 확인한 새 판정 자료가 있을 때 기존 reducer로 저장합니다. 자료 수집 consumer·화면 완료를 주장하지 않습니다. work item은 안건 결정·투자 승인·실현 효과를 뜻하지 않습니다.

## 검증

- RED01: 저장 application 모듈이 없는 상태의 실패를 확인했습니다. SQL 초안의 syntax 및 JSONB 연산 우선순위 오류는 별도의 구현 중 실패이며 동작 RED 증거로 확대하지 않습니다.
- GREEN06: SQL/HTTP와 기존 순수 helper 2개 파일 8개 시험 통과입니다.
- history01: 동일 원천 130개 개정에서 현재 refs 1개와 불변 이력 130개, 감사 실패 전체 rollback, 이력 UPDATE/DELETE 거부를 확인했습니다.
- rights01 및 final02: 동일 SQL/HTTP 3개 시험 통과입니다. 동일 원인 10개 신호→작업 1개/통지 1회, 보류·기한 만료 재개, GET 반복 조회 0write, query 중복400·customer mode404, capability/현재 회원 권한, 실제 저장한 private source의 process만 회수할 때 read200·보류/재전송422, read 회수403, DB 행 hash 변조 응답 거부를 확인했습니다.
- scoped format01/02, lint01/02를 실행했습니다. root의 decision-actions-typecheck-fixed, decision-actions-db-fixed, decision-actions-arch, decision-actions-static은 PASS입니다. 기존 관측·정정·보고 회귀와 통합 lint는 인수인계 시점에 실행 중입니다.
- index expression의 table qualifier 차이를 고유 drift 출력 01에 보존하고 정확한 index metadata만 0070에 반영했습니다. metadata-diff02의 실제 출력은 No schema changes, nothing to migrate입니다. 별도 0071 migration을 정식 목록에 추가하지 않았습니다.

실제 고객 연결·운영 DB·배포·commit/push는 수행하지 않았습니다. DWI-24 전체 카드 완료는 보류합니다.

## 통합 검증 보완

0070의 journal 시각이 기존 0069보다 앞선 문제를 새 항목만 1791770400005로 교정했습니다. 기존 항목은 보존했습니다. `decision-actions-migration-order`의 기존 순서 시험 2개와 빈 DB·재적용·해시/시각 대조 시험 3개가 통과했습니다. 실제 PostgreSQL 증분 업그레이드의 증거로 확대하지 않습니다.

현재 production reviewData는 고정 outcome 자료의 valid_outcomes/completion_count를 제공합니다. 실제 기한과 확정 청구 정정의 명령도 연결했습니다. 비용·품질 변화와 새로운 정상 관측을 공급하는 자동 consumer는 남아 있습니다. 정상 해제·재발의 reducer와 저장 구조가 있다는 사실을 자동 수집 완료로 바꾸지 않습니다.
