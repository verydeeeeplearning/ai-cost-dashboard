# DWI-32 실행 계획과 적용 관측

2026-10-11 후속 구현 기록입니다. 실제 고객 연결·외부 배포·구매·계약·운영 DB 적용은 진행하지 않습니다.

## 저장과 조회

기존 `execution_plan` schema 1과 workflow 저장 포트·CAS를 재사용합니다. 고정 선택의 `decisionRecordId`에서 평가·선택 대안을 읽고, 고정 안건의 단일 업무(service) 대상을 연결합니다. 예정 기간·담당 역할·담당자·성공 기준·중단 기준은 계획에 저장합니다. 승인 사건이나 예정일 경과는 실행 상태를 바꾸지 않습니다.

다중 대상과 resource·contract·portfolio 대상은 현재 `VALIDATION_REQUIRED`로 차단합니다. 이 제한을 해소하려면 명시적 대상 선택을 저장하는 후속 개정 계약이 필요합니다. 기존 schema 1의 의미를 변경하지 않습니다.

실제 변경 증거에 대응하는 합성 `execution_observation`은 기존 observations 저장 포트에 별도 불변 개정으로 저장합니다. 부분 적용·실패·적용·롤백·관측 종료를 구분합니다. 정정은 새 관측의 `correctsObservationRevisionId`로 원기록을 참조합니다. 원래 관측과 발생 시각은 남습니다. 관측 등록과 계획 상태 전이는 각각 명시적 명령입니다. `completed`는 관측 종료이며 편익 달성이 아닙니다.

`createDecisionExecutionRoutes`가 list/read/create/transition/recordObservation을 제공합니다. 경로는 `decision-cases/:caseId/execution-plans`이며 개별 경로의 식별자는 `planId`입니다. 고객 시스템에서 실행 feed를 가져오지 않습니다. 합성 사건도 같은 관측 포트와 저장·권리 검사 경로를 사용합니다.

## 경계와 호환

조회·변경·멱등 재전송마다 현재 조직 권한과 고정 평가의 현재 원천 권리를 검사합니다. 변경에는 담당 사용자 잠금·활성 담당자 검사·expectedRevisionId/generation·감사와 같은 transaction을 사용합니다. 관측 등록 후 감사 실패 시 관측·계획 개정이 함께 rollback됩니다. 일반 `Observations.revise/read`를 통한 실행 관측 직접 입력·조회는 차단합니다.

신규 계획은 현재 안건 개정과 현재 선택 사건만 사용합니다. 이후 선택이 대체되더라도 기존 계획의 조회와 적용 관측은 원래 고정 선택을 보존합니다. 조회 목록과 단일 조회는 두 snapshot의 결과를 비교하고 두 번째 snapshot에서 현재 권리를 다시 검사합니다.

실제 0031 migration의 `observation_entities_record_kind_check`가 허용 종류를 제한하므로 새 0073을 추가합니다. 기존 0001~0072와 저장 개정은 수정하지 않습니다. 0073은 CHECK 확장, 실행 관측의 고정 결정·계획·업무 범위와 메타정보 검사, 불변 첫 개정·합성 의존 검사, 정정 참조 검사와 중복 정정 방지 인덱스를 추가합니다. schema 선언도 대사했습니다.

`src/application/enterprise`와 `src/application/tca`의 기존 `*artifact.json`에서 `observation-record.ts`, `enterprise-observation-schema.ts`, `observations.ts`가 source manifest에 고정되지 않았음을 검색으로 확인했습니다. 엔진 manifest·아카이브·버전은 갱신하지 않았습니다. 전체 정적 검사 결과는 최종 통합 기록에서 확인해야 합니다.

## 검증 기록

- `dwi32-next-domain-green`: 실행 상태 반례 단위 2건 통과입니다. 승인·기한만으로 적용, 증거 없는 적용, 일부 적용, 관측 종료 전 완료, 정정으로 무효가 된 적용 증거를 거절합니다.
- `dwi32-next-type-red`: 최초 타입 검사는 실패했습니다. 신규 감사 label 누락을 수정했습니다. 다른 병렬 담당 파일의 타입 오류도 포함합니다.
- `dwi32-next-type-green`: DWI-32 담당 파일의 타입 오류는 없으며 다른 병렬 담당 파일의 오류로 전체 명령은 실패했습니다. 전체 타입 통과 증거로 집계하지 않습니다.
- `dwi32-next-arch`: 계층 검사 통과입니다.
- `dwi32-next-codec-regression` → `dwi32-next-codec-green`: 감사 expected 표의 누락으로 2건 실패한 뒤 현재 동작·개정 규칙을 보완했고, 도메인·workflow schema·감사 표 10건이 통과했습니다. 기존 schema 1 fixture가 그대로 통과했습니다.
- `dwi32-next-lint`: 신규 도메인·DTO·use-case·HTTP·시험 파일의 ESLint가 통과했습니다.
- 통합 `dwi-next-db-final-01`은 0073 snapshot 누락으로 drift를 보고했습니다. `dwi32-next-snapshot-generate`에서 기존 0072 snapshot·journal을 신규 격리 경로에 복사해 schema를 생성했습니다. 새 snapshot의 차이는 `observation_entities.checkConstraints`와 `observation_revisions.indexes` 두 곳뿐임을 assert로 확인했습니다. generated DDL은 이미 0073에 포함한 종류 CHECK와 정정 인덱스였습니다. 새 `0073_snapshot.json`만 추가했고 기존 SQL·snapshot은 보존했습니다. 최종 `db:check` 재시험은 통합 담당이 기록합니다.
- `dwi32-next-sql-http-01`: 실제 SQL adapter·HTTP 경계 여정 1건을 0073까지 적용한 합성 fixture로 실행했고 exit 0, 27.74초에 통과했습니다. 시험 파일은 `test/integration/http/enterprise/decision-execution-plans.test.ts`입니다. 다른 DB 담당의 시험 종료 후 직렬 실행했습니다.

SQL·HTTP 여정에서 계획 생성의 멱등 재전송, 기간이 지난 계획의 planned 유지, 증거 없는 적용·부분 적용의 거절, 저장소 직접 호출로 부분 적용을 applied로 바꾸는 시도의 거절을 확인했습니다. 감사 저장을 강제로 실패시켰을 때 관측·계획·감사 행 수가 모두 실행 전과 같았습니다. 적용 증거를 실패로 정정해도 원관측이 남았으며 실패 재시도·재적용·관측 종료·롤백을 각각 명시적 명령으로 저장했습니다. 증거 없는 완료와 롤백은 409였습니다. 오래된 head는 409, 본문 추가 필드는 400, 일반 관측 reader 우회는 거절했습니다. 선택 사건을 대체한 뒤 새 계획은 409이지만 기존 계획의 조회는 유지됐습니다. viewer로 현재 권한을 회수한 뒤 조회와 기존 생성 명령 재전송은 403이었습니다.

첫 도메인 시험 전에 구현 파일을 작성했으므로 위 `domain-green`을 test-first RED/GREEN 절차 완료로 기록하지 않습니다. 최초 실패·수정·재시험과 최종 SQL·HTTP 결과는 실제 로그 기준으로 보완합니다.

이 기록만으로 DWI-32 전체 완료·고객 검증·운영 반영을 주장하지 않습니다. 단일 업무 대상 외 확장, 실제 Next·인증 화면과 전체 Quality Gate의 결과는 별도 추적합니다.
