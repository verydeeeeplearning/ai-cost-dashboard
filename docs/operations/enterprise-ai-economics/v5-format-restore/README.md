# V5 형식·원자성·복원 수용검증

신규 소유 시험63개는 **60 PASS / 3 FAIL / 0 UNRUN**, 선택한 기존 회귀105개는 **105 PASS**이다. 실제 결함은 백업의 신규 가족 strict reader 누락3개다. 제품 수정은 통합 담당에게 넘긴다. 정상 복원·writer 차단·고정 bytes·현재권리 조회의 통과를 전체 가족 복원 완료로 올리지 않는다.

기준선은 999283eca01c348a1128c31aa399008a3f7a1b0b, 전용 브랜치는 codex/windows-enterprise-format-restore, worktree는 C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-format-restore다. 신규 시험5파일·fixture2파일과 이 보고만 추가했다. 원문은 acceptance-task-map과 05-current-delivery-scope이며 공식 실행 CSV·진행 기록은 그대로 둔다.

## 기준별 판정

| 기준 | 판정 | 실제 증거와 남은 범위 |
| --- | --- | --- |
| C01 | PASS | TC7 parser·normalizer·SHA·engine과 Result3/Economic1/Decision1/Portfolio1 형식·hash·CSV 행렬31개. 구형 Result1/2 행렬12개. 양방향 wrong-reader 거부. |
| EE-SYS-01 | PASS | 기존 독립 골든10개: 입력1·2 이관/3~6, 전체 Result1/2 SHA, USD 승인 금액·표시 스냅숏 보존. |
| EE-SYS-02 | PASS | format/version/engine dispatch와 미등록 engine/artifact·미래 version 거부. 보관 엔진7개·독립 원문 무결성4개 회귀. |
| EE-SYS-06 | PARTIAL_PASS | 실제 portfolio 평가+감사 rollback, 고정 manifest 재시도, 출력 원자성6개. renderer는 write 밖에서1회, commit 중 renderer/fetch0. 모든 평가 경로의 외부 추출 계측과 독립 PG 경쟁은 UNRUN. |
| EE-SYS-09 | FAIL | 정상 복원 후 네 형식의 export writer-off 읽기·원본 SHA·조직/mode 격리·권리 회수11개 PASS. 잘못된 신규 가족 payload의 strict 복원 거부3개 FAIL. 비어 있는 가족·전체 writer flag 조합·customer mode 전체 복원은 UNRUN. |
| EE-VERIFY-03 | PARTIAL_PASS | 구형 입력·공유 codec·고정 결과·예산·실적105개 선택 회귀 PASS. 구형 공개 공유 HTTP의 전체 권한/철회 행렬은 UNRUN. |
| EE-VERIFY-05 | FAIL | head 정정·감사 실패·중단·동시 logical commit·membership/source 권리 회수와 복원 후 bytes/manifest 보존 PASS. 전체 가족 strict 복원3개 FAIL. 독립 PG 경쟁·모든 public/cache/attachment 경계는 UNRUN. |

[기준별 원문·증거](acceptance-evidence.json)에 실제 PASS/FAIL/UNRUN과 mock/actual 경계를 기록했다. PARTIAL_PASS를 공식 기준 완료로 바꾸지 않는다.

## 실제 실패 재현과 통합 제안

정상 typed repository로 합성 자원·계약·portfolio를 저장했다. 자체 메모리 DB에서 불변 trigger를 잠시 해제해 payload에 미등록 필드 하나를 추가한 뒤 trigger를 복구한다. 일반 strict reader는 즉시 거부한다. 이후 **실제 createPgliteBackup**으로 새 archive를 만들므로 외부 행·내용 hash·제약·암호화는 자기일치한다. **실제 restoreBackup**은 세 archive 모두 수용한다. 원래 거부 oracle를 유지해 시험은 exit1이다.

| 테이블 | 일반 reader | 실제 restore | 증거 |
| --- | --- | --- | --- |
| enterprise_resource_pool_revisions | 거부 | 수용 | [자원](restore-canary-resource.json) |
| enterprise_commercial_contract_revisions | 거부 | 수용 | [계약](restore-canary-contract.json) |
| enterprise_portfolio_evaluations | 거부 | 수용 | [조합 평가](restore-canary-portfolio.json) |

