# 공통 Enterprise snapshot의 제한 재시도

DrizzleEnterpriseUnitOfWork의 readSnapshot/writeSnapshot/run이 DB에서 온 40001·40P01만 전체 callback 기준으로 최대 3회 실행한다. 실패한 transaction rollback이 끝난 뒤 새 snapshot과 새 repository를 만든다. 현재 권한과 고정 참조 검사도 다시 수행한다. 업무 충돌, 무결성 오류, 연결 실패, application이 붙인 유사 code는 재시도하지 않는다. callback은 기존 UoW 계약대로 DB의 원자 작업을 수행한다.

기존 코드의 native RED는 8중3PASS/5FAIL이었다. 최소 source 교정 후 동일8시험 PASS다. PostgreSQL16.15의 전용 localhost5593/acdb_common_retry에 정식 migration0000~0044를 적용했다(153tables). 실제 다른 PID98/99에서 A가 snapshot/업무 개정/등록 감사 기록 후 B가 membership 회수를 commit하면 A의 row-lock에서 실제40001이 발생한다. 전체 재시도의 fresh read는404가 되고 업무 개정·head·감사는0건이며 조직 이름도 원복된다.

나머지 40001/40P01·최대3회·read-only·비지원 오류 사례는 실제 PostgreSQL driver의 SQLSTATE fault injection과 application 오류를 구분한다. 이를 독립 세션 deadlock을 모두 실현한 시험으로 확대하지 않는다. 업무와 등록 감사 rollback 및 성공 시1회 저장을 실제 typed repository로 확인했다. 기존 UoW·멱등·실제 Next entry·J08 관련7파일35시험도 PASS다.

owning scoped ESLint warning0/Prettier/architecture1666modules8601dependencies PASS. 전체 typecheck는 UI 소유 negative preparation fixture의TS2345로 BLOCKED다. 해당 fixture는 parent가 UI 담당에게 배정했으며 root는 편집하지 않았다. 처음 두 실행 세션이 중간에 사라져 exit/results가 없는 로그는 INTERRUPTED로 보존했고 새 -02 실행만 회귀/품질 결론으로 사용했다.

자신이 만든 컨테이너 ID를 확인한 뒤 그 하나만 정상 종료했다. container와 데이터를 남겼고 다른 작업자의 프로세스·DB에는 접근하지 않았다. 실제 고객·Clerk·운영 DB·배포는 보류한다. 이 변경의 범위는 공통 DrizzleEnterpriseUnitOfWork이며 별도 UoW 전체에 자동 적용했다고 선언하지 않는다. 다른 native 경쟁/전체 HTTP·UI 여정/최신 whole gate/180 판정은 별도다.

원문·RED/GREEN·중단 기록은 artifact-manifest.json, source 및 정확 명령은 source-manifest.json/verification.json, 실제 PID·SQLSTATE·저장 수는 native/findings.json에 있다.
