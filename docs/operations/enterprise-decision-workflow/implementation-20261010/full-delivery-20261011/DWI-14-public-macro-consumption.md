# 고정 공개 금리와 명시 할인 정책의 소비

한국은행 ECOS의 `722Y001/0101000`, 일별 `2024-11-28` 기준금리 1건을 고정했습니다. 원문은 `연%`, 값은 `3`입니다. 현재 금리·기업 WACC·고객 수요로 표시하지 않습니다. 정상 E02 공개 source·rights·capture·evidence 저장 경로를 사용합니다.

원문 SHA-256은 `df74969c2871581a9e0fdc3ea87f4b823a18d7919a98762d8f2b3dbb4a3030d8`입니다. 수집은 공개 sample의 고정 응답 1건이며 인증키·계정·계속 수집 서비스를 활성화하지 않습니다. ECOS 통계정보 이용지침의 한국은행 작성 통계 조건만 적용하고 출처·계열·관측일·단위를 보존합니다. 권리 근거 식별자는 `document:ecos-statistics-use-guidelines:20260615:0000003136`이며 실제 공식 공지 주소는 고정 자료와 권리 제한 설명에 보존합니다.

GET `/views/decision-cases/:caseId/macro-investment`는 고정 안건·평가 fingerprint·대안을 받습니다. 선택적 `policyId`는 정상 E02 evidence revision UUID입니다. 서버가 정책을 자동 선택하거나 최신 정책을 주입하지 않습니다. 후보는 정확한 평가 context에 한정하며, 같은 안건 revision의 과거 정책을 UUID로 명시 선택한 경우에만 현재 권리·원문·hash·원래 평가를 검증해 후보 목록에 포함합니다.

정책은 기존 `InvestmentCashFlowInput`과 입력 hash, 원래 평가, 공개 금리 evidence와 applicability를 고정합니다. 기존 현금흐름·연 할인 엔진을 재사용하며 새 엔진·모델 버전·DDL을 만들지 않습니다. 명시 연 할인 정책만 `3% → 0.03`으로 소비합니다. 현금흐름 부재, 기간 내 사건 부재, 운영 현금범위 누락, 다른 통화·기준 또는 기존 할인율 충돌은 NPV 미확인으로 유지합니다. 없는 현금을 0으로 채우지 않습니다.

새 평가 E1에서 E0 정책을 명시 조회하면 원래 `policySourceContext`와 후보 선택은 보존합니다. E0의 현금흐름을 E1의 변경된 원가 근거로 간주하지 않으며 `FIXED_CASH_FLOW_EVALUATION_MISMATCH`로 NPV를 미확인 처리합니다. 실제 지급·확정 재무 성과를 주장하지 않습니다.

검증은 `dwi-public-macro-project-red-01`의 미구현 실패 후 `project-green-01`과 `location-green-01`의 단위 3건으로 진행했습니다. 실제 SQL/HTTP `dwi-public-macro-http-green-01`은 단일 fixture로 통과했습니다(54.94초). ECOS 정상 등록·capture, 고정 합성 현금흐름 정책, E0 NPV, E1 과거 정책 복원과 미확인 NPV, GET 무쓰기, UUID 오참조와 현재 권리 회수 거부를 검사했습니다. 최초 HTTP 실행의 30초 timeout은 제품 결함 증거로 분류하지 않습니다. 복합 본문에 기존 전력 통합 시험과 같은 60초 제한을 명시했습니다.

실제 고객 현금흐름 생산이나 별도 수동 숫자 입력 UI는 추가하지 않습니다. 고정 기존 현금흐름·명시 정책이 없는 안건은 지원 조건과 미확인 상태를 반환합니다. 이 읽기 경로의 구현과 실제 기업 현금·WACC·실현 성과 확인은 구분합니다.

제품의 회사 준비 명령은 `/decision-cases/:caseId/evaluations/:evaluationRunId/macro-investment/from-company-profile`입니다. 서버의 명시 합성 재무 계획을 기존 `InvestmentCashFlowInput`으로 구성하고 현금 계획과 할인 정책을 각각 정상 E02 원문·현재 권리·applicability로 고정합니다. 사용자가 금액을 반복 입력하지 않습니다. 정확한 한 달 기간과 지원 통화만 준비하며, 다른 기간·통화는 지원 제한을 유지합니다. 공개 금리 준비는 게시 담당자의 별도 정상 명령이며 GET에서 자료를 생성하지 않습니다.

`dwi-public-macro-company-http-green-03`은 이 제품 명령으로 정상 현금 근거와 정책을 저장하고 E0 NPV, E1 이전 정책 복원과 미확인 NPV를 검증했습니다(50.21초). 이어 `dwi-public-bootstrap-http-green-01`은 공통 공개 원천 최초 준비, 동일 명령 재응답의 무쓰기, 정상 회사 정책 생성과 현재 권리 회수 거부를 같은 단일 fixture로 검증했습니다(50.39초). 공통 준비는 기존 공개 가격·환율·임금과 새 GPU·ECOS 원천의 고정 출처 등록을 재사용하며, 이미 있는 권리·철회 상태를 덮어쓰지 않습니다.
