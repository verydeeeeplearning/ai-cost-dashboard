# DWI-28 검토 요청 재개 기록 — 2026-10-11

사용자의 구현 재개 지시에 따라 중단 당시 검토 요청 초안을 이어서 보완했습니다. 실제 작업 위치는 Enterprise 통합 폴더이며 원본 Desktop 폴더와 사용자 시연 서버는 변경하지 않았습니다.

## 변경 범위

기존 `review_request` v1과 `work_item` 저장 계약을 재사용합니다. 새 migration과 별도 승인 엔진은 추가하지 않았습니다. `reviewedMeans: 'review_only'`를 조회·목록 DTO로 전달하며 검토 완료가 투자 한도 승인·예산 연결·계약·지급을 뜻하지 않도록 유지합니다.

- 목록 응답을 `DecisionReviewRequestList`로 명시해 화면이 유스케이스 반환 타입을 추론하지 않도록 했습니다. 목록은 같은 안건의 이전 평가 요청을 포함합니다.
- 작성자가 현재 활성 editor/admin이 아니면 다음 행동 담당자의 개인과 역할을 `null`로 표시합니다. 수정 요청의 연결 작업은 작성자에게 배정하고 `waiting`과 `deferUntil: null`을 함께 저장합니다.
- 지정 검토자가 비활성 상태이면 초안의 제출 행동을 표시하지 않습니다. 서버는 제출 직전에 활성 역할을 다시 확인하며, 작성자 또는 현재 관리자는 배정을 수정할 수 있습니다.
- 상태 변경은 현재 사용자 권한을 다시 확인하고 검토 요청·연결 작업·감사를 같은 transaction에 저장합니다. 종료 요청의 일반 배정이나 재개는 허용하지 않습니다.
- 대체 초안은 이전 요청을 변경하지 않습니다. 초안 제출 때 이전 요청의 기대 개정·generation과 다른 평가 여부를 확인한 뒤 이전 요청의 대체와 새 요청의 제출을 원자적으로 저장합니다.
- 재전송에서도 현재 작성자·검토자 권한, 원천 처리 권리, 배정 대상의 활성 역할을 확인합니다. 대체 제출 재전송은 이전 요청의 현재 원천 권리와 작성자 권한도 다시 확인합니다.
- 상세·목록의 두 번째 snapshot은 `requestNow`로 시각을 갱신합니다. 조회 사이에 원천 권리가 만료되면 첫 조회의 시각으로 결과를 재사용하지 않습니다.

## 검증 기록

SQL·HTTP 시험은 기존 합성 fixture 한 개를 재사용합니다. 같은 fixture에서 수정 평가 한 개를 추가로 고정하며 실제 고객 연결을 실행하지 않습니다. 시험 명령은 저장량 보호 wrapper를 통해 직렬로 실행합니다.

`dwi28-review-resume-red-01`에서 상태 전이 단위 시험 3건이 통과하고 통합시험 1건이 실패했습니다. 실패는 연결된 검토 작업을 일반 작업으로 편집할 수 있고 안건 연결이 없는 기존 조회 응답입니다. 이 경계의 수정은 통합 담당자가 맡습니다. 종료 후 측정한 저장량은 8,054,950,826바이트입니다.

통합시험은 일반 작업 관리와 재전송의 차단, 감사 실패 rollback, 기대 개정 충돌, 검토자·배정자 권한, 수정 요청의 담당자, 대체 초안 보존과 원자 제출, 단말 상태 보호, 비활성 배정과 재전송, writer 비활성 시 조회 행동을 확인했습니다.

`green-01`과 `green-02`는 시험 기대값 오류를 발견했습니다. 검토 작업의 `targetRevisionId`는 서비스 개정이 아니라 고정 평가 ID입니다. 배정 대상의 활성 역할 검사 오류는 공통 계약의 `VALIDATION_REQUIRED`와 HTTP 409입니다. 상태 코드만 완화하지 않고 역할 오류의 응답 코드도 확인했습니다.

`green-03`은 plain editor의 청구·품질 원천 읽기가 거부되는 현재 권한 정책을 확인했습니다. 성공 경로의 합성 검토자는 현재 membership에 editor와 budget_approver를 갖추도록 명시했습니다. 관리자 역할은 부여하지 않았고 plain editor의 조회 거부와 작성자·관리자 전용 배정 차단을 유지했습니다.

최종 [dwi28-review-resume-green-04.log](native/dwi28-review-resume-green-04.log)에서 2개 파일·4건이 통과했습니다. 도메인 시험 3건은 모든 상태 쌍과 대체 여부의 허용 표를 포함합니다. SQL·HTTP 시험 1건은 합성 fixture 한 개에서 위 여정을 끝까지 검증합니다. 상세·목록의 권리 만료 반례는 고정 평가 권리 검사 포트에 만료 시각을 주입해 첫 snapshot은 허용하고 새 시각의 두 번째 snapshot은 거부하도록 확인했습니다. 실제 고객 원천 권리의 검증 완료를 뜻하지 않습니다.

명령은 `python -X utf8 output/enterprise-decision-implementation-20261010/run.py dwi28-review-resume-green-04 exec vitest run test/unit/domain/enterprise/decision-review-request.test.ts test/integration/http/enterprise/decision-review-requests.test.ts --no-file-parallelism --maxWorkers 1 --hookTimeout 60000 --testTimeout 60000`입니다. 종료 코드 0, 실행 시간 39.97초이며 종료 후 측정한 저장량은 8,055,516,892바이트입니다. [실행 결과](native/dwi28-review-resume-green-04-result.json)에 보호 wrapper의 전후 측정을 보관합니다.

`dwi28-review-resume-format-01`부터 `dwi28-review-resume-format-04`까지 변경 범위 Prettier 명령의 종료 코드는 모두 0입니다.

## 남은 조건

통합 타입·계층·정적·화면 검증은 통합 담당자의 최종 기록을 따릅니다. 조직·자료 모드의 검토 요청 목록은 현재 99행 제한에서 과다 조회를 차단합니다. 별도 페이지 이동은 추가하지 않았습니다. 운영 DB 적용, 실제 PostgreSQL 동시성, 실제 고객 연동, push·배포는 이번 작업에서 확인하지 않았습니다. 로컬 시험 결과만으로 DWI-28 전체 수용 기준의 완료를 표시하지 않습니다.
