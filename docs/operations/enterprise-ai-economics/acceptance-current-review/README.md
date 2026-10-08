# 현재 55작업·180기준 재판정

2026-10-08 최신 [R0 국소 재판정](../r0-local-oracle-review/README.md)을 반영해 현재180은61PASS/119PARTIAL_PASS다. 여섯 기준은 원래 oracle 범위에서 현재 native assertion·source SHA·실제 고정 PDF/CSV에 대사했다. 999283e 전체시험6950PASS와 coverage exit1(application64분기 부족)을 구분한다. 지원료·청구 leaf는48e02e5까지 반영했고 실제 owning46+51시험·전체타입은PASS이나 API/UI/projection 연결은 남는다. 아래 bf010bd의50/130은 당시 재판정 이력이다.

기준 `bf010bdab8bd604505c4fd2e55d4e59d0989bfb2`의 실제 구현과 원문 concrete oracle를 대조했다. 전체 회귀 native 결과는 35f28ba의 6738 PASS/2 SKIP/0 FAIL이며 coverage gate exit 1을 유지한다. 새 report/current GET/PDF는 별도 국소 명령 결과다. 이번 문서 변경으로 시험을 다시 실행했다고 주장하지 않는다.

[180 기준](../integration-criterion-results.csv)은 50 PASS/130 PARTIAL_PASS다. PASS는 직접 대조한 현재 합성/공개 자료의 해당 산술·자료 oracle다. PARTIAL_PASS는 국소 증거가 있으나 원문의 사용자 흐름/경계/저장/출력 조건이 남은 상태이며 제품 전체 완료가 아니다. 시험 수를 기능 수로 환산하지 않았다. 정적 source만으로 실패 시험을 만들어 기재하지 않았다.

[행별 판단](review-decisions.json)은 원문 oracle·증명한 범위·남은 조건·실제 native test 상태·현재 test byte SHA를 연결한다. PASS로 올린 test는 실제 native PASS이며 현재 test 내용이 당시 Git blob과 동일함을 확인했다. 관련 test 묶음의 passedCases는 provenance만 나타내며 해당 기준의 증거 수나 완료 비율이 아니다. 고객 연결 보류는 CUSTOMER-01~05이며 mock 기능의 공백을 면제하지 않는다.

[55 작업 단계](../windows-task-dependencies.csv)는 원래 ID·의존성을 유지하고 현재 mock 구현·국소 통합 및 남은 일을 구분했다. 모든 작업의 전체 인수 완료를 선언하지 않는다. 보고 화면 P01과 TC 공급자 수용 기준 P01은 다른 이름 공간이다. 실제 Chromium A4는 U05 국소 증거이며 공급자 기준 P01의 증거로 전용하지 않는다.

현재 큰 공백은 engine/billing/shared-pool/조직 FX 자동 원장 bridge, billing 범위/반사실 facade, 복합 후속 대상 reader, 새 고정 report/current 선택의 실제 S09/P01 브라우저 대사다. 영속 export0037/local share0038/현재권리 download는 actual local DB/HTTP/backup 국소 PASS로 갱신했으며 전체 UI oracle가 남아 있다. J01~J10 전체 oracle·모든 종류 복원·cold/DB/HTTP/실제20후보 성능·최종 coverage/quality도 남아 있다. 부모 배정 두 coverage 워커의 owning 후속 커밋은67d350f까지 모두 통합했다. 최신 whole gate를 별도로 실행해 판정한다.
