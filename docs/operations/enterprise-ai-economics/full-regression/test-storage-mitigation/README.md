# Enterprise 시험 저장 공간 제한

반복 fixture는 실제 마이그레이션과 저장소를 실행하는 메모리 PGlite로 바꿨다. 실제 파일 DB를 닫고 다시 여는 원장은 새 전용 경로에서 유지한다. 기존 DB, 보고서, 사용자 `output/`은 이번 변경에서 삭제하거나 덮어쓰지 않았다.

## 저장 계약

- Vitest coordinator가 실행 UUID를 하나 만들고 모든 worker가 공유한다. 디스크 fixture는 `.data/enterprise-test-runs/<UUID>/disk-<slot>-<purpose>`에 배타 생성한다.
- 생성 전에 16GiB 여유 공간을 요구하고, worker 간 `wx` 슬롯 예약으로 실행당 최대 8개를 허용한다. 실패하거나 닫은 슬롯도 재사용하지 않는다.
- DB를 닫은 뒤 논리 파일 크기를 기록하고 512MiB를 넘으면 실패한다. 이는 종료 시 검증이며 운영체제의 실시간 디스크 quota는 아니다. 원본은 보존한다.
- manifest는 완성한 파일을 원자 게시한다. 열린 DB, 예약, 종료 크기와 거부 사건은 새 JSON에 기록한다. 저장 정책에 자동 삭제는 없다.
- 원본 원장/TC·Economic1·대상 안건의 실제 close/reopen 검증과 외부 서버가 재개방해야 하는 UI fixture는 디스크를 유지한다. 권리·감사·CAS·멱등·SQL 제약 반복 시험은 메모리 SQL을 사용한다. 단위 mock으로 대체하지 않았다.
- 수정된 findings·PDF·TCP 서버 증거는 실행 UUID 아래 새 경로에 기록한다. 이전 원본 수용 증거를 다시 쓰지 않는다. coverage 기준과 제외 목록은 유지한다.

## 검증

원본 stdout 및 Vitest JSON, 예약/종료 metadata와 변경 source SHA256은 [native-manifest.json](native-manifest.json)에 있다. Vitest `numTotalTestSuites`는 내부 suite도 세므로 파일 수는 `testResults.length`로 구분했다.

| 실행 | 결과 | 해석 |
| --- | --- | --- |
| 저장 상한 | 1파일 3PASS | 독립 budget 인스턴스의 동시 32회 예약에서 8개 허용/24개 거부, 공간 부족과 경로 탈출 거부 |
| 최초 SQL/reopen | 7파일, 67PASS/47FAIL/11pending | 메모리 archive 생성자와 새 시험 import 오류를 실제 RED로 보존했다. 실제 대상/고객 자료 디스크 close/reopen은 이 실행에서 통과했다. |
| 오류 교정 후 해당 범위 | 4파일 60PASS | PGlite options 객체로 archive를 복원하고 올바른 use-case import를 적용했다. 고객 검토·권리·고정 계보와 새 linked TC 디스크 close/reopen이 통과했다. |

두 SQL 실행에서 통과한 고유 검증은 126개다. 최초 권리 시험 1개가 후속 실행과 중복하므로 PASS 수를 단순 합산하지 않았다. 저장 단위 3개는 별도다. 실제 파일 DB 3개는 모두 정상 종료했고 합계 논리 크기는 206,348,408bytes다. 원본 경로와 종료 시각은 metadata에 고정했다.

변경 source의 Prettier, ESLint `--max-warnings 0`, 전체 `pnpm typecheck`, `git diff --check`는 exit0이다. `pnpm lint:arch`는 1713modules/8928dependencies PASS다. SQL 검증 후 증거 경로를 추가로 분리한 부분은 타입·정적 검사로 확인했고, 최종 HEAD 전체 회귀 및 전체 coverage/build는 아직 실행하지 않았다.

## 남은 통합

J07·J08 UI 전달 커밋 통합, 청구 scope의 편익/반사실 연결, 공개 pointer의 정상 고객 자료 경로, 계약·매출 자료 및 Economic1 성공 경로, 최종 HEAD 11화면/180기준 판정은 후속이다. 현재 native 결과를 전체 제품 완료나 실제 고객·Clerk·운영 DB 검증으로 확대하지 않는다.

부모의 삭제 조정 메시지에 있던 9개 대상의 절대 경로가 아직 전달되지 않았다. 새 디스크 실행과 빌드를 보류하고 source 통합 및 DB를 만들지 않는 검증을 계속한다. 작업 루트의 `C:/Users/aquap/Documents/Codex/2026-10-07/task/integration-current-paths-20261008.txt`가 보존할 기존 증거와 향후 새 경로를 가리킨다.
