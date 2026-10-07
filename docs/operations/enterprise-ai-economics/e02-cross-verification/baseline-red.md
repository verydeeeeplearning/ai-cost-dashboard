# E02 교차검증 기준선 RED

기준 HEAD: 8961fd635857d4e5d92db39d212bed092d21008d.
전용 worktree: C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-evidence-cross.
branch: codex/windows-enterprise-evidence-cross.

## 실행 결과

`pnpm exec vitest run test/integration/enterprise/lineage-fixed-records.test.ts`

2026-10-07 실행: 7시험 중 6 PASS, 1 FAIL; 44.36초; exit 1.

엄격한 linked 비용행 저장은 다음 실제 제품 경로에서 실패했습니다.

```text
PlatformError: 가격·청구·원천 근거와 공유 자원의 고정 참조 검증이 아직 지원되지 않습니다.
DrizzleCostLedgerRepository.unsupportedLine
  src/infrastructure/db/repositories/tca-ledger-repository.ts:78
DrizzleCostLedgerRepository.insertCostLineRevision
  src/infrastructure/db/repositories/tca-ledger-repository.ts:231
test/support/enterprise-lineage-fixed-records.ts:123
```

`unsupportedLine`은 evidence.length !== 0을 거부합니다. fixture의 고정 evidenceRef를 제거하여 이 시험을 통과시키지 않았습니다. linked=true fixture는 동일 조직/demo와 실제 business_service의 exact 고정 applicability를 사용하는 5,000,000 KRW 합성 수동 추정입니다.

## 기준별 판정

| 기준 | 엄격한 교차 경로 | 독립 control 근거 |
| --- | --- | --- |
| C05 | BLOCKED/FAIL: 근거 연결 원장 저장 단계에서 실패 | 근거가 미연결된 원장과 실제 TC Result3는 source correction·원장 head 변경 후 SQL JSONB text/inputHash/resultHash/fingerprint가 불변 |
| EE-DATA-03 | BLOCKED/FAIL: source/capture/applicability/rights 고정 chain을 비용행→TC 저장 경로로 연결할 수 없음 | 별도 binding을 strict repository에서 읽어 rawBytesHash/고정 revision을 검증 |
| EE-DATA-12 | BLOCKED/FAIL: 근거 연결 TC의 정정/권리회수 이후 전체 저장 경로를 수행할 수 없음 | 철회, read 회수, process 회수, 권리 만료는 별도 고정 기록을 바꾸지 않으며 원문/신규 처리와 캡처 rollback 경계 PASS |

control 6 PASS를 세 수용 기준의 완전 PASS로 대체하지 않습니다. 승인/보고서 및 integration actual 관측 adapter/0031/Nextwrapper 전체는 이 실행의 범위가 아닙니다.

## 실제 저장과 자료 구분

마이그레이션된 실제 PGlite DB에서 seed한 기록을 dump/restore해 전용 `.data/evidence-cross/<UUID>` 물리 DB로 옮겼습니다. 모든 원장·TC 저장/복원과 evidence 변경은 실제 `DrizzleEnterpriseUnitOfWork`와 strict repository를 사용합니다. 메모리 객체의 불변성만 검증한 시험이 아닙니다.

초기 7개 전용 DB ID:

- 0de92654-ba94-4dd7-a6da-f1c1a0f0f9a6
- 122e3d15-2b8d-48ac-963e-286477f847e9
- 12e8e5ed-a340-4ff2-8b34-7399efbb50b8
- 6757b9ad-3332-4a00-987a-868444040044
- af2866e5-fea2-4441-aa6f-f3b0b92ece1d
- d8fa0e2f-c68c-48d3-8103-b5f39e09b609
- f4b8e595-f2fc-4ed5-9cd0-b60db0a35316

고객 금액과 원문은 합성 fixture입니다. 공개 표본은 저장소에 보존된 실제 고정 154행이며 source correction/process 변경 뒤에도 선택64·제외90 및 normalizedHash가 같습니다. rawBytesHash=null을 원문 해시로 바꾸지 않았습니다. 실제 고객/실시간 공개 API 재조회 증거는 없습니다.

## 다른 검사와 인계

- offline 설치: 593 재사용, 다운로드 0.
- 신규 두 파일 scoped ESLint --max-warnings 0: PASS.
- pnpm lint:arch: PASS, 1327 modules / 6704 dependencies.
- pnpm typecheck: FAIL, 기존 `test/support/enterprise-observations.ts:119` TS2740. ObservationTransactionalPorts fixture에 tcaEvaluations/investmentPlans/resources/allocations 등 공통 포트 누락.
- 최초 Graft map 생성: PASS.

제품 저장 블로커와 기존 typecheck 결함을 부모 및 통합 담당에게 전달했습니다. 소유 범위 밖 제품/공통/UoW/SQL은 수정하지 않았습니다.
