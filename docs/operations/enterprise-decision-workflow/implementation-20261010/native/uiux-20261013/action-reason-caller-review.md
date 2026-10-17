# 비활성 행동의 사유 분류

부모가 제공한 `action-callers-unclassified.json` 163곳을 읽고 투자 담당자의 `investment-fields-editor.tsx` 3곳을 제외한 160곳을 보완했습니다. 실제 수정 파일은 40개이며 `ui-owned-files.json`에 추가했습니다. 소유한 현재 대상에는 unavailableReason 누락이 없고 TSX 읽기 파싱 오류도 0건입니다. 이 결과는 타입 검사나 제품 시험 통과를 뜻하지 않습니다.

`classify-action-reasons.cjs`는 기존 JSX의 unavailable 속성을 그대로 보존하며 바로 뒤에 이유만 추가했습니다. 분류하지 못한 조건은 쓰기 전에 실패하도록 했습니다. 각 조건과 실제 분기는 `action-reason-classification.json`에 기록했습니다. 원문 bytes는 쓰기 전에 SHA-256 이름의 `.before`에 보존했습니다.

busy·command.busy·parentBusy는 처리 중, store.saving/loading은 브라우저 저장/조회 중으로 구분했습니다. 원래 store가 선택적인 화면에서도 설명 분기가 안전하도록 store?.saving/loading을 사용했습니다. 처리 중과 저장/조회가 먼저 보이며, 권한·결과 미확정·현재 목록·변경 이유·담당 선택·자료 본문·미리보기/검증·고정 문서·예약 상태·정정 선택은 실제 제한 조건에 따라 안내합니다.

blocked도 한 뜻으로 일괄 해석하지 않았습니다. S 원장·연결·투자 workflow의 blocked는 parentBusy||command.busy이므로 처리 중입니다. 검토 요청의 blocked는 권한 거절이나 변경된 요청으로 생기는 제한 상태이므로 현재 권한과 검토 요청을 다시 확인하도록 안내합니다. labor.locked와 review-request.unavailable은 원래 구성 조건을 풀어 각각 다른 사유를 제공합니다. 전역 ScreenAction 기본값과 unavailable 행동은 변경하지 않았습니다.

문구를 복제하는 시험을 추가하지 않았습니다. 부모의 기존 S service·workload·provider·billing·review-output/share·투자 workflow·원장, 현대 decision-workspace·review-request·labor·sensitivity 및 ui-workspace·planning-panels·decision-commercial 회귀를 대상으로 합니다. 실제 브라우저 J08의 busy·권리 회수·충돌·입력 부족과 J09/J10의 읽기 순서·초점·좁은 화면 확인이 남았습니다. 160개 설명을 추가한 만큼 화면의 높이와 반복 사유도 실제 렌더에서 확인해야 합니다.
