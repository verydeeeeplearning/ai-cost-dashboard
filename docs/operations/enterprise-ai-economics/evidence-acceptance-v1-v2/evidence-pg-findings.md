# V1 native PostgreSQL 현재 권리 경합

기준선은 `4100210013e64103328e4c6eef8b3bf8d2f8f419`입니다. 제품 파일·공통 UoW·schema·SQL·공식 진행 원장은 변경하지 않았습니다. 이 보고서는 통합 담당의 수리 요청이며 수리 완료 증거가 아닙니다.

실제 PostgreSQL 16.14의 별도 연결 A(PID143)와 B(PID144)를 전용 localhost:5549 DB에서 사용했습니다. 입력·조직·사용자는 합성이며 실제 고객 API, 운영 DB, 외부 발송은 사용하지 않았습니다. 실제 migration과 제약을 유지했습니다.

| 순서                                                                | 관찰                                                                                          |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 정상 출력·재전송                                                    | receipt/artifact/export audit/completed key 각각 1개. 같은 키는 같은 receipt, 다른 본문은 409 |
| prepare 뒤 B 회수 commit                                            | A 신규 commit은 FORBIDDEN, 기존 replay/download403, 저장·과거 PF-Q4 고정 값 불변              |
| 실제 Chromium PDF 렌더 뒤 B 회수 commit                             | 실제 PDF 90266 bytes, route403, 부분 저장 없음                                                |
| A writeSnapshot의 첫 접근 읽기 → B 회수 commit → A 기존 tx의 commit | receipt/artifact/export audit 각각 2개가 됨. completed key는 1개                              |
| 후속 fresh read                                                     | FORBIDDEN, 과거 PF-Q4 고정 값 유지                                                            |

마지막 경합은 제품 `DrizzleEnterpriseReviewExportUnitOfWork.writeSnapshot` 및 `EnterpriseReviewExports.commit(..., tx)`를 그대로 호출한 반례입니다. 테스트가 지원 write ports 안에 순서 제어 지점을 넣었습니다. 정식 DB의 TCP HTTP 및 실제 route idempotency reservation 안의 경합까지 검증한 것은 아닙니다. 직접 commit이므로 신규 completed key 원자 저장을 이 반례의 증거로 포함하지 않습니다.

`repeatable read read write`에서 권리 조회를 같은 tx에 반복해도 B가 commit한 최신 head를 볼 수 없습니다. 신규 full 출력은 현재 read/process/internal_report 교집합을 확인해야 하므로 **EE-DATA-10 FAIL**을 기록합니다. 수용 시험은 baseline 저장 수를 기대하도록 RED로 유지했습니다. [기계 결과](evidence-pg-findings.json)에 expected/actual, PID, 바이트 수, 과거 hash 보존과 미실행 범위가 있습니다.

통합 담당에게 제안하는 패치 경계는 다음과 같습니다.

1. 출력 확정의 현재 접근/권리 검사에 전용 write guard를 추가합니다. membership 및 사용한 source control head를 정렬된 순서로 잠그고 동일 tx에서 교집합을 검증합니다. 비키 head 갱신도 차단할 수 있는 lock이어야 합니다.
2. A의 기존 repeatable-read snapshot 이후 B가 먼저 head를 갱신한 경우, 오래된 head에 성공하지 않도록 직렬화 충돌을 처리합니다. 이미 commit한 B를 보려면 단순 반복 SELECT나 snapshot 밖 확인만으로는 충분하지 않습니다. snapshot 밖 확인과 저장 사이에도 경합이 남습니다.
3. 새 tx에서 현재 권리를 다시 확인해 FORBIDDEN으로 처리할 때 receipt·artifact·감사·성공 idempotency가 모두 저장되지 않아야 합니다. 기존 고정 입력과 과거 파일 hash는 보존합니다. `readSnapshot`의 고정 입력 재현 의미를 바꾸지 않습니다.
4. 동일 반례를 GREEN으로 바꾼 뒤 실제 route reservation 경합, membership 회수, source 철회·만료와 다른 본문 재시도까지 owning 회귀를 추가합니다.

이는 구현 권고이며 특정 잠금 설계가 검증되었다는 주장이 아닙니다. 공통 계약·composition·SQL 수리는 통합 담당 소유입니다.

재현 명령은 전용 DB가 준비된 상태에서 다음과 같습니다.

```powershell
$env:ENTERPRISE_EVIDENCE_NATIVE_PG='1'
pnpm exec vitest run --project db test/integration/db/enterprise/evidence-acceptance-pg-rights.test.ts --reporter verbose
```

현재 결과: **1 test FAIL, exit1, 64.62초**. explicit opt-in이 없으면 native DB 시험은 skip되므로 기본 전체 suite가 이 전용 DB를 임의로 사용하지 않습니다.
