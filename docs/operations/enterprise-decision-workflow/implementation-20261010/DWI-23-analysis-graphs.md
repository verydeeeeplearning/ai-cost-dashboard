# DWI-23 고정 분석 그래프와 작업 상태 표시

상태는 `in_progress`입니다. 기존 D02에 저장된 G01/G02/G05 문서를 받는 순수 화면과 분석 작업 상태를 추가했습니다. 서버 접수·실행·polling·비교 평가 선택은 별도 controller가 담당합니다. 이번 화면 시험을 전체 Next/Clerk·운영 검증으로 해석하지 않습니다.

## 화면 계약과 구현

- `DecisionAnalysisGraphsProps`는 실제 `DecisionCostGraphsDto`, `evaluateDecisionSensitivity`의 반환 문서, job의 ID/상태, 분석 종류별 시작 가능 여부, 시작 함수와 현재 접근 검사 함수를 받습니다. 금액·UUID 입력이나 화면 전용 총액을 만들지 않습니다.
- G01은 관측·청구/사용량 추정·전망·예산, 적용 구간과 부분 기간을 구분합니다. 부분합은 점선 막대와 상태 문구로 표시합니다. 미산정은 막대가 없고 실제 0에는 표식이 있습니다. 관측 기준 시각이 없는 숫자는 전체 관측 비용으로 표시하지 않습니다. 시각은 고정 자료의 기준 시각이며 원천 수집 완료 시각으로 확정하지 않습니다.
- 기간의 날짜·시각은 고정 `period.timeZone`으로 환산해 한국어로 표시합니다. UTC 원값에 서울 시간 표지를 붙이지 않습니다. ISO 원값은 상세의 접힌 시각 근거에 보존합니다.
- G02는 서버의 시작·기여·미설명 차이·종료 원값으로 waterfall의 위치만 계산합니다. 음수 기여, 원천 부족, 다른 요인에 이미 포함된 비용과 비교 범위 불일치를 구분합니다. 미산정 잔차를 0원으로 표시하지 않으며 비용 차이 설명을 검증된 인과 효과로 표현하지 않습니다.
- G05는 같은 대안·명시 구간에서만 선을 연결합니다. 증설 경계와 미산정 지점에서는 선을 끊고 실제 계산 지점과 경계 한계값을 구분합니다. 비용 교차·접점·일치 구간·불연속 우위 전환을 표시합니다. 직접비의 조건부 비교를 전체 TCA·품질 통과·구매 추천으로 표시하지 않습니다.
- 각 그래프와 표는 같은 문서의 원값을 표시합니다. 상세는 `onCheckAccess`가 성공한 뒤에만 열며 금액·기간·정책·원천/지점/엔진 지문을 보존합니다. 대상이나 고정 지문이 바뀌면 열린 상세와 늦은 접근 검사 응답을 폐기합니다.
- queued/running/completed/failed/cancelled는 실제 작업 상태 문구로 표시합니다. 임의 진행률은 사용하지 않습니다. 안건별로 지원하지 않는 분석의 시작 버튼은 비활성입니다.

Main의 figure·표시 토글·막대/축 스타일, `CostValueCell`, `SideDrawer`, `ScreenPanel`, `ScreenTable`과 토큰을 재사용했습니다. G05는 가로 스크롤 영역을 제공하며 SVG 지점도 키보드로 근거를 열 수 있습니다. 상세를 닫으면 원래 버튼으로 초점이 돌아갑니다. 금액 좌표 계산은 새 application mapper에 두고 presentation에서 domain을 가져오지 않습니다.

## 소유 파일

- `src/presentation/enterprise/decision-analysis-graphs.tsx`
- `src/presentation/enterprise/decision-analysis-graphs.module.css`
- `src/application/enterprise/mappers/decision-analysis-chart.ts`
- `src/presentation/enterprise/decision-workspace-screen.tsx`: 기존 G03/G04를 유지하고 optional ReactNode `analysis` 슬롯을 연결했습니다.
- `test/support/decision-analysis-graphs.ts`
- `test/unit/presentation/enterprise/decision-analysis-graphs.test.tsx`

