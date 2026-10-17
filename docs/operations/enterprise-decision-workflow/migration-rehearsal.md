# 추가형 이행과 복원 리허설

2026-10-12 로컬 결과입니다. 운영 DB·고객 자료·운영 백업에는 접근하지 않았습니다. 구현은 `enterprise-integration` 작업 공간의 미커밋 변경이며 최종 후보의 전체 품질 검증은 남았습니다.

## 확인한 범위

`dwi46-lease-restore-green-05`에서 실제 암호화 백업과 격리 PGlite 복원을 통과했습니다. [실행 결과·원본 파일·해시](full-delivery-20261011/migration-rehearsal-result.json)를 함께 확인합니다.

| 시험 | 확인 결과 |
| --- | --- |
| 기존 0000~0076 | 원본 SQL을 별도 폴더에 동일 바이트로 복사해 workflow·품질·선택·부분 적용 관측을 저장했습니다. 기존 파일은 변경하지 않았습니다. |
| 0077 중간 실패 | 복사한 시험 migration 끝에 의도적인 오류를 넣었습니다. 실패 전후 모든 행·내용·제약 해시가 같았습니다. |
| 정상 이행·반복 이행 | 실제 0077을 적용한 뒤 모든 기존 public table의 내용 해시를 대사했습니다. 다시 실행해도 상태가 같았습니다. |
| 과거 결과·선택 | 복원본의 정상 reader가 같은 고정 평가를 반환했습니다. 같은 선택 명령의 재전송은 행·감사를 추가하지 않았습니다. |
| 진행 중 분석 작업 | 정상 작업의 lease를 확보한 시점에 백업했습니다. 복원 후 31초가 지난 시각에 새 worker가 attempt 2로 완료했고 결과 receipt는 한 건입니다. 다시 완료를 요청해도 상태가 같았습니다. |
| 현재 권한 | 복원본에서 구성원 권한을 회수하자 조회·선택 재전송이 NOT_FOUND로 차단됐습니다. 고정 원문은 바뀌지 않았습니다. |
| 엄격한 결과 검증 | 자체 내용 해시가 일치하는 백업이어도 분석 receipt의 등록되지 않은 필드를 거부합니다. 정상 복원 결과와 변조한 반례 백업을 모두 보존합니다. |

앞선 RED에서는 workflow 평가를 기존 형식 reader만으로 읽던 문제, 실행 관측 종류의 누락, 분석 결과 receipt의 엄격한 읽기 누락을 재현했습니다. 형식별 reader와 기존 결과 재현 검사를 연결해 수정했습니다. 시험의 search_path·오류 코드 기대 수정은 제품 결함과 구분합니다.

## 다시 실행할 명령

현재 작업 공간에서 보존 용량과 실행 예약을 먼저 확인합니다. 일반 명령은 아래와 같습니다. 이 실행은 합성 fixture와 새 백업만 만듭니다.

```text
python -X utf8 output/enterprise-decision-implementation-20261010/run.py measure
python -X utf8 output/enterprise-decision-implementation-20261010/run.py <새 실행 이름> exec vitest run test/integration/db/enterprise/decision-workflow-restore.test.ts
```

시험은 고유 실행 폴더를 만들며 기존 백업을 덮어쓰지 않습니다. 승인된 저장 상한은 16GiB이고 기존 자료 삭제·상한 임의 증가는 하지 않습니다. 다른 대용량 시험과 실행 순서를 조율합니다.

## 운영 검토 때 준비할 항목

운영 반영 담당자는 후보 commit, 실제 적용 journal과 SQL 해시, 백업 경로·SHA-256, 격리 복원 결과, 대상 환경·책임자·승인 범위를 먼저 고정합니다. 자격 증명과 백업 암호는 명령 인자·로그·문서에 넣지 않습니다. `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE`, 필요한 경우 `PG_DUMP_BIN`을 지정한 비밀 설정을 사용합니다.

기존 CLI는 다음과 같습니다. 아래는 운영 실행 기록이 아닙니다.

```text
pnpm db:backup <새 백업 파일 경로>
pnpm db:restore-check <검증할 백업 파일 경로>
```

`db:backup`은 백업을 만든 뒤 격리 복원 검사까지 성공해야 파일을 저장합니다. `db:restore-check`는 새 메모리 DB에서 행·해시·제약·strict reader를 검사하며 운영 DB를 덮어쓰는 명령이 아닙니다. 실제 운영 복구가 필요하면 대상 DB·접속 전환·정합성 점검을 포함한 별도 절차와 승인이 필요합니다.

새 경로에 문제가 있으면 우선 새 쓰기와 화면 진입을 중지하고 이전 reader로 보존 결과를 조회합니다. 새 사건 삭제나 역방향 migration을 자동 실행하지 않습니다. 현재 로컬 복원 성공을 운영 복구·Clerk 검증·고객 연결 완료로 기록하지 않습니다.
