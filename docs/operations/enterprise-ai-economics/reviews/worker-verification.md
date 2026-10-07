# E05-6 reviews 검증 기록

전용 경로: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-reviews`. 기준 `a355e3fbeedf35f1656df817c528307e97612ead`, branch `codex/windows-enterprise-reviews`. 예약 port3192/.data/reviews. 실행한 DB는 정식 migration으로 만든 독립 메모리 PGlite이며 외부 서비스/DB/인증/모델 호출은 없다.

2026-10-07 19:00 UTC 도구 확인 시 신규 source/test/proposal13개가 존재했다. 첫 단위 RED는 missing review schema였고 첫 HTTP RED는 portfolio fixture가 존재하지 않는 createPortfolio를 호출한 것이다. 현재 계약 revisePortfolio/portfolioId/revisionId로 교정했다.

완료한 중간 검증: 단위 strict filter/HMAC/CSV 10 PASS, 실제 PGlite HTTP14 PASS(권한회수·source report/read 회수·고정 결과·fingerprint409·cursor변조·GET무쓰기 포함), typecheck PASS. 추가 TC3/Economic1/PDF latency/파생 상태 시험을 진행 중이다. 아래 최종 결과는 최종 검증 후 갱신한다.

GET은 stored Portfolio1/Decision1/TC3/Economic1 ID와 입력/결과 hash를 읽는다. 공통 typed TC3 reader는 저장된 고정 입력을 재현하여 무결성을 확인한다. 최신 금액을 새 평가에 사용하거나 고정 document를 대체하지 않는다.

mock/actual 경계: actor/config/커서 key와 업무 자료는 합성 fixture; source/evidence/capture/권리/state/applicability/공통 UoW/current access/strict stored reader/HTTP factory/PGlite migration은 실제 구현이다. customer mode 시험도 합성 자료이므로 실고객 효과 증거가 아니다. fixture의 기존 공개 bundled 계산자료는 그대로 사용한다.

공통 연결과 서버 Next route/HMAC key 주입은 통합 담당 소유다. 실제 PDF bytes와 브라우저 돌아오기·공유·durable export는 아직 UNRUN이다. HTML print와 타이밍용 renderer 대체는 실제 PDF 완성 증거가 아니다.

최종 확인 2026-10-07 19:30:57 UTC: owning 2파일34시험 PASS(HTTP24+unit10), typecheck PASS,12파일 국소 ESLint max-warnings0 PASS, Prettier PASS, lint:arch PASS(1466 modules/7322 dependencies), db:check PASS(135 tables/no schema changes), Graft map PASS. 모든 command exit0을 도구 결과로 확인했다. 19 PASS/0 FAIL/6 UNRUN의 상세 증거는 acceptance-evidence.csv에 있다.

추가 RED와 교정: 원천 권리 거부의 공통 writer용 VALIDATION_BLOCKED를 read policy에서 domain decideEnterpriseSourceUse와 현재 rights로 판단하도록 분리했다. 계약 fixture는 빈 근거 및 invoice 원천을 계약 근거로 쓰는 시도가 typed 저장소에서 거부됐다. commercial_contract 합성 source+capture+rights+state+정확 contract applicability를 실제 같은 tx에 준비하여 양성 목록을 검증했다. 고객 모드 고정 문서 자체를 재작성하지 않고 실제 근거의 syntheticDependency를 별도 보고 metadata로 전파했다.

마지막 PDF 경계는 현재 authorization clock을 재조회하여 renderer 중 source 권리의 validUntil 도달도 거부한다. time/renderer는 타이밍 시험용 mock이고 권리 저장·판단은 실제이다.

19 PASS/6 UNRUN은 worker 증거 항목 수이다. E05-6에는 primary 수용기준 code가 없고 EE-UX-01은 보조 연결이므로 공식180기준의 완료 수로 집계하지 않는다.