API/DTO·controller·기존 순수 경제 엔진·아티팩트 원본은 이 화면 lane에서 수정하지 않았습니다. `decision-workspace-analysis.tsx`와 `decision-analysis-api-client.ts`는 후속 읽기 전용 검토만 수행했습니다.

## 검증과 읽기 전용 발견

RED는 새 화면 모듈이 없는 상태의 시험 실패로 확인했습니다. 전용 화면 시험은 실제 고정 mapper/경제 어댑터로 생성한 문서를 사용합니다. 큰 정밀 금액·미확인/0/부분합·음수 변화·비교 제한·구간 분리·권한 거부·늦은 응답·작업 상태·초점 복귀·관측 기준 시각 미확인을 검증합니다. 기존 G03/G04 화면과 client 회귀를 함께 실행했습니다. 최종 결과는 `DWI-23-analysis/result.json`과 `native/dwi23-analysis-*`를 따릅니다. Impeccable 기계 검사는 변경한 화면과 CSS에서 발견 없음(`[]`)을 반환했습니다.

읽기 전용 controller 검토에서 같은 대상의 재조회가 진행 중인 취소 요청을 abort한 뒤 busy 상태를 유지할 수 있는 경계, 취소와 늦은 polling 응답의 경합, 접수 500 뒤 상태 재조회가 사용자가 고른 비교 평가와 재시도 키를 바꿀 수 있는 경계를 root에 전달했습니다. root는 busy 중 재조회 비활성, 취소 시작 시 polling controller 즉시 중단, 접수 명령 미확정 시 비교 선택 보존으로 대응했습니다. root의 접수 500 시험도 비교 평가 선택→실패→재조회→재시도의 body/key 보존으로 보강했습니다. 최종 controller 시험 판정은 root 증거를 따릅니다. API client의 경로·UUID·취소 신호·접수 멱등 키/body 계약에서 별도 결함을 확인하지 못했습니다.

기본 그래프 화면에는 내부 사유 코드나 기술 지문을 표시하지 않습니다. 원천 참조·정책 ID·지문은 접근 검사 뒤 연 상세의 접힌 근거 영역에 있습니다. 사용자용 상태·분석 종류·비교 제한은 한국어로 표시합니다.

SVG 지점에서 Enter로 근거를 열고 Escape로 닫는 추가 시험은 기존 공통 `SideDrawer`가 HTMLElement에만 초점을 복원하는 문제를 RED로 확인했습니다. root가 SVGElement도 복원하도록 수정한 뒤 새 시험과 기존 SideDrawer·EvidenceDrawer·OptionConditionsDrawer 회귀를 포함한 6개 파일 55개 시험이 통과했습니다. 공통 컴포넌트 수정은 root가 담당했습니다.

후속 통합 lint에서 발견한 4개 경고도 수정했습니다. 버튼은 실제 금액·부분합 문구 요소를, SVG 지점은 `desc`를 `aria-describedby`로 참조합니다. 금액·미확인·경계 설명을 접근 가능한 설명으로 읽는 시험을 보강했습니다. 불필요한 cleanup 수치 증가를 제거했으며 unmount의 `active` 검사와 대상별 key, 요청별 세대 검사는 유지합니다. `dwi23-analysis-a11y-lint`는 `--max-warnings 0`으로 통과했고 `dwi23-analysis-a11y-green`의 55개 시험이 통과했습니다. 화면 배치·좌표·CSS는 바뀌지 않았습니다.

실제 브라우저의 배치·반응형·Next/Clerk·계층/전체 타입·서버 통합·운영 배포는 root 검증 범위입니다. 고객 API·비밀 파일·추가 서버·stage·commit·push를 사용하지 않았습니다.
