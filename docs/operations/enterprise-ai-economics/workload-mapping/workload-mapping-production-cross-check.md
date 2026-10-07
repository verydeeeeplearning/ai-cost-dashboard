# 업무 매핑 운영 저장 경로 교차검증

2026-10-07 UTC, Windows 전용 `enterprise-workload-mapping`, branch `codex/windows-enterprise-workload-mapping`에서 검증했다. 기준 `636128dd7b5e14068ae2ec69adc3cf0d700fd502`와 원문 증거를 보존하고 부모가 전달한 공통 `38bc120d65753f43bd1424eee57cbce37d891f6f`를 `8cdd1c0`으로 반영했다. touched 공통 파일의 baseline 차이가 없었으며 충돌·추가 선행 없이 cherry-pick했다. 공통 소스를 임의 수정하지 않았다.

## 실제 경로와 결과

`test/support/db.ts`의 정식 `migratePglite`가 journal의0000~0034를 적용한 메모리 DB를 복제한다. owning fixture는 실제 `DrizzleWorkloadMappingUnitOfWork`를 사용하며 독립 DDL 대체가 없다. 0034 table이 없으면 즉시 실패한다. migration 파일 SHA256은 `002ee0d3c97f8a857f6ebe01bcff55d169628c8062c76de78af8371060cf0bd8`, journal tag는 `0034_enterprise-workload-mapping`, when은 `1791383269573`이다.

- 실제 적용 journal 전체 hash/시각이 정식 `expectedMigrations`와 같았다. public135table 목록이 Drizzle0034 snapshot과 일치했고 고정 scenario head 복합 FK가 같은 scenario 소유를 요구했다. 읽기 포트는4/3개 조회 메서드만 노출했다.
- 기존 owning HTTP21/DB2/domain4/strictparser3 시험을 production UoW/실제0034에서 다시 실행했다. 현재 역할/근거 권리, scope, CAS, immutable fixed history, idempotency, read-only, 등록/binding/policy 감사 실패 rollback을 확인했다.
- 추가 owning 시험은 HTTP→등록→typed분할60+30+10→binding→3감사를 실제 저장했다. 암호화 dump를 새 메모리 DB로 복원했고 전체 행·제약 snapshot이 같았다. 등록 proof1/policy1/revision1/배분2/binding1/revision1/배분2를 확인했다. call-through spy는 mock 반환을 만들지 않고 실제 등록·정책·binding strict reader 실행을 확인했다.
- 손상 반례는 격리 시험 DB에서만 immutable UPDATE trigger를 잠시 내려 등록/정책 payload에 미등록 필드를 넣고 payload/column hash를 다시 맞춘 뒤 trigger를 복구했다. dump 전체 행/제약 해시는 자기일치 상태다. 두 암호화 백업 모두 복원 strict reader에서 `INTEGRITY_VIOLATION`으로 거부됐다. 운영DB나 다른 작업 트리에 손상 자료를 만들지 않았다.

자료는 demo/customer 권한 경계를 시험하는 합성 가정이며 서버 `declared_assumption`/`syntheticDependency:true` 계약을 유지한다. 기존 계산 자료는 고정 bundled 공개 workbook과 원래 scenario input을 사용했다. 실제 고객 연동이나 관측 성과로 확대하지 않는다.

## 명령 증거

| 명령 범위                                                               | 결과                                  |
| ----------------------------------------------------------------------- | ------------------------------------- |
| Vitest owning4 + common1 (UTC15:01:16 시작)                             | 5파일33시험 PASS,45.36초              |
| Vitest 신규 production cross-check (UTC15:03:01 시작)                   | 1파일4시험 PASS,25.47초               |
| Vitest 최신 snapshot 대사 정정 후 affected4 (UTC15:05:24 시작)          | 1파일4시험 PASS,22.79초               |
| Vitest 기존 business-service/서비스binding/감사7파일 (UTC15:04:03 시작) | 7파일31시험 PASS,18.56초              |
| 전체 `pnpm typecheck`                                                   | PASS                                  |
| owning20TS ESLint `--max-warnings 0` + Prettier                         | PASS                                  |
| `pnpm lint:arch`                                                        | PASS,1440modules/7195dependencies     |
| `pnpm graft:map`                                                        | PASS,2092files/9110symbols/35365edges |
| `pnpm db:check`                                                         | PASS,135table/no schema drift         |

합계는 서로 다른13파일68시험이며 세 명령의 결과를 더했다. 후속 migration과 함께 쓸 수 있도록 신규 시험은0034 포함 여부와 최신 snapshot 전체 table목록을 대사한다. 이 작은 시험 정정 후 affected4시험 및 typecheck/lint를 재확인했다. 전체 build/coverage/브라우저/독립 PostgreSQL 다중 연결은 실행하지 않았다.

## 후속 leaf 파일과 남은 의존성

owning 후속 파일은 아래6개다. 공통 cherry-pick12파일은 후속 leaf 커밋에 중복 포함하지 않는다.

- `test/support/enterprise-workload-mapping.ts`
- `test/integration/db/enterprise/workload-mapping-production-cross-check.test.ts`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-worker-handoff.md`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-acceptance.csv`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-fixture-manifest.json`
- `docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-production-cross-check.md`

현재 [수용 증거](workload-mapping-acceptance.csv)는18행13pass/5unrun이다. 공통 UoW/0034/strictbackup 경로만 이번 실행으로 pass로 바꿨고 Next10경로는 별도 unrun으로 분리했다. Next/container/API등록 및 S02 실제 브라우저, EE-FLOW-01 안건 전체 이력, PostgreSQL 독립session 경합, 실제 고객·운영·배포는 담당별 후속 범위다. 포트3189 서버나 fileDB를 시작하지 않았고 외부 호출·credential/global/security 설정·원본/다른worktree 변경을 하지 않았다.
