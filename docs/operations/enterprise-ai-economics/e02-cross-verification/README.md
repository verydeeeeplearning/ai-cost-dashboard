# E02 실제 원장·TC·고정 근거 교차 검증

2026-10-07 독립 세션 검증 결과: **13/13 PASS**. 기존 RED를 발생시킨 동일 근거 연결 비용행을 실제 DB에 저장하고 복원했습니다. 저장 문서의 값과 해시를 최신 head나 현재 권리로 다시 작성하지 않았습니다.

## 기준선과 수리

전용 worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-evidence-cross`  
branch: `codex/windows-enterprise-evidence-cross`  
baseline: `8961fd635857d4e5d92db39d212bed092d21008d`

| 구분 | owner 원본 SHA | 이 worktree 반영 SHA |
| --- | --- | --- |
| 애플리케이션 고정 근거 사슬·manifest 수리 | c1e47040eaeb888bcbaa8efb6ca94b6555edcc9c | 8d2d5d396f2a713affdca65e25069f17dfcbee69 |
| 추가 0031/0032 SQL·schema 수리 | 50daa1a871733cba2311af31a24851c1ac048bda | 7a2635416cb68cf2b46450e21ca87152e028220f |

기존 0026을 보존하고 추가 0032를 정상 migration으로 실행했습니다. 트리거를 끄거나 저장소를 우회하지 않았습니다. 공식 진행기록 및 제품/SQL 변경은 owner 커밋을 그대로 반영했습니다. 이 세션의 직접 변경은 owning 시험·fixture·보고서 폴더에 한정했습니다.

첫 RED [기록](baseline-red.md)은 `f8d6b14b865278c128a0ae462e89307cef166452`에, 애플리케이션 수리 후 SQL RED [기록](after-application-repair-red.md)은 `301e4dcd1d4221901f0ab1adeed16bdc2b900127`에 보존했습니다. 초기 unsupportedLine과 후속 SQL 23514의 두 실패를 통합 담당에게 전달했고, 수리 후 동일 시험이 GREEN으로 바뀌었습니다.

## 실제 경로와 기대값

[교차 시험](../../../../test/integration/enterprise/lineage-fixed-records.test.ts)과 [fixture](../../../../test/support/enterprise-lineage-fixed-records.ts)는 정상 migration으로 seed한 PGlite를 dump/restore해 `.data/evidence-cross/<UUID>`의 물리 DB로 옮깁니다. 모든 원장·TC 저장과 복원, 근거 정정·권리 변경은 실제 `DrizzleEnterpriseUnitOfWork`와 strict repository를 사용합니다.

고정 business_service 개정에 적용된 동일 조직/demo telemetry 근거를 5,000,000 KRW 합성 수동 비용행에 연결합니다. 기대 금액은 계산 엔진에서 가져오지 않은 독립 상수이며, 결과는 Result3/calculated/5,000,000 KRW입니다. 비용행의 evidenceRef를 비우지 않았습니다. 원장 head를 6,000,000 KRW 개정으로 바꾸고 source를 정정한 뒤에도 저장된 과거 금액은 5,000,000 KRW입니다.

TC inputManifest에는 source의 ID/hash/schemaVersion, capture의 ID/hash/mode/rawBytesHash/capturedAt, evidence ID/hash/referenceRevisionId, captureRights·processingRights·applicability ID/hash 및 비용행 개정을 검사합니다. SQL JSONB text/inputHash/resultHash/fingerprint와 서버 strict 복원 문서를 변경 전후 모두 비교합니다.

## 정상·반례 결과

| 사례 | 결과 |
| --- | --- |
| STRICT 근거 연결 원장·TC Result3 저장 → 원장 head 변경·source 정정 → 과거 복원 | PASS |
| STRICT 철회 후 다른 inputHash 신규 TC 저장 차단·과거 불변 | PASS, VALIDATION_BLOCKED |
| STRICT read 회수 후 다른 inputHash 신규 TC 저장 차단·과거 불변 | PASS, VALIDATION_BLOCKED |
| STRICT process 회수 후 다른 inputHash 신규 TC 저장 차단·과거 불변 | PASS, VALIDATION_BLOCKED |
| STRICT 권리 validUntil 만료 후 다른 inputHash 신규 TC 저장 차단·과거 불변 | PASS, VALIDATION_BLOCKED |
| STRICT processingRights head 교체 → stale 신규 실행 차단 → 새 권리 실행 저장 → 기존 captureRights 불변 | PASS, STALE_REVISION |
| STRICT rawBytesHash 위조와 inputHash/fingerprint 자체 일관 재계산 → 실제 서버 binding 대사 | PASS, INTEGRITY_VIOLATION |
| CONTROL 근거 미연결 실제 원장·TC와 별도 binding의 양쪽 head 변경 | PASS |
| CONTROL 철회 시 원문·신규 수집 차단, 기존 기록·capture 수 유지 | PASS |
| CONTROL read 회수 시 과거 capture 권리 보존·현재 원문 읽기 차단 | PASS |
| CONTROL process 회수 시 허용된 원문 읽기·새 처리 차단·capture 쓰기 rollback | PASS |
| CONTROL 권리 만료 시 제한 projection·원문 차단·고정 기록 불변 | PASS |
| PUBLIC 실제 고정154행 → 선택64/제외90, 정정·process 변경 뒤 hash 불변 | PASS |

기존 12시험을 그대로 실행하고 원문 지문 위조 반례 1개를 추가했습니다. CONTROL 통과로 STRICT 결과를 대체하지 않습니다. 현재 실패는 0개입니다.

## 내구성 증거

시험 종료 뒤 첫 STRICT 사례의 물리 DB를 다시 열어 실제 UoW의 `tcaEvaluations.getById`가 저장 문서와 동일함을 추가 확인했습니다. 최신 원장 generation=2와 source state=superseded에서도 고정 과거 ledgerRevisionId와 5,000,000 KRW 결과가 복원됩니다.

[실제 ID·manifest·해시 JSON](durable-fixed-record-sample.json)에 저장한 표본:

- DB UUID: `3e6c6400-ae5b-49a0-b98a-ce5612a0767c`
- record ID: `d31fafd7-d790-46de-86bd-12112a8a4055`
- inputHash: `946a2dda699bafa127b81014f304a68af2faaf03e4bec9bd19ac690cbefbc8c1`
- resultHash: `c81c97106c3eb98bc60a76f8133d9ea56f1a1dddbc62f556e2fab177cf1df1e2`
- fingerprint: `82c6ff1b99e39d3755d85364c0174c8c6321aeb57101d1cb6dd0f43e22f61af8`

[재개방 검사 스크립트](inspect-durable-record.mts)는 이미 존재하는 해당 합성 DB에 대해 다음 명령으로 실행했습니다. 새 시험을 실행하면 DB UUID가 달라집니다.

```powershell
node --conditions=react-server --import tsx docs/operations/enterprise-ai-economics/e02-cross-verification/inspect-durable-record.mts 3e6c6400-ae5b-49a0-b98a-ce5612a0767c
```

## 명령 결과

```powershell
pnpm exec vitest run test/integration/enterprise/lineage-fixed-records.test.ts
pnpm exec vitest run test/unit/application/tca/evaluate-tca.test.ts test/integration/db/tca-evaluation-repository.test.ts test/integration/db/tca-ledger-repository.test.ts
pnpm typecheck
pnpm exec eslint --max-warnings 0 test/integration/enterprise/lineage-fixed-records.test.ts test/support/enterprise-lineage-fixed-records.ts
pnpm lint:arch
pnpm db:check
```

| 검사 | 독립 결과 |
| --- | --- |
| 교차 시험 | 1파일 13 PASS, 93.28초, exit 0 |
| SQL 수리 후 기존 TC·원장 회귀 | 3파일 25 PASS, 20.57초, exit 0 |
| 닫힌 디스크 DB 재개방·strict 복원 | PASS, exit 0 |
| typecheck | PASS, exit 0 |
| owning 두 시험 파일 ESLint --max-warnings 0 | PASS, exit 0 |
| lint:arch | PASS, 1328 modules / 6719 dependencies, exit 0 |
| db:check | PASS, 128 tables, schema/migration 정합, exit 0 |

## 수용 기준별 판정과 남은 경계

| 기준 | 이번 위임 범위 | 전체 기준에서 이 세션 미실행 |
| --- | --- | --- |
| C05 | PASS: 저장 근거 연결 원장·TC Result3·고정 binding은 최신 원장/source head 변경 후 불변 | UNRUN: 예산·투자 승인 전체의 최신 head 변경 종단 경로 |
| EE-DATA-03 | PASS: source→capture 원문 지문→고정 권리/evidence/applicability→TC manifest ID/hash 사슬 | UNRUN: 실제 고객 원문 수입, parser/mapping 개정에서 보고서까지의 전체 필드 계보·재직렬화·null 시각 종단 경로 |
| EE-DATA-12 | PASS: 정정·철회·read/process 회수·권리 만료 뒤 과거 TC 불변, 신규 실행 제한, processingRights head 및 자체 일관 위조 거부 | UNRUN: 저장 원문 보존 만료(권리 만료와 별개), 승인 불변 전체, 동시 내보내기, 영향받는 실행 전체 조회·감사 사전 종단 검증 |

고객 금액과 원문은 `syntheticDependency=true`의 합성 fixture입니다. 실제 고객 연동이나 관측 성과로 승격하지 않습니다. 공개154행은 저장소에 보존된 실제 고정 공개 자료이며 `syntheticDependency=false`, `rawBytesHash=null`과 신뢰성 unmeasured/total0/successRate=null을 보존했습니다. 실제 공개 API를 재호출한 검증은 아닙니다.

이 위임 범위의 제품 블로커는 수리되어 남아 있지 않습니다. E06 actual observation/Next wrapper·HTTP composition, 승인·보고서·UI·동시 연결 회귀와 전체180기준 판정은 해당 통합 담당의 별도 검증에 의존합니다. 운영 DB·다른 DB·환경파일·3185 외 포트·Desktop 원본·기존 evidence worktree는 변경하지 않았습니다. main push/merge/배포는 수행하지 않았습니다.
