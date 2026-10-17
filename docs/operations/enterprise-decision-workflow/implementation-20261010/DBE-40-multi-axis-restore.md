# 신규 GPU·FX receipt 복원 검증

기존 정상 GPU 시험의 두 receipt를 그대로 재사용합니다. 새 모델·정책·원장·평가를 생산하지 않고, 원래 fixture의 백업을 별도 격리 DB에 복원합니다. 기존 복원 시험과 0078·엔진 원본은 변경하지 않습니다.

변경 전 시험은 `native/dbe40-multi-axis-before-20261012-01/`에 원본 bytes와 hash로 보존했습니다. 이후 변경은 GPU 통합 시험과 새 `test/support/decision-multi-axis-restore.ts` helper에 한정합니다. 기존 63개 manifest는 그대로 보존합니다.

검증 계획은 다음과 같습니다. 첫 실행부터 통과했으므로 아래 결과를 RED 실패 이력으로 표시하지 않습니다.

- 백업 snapshot 전체와 복원 snapshot을 대사하여 E02 정책·가격·FX·원장·TCA·두 receipt의 참조와 hash를 확인합니다. 0078의 두 검증 함수 본문은 원래 DB와 직접 비교합니다.
- 복원된 공통 UoW와 정상 HTTP factory로 두 receipt를 GET합니다. 원래 응답 전체와 같은지 확인하고 완료 job 재전송 전후 snapshot 전체가 같은지 확인합니다.
- 자체 payload hash를 다시 만든 미등록 receipt 필드는 strict codec과 백업 복원에서 각각 거절해야 합니다. 변조 백업은 별도 파일로 남기고 정상 원본 행을 복구합니다.
- 정상 E02 권리 명령으로 정책 읽기·처리를 회수한 뒤 두 GET·완료 재전송을 제한합니다. 응답에 원금액·manifest가 없고 snapshot에 새 쓰기가 없어야 합니다.
- 정상 retention 명령으로 정책 원문을 만료한 뒤 두 receipt의 기존 금액 재사용을 막습니다. 만료 이후 읽기·재전송에서 새 receipt나 감사가 생성되지 않아야 합니다.

실행 시 기존 양수 fixture와 복원 fixture를 유지했습니다. `restoreBackup`의 일시 검증 DB는 명령이 끝나면 닫히므로 최대 동시 DB는 3개입니다. root의 단독 SQL 슬롯에서 실행했으며 실제 고객 연결·운영 변경은 없습니다.

## 실제 결과

`dbe40-새receipt-복원-RED-01` 명령은 1개 파일 5건 PASS입니다. 명령 이름에는 RED가 있지만 실제 실패는 없었습니다. Vitest 143.23초, runner 151.10초이며 원래 fixture와 복원 fixture를 afterAll에서 닫았습니다. 추가 SQL은 실행하지 않았습니다.

이 실행은 정상 공개 GPU·FX 원천→원래 두 분석 receipt와 독립 부분합 oracle를 다시 확인하고, 이어 0078 함수 본문 2개·전체 snapshot·정책 E02·원장·TCA·두 receipt를 복원했습니다. 복원 후 두 GET의 본문 전체와 완료 job 재전송은 원래 결과와 같고 snapshot에 쓰기가 없습니다. 정상 권리 회수는 두 GET을 403으로 제한하고 재전송도 거절합니다. 정상 원문 만료 이후에도 이전 금액·manifest를 반환하거나 새 receipt를 쓰지 않습니다.

미등록 receipt 필드는 자체 payload hash를 다시 계산해도 strict codec에서 거절합니다. 같은 변조를 넣은 백업도 격리 복원에서 거절하며, 시험용 원본 행은 finally에서 복구했습니다. 정상 백업과 변조 백업은 실행별 artifact 디렉터리에 각각 보존했습니다.

변경 후 코드 checkpoint는 `native/dbe40-multi-axis-code-20261012-01/`입니다. 새 엔진 artifact와 0078 SQL hash는 변경 전과 같습니다. 기존 63개 manifest는 이 후속 검증 이전 증거로 그대로 두었습니다. 공통 수용 원장과 root의 기존 복원 시험은 수정하지 않았습니다.

최종 결과와 정상·변조 백업 hash는 [실행 결과](native/dbe40-multi-axis-result-20261012-01/result.json)에, 원문 expected와 실제 assertion 연결은 [후속 대사 CSV](dbe40-new-receipt-verified-20261012.csv)에 있습니다. 앞선 40개 읽기 대사 CSV는 당시 미확인 상태의 기록으로 보존하며 이 새 증거로 과거 행을 덮어쓰지 않습니다.
