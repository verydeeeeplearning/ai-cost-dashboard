# 공유 자원 배부 → native TC leaf 구현

기준선 `a74a63c3648555dce9229e3fd0d95eebd35c1b9e`, 브랜치 `codex/windows-enterprise-shared-tca`. 기존 clean 임시 worktree `C:/Users/aquap/AppData/Local/Temp/j01-price`를 재사용했다. 이전 J01 결과·DB·보고는 보존했다.

고정 자원·배부·모든 수신 업무 개정에서 native 서비스 비용 행을 재생성한다. 200만원 원금의 60% 서비스 원장에는 120만원만 채택한다. 다른 업무 60만원과 미배분 20만원은 같은 고정 대사에 보존한다. 원 경제적 사건, 조직·모드·통화·기간·인식 기준과 합성 분류를 유지한다. 조직 원천 helper는 같은 사건·고정 개정의 여러 서비스 평가를 한 번만 집계하며 서로 다른 배부 관점은 거부한다.

서비스별 typed reader, 현재 역할 교집합, preview fingerprint, 같은 tx 저장·감사, 멱등 재전송 검증을 추가했다. HTTP factory는 preview/create/fixed read 3개다. 공통 UoW·schema·composition·SQL·Next·공식 진행 기록은 변경하지 않았다. [공통 연결 명세](common-integration-contract.md)에 constructor, exported verifier, 최소 연결 지점을 정리했다.

## 검증 결과와 범위

- 신규 owning 시험 4파일 50개 PASS. 실제 HTTP 처리기를 합성 메모리 포트로 호출한 6시험과 최신 공식 SQL을 적용한 실제 PGlite 메모리/typed repo 3시험을 구분한다.
- 전체 source/test/scripts 타입 검사, 해당 ESLint(max warnings 0), Prettier, 원본 아키텍처 규칙 PASS. 도구는 기존 integration 설치를 읽기 전용으로 사용했다. 기존 임시 checkout의 root 의존성 링크가 없어 로컬 설정에서 해석 경로만 지정했다. 새 설치·junction·전역 설정은 없다. 정확한 argv는 validation-commands.json에 있다.
- 아키텍처: 1736 modules / 9141 dependencies, 위반 0. Graft wrapper 결과는 graft-map.log.
- 누적 .data/enterprise-test-runs: own 0B, integration 206453847B, 상한 4294967296B. 새 디스크 DB 0B. PGlite 한 인스턴스를 사용했고 종료했다. build/coverage/browser/실고객 연결은 UNRUN.

## 남은 통합 의존성

공통 native 저장소/SQL은 유효한 allocationPolicyRevisionId와 shared_pool을 아직 거부한다. 기준선의 실제 유효 경계 저장 시도는 UNSUPPORTED_SCHEMA_VERSION, rollback 뒤 경계 행 0개였다(baseline-valid-boundary-denial.json). 따라서 native DB 채택 성공·일반 TC freeze/export·조직 화면·고객 인수는 완료로 판정하지 않는다.

통합 담당은 native 저장·strict read 양쪽에 같은 tx validateBoundary/verifyLine, 정책·원천·업무 복합 FK/SQL 대사, generic TC read/evaluate/export의 현재 공유 원천 권한 hook, factory composition/Next를 연결해야 한다. 이후 실제 UoW→HTTP→native DB→고정 계산→재조회/권한 회수/감사 rollback positive를 실행해야 한다.

현재 자원 cost line에는 E02 원문 association이 없다. synthetic_fixture/user_assumption만 가정 분류로 채택하며 조직 보고·공개 가격을 임의 evidence 또는 actual 라벨로 바꾸지 않고 거부한다. 그 원천의 실제 채택은 typed E02 association 계약이 필요하다. unknown/knownPartial 전파는 leaf 도메인과 materializer에서 PASS이며, 기존 allocation repository는 calculated 원금만 저장한다. 미산정 배부의 DB 저장 지원을 주장하지 않는다. 지급일 없는 cash 원천은 cashDate:null 및 TC unknown을 유지한다. commitment/FX/다른 기간·관점 변환은 허용하지 않는다.

[수용 기준 기록](acceptance.json)과 명령별 로그가 이 변경의 판정 원본이다. 기존 55작업·11화면·180기준 전체 완료로 확대하지 않는다.
