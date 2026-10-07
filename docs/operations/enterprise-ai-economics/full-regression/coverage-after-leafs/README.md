# E02/E06/UI/E05 및 공개 단가 뒤 전체 회귀

35f28ba273defc577cb948b596393f8a83a9c3c6 clean 소스를 고정하고 2026-10-07 19:53:03.687~20:16:35.050 UTC 전체 V8 coverage를 실행했다. 664파일·6738시험 PASS/2시험 skip/실패0이며 1406.42초다. Native PG 두 연결 시험은 별도 전용 container 증거로 검증했고 기본 suite에서는 환경 조건에 따라 skip했다.

명령 종료는 **1**이다. domain branches5494/6032=91.0809%는90 기준을 통과했으나 application8015/9105=88.0286%는180개, infrastructure8154/10207=79.8864%는12개 추가 분기가 필요하다. 다른 계층과 statement/function/line 기준은 통과했다. 테스트 JSON의 success:true는 시험 결과만 나타내며 전체 Quality Gate GREEN으로 기록하지 않는다. 원래 threshold/exclusion/config는 유지했다.

[전체 집계·native 미실행 분기](coverage-analysis.json), [원본 summary](coverage-summary.json), [정확 명령·시각·exit](command.json), [시험 집계와 raw SHA](test-summary.json)를 고정했다. .data/integration-full-35f28ba/coverage/coverage-final.json의 V8 branchId/arm/loc는 이 기준선에 해당하며 이후 소스 변경에 자동 적용하지 않는다. 합성 업무 자료+실제 구현/로컬 격리 DB이고 실고객·운영·외부 인증 증거는 아니다. 시험 수를55기능 또는180수용 완료로 환산하지 않는다.
