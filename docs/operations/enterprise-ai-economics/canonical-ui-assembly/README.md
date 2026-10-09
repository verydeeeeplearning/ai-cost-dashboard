# 계약 전환 및 TC·CSV 정식 화면 조립

기준선은 `17109e1b9108d1c9f7e56cf1b501f2b17dc86627`이다. 공급자 저장의 작업 중 변경과 별개로 이 화면 조립만 고정한다.

S07 계약 업무 패널은 이미 수신한 `ServerContractTransitionPanel`을 고정 계약 개정/scope/부모 요청 상태로 연결한다. 저장된 인식 정책과 실제 comparison reader의 계약은 기준선의 `0051_contract_recognition_policies.sql` 및 `ContractRecognitionPolicies` 구현이다. resource/portfolio 기능은 기존 연결을 사용한다.

TC 정식 편집 화면은 `ServerTcaPanel.fixedResult` 슬롯에 `ServerTcaLineageMount`를 연결한다. 해당 슬롯은 projection이 null이어도 유지되고 과거 정적 금액/원문 CSV textarea를 표시하지 않는다. 새 projection 요청은 view/fixedLedger/preview/file을 함께 무효화한다. 부모 저장/조회가 시작되면 진행 중 leaf를 해제하여 read/export AbortSignal을 취소하며, 부모 요청이 끝나면 같은 고정 실행 ID로 다시 조회할 수 있다. ID가 주어졌을 때 leaf의 기존 수동 ‘현재 권한으로 고정 TC 근거 조회’ 흐름을 그대로 사용한다. leaf 소유 파일과 DTO는 변경하지 않았다.

다운로드는 기존 EnterprisePostFileClient와 EnterpriseTcaLineageApiClient를 사용한다. full/restricted CSV는 서버의 현재 접근 projection을 사용하며, 브라우저에 금액/CSV bytes를 장기 저장하지 않는다. 원장 경계가 정정된 뒤 과거 실행은 원래 고정 문서로 조회한다.

`native/`의 실제 실행 기록에 타입 검사·변경 ESLint(경고 0)·포맷과 DOM 시험 결과를 보존했다. 추가 3개 시험은 정식 슬롯의 금액/CSV 중복 제거, 부모 요청의 pending read 취소, 요청 후 같은 고정 실행 재조회이다. 기존 TC/권리/CSV 회귀를 함께 실행했다. 이 증거는 합성 API fixture의 DOM 검증이며 새 canonical Chromium/실고객 인증/서버 DB 브라우저 검증으로 확대하지 않는다. EE-UX-08 및 전체 180개 기준은 UI의 canonical 서버 브라우저 교차검증을 기다린다.

실행 중인 UI 3192 미리보기와 그 cache/process는 변경하지 않았다. 공급자 변경 파일 및 사용자 output은 이 커밋에서 제외한다. 원래 55개/180개 판정은 유지한다.
