# 애플리케이션 수리 후 실제 SQL 경로 RED

기준선 8961fd635857d4e5d92db39d212bed092d21008d와 첫 RED f8d6b14b865278c128a0ae462e89307cef166452를 보존했습니다.
제품 owner의 독립 수리 c1e47040eaeb888bcbaa8efb6ca94b6555edcc9c를 새 cross branch에만 반영했습니다. 이 branch의 cherry-pick 사본은 8d2d5d396f2a713affdca65e25069f17dfcbee69입니다.

## RED 확대 및 두 번째 실행

수리 전 추가한 엄격한 연결/철회/read/process/만료 시험은 `-t 'STRICT:'` 실행에서 5 FAIL / 6 SKIP였습니다. skip은 pass가 아닙니다. 소요 30.34초, exit 1, 동일 application unsupportedLine 블로커.

수리 후 실제 서버 `readTcaEvidenceBindings`와 현재 `requireCurrentRights(read,process,internal_report)`를 fixture 계산에 연결했습니다. 고정 ref를 비우거나 값을 변경하지 않았습니다. 새 결과 계약을 검사하도록 다음 반례를 추가했습니다.

- source/capture/evidence/captureRights/processingRights/applicability의 실제 ID/hash 전체 일치
- 원문 rawBytesHash, mode=stored, capturedAt, source schemaVersion 고정
- 근거가 연결된 이전 원장/TC를 보존하면서 source와 원장 head 변경
- 기존 원장을 사용하되 다른 inputHash로 만든 신규 TC 저장의 철회/read/process/만료 차단
- 처리 권리 head 교체 뒤 stale 신규 실행 거부, 새 처리 권리로 만든 실행 저장, 과거 captureRights 불변

`pnpm exec vitest run test/integration/enterprise/lineage-fixed-records.test.ts`

2026-10-07 실행: 12시험 중 STRICT 6 FAIL / CONTROL·PUBLIC 6 PASS, 67.62초, exit 1.

실패는 application 경계를 지나 실제 SQL insert와 기존 DB trigger에서 발생했습니다.

```text
DrizzleCostLedgerRepository.insertCostLineRevision
  src/infrastructure/db/repositories/tca-ledger-repository.ts:276
test/support/enterprise-lineage-fixed-records.ts:144

Caused by: 23514 unsupported source, FX or resource reference
where: PL/pgSQL function validate_tca_revision_payload() line 24 at RAISE
source: drizzle/0026_tca_ledger.sql:208
```

기존 trigger의 predicate:

```sql
p->'fx' IS DISTINCT FROM 'null'::jsonb
OR p->>'origin'<>'manual_assumption'
OR p->'evidence' IS DISTINCT FROM '[]'::jsonb
OR p->'scope'->>'kind' NOT IN ('unallocated','direct_workload')
```

실제 evidence가 있는 비용행은 이 predicate로 거부됩니다. 트리거를 끄거나 SQL을 우회하지 않았으며, 제품 SQL/journal 수정은 통합 담당에게 요청했습니다.

## 판정

| 기준 | 상태 |
| --- | --- |
| C05 | BLOCKED/FAIL: 연결 원장 최초 저장이 SQL에서 막힘. 미연결 control의 실제 TC·원장·별도 binding 불변은 PASS |
| EE-DATA-03 | BLOCKED/FAIL: 고정 evidenceBindings 계산은 지원되지만 연결된 원장→TC DB 실행으로 입증할 수 없음 |
| EE-DATA-12 | BLOCKED/FAIL: 연결된 TC 저장을 선행할 수 없어 전체 신규 실행 거부/과거 복원 반례는 미완료. 별도 binding read/process/철회/만료 경계 PASS |

- typecheck: PASS. 기준선의 observation support TS2740은 owner 수리에서 해소했습니다.
- 신규 두 파일 ESLint --max-warnings 0: PASS.
- lint:arch: PASS, 1328 modules / 6716 dependencies.
- 물리 DB는 새 UUID마다 `.data/evidence-cross` 아래에 격리합니다.
- 고객 금액/원문은 합성 fixture이며 공개154행은 실제 저장된 고정 자료입니다.
- actual 관측 adapter/0031/Nextwrapper, 승인·보고서, 실고객·배포 전체 완료를 주장하지 않습니다.

두 번째 blocker의 코드·SQL 위치와 실제 실패를 부모 및 통합 담당에게 즉시 전달했습니다.
