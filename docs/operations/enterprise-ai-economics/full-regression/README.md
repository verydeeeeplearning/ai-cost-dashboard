# 전체 회귀의 통합 누락 교정

통합 HEAD26bceb4에서 `pnpm test -- --reporter=dot` 전체 회귀를 실행했다. 646파일 중643PASS/3FAIL, 시험6392PASS/3FAIL, 978.70초였다. 당시 Node 출력의 시작01:05:02는KST2026-10-08이며 UTC2026-10-07T16:05:02이다. [실패 원문](red-summary.log)을 보존한다. 통과 건수를55개 기능이나180개 수용 기준의 완료율로 바꾸지 않는다.

세 실패를 다음과 같이 교정했다.

1. 0036 이후 고정 FX ID를 실제 reader로 조회하므로 존재하지 않는ID의 정확한 실패는NOT_FOUND이다. 미지원 상태를 기대하던 원장 시험을 현재 의미에 맞췄으며 가짜 FX의 저장 거부는 유지한다.
2. 신규0030~0036 파일 이름을 기존NNNN_snake_case.sql 규칙에 맞췄다. SQL 원문 바이트·SHA256과 journal idx/when는 동일하며 파일명과tag 및 현재 시험 참조만 교정했다. [이름 전후 해시](migration-rename-hashes.json)를 보존한다. 당시 worker 로그·manifest는 원래 이름 그대로여서 역사적 증거와 현재 경로를 구분한다.
3. enterprise 공통 shell과 portfolio 화면의11곳12px를 기존 최소13px 기준에 맞췄다. 이 기준의 원래 시험을 완화하지 않았다.

외부 안건 대상 fixture는 정식0035 table 존재를 필수로 확인하며 unnumbered SQL 재실행을 제거했다. 정식 이행이 없으면 즉시 실패하고 scope·FK·고정 hash·과거 복원·순환 검사29개가 통과했다. 실제 PostgreSQL 두 연결 검증은 별도 [보고](../postgres-concurrency/README.md)에 기록한다.

이 보고는 수리 영향 범위의 재검증과 전체 회귀 실행을 구분한다. 빌드는 로컬 production build가 통과했으며 운영 배포·실제 인증·고객 연동은 실행하지 않았다.

수리 후 원장/파일 순서/최소 글자/0034복원/0035복원/0036FX의6파일26시험PASS(2026-10-07T16:25:37Z,40.10초), [GREEN 원문](affected-green.log)을 확보했다. production137table drift 없음, static routes/client boundary/source artifact도PASS였다. 전체lint는0오류/구형7경고이며 변경시험8파일은warning0이다.

자기전용3183 서버에서 실제Chromium18/18PASS로11화면×7해상도77조합·전체200%/키보드/reduced motion·시연저장/재방문/정정/충돌/취소를 재확인했다. 기존 mock 브라우저 저장 계약을 사용한 화면 회귀이며 전체 화면의 HTTP/DB 연결 완료를 의미하지 않는다. 원본runner 결과·34이미지/PDF는 [자료 목록](font-evidence-manifest.json)에 raw bytes SHA256으로 기록했다. CSS의 새13px 상태로 검증했으며 원래worker의 화면증거는 덮어쓰지 않았다.

서식 검사는 브라우저runner 원본JSON과 hash 검증자료를 재포맷하지 않도록 명시한 좁은 제외 규칙을 사용한다. TCA generated 상수는 generator의 정확byte 검사로 검증하고 순수엔진49개 source hash를 변경하지 않는다. 로컬Next dev의자동tsconfig include 변경은 자기서버 종료후원래HEAD로복원했다. 전체coverage 회귀는 별도로 진행한다.

이름 전후 증거의sha256은 실행 workspace의 실제 바이트이며gitBlobSha256은Git의정규화된LF바이트이다. 각수준에서전후가동일함을별도로대사했다. 새35개브라우저자료는모두staged Git blob도manifest의raw SHA256과일치했다. 전역Git줄바꿈설정과원래SQL내용은수정하지않았다.


후속 전체 coverage는 HEAD0f52c30에서646파일PASS/1skip,6395시험PASS/2skip/실패0,1197.05초였다. 두 skip은 기본 실행에 native PostgreSQL 전용 포트가 없어서 발생했으며 별도 실제 두 연결 시험은2PASS다. 명령은 분기 coverage 기준 미달 때문에exit1이었다. [정확 집계](coverage-baseline.json)는 domain89.4256%<90, application86.2609%<90, infrastructure79.4691%<80과 추가 필요한35/330/52분기를 기록한다. 전역 기준은 낮추지 않았다. 이후 고정 대상 그래프의 권한 교집합·잘못된 범위·실행 분류·순환·조회 상한25반례를 보강했으며 전 제품/수용 기준 완료로 환산하지 않는다.
