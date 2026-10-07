# 고정 출력 영속 저장과 복원

Portfolio1·Decision1·TC Result3·Economic1의 고정 출력 파일을 서버 receipt와 별도 artifact로 원자 저장한다. 저장 후 재방문은 renderer를 호출하지 않고 원본 bytes를 반환한다. 현재 actor·조직·자료 이용권은 저장 직전과 각 조회·성공 멱등 재전송에서 새로 검사한다.

정식 `0037_enterprise_review_exports.sql`은 기존 migration을 수정하지 않는다. 139개 table의 schema/index/journal/snapshot 대사가 PASS다. 같은 조직·mode·고정 종류의 typed FK, 최초 metadata 검사, receipt와 파일의 deferred 완전성 검사, 변경·삭제·truncate 금지를 사용한다. renderer 작업은 write transaction 밖에서 수행한다. 업무 write는 receipt/artifact/등록 감사/성공 멱등을 같은 transaction에 묶는다.

두 신규 파일의 13시험과 기존 두 보고 파일의 29시험, 합계 4파일 42시험이 실제 PGlite·production UoW·HTTP 및 실제 Chromium으로 PASS했다. 이는 전체 55작업·180제품 수용 완료 수치가 아니다. RED 결과를 보존하며 공통 감사 token 형식과 의미상 잘못된 열거값의 HTTP 422 oracle를 교정했다.

- CSV 저장·같은 key 및 다른 key의 같은 logical command·다른 본문409·조회 무변경을 확인했다.
- 원본 금액을 담은 파일 저장 후 권리 회수는 다운로드와 성공 replay를403으로 차단하고 과거 DB 문서·bytes는 보존한다. restricted는 현재 권한이 확대돼도 원문 금액을 복원하지 않는다.
- 실제 Chromium PDF를 저장한 뒤 renderer를 실패하도록 바꿔도 재방문 다운로드의 원본 bytes/SHA256가 같다. 원본 PDF와 receipt를 `artifacts/`에 보존한다.
- 렌더 중 권리 회수·10MiB 초과·중단·감사 실패는 완료 파일을 남기지 않는다. 감사500 뒤 같은 key로 재시도할 수 있다.
- 네 종류의 고정 실행·CSV를 실제 암호화 dump로 복원하고 production strict reader를 호출했다. 모든 행/hash/제약 snapshot이 자기일치해도 미등록 receipt 필드·위조 projection·위조 CSV는 거부했다.
- 읽기 전용 repository write, 타 조직·mode, 중복/미등록 query, 추가 body, 잘못된 fingerprint, 외부 복귀 경로를 거부했다.

고정 projection과 CSV 직렬화는 기존 보고 생성과 저장/복원의 공통 함수다. CSV는 실제 고정 문서로 재직렬화한 hash까지 대사한다. PDF 복원은 원본 bytes/hash·형식과 고정 문서/정책 projection을 대사하며 PDF를 재렌더링하지 않는다. 이 증거는 별도 서명이나 외부 검증 가능한 공증을 주장하지 않는다.

전체 TypeScript, 소유 ESLint 경고0, 계층 검사, `db:check`가 PASS다. production build와 현재 소스 static 검사의 결과는 `quality.json`에 기록한다. Next wrappers는 build/type 연결이고 실제 11화면/P01의 새 저장 endpoint 브라우저 대사는 아직 UNRUN이다. 로컬 공유 identity/취소, 독립 PostgreSQL 두 연결의 동시 출력, 전체 최신 coverage 및 180 수용 최종 판정도 남아 있다.

모든 조직 금액·계약·실적·권리 fixture는 합성이다. 공개 고정 자료의 기존 경로를 바꾸지 않는다. 실제 고객 연동·새 인증/지속 접근·외부 발송·운영 DB·push/merge/배포는 보류다. writer는 기본 비활성 `ENTERPRISE_REVIEW_EXPORT_WRITES_ENABLED`이며, 기존 고정 출력 read와 독립적이다.

정확 요청/응답은 [API 계약](api-contract.md), native 실행/파일 hash는 `quality.json`과 `manifest.json`을 따른다.
