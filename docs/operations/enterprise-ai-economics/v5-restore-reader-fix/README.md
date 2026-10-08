# V5 백업 strict reader 세 가족 최소 수리

기존 RED3개와 추가 반례15개가 GREEN이다. 소유 시험 **78 PASS / 0 FAIL / 0 skip**, 선택 기존 회귀 **105 PASS**이며 typecheck·scoped lint 경고0·format·arch도 PASS다. 실제 제품 변경은 backup.ts의 verifyEnterpriseDocuments에 reader 등록 세 개를 추가한6줄뿐이다.

현재 worktree는 enterprise-format-restore, branch는 codex/windows-enterprise-format-restore다. 선행 커밋은 278a930ceb685f60ef4add69f8aa6a44c805f5f7이며 통합 담당이 최종 cherry-pick과 충돌 대사를 수행한다.

## 승인된 제품 변경

| 저장 가족 | 기존 공통 읽기 포트 |
| --- | --- |
| enterprise_resource_pool_revisions | common.resources.getRevision(scope, id) |
| enterprise_commercial_contract_revisions | common.commercialContracts.getRevision(scope, id) |
| enterprise_portfolio_evaluations | common.portfolios.getEvaluation(scope, id) |

기존 createEnterpriseReadPorts가 실제 strict repository를 조립하므로 import·constructor·새 transaction을 추가하지 않았다. SQL·UoW·composition·schema index·공식 진행 CSV는 수정하지 않았다. 외부 행/제약 hash 대사 뒤 기존 strict reader를 실행하는 순서를 유지한다.

Resource/contract reader는 schemaVersion1, row와 payload의 조직·mode·부모·해시 일치와 자식/고정 참조를 검사한다. Portfolio reader는 정확한 format/version/engine/hash·조직/mode·고정 parent를 검사하고 실제 고정 원본으로 재계산한다. 계약 읽기는 과거 고정 근거를 검사하며 현재권리 회수만으로 archive 복원을 거부하지 않는다. 복원 후 실제 current-access가 full 조회를 다시 제한한다.

## RED→GREEN 증거

[RED 결과](red-results.json.raw)는 **0 PASS / 18 FAIL / 0 skip**, [RED source와 명령](red-quality.json)은 수리 전 backup bytes SHA를 기록한다. 기존 세 추가-field 반례와 format/version/organization/mode/reference의3×5반례는 모두 일반 strict reader가 거부하지만 수리 전 실제 restore가 수용했다.

[GREEN 결과](owning-green-results.json.raw)는 기존63개와 신규15개가 모두 통과한78개다. [위조 행렬](integrity-vectors.json)은 내부 SHA와 scalar hash columns까지 다시 맞춘 self-consistent archive15개를 거부한 결과다. Resource/contract의 format 반례는 허용되지 않은 format 필드, version 반례는 schemaVersion99이며 portfolio는 잘못된 format과 version99다.

조직·mode는 payload만 다른 유효한 scope로 바꾸고 내부 SHA를 갱신한다. 고정 참조는 자원 parent identity, 계약 evidence revision, portfolio manifest parent revision을 위조한다. 실제 scalar FK와 DB 제약은 유효하게 남겨 strict payload/typed 관계 검사로 거부되는지 확인한다. 복원 시도 전후 원본 row·audit/export 건수가 같고 finally에서 자체 반례 row를 원상복구한다.

[RED 행렬](red-integrity-vectors.json)과 red-restore-canary3파일의 원본 bytes를 보존한다. 이전 v5-format-restore 보고는 선행278a930의 역사적 RED 진단이다. 이번 실행은 V5_EVIDENCE_DIRECTORY를 이 새 폴더로 지정하므로 이전 보고·native 결과를 덮어쓰지 않는다.

## 정상·권리·원자성 회귀

- 네 형식의 원본 bytes·hash와 writer-off 읽기, 타 조직/mode 거부, 실제 현재 membership/source 권리 회수11개가 PASS다.
- [회수 후 archive 복원](revoked-restore-evidence.json)은 원본 bytes를 보존하면서 현재 full 조회4종을 모두 FORBIDDEN으로 차단한다.
- Portfolio 평가+감사 rollback, 동일 manifest 재시도, 두 logical commit의 단일 receipt/artifact/audit, renderer 중단, 저장 직전 권리 재검사6개가 PASS다. PDF renderer는 write 밖에서 호출하고 commit 중 fetch·renderer는0회다.
- [선택 회귀](regression-results.json.raw)105개는 구형 골든·공개 URL codec·승인 금액·실적·기존 backup/export 저장·보관 엔진·현재 공유를 검증한다.
- [품질 기록](quality.json)의 최종 명령은 모두 exit0이다. 전체 test/coverage/build/dbcheck는 실행하지 않았다.

## 범위와 남은 통합

수리는 **재현된 세 저장 가족**에 한정한다. 전체 저장 가족, resource usage/source/allocation, portfolio selection/authorization, 모든 writer flag·customer mode·public/cache/attachment 조합과 독립 native PostgreSQL 경쟁은 이 결과로 완료 처리하지 않는다. EE-SYS-06·EE-VERIFY-03의 기존 PARTIAL도 그대로이며, EE-SYS-09·EE-VERIFY-05의 이번 세 결함은 해소됐지만 기준 전체는 PARTIAL 상태다. 공식180기준을 갱신하지 않았다.

값은 synthetic demo/기존 합성 골든, DB·UoW·backup·restore·현재 DB 권리는 actual이며 인증 actor는 기존 mock fixture다. renderer 경계용 PDF bytes는 mock이고 기존 실제 Chromium artifact 증거와 구분한다. CUSTOMER-01~05는 기존05 문서에 따라 보류다.

통합 담당은 선행278a930과 이 후속 커밋을 통합한 source에서 관련 수용 범위와 전체 gate를 다시 판정한다. 이전999283e의 전체 gate 결과는 이전 보고의 consumed-common-gate에서 읽기만 소비했다. 새 source 전체 gate PASS를 선언하지 않는다.

[verify.mjs](verify.mjs)는 최종78개·선택105개와 정적 검사를 재현한다. red-check.mjs는 수리 전 backup과 현재 반례 파일을 사용한 RED 수집 절차다. 현재 수정된 backup에서 RED runner를 실행하면 GREEN이므로 보존된 red native 결과를 원래 실패 근거로 사용한다.