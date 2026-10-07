# TC 재시도 현재 이용권 상태코드 수리

2026-10-07 Windows 로컬 검증. UI 최종8d408e9의 서버 브라우저에서 process 회수 후 성공 replay가403 대신422인 반례를 보고했다. 기존 공통 HTTP시험은 not201만 확인하여 정확 상태코드를 놓쳤다.

## RED와 수리

기존 E02 repository.requireCurrentRights는 미확인·철회·권리 거부를 모두 VALIDATION_BLOCKED로 전달한다. 수집/저장소 계약은 유지하고 TC 공유 이용권 guard에서 현재 권리 거부/만료/미효력 및 접근제한을 EVIDENCE_ACCESS_REVOKED403으로 구분했다. 미확인/확인 전 권리는 VALIDATION_REQUIRED422이고 출처 철회 등 처리검토 차단은 기존 상태를 유지한다. 역할·원천 scope·신규 read/process/internal_report 검사와 lock을 우회하지 않는다. 과거 고정 문서/성공 멱등 응답을 변경하지 않는다.

실제 HTTP시험에서 preview/replay 정확403+code를 요구하여422 RED를 확인했다(14:42:42 UTC,1FAIL/5skip). 수정 후 전체6시험 PASS(14:45:00 UTC,39.83초), 권리복권 후 동일키 원래201/같은record/SQL document::text 불변을 추가한 전체6시험 PASS(14:48:52 UTC,33.44초)이다. 공유 guard 영향을 확인한 관측 교차17시험도 매핑5시험과 함께22PASS(14:50:51 UTC,111.40초)다. 단순 차단만으로 접근회수 계약 완료를 주장하지 않는다.

전체 typecheck, 변경ESLint warning0/Prettier/lint:arch1438modules7172deps, TC source artifact check PASS. 순수TC소스49개 artifact a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1는 유지했다. 실제 persisted PGlite/등록감사/멱등을 사용했고 금액/원문/계정은 합성fixture이다. 새 UI 서버 브라우저 재검사와 전체180제품 기준은 별도다.
