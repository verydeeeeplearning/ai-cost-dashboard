# E06 관측 독립 교차검증 인계

- 기준 SHA: `9ecd04f0880eb49439c6bc4a73ed4c444fbde82b`.
- 전용 worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-observations-cross`.
- branch: `codex/windows-enterprise-observations-cross`. 최종 로컬 SHA는 인계 답변과 git log에서 확인한다.
- 소유 제품 코드는 변경하지 않았다. 신규 시험 2개와 이 보고 디렉터리만 추가했다. 기존 observations와 사용자 원본은 보존했다.
- 실제 제품 결함: 현재 E02 process 권리 회수 후 Economic1의 같은 멱등 key 재전송이 403 대신 201을 반환한다. `blocker-economic-replay.md`와 실패 시험을 인계하며 통합 담당의 공통 수정이 필요하다.

## 실제 실행 경로

`enterprise-observation-cross.ts`는 시험마다 `.data/observations-cross/<UUID>`의 별도 파일 PGlite DB를 만든다. `migratePglite`로 기준선의 번호 migration을 실제 적용한다(최신 `0032_tca-fixed-evidence`, 관측 `0031_enterprise-observations` 포함). 미번호 SQL을 별도 주입하지 않았다. 3187은 합성 HTTP config의 전용 포트이며 listener나 외부 DB 연결은 실행하지 않았다.

권리·참조·감사를 대체하지 않았다. `DrizzleEnterpriseObservationUnitOfWork`가 같은 transaction의 common/observation/evidence/현재 membership/DrizzleIdempotencyStore/등록 audit_events를 연결한다. source, rights, state, capture와 원문, evidence, applicability, 업무·성과 정의 개정을 실제 production 저장소로 초기화한다. 권리 회수·원천 정정·철회도 E02 저장소의 CAS 개정으로 실행한다.

Economic1 입력은 실제 저장한 고정 ledger/boundary/비용행, 확정 dataset, value 개정이다. 원가행 1개와 value는 실제 E02 evidence/applicability를 참조한다. 값의 의미는 모두 합성 가정이다. 현재 원천 read/process/internal_report와 현재 조직 접근을 검사하는 실제 reader를 사용한다. 결과 및 manifest/value junction을 production strict repository와 parser로 읽고 실제 암호화 PGlite 백업을 복원한다.

HTTP 검증은 실제 factory/Request/route helper를 직접 호출한다. Next listener·실제 Clerk 인증은 실행하지 않았다. currentActor는 합성 사용자이며 membership 권한은 실제 DB에서 다시 읽는다. writer flags는 시험에서만 measurements/values/revenue를 명시적으로 켠다. 합성 요청 시각은 closed cohort의 `2026-11-01T00:00:00Z`이며 명령 실행 시각은 결과 metadata에 실제 UTC로 기록한다.

## 시험 증거

정확한 개별 판정은 `results-final.json`, 명령·UTC·exit는 `quality.json`, 기대·실제·mock/actual 경계는 `workflow-evidence.csv`에 기록한다. 최종 수치는 아래 실행 결과를 따른다.

최종 owning: 1개 시험 파일·17개 시험 중 **16 pass / 1 fail / 0 unrun**. fail은 경제성 동일키 재전송의 실제 제품 RED이며 명령 exit는 1이다. typecheck·scoped ESLint·lint:arch는 exit 0이다. 포맷 결과는 quality.json을 따른다.

| 범위 | 실제 확인한 동작 | 실제 결과의 의미 |
| --- | --- | --- |
| measurement | HTTP preview→validate→confirm, 같은 key 반복, 과거 GET, 1→2 결과 정정/supersedes, stale CAS, 등록 audit action·org 대사 | 실제 번호 migration·DB 저장·현재 E02 rights·등록 감사·멱등 연결 |
| 현재 rights | 확정 직전 process 회수, 다른 조직 원천 조회, Economic1 새 처리 회수/withdrawn 거부, 과거 read 허용, read 회수 거부 | process와 read 목적을 구분. 같은 key Economic1 재전송은 RED |
| audit | 실제 audit_events INSERT trigger 실패, 같은 key 재시도 | 업무·감사·멱등 rollback 뒤 실패 trigger 해제 시 정상 저장. custom sink/callback mock 아님 |
| 고정 Economic1 | 비용54500000, outcome1, 편익60000000−비용=5500000, 투자10000000·가정 ROI0.55, 실제 value junction와 hash/engine | 합성 dependency·가정 basis를 보존. 실제 고객 ROI 아님 |
| value | 최신 head rejected 이후 과거 claim 선택에도 새 value/ROI unknown; 이전 결과 불변; 두 representative unknown 및 excluded 고정 개정 선택 | VALUE_REJECTED와 DUPLICATE_REVIEW_REQUIRED. 60000000+10000000을 자동 합산하지 않음 |
| 엄격 복원 | 정상 백업 복원, engine/가치 payload 변조 후 GET 500 및 복원 거부 | 로컬 격리 DB 안에서 사용자 trigger만 의도적으로 해제해 변조 fixture 생성; 실제 strict reader 사용 |
| reviewData | manual 자료 부재 undetermined, 경과 deadline matched·미래 deadline not_matched, E02 superseded→corrected/withdrawn/SOURCE_REJECTED reasonCode, 확정 outcome metric1 | projection mock 없이 실제 reader. manual true/false 입력 projection은 제공되지 않으며 확정 판단으로 채우지 않음 |
| GET·signal | 반복 GET의 observation/dataset/audit/idempotency count 동일, 읽기 전용 UoW, 명시 causeKey signal 두 요청→개정/감사1개 | 판단 GET은 자동 신호 저장 없음. 명시 저장과 반복 억제 실제 연결 |
| revenue | 별도 CSV normalize→validate→confirm→GET·재방문·같은 key 반복, 18000000−1000000−2000000=15000000, 비용 import0개, read 회수 | assumed·syntheticDependency 유지, 비용 청구와 별도 실제 저장. 실매출 아님 |
| membership | 현재 membership removed + removed_at 후 value GET·replay NOT_FOUND 404, 개정 수1 | 공통 조직 존재 은닉 계약에 따른 거부. 옛 actor membership을 신뢰하지 않음 |

## 실행 이력과 경계

- attempt-1: 신규 fixture 부모 디렉터리 준비 누락으로 16개 setup 실패, UUID key 추론 타입 오류. 제품 판정에 사용하지 않는다.
- attempt-2: 13 pass/3 fail. Economic1 replay 제품 결함 1개와 시험 SQL 2개(audit 시간 열/removed_at 누락). 실제 RED를 보존했다.
- attempt-3: 15 pass/2 fail. 제품 replay 결함과 membership 부재를 403으로 기대한 시험 계약 오류. 실제 공통 정책은 NOT_FOUND 404다.
- attempt-4: 16 pass/1 fail. 유일한 제품 replay RED. 미래 deadline not_matched까지 확인했다.
- attempt-5: 원가 evidence 필드 삽입 중 괄호 오타로 transform 실패·0개 시험. 준비 오류로 보존하며 수정했다.
- final: 원가 E02 근거를 포함한 최종 고정 입력으로 전체 owning 시험을 실행했다. 결과 JSON의 상태를 사용한다.

pg_dump 도구의 search_path 형식 경고는 로그에 그대로 남겼다. 정상 백업·복원 및 의도된 변조 거부의 실제 결과와 구분한다. 검증 로그의 줄끝만 정규화하고 실패 내용을 제거하지 않는다. scope ESLint/Prettier와 typecheck/arch 결과를 각 명령 metadata로 기록한다.

실제 고객/조직 시스템·가격 API·모델 호출·실제 인증·외부 발송은 사용하지 않았다. 공개 가격을 가상 값으로 대체하는 작업은 없다. 비용·성과·편익·매출은 명시적인 합성 fixture다. 이 결과를 고객 인수나 55개 작업·180개 수용 기준·11화면 전체 완료로 확대하지 않는다.

미실행: 독립 PostgreSQL 다중세션 경합, 실제 Next/Clerk listener와 화면/모바일 여정, 실제 고객 인수, 전체 제품 품질/모든 format dispatcher/180개 기준. 이번 묶음의 수용 ID 연관 증거는 국소 교차 경로만 확인한다. 전체 기준 판정은 통합 담당 원장에 남긴다.

## 통합 담당 후속

1. `blocker-economic-replay.md`의 실제 RED를 수정한 공통 SHA에서 owning 시험을 다시 실행한다. 테스트를 skip/todo 처리하거나 rights fixture를 우회하지 않는다.
2. economic replay guard가 고정 ledger/dataset/value 참조와 현재 E02 source 이용권을 같은 transaction에서 다시 확인하도록 연결한다. 정상 과거 GET의 read 권리는 보존한다.
3. 필요 시 별도 담당의 PostgreSQL/11화면/실제 인증 검증과 연결한다. 제품 코드는 이 교차검증 커밋에 포함하지 않는다.