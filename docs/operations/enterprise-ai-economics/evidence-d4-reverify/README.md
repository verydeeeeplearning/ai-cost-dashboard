# d4 현재 이용권·provider 독립 재검증

**107 PASS / 9 FAIL / 미실행 선택 0, 고유116시험**입니다. 기준선은 d4b44b63c33f37fb3ab61cac283b50d81ad7423a입니다. 권리 회수 뒤 원래 여섯 결정·투자 우회 반례는 닫혔고 출력 대조까지7PASS입니다. 전체180 완료를 선언하지 않습니다. [상세 결과](execution-findings.json)와 [38기준 대조](acceptance-findings.json)에 원래 oracle와 남은 범위를 보존했습니다.

| 검사                            | PASS | FAIL | 범위                                               |
| ------------------------------- | ---: | ---: | -------------------------------------------------- |
| 원래 mutation49                 |   49 |    0 | 같은 기준선의 source7+나머지42 상호 보완 선택 실행 |
| 지정 E02 unit/schema/repository |   16 |    0 | 실제 migrated PGlite                               |
| provider8+관련19                |   24 |    3 | 기존 catalog 문자열 참조3FAIL 보존                 |
| 신규 canonical public 대조      |    3 |    0 | 실제 고정 JSON·명시한 합성 이용권                  |
| native 회수 commit 뒤6          |    6 |    0 | 실제 PG16.14 PID57/58, replay/fresh403             |
| native A snapshot→B 회수6       |    0 |    6 | 엄격403/404 대신503/40001, 원자 rollback           |
| 기존 native 출력 수리           |    1 |    0 | callback2/Bcommit1, 고정bytes·행 불변              |
| 실제 Next App Router/TCP        |    8 |    0 | 실제2요청 도착 barrier, source7경로·인증 음성 대조 |

남은 native6FAIL은 공통 UoW가 직렬화 충돌40001을 새 transaction에서 재시도하지 않아503을 내는 응답 계약입니다. 업무·감사·성공키·고정binding hash는 불변이고913725 canary도 없습니다. 민감자료 노출이나 무권리 commit으로 보고하지 않습니다. [구체적 공통 UoW patch 제안](evidence/native-six-path/common-uow-patch-proposal.md)은 통합 담당 소유이며 제품 파일을 수정하지 않았습니다.

provider P04/P05의 원래 반례와 양성 대조는 PASS입니다. 원래 P01/P03/P06 fixture는 공식 가격 catalog ID 및 manual applicability 문자열을 갖습니다. 새 guard가 이를UUID 컬럼에 조회하여22P02를 내므로 기존3FAIL은 그대로입니다. 원래 단언을 바꾸지 않았고, 신규 canonical3PASS를 기존8PASS로 바꾸지 않았습니다. 공개 catalog 참조의 호환·이행 계약은 통합 담당의 판단이 남습니다. P01/P02/P03/P06 상품·독립가격·평가적용·승인 모델 공백도 유지합니다.

신규 public 대조는 실제 고정 GPU JSON56129bytes/SHA256을 유지하고6.88/8.6/16.5915 USD/GPU-hour와 합성46720GPU-hour를 사용합니다. bundled rights=unconfirmed는 보존합니다. 별도 allowed 권리 설정은 synthetic_test_only이며 실제 공개자료 이용권 확인이 아닙니다. capture storage의 native는 원문 저장 형식이며 이 대조의 DB는 PGlite입니다. fixture 논리 시각은 외부 재조회 시각이 아닙니다.

실제 Next16.3.6가 별도 fixture App Router를 컴파일하고 TCP3181 요청을 제품 typed factory/UoW에 전달했습니다. 두 실제 TCP 요청 도착을 기다린 controlled scheduling이며 PGlite SQL 직렬화와 native PostgreSQL race를 구분합니다. Production AppRouter composition/Clerk와 d4 브라우저/고객 E2E는 UNRUN입니다. 초기 fixture header/origin/keepalive/도착 가정의 실패도 attempts01~03에 보존했습니다.

전체typecheck·신규6TS ESLint warning0·Prettier·architecture1598modules8139deps·db:check/no-drift는 PASS입니다. [원본 보존 receipt](preservation.json)는 제품·공통·SQL·원래RED·공개JSON Gitdiff0과 bytes/hash를 구분합니다. unchanged mutation raw의 head6ce5a8d 상수는 수정하지 않았고 command/exit/source sidecar로 실제d4 실행을 고정했습니다.

38기준은 PASS1/PARTIAL33/FAIL2/UNRUN2입니다. 두FAIL은 동일native503 계약 원인을 공유합니다. C07은 이전PASS를 명시적으로 이월한 것이며 d4 전체공개 브라우저 oracle는 재실행하지 않았습니다. 부분 검증과 새3FAIL legacy flow를 감추지 않습니다. CUSTOMER-01~05, 실제API·원문 수입·credentials·운영DB·외부발송·모델 호출·배포는 보류입니다.

전용 Next3181와 exact PG 컨테이너가 종료됐고5549 비활성·DB보존을 확인했습니다. 다른 worker 프로세스·DB·환경은 변경하지 않았습니다. 변경은 신규6TS와 이 결과 폴더뿐이며 [파일 목록](changed-file-inventory.json)·[raw SHA/Git blob manifest](artifact-manifest.json)에 고정합니다. 공통 owner에게 formatter가 raw bytes를 바꾸지 않도록 .prettierignore에 docs/operations/enterprise-ai-economics/evidence-d4-reverify/evidence/ 한 줄 추가를 제안합니다.
