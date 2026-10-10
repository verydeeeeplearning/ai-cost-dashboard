# DWI-04 저장 책임과 UoW 구현

기존 저장소를 대조한 뒤 새 의사결정 상태를 위한 identity·불변 revision 저장소를 추가했습니다. 작업 배정·검토 요청·실행 계획·분석 작업의 payload는 각각 별도 타입과 strict schema를 사용합니다. 종류를 알 수 없는 자유 JSON을 저장하는 범용 문서 저장소가 아닙니다. 기존 평가·선택·관측·감사·멱등 저장소는 그대로 참조합니다.

## 저장 책임과 재사용

| 책임 | 구현·재사용 |
| --- | --- |
| DecisionWorkItem | `work_item` identity와 revision. 담당 역할/개인·기한·보류·사유·신호 key를 저장합니다. 신호 생성·우선순위·전이는 DWI-24/25에서 구현합니다. |
| DecisionReviewRequest | `review_request` revision과 기존 고정 평가 참조. 새 요청이 대체하는 이전 요청을 연결합니다. 제출·수정 전이는 DWI-28에서 구현합니다. |
| ExecutionPlan | `execution_plan` revision과 기존 고정 선택·평가 참조. 기간·적용 범위 설명·성공/복원 기준·관측 참조를 저장합니다. 실제 적용 판정은 DWI-32에서 구현합니다. |
| AnalysisJob | `analysis_job` revision. 고정 case/manifest/engine/policy, 분석 축·Decimal 시나리오 값, attempt·lease·generation·오류·완료 평가를 저장합니다. 실행기·회수·재시도 정책은 DWI-21에서 구현합니다. |
| ScreenProjection | 별도 테이블을 만들지 않았습니다. 기존 평가와 원천에서 조립하며 DWI-45의 성능 측정으로 필요가 입증되면 재구축 가능한 cache를 추가합니다. |
| 고정 경제 결과 | 기존 `enterprise_decision_evaluations`를 사용합니다. 새 작업 저장이 원래 payload·hash·결정 기록을 변경하지 않습니다. |
| 감사·멱등 | 기존 `EnterpriseUnitOfWork`의 audit/idempotency와 같은 transaction에 저장합니다. 별도의 감사·멱등 엔진을 만들지 않습니다. |

## 코드와 이행

- `src/domain/enterprise/decision-workflow.ts`: 네 자료군의 명시적인 필드·상태 타입입니다.
- `src/application/enterprise/ports/decision-workflow-repository.ts`: 읽기·자연키 조회·cursor 목록·불변 개정 추가 계약입니다.
- `src/infrastructure/persistence/decision-workflow-schema.ts`: strict 형식, UUID/시각/Decimal 정규화, canonical hash입니다.
- `src/infrastructure/db/schema/enterprise-decision-workflow.ts`: 조직/mode·종류별 자연키, 고정 개정 참조, 목록 인덱스입니다.
- `src/infrastructure/db/repositories/decision-workflow-repository.ts`: 범위 검사·행 잠금·CAS·원자적인 revision/head 갱신입니다.
- `src/infrastructure/db/enterprise-unit-of-work.ts`: 실제 읽기/쓰기 포트에 연결했습니다. 읽기 포트는 쓰기 메서드를 노출하지 않습니다.
- `drizzle/0055_enterprise_decision_workflow.sql`, 대응 snapshot/journal: 추가형 이행입니다. 기존0000~0054의 내용을 수정하지 않았습니다. 격리 PGlite에만 적용했고 운영 DB에는 적용하지 않았습니다.

기존 시험용 UoW 구현의 호환을 위해 포트 속성은 optional이며 실제 Drizzle 구성 루트에는 항상 연결됩니다. 새 use-case는 포트가 없는 환경을 명시적으로 거부해야 합니다. 이 optional 속성을 임시 메모리 저장이나 성공 응답으로 대체하지 않습니다.

## SQL과 입력 경계

조직·mode를 포함하는 복합 FK로 안건·평가·선택·부모 개정의 범위를 검사합니다. 자연키는 조직·mode·종류 안에서 유일합니다. 동일 자연키를 다른 조직이 사용해도 서로 조회되지 않습니다. cursor는 updatedAt 내림차순과 ID 오름차순을 같은 조건으로 사용합니다.

revision 추가는 현재 identity 행을 잠그고 기대 generation/head를 검사합니다. stale 요청은 false를 반환하며 개정을 추가하지 않습니다. 신규 개정과 head를 같은 transaction에서 확정해야 하며, head가 없는 개정은 지연 제약 trigger가 거부합니다. 기존 고정 참조를 다른 평가로 바꾸거나 합성 의존을 제거하는 후속 개정도 거부합니다.

SQL trigger는 정규 열과 payload의 일치·canonical hash·종류별 필드·담당자 소속·고정 참조를 확인합니다. revision UPDATE/DELETE/TRUNCATE를 금지하고 identity의 범위·자연키·생성자를 바꾸지 못하게 합니다. 실제 적용 상태에는 같은 범위의 관측 참조가 필요합니다. 구체적인 관측의 의미와 허용 상태 전이는 해당 기능 단계에서 추가 검증합니다.

분석 입력은 서버가 허용한 축과 최대256개 값만 저장합니다. 이는 저장 형식의 안전 상한이며 DWI-21/45에서 정할 실제 실행 한도·SLA를 대신하지 않습니다. GPU 이용률 범위·양수 FX·정밀 수량·lease 필드의 관계를 검사합니다. 분석 종류·사용자가 선택한 값 없이 hash만 저장하는 경우는 거부합니다.

## 시험과 남은 검증

실제 adapter를 사용하는 격리 PGlite 시험에서 저장·재조회, 다른 조직/mode의 실제 안건 참조 거부, 자연키·CAS·부모/head, 불변 SQL, hash 오류, 감사 실패 rollback, 멱등 완료의 원자성을 확인했습니다. 검토·실행·일반/민감도 분석 자료를 저장한 뒤 기존 고정 평가가 같은지 대조했습니다. 기존 안건 저장소 회귀와 DWI-02/03을 함께 실행했습니다.

RED는 미구현 저장소 import 실패, 분석 parameter 누락, 잘못된 숫자 입력의 예외로 확인했습니다. 첫 typecheck에서는 시험의 감사 action 오타를 `project.created`로 수정했습니다. 실패 기록은 삭제하지 않습니다. 최종 결과와 파일 hash는 [DWI-04/result.json](DWI-04/result.json), 명령 원문은 `native/dwi04-*`에 기록합니다.

현재 범위는 저장·포트·형식 계약입니다. 작업 배정·검토·실행·분석의 업무 전이와 HTTP/UI는 아직 구현하지 않았습니다. 실제 PostgreSQL 동시성·백업/복원·전체180개 기준·전체 품질·운영 반영은 후속 단계에 남아 있습니다.