통합 담당 소유 src/infrastructure/db/backup.ts의 verifyEnterpriseDocuments에 기존 DrizzleEnterpriseResourceRepository.getRevision, DrizzleEnterpriseCommercialContractRepository.getRevision, DrizzleEnterprisePortfolioRepository.getEvaluation을 연결하면 이 세 반례를 검사할 수 있다. 추가로 resource usage/source/allocation, portfolio revision/selection/authorization, budget links와 근거 가족 전체를 실제 저장 가족 목록과 대사해야 한다. 이번 세 반례 수정만으로 전체 가족 완료를 선언하지 않는다. 복원 검증은 불변 원본·typed 참조·내부 hash를 검사하고, 현재권리는 복원 후 요청의 실제 current-access 경로에서 다시 확인한다.

    pnpm exec vitest run test/integration/db/enterprise/v5-whole-family-restore-rejection.test.ts

통합 수정 후 같은 원문 oracle와 세 시험을 GREEN으로 재실행한다. 원자 저장/현재권리 후속 연결과 전체 품질 기준은 통합 담당이 처리한다.

## 통과 증거와 실제 경계

- [최종 소유 결과](owning-final-results.json.raw), [실행 로그](owning-final.log.raw), [선택 회귀](selected-regression-results.json.raw), [품질 명령](quality.json)을 보존했다. 최종 typecheck·변경 ESLint 경고0·변경 format·lint:arch가 PASS다.
- [복원 가족 목록](restored-family-inventory.json)은 모든 catalog 테이블의 count·내용 hash와 제약 hash를 대사한다. 명시적으로 채운 개정/결과/출력 가족18개와 count0인 가족을 구분한다. 빈 테이블 대사는 내부 strict reader 증거가 아니다.
- [권리 회수 후 archive](revoked-restore-evidence.json)도 실제 production restore로 복원했다. 원래 네 형식의 receipt와 artifact bytes는 불변이고 현재 full 조회는 모두 FORBIDDEN이다. 조직 membership 회수는 기존 숨김 정책에 따라 NOT_FOUND다.
- [기존 증거72개 대사](reused-artifact-evidence.json)는 durable-review-exports22개와 local-review-share-browser50개의 **Git 원본 bytes**를 확인한다. 기존 실제 Chromium PDF83640바이트의 SHA와 receipt.contentHash도 같다. 이번 transaction 경계 시험의 PDF bytes는 mock이며, 실제 PDF 품질 증거와 구분한다.
- TC 보관 엔진 시험은 원래49개 source·bundle 고정 SHA·입력/결과/지문·원문 JSON을 검증한다. 위조된 metadata/source/bundle hash를 같이 바꾸는 반례도 거부한다.
- [통합 담당의 전체 gate 소비](consumed-common-gate.json)는 기준선999283e의 **6950 PASS / 0 FAIL / 2 skip**을 기록한다. 명령 exit1은 application branch89.31554398524786%,90%까지64개 부족 때문이다. 이후 변경과 이 leaf가 포함된 최종 전체 gate는 별도 필요하다. 전체 test/coverage/lint/build/dbcheck를 중복 실행하지 않았다.

값은 합성 demo와 기존 합성 골든이다. DB·repository·UoW·backup·restore·현재 DB 권리 재검사는 실제이고, 인증 actor는 기존 mock fixture다. 두 동시 logical commit은 같은 PGlite scheduler 안의 요청이며 별도 PostgreSQL 연결 경쟁의 증거가 아니다. 실제 고객 연결·CUSTOMER-01~05는 05 문서대로 보류다.

기존 pg_dump가 자체 시험 연결에 남긴 읽기 transaction과 빈 search_path는 신규 fixture가 COMMIT/SET으로 정리한다. production restore를 먼저 실행한 뒤, 같은 archive를 또 다른 자체 메모리 DB에 유지해 권리·writer-off 조회를 검증한다. 제품 restore 구현을 대체하지 않는다. 초기 fixture의 포트명/열명/조회 오류와 lint 경고는 initial 로그 및 quality 이력에 남기며, 실제 세 결함과 구분한다.

[verify.mjs](verify.mjs)는 소유·선택 회귀·품질 실행과 원본 증거 대사를 재현한다. [final-checks.mjs](final-checks.mjs)는 권리 회수 후 복원 시험을 추가한 최종 소유·타입·lint·format 실행을 재현한다. 실패를 무시하거나 skip으로 바꾸지 않으므로 두 runner는 결함이 남으면 exit1이다.