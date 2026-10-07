# 현재 인증으로 보호한 공유 참조와 취소

0038은 기존 불변 출력에 대한 참조와 created/revoked 사건 두 테이블을 추가한다. 실제 고객 연결·새 인증·token·권한 grant·외부 발송은 활성화하지 않았다. URL을 알아도 현재 조직 자격과 원천 read/internal_report 권리를 통과해야 한다. writer는 기존 ENTERPRISE_REVIEW_EXPORT_WRITES_ENABLED를 사용하며 기본 false다.

실제 production ExportUoW·정식0000~0038 마이그레이션·등록 감사·PGlite를 사용한 HTTP8개 시험이 PASS다. 최초 생성/다른 key 재전송의 단일 사건, 작성자 취소/재시도, 원래 receipt·bytes 불변, 현재 원천/역할 회수, 익명·다른 사용자·조직·mode, 추가 수신처·hash 위조 거부, 감사500의 원자 rollback과 재시도를 확인했다. 실제 암호화 restore와 자기일치 미등록필드 손상 거부도 검증했다. 기존 감사 사전·recorder·표시22개 시험은 새 두 action을 포함해 PASS다.

기존 export HTTP7·DB6은0038 환경에서 PASS였으나 같은 명령의 초기 share backup fixture가 실패했으므로 그 전체 명령을 성공으로 기록하지 않는다. PGlite-toolspgDump 뒤 동일 fixture에 직접 write를 이어가는 방식은 read-only 경계에 걸렸다. 정상 복원과 손상 복원을 서로 독립한 fresh fixture로 나눴으며 기존 backup 구현·readonly 보호를 변경하지 않았다. 초기 fixture의 잘못된 membership 상태와 감사 enum 기대값도 RED 로그에 보존했다. SQL trigger나 고객 권한 검사를 시험 편의로 우회하지 않았다. 손상 시험에서만 자신의 격리 DB 불변 trigger를 잠시 해제한 뒤 재설정해 자기일치 악성 archive를 구성했다.

전체 typecheck, 변경20TS ESLint warning0, format, architecture1536modules/7739deps, db:check141tables no drift, static95fe/current+a57/archive, 격리 production build(23:14:53~23:16:21UTC)가 PASS다. Next가 추가한 자기 build include 두 항목만 확인하고 원래 tsconfig bytes를 복원했다. [정확 명령과 소스 해시](quality.json), [native 증거 raw SHA](manifest.json)를 함께 보존한다.

브라우저의 공유·취소 흐름, PostgreSQL 독립 세션 경합, 최신 whole coverage, 전체55작업/180기준은 이 국소 검증으로 완료 처리하지 않는다. 출력 생성·재방문·원본 binary 전달 UI는 부모가 배정한 기존 UI 워커가 별도 worktree에서 수행한다. 실제 고객 연결은 CUSTOMER-01~05 보류다.
