# 지원료 고정 정책·원장·TC 소비 연결

지원료를 기존 원장의 별도 유지보수 비용행으로 저장하고, 그 계산·정책·원천 원장을 TC Result3에 고정한다. 원천의 기간 인식 금액을 선택한 행에 한해서 계산하며, 고객이 계산 금액이나 해시를 제출하지 않는다. 정책 정정은 명시적인 새 개정으로 저장하고 과거 계산·원장·TC를 보존한다.

정식 `0041` migration의 5개 테이블, 같은 DB transaction의 UoW·감사·멱등 처리, strict 저장/복원 및 암호화 backup reader를 연결했다. 출력 비용행의 고정 proof가 없거나 위조되면 저장과 복원을 거부한다. 정책의 `0.100` 같은 비정규 wire 변경이 normalize로 숨겨지는 반례도 거부한다. 비용행 저장 core와 조립 wrapper를 분리하여 새 repository 의존성 순환을 해결했으며 architecture 규칙은 바꾸지 않았다.

[HTTP 계약](api-contract.md)의 6개 handler와 thin Next wrapper를 등록했다. 합성 demo의 실제 Request/Response와 물리 PGlite에서 정책 생성·정정, 쓰기 없는 안정 preview, 지원료 저장·재조회·멱등 replay, 원장 CAS, 별도 TC preview/freeze를 실행했다. 500만원 원천에 지원료 50만원을 저장하면 새 TC는 550만원이며 기존 500만원 고정 문서는 변하지 않는다. 월 인식 200만원의 10%는 20만원으로 저장되고 기존 기간 합계 5,450만원은 5,470만원이 된다. 현재 read/process 회수, 조직·모드 격리, 회원 제거, 감사 실패 rollback과 transitive 원천 권리 고정을 검증했다. 과거 고정 조회에 process 권한을 소급 요구하지 않는다.

[원본 검증](verification.json): projection/policy 3파일51PASS, 최신 저장소·HTTP·TC 5파일45PASS, 과거 엔진·골든·plan producer 9파일57PASS. 겹치는 회귀를 합산하여 기능 완료 수로 사용하지 않는다. typecheck, 변경 ESLint warning0, 변경 Prettier, architecture 1616modules/8270dependencies, db:check149tables 및 현재/과거 artifact verifier PASS. Vitest의 suite count는 describe 수를 포함하므로 실제 파일 수는 testResults 길이로 기록한다.

현재 TC artifact는 `953320efdaa5d103627c2935ffcf7110e483638a797f27ee76b7cbb4bede1441`(57 source), plan projection은 `aaa49ae40373e5fb3599083a2cf3a3ce1d86ff1457198ecc298cc76c3a63f788`(105 source)이다. 기존 TC979·95fe·a57 및 plan92 보존 bundle과 goldens를 수정하지 않았다. 같은 input에 최신 엔진을 억지로 적용하지 않고 고정 identity registry로 복원한다.

native에는 계산값 자기일치 위조, 누락 proof, 비정규 wire의 실제 RED와 GREEN을 원래 bytes로 보존했다. 첫 migration의 FK/unique index 순서 오류와 HTTP fixture/상태 기대 오류도 보존하되 제품 oracle RED와 구분한다. 최초 architecture cycle RED와 수정 후 GREEN도 보존했다. [SHA256 manifest](artifact-manifest.json)는 각 원본의 byte 수와 hash를 기록하며 `native/** -text`로 Git 변환을 막는다.

T09의 typed 계산·동일 기간 저장·고정 TC/권리/정정 경계는 국소 PASS다. UI의 선택·초안 유지·취소·뒤로가기·재방문, Next TCP/composition 실행, 독립 live PG 경합과 원래 전체 기준은 미실행이다. T08 단위 변환 저장 소비, billing projection/확인 signal 및 parser/mapping/raw retention은 이 변경의 완료 범위가 아니다. 고객 실제 수입·인증·지급·승인·편익을 완료했다고 주장하지 않는다. 공식 전체61/119 판정은 자동 승격하지 않는다.
