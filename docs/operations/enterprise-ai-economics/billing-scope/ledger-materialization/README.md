# 청구 원문에서 고정 TC 원장을 생성한 국소 검증

확정된 서버 합성 청구30USD를 별도 organization_record 비용행과 고정 원장으로 저장하고, Input7 preview/freeze→Result3 strict read→서버 CSV까지 연결했다. 기존 계획 원장과 과거 개정은 보존한다. 기간 원가이며 지급 시각·현금·전체 절감·ROI를 추정하지 않는다. [입력·조회·계보 계약](api-contract.md)을 따른다.

신규10시험은 실제 정식 migration의 memory PGlite와 등록 감사·공통 멱등·production billing UoW를 실행한다. 금액/원문은 합성 demo이고 인증은 fixture다. 다음 경계를 확인했다.

- 원문30USD와 고정 source/parser/field mapping/업무 mapping·current head fingerprint를 TC/CSV에 연결하고 계획 금액을 보존한다.
- 동일 명령 retry/audit1건, 변경 body/key·stale head/generation 거부, 별도 정정 개정과 과거 조회를 확인한다.
- 감사 실패시 identity/line/proof/audit 전체 rollback, process 회수 뒤 신규/replay 차단, read 회수 뒤 금액 숨김·조직/mode 격리를 확인한다.
- source/proof hash를 함께 다시 맞춘 금액 위조와 지급 시각 위조를 strict reader가 거부한다. SQL UPDATE/DELETE/TRUNCATE는 거부되고 원문 bytes가 유지된다.
- 전체162tables의 암호화 backup 복원에서 새 proof strict reader를 실행한다. dump plugin의 기존 search_path 경고는 원본 로그에 보존하며 복원 성공과 구분한다.

기존 billing admission/mapping/impact·원장·TC 저장/조회·E02 계보49시험과 누적 시험 저장 상한5시험을 함께 확인했다. 최종8파일64시험은 두 명령의35+29로 중복이 없다. 타입·변경 ESLint warning0·구조1730modules/9079dependencies·DB162tables/no drift·고정 artifact 검사가 통과했다. 전체 lint/format:check도 exit0이며 기존 경고282개는 남아 있다. 정확한 실행 시각·exit·시험 수·native25개 원본 SHA256은 [manifest](native-manifest.json)를 따른다. 실패 로그는 fixture 오류와 제품 RED를 구분해 보존한다. 최초 endpoint 부재 RED는 구현 전 상태이며, 최초 migration의 비고유3컬럼 FK·mapping identity noop UPDATE 실패는4컬럼 FK와 잠금 방식으로 교정했다. 고객 데이터·고객 인증 증거가 아니다.

Vitest preflight와 fixture 생성/예약/close에 누적4GiB 검사, disk 예약 최대8개/각512MiB/생성 전16GiB 여유를 적용했다. 초과 시 삭제 없이 중단한다. [상한 검사 보고](../../full-regression/test-storage-mitigation/aggregate-guard/README.md)를 따른다. 이번 청구 SQL 시험은 memory DB이며 새 physical DB·Next/build/coverage를 시작하지 않았다. 기존 closed DB·output과 부모의9개 정리 후보는 보존한다.

현재 UI 후속22/53/7 Git blob과 native44개 원본 대사도 불일치0이다. 이는 해당 worker baseline 증거 보존이며 최신 browser/build PASS가 아니다. 새 명령의 Next TCP·브라우저 연결, outcome/value·반사실·보고 복합 경로, 독립 PG 경합과 전체55/180·latest whole gate는 별도다. 역사적96PASS/0FAIL/84PARTIAL을 자동 승격하지 않는다.
