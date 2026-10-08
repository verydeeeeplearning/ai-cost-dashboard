# J08 초기 입력서의 서버 저장·재방문

네 가지 합성 시연에서 금액·관측·승인·권리를 복사하지 않는 새 customer 입력서를 실제 Next 진입점과 production composition/UoW로 저장하고 조회한다. 새 서버 UUID·고정 fixture의 audit_only 관계·missing 자료·빈 내부 값·not_evaluated 결과가 유지된다. 실제 고객과 Clerk 연결은 보류한다.

`POST /api/organizations/:organizationId/enterprise/customer-reviews`와 `GET .../:reviewId?dataMode=customer`의 정확한 계약은 [api-contract.md](api-contract.md)에 있다. 초기 생성·조회만 연결했으며 부분 자료 교체와 잔여 합성 의존성의 새 계산은 아직 구현하지 않았다. 이 체크포인트를 J08 전체 완료로 선언하지 않는다.

엄격 저장소/SQL0044/현재 접근/공개 고정 pointer 조회와 등록 감사를 같은 DB transaction에 연결했다. 감사 실패는 전체 rollback한다. 조직·모드·actor·logicalCommandId로 저장한 불변 receipt가 재전송을 대사하며, commit 뒤에도 새 read snapshot의 현재 권한을 확인한다. 접근 회수 직후 응답이 막혀도 저장 결과를 삭제하지 않으며 같은 키로 다시 읽는다. 40001/40P01만 최대 3회 재시도한다. writer는 기본 false다.

검증은 실제 migration0000~0044의 물리 disk PGlite와 synthetic actor에서 실행했다. 신규 HTTP11/strict parser4와 기존 leaf61 = 4파일76시험 PASS. 관련 backup/T08 5파일17시험 PASS다. 4개 fixture, 같은 키 충돌/동시 호출, 원자 감사 실패와 재시도, 현재 멤버십·public read/만료/철회, commit 직후 접근 회수, raw SQL 변조/UPDATE/DELETE/TRUNCATE 금지, 암호화 backup→strict reader 복원을 검증했다. PGlite의 병렬 호출을 독립 PostgreSQL 두 세션 시험으로 확대하지 않는다.

backup이 session search_path를 바꾸는 실제 반례도 수정했다. snapshot 전에 원래 설정을 저장하고 snapshot/dump 전체의 finally에서 복원한다. 실제 backup 이후 native 조회와 strict restore가 통과했다. 라이브러리 자체의 restore 경고 원문은 로그에 유지한다.

db:check153tables/no drift, scoped ESLint warning0, format, architecture1666modules8600dependencies PASS. 최신 전체 typecheck는 UI-owned negative fixture의 TS2345 한 건으로 BLOCKED다. 원인을 숨기는 타입 assertion/테스트 제외/도메인 약화는 추가하지 않았다. UI preparation 시험의 non-UUID 생성기에도 3 FAIL이 있어 소유 worker에게 전달했다. 60f354b3의 이전 실제 Next webpack build는 PASS지만 최신 build/브라우저는 UNRUN이다.

J01 기존 published price API의 두 고정 후보→evidence→원장 계약은 별도 2파일8시험 PASS다. 이 receiving 시험 afterAll이 재작성한 contract-response를 native에 원문 보존하고, worker의 원본 tracked 보고서는 SHA 대사 후 유지했다. 원본 수용 기준·worker 증거를 덮어쓰지 않았다.

원문 실행 결과와 초기 실패 로그는 [artifact-manifest.json](artifact-manifest.json), 정확한 품질 상태는 [verification.json](verification.json), 변경 source bytes는 [source-manifest.json](source-manifest.json)에 있다. 실제 고객/운영 DB/배포/paid model/외부 발송은 실행하지 않았다. 부분 자료 교체·billing production consumer·parser/mapping 계보·최신 whole gate와 180 전체 판정이 남아 있다. 공식 96PASS/0FAIL/84PARTIAL은 자동 승격하지 않았다.
