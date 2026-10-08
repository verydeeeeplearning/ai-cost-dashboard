# 180개 원래 oracle 최신 증거 대사

기준은 support consumer commit120da38b와 이미 통합된 numeric followup, UI repair 및 R1/R3 증거다. [공식180표](../integration-criterion-results.csv)에 원래 criterion ID/oracle를 유지하고 최신 자료 mode·범위·counterexample·남은 작업을 개별 기록했다. 원래 계획180ID와 정확히 일치한다. 기존61PASS/119PARTIAL이라는 오래된 합계 대신 [summary.json](summary.json)의 최신 집계를 사용한다.

숫자/결정20개와 UI13개의 worker PASS는 원래 local oracle의 관측/기대값과 현재 mock delivery 범위를 개별 대사했다. 고객/실제 실행/Clerk가 별도 보류인 점 때문에 허용된 synthetic local oracle를 무효화하지 않았다. 지원료 T09는 tier/base/self-cycle domain과 실제 같은tx 저장/TC consumer가 연결되어 PASS다. 시험 수를 기능 완료 수로 바꾸거나 기존표에 자동 일괄 PASS를 적용하지 않았다.

UI worker 자체표는13PASS/13FAIL/6UNRUN이다. 이13FAIL을 모두 재현된 제품 결함으로 옮기지 않는다. 현재 native browser의 메뉴 Escape/현재 메뉴 재선택 오류는 UX02 FAIL이고, cash/period_cost 선택 항목이 하나뿐인 반례는 UX08·EE-UX-04 FAIL이다. 나머지 불완전한 키보드/필수필드/근거 상세/상태/계약/관측/전체검증은 PARTIAL_PASS로 기록하고 원래 worker FAIL 및 구체 남은 oracle를 보존한다. 고객 actual 실행 보류를 synthetic 관측 구현의 면제로 쓰지 않는다.

R1 서버52PASS는 baseline missing draft/nextInput 계약을 구현하지만 전체 UI 재방문 여정은 아직 미실행이다. R3의 같은 raw row→pure p99 evaluator 계약은 국소PASS이지만 일반 application/DB/HTTP/UI 소비가 없어 제품 G04는 PARTIAL_PASS다. Billing V11/V14는 순수 reader와 수동 signal 시험이 있지만 production projection와 confirm 원자 hook가 아직 없어 PARTIAL_PASS다. parser/mapping/raw retention 및 최신 전체 gates도 남아 있다.

PASS는 해당 원래 local oracle에 한정되며 전체55개 기능·11화면 전체 여정·180기준·최신 HEAD 전체 quality 완료를 뜻하지 않는다. 각 행 whole_latest_gate는 UNRUN이다. 999283e 과거 전체 시험6950PASS와 application branch64개 부족 원본을 그대로 보존했다. 변경 뒤 최신 whole coverage를 이미 실행한 것처럼 표시하지 않는다.
