# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-native-full.spec.ts >> J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변
- Location: test\e2e\enterprise-ui-v6v7\billing-native-full.spec.ts:37:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '청구 원장 고정·새 TC·경제성', exact: true }).getByTestId('billing-native-tc-preview')
Expected substring: "확인 부분 25 USD"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('region', { name: '청구 원장 고정·새 TC·경제성', exact: true }).getByTestId('billing-native-tc-preview') with timeout 30000ms
  - waiting for getByRole('region', { name: '청구 원장 고정·새 TC·경제성', exact: true }).getByTestId('billing-native-tc-preview')

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - button "메뉴 접기" [expanded]
- banner:
  - heading "실적 정정" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - term: 조직
  - definition: 00000000-0000-4000-8000-000000000201
  - term: 업무
  - definition: 월간 합성 문의 업무 · b515b74d-ce40-47a2-82fd-427df11e5c2c
  - term: 기간
  - definition: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
  - term: 기준 대안
  - definition: c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - text: 금액 기준
  - combobox "금액 기준" [disabled]:
    - option "현금 기준"
    - option "기간 비용 기준" [selected]
  - text: 비용 화면에서 경계 개정 후 전환 표시 통화
  - combobox "표시 통화" [disabled]:
    - option "KRW" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - paragraph: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
  - navigation "서버 11개 화면":
    - link "업무·검토 요약":
      - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=488e1696-a451-4531-b4f6-af3d4550a4ae&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=c8454fe4-e312-8dd8-88b2-0fb9b679b2ac
  - strong: 전용 로컬 HTTP·격리 DB
  - paragraph: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
  - link "11개 합성 시연 화면 열기":
    - /url: /enterprise/demo
  - navigation "상세 보기":
    - button "TC 고정"
    - button "실적·경제성"
  - region "합성 청구 · 제한범위 비교":
    - heading "합성 청구 · 제한범위 비교" [level=2]
    - strong: 선택한 API 비용 · 전체 절감액 미산정
    - paragraph: 서버 고정 합성 CSV를 미리보기·확정하고 명시한 원장 행과 비교합니다. 내부 공수·품질 실적은 아래의 별도 입력 흐름이며, 같은 범위의 성과·편익 참조가 연결되기 전에는 미확인입니다. 고객 파일과 공급업체 계정은 연결하지 않습니다.
    - text: 고정 합성 청구 원문
    - combobox "고정 합성 청구 원문":
      - option "B-CASH-BASE" [selected]
      - option "B-CASH-CORRECTED"
      - option "B-CASH-PARTIAL"
      - option "B-CASH-TAX-CREDIT"
    - paragraph: openai · enterprise-demo-account · 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · invoiced_cost · 합성 원문 SHA a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9 · parser billing-csv/1 / 93bfcbfc41f810e6acf10f27ae073d8a7bce6fb8a1c375d402e13996a82a4003
    - button "청구 미리보기 저장 확인"
    - button "현재 권한으로 청구 다시 조회"
    - paragraph: 청구 import 48306b4f-85a7-49de-bf87-376b6db44920 · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
    - region "서버 합성 청구 원열 가로 스크롤":
      - table "서버 합성 청구 원열":
        - rowgroup:
          - row "행 원천 ID 금액 통화 구성 문제":
            - columnheader "행"
            - columnheader "원천 ID"
            - columnheader "금액"
            - columnheader "통화"
            - columnheader "구성"
            - columnheader "문제"
        - rowgroup:
          - row "2 synthetic-invoice-1 25 USD charge 없음":
            - rowheader "2"
            - cell "synthetic-invoice-1"
            - cell "25"
            - cell "USD"
            - cell "charge"
            - cell "없음"
    - paragraph: 현재 겹치는 배치 없음 · 기존 완전자료 false
    - checkbox "현재 청구 배치 대체를 명시합니다"
    - text: 현재 청구 배치 대체를 명시합니다
    - button "청구 확정·정정 확인" [disabled]
    - paragraph: 서버 admission d2f59792-e4de-4751-a854-ef4885125a23 · source f0ae7fa0-a995-4520-a209-6e00f326fe09 · capture 37df5ca4-ae47-42e2-83a9-6ff4130138c6 · 합성 의존 true
    - text: 청구 사건 ID · synthetic-invoice-1
    - textbox "청구 사건 ID · synthetic-invoice-1": j07-native-invoice-event
    - text: 비교 구성 요소
    - combobox "비교 구성 요소":
      - option "charge만" [selected]
      - option "charge·tax·credit"
    - group "같은 업무·기간의 고정 성과·가치 연결":
      - text: 같은 업무·기간의 고정 성과·가치 연결
      - paragraph: 고정 개정 ID를 명시적으로 선택합니다. 서버가 업무·기간·정의·근거를 대조하며 미입력은 미산정으로 유지합니다. 연결 초안은 저장된 매핑을 변경하지 않습니다.
      - text: 청구 업무 성과 자료 개정 ID
      - textbox "청구 업무 성과 자료 개정 ID": c1cacfa7-4cf2-4ccf-97b3-5676a81cdb0f
      - text: 청구 업무 가치 개정 ID 목록
      - textbox "청구 업무 가치 개정 ID 목록": 80b4cbe8-47c3-4b45-b530-0eb9b30e8d67
      - text: 청구 업무 고정 경제성 개정 ID
      - textbox "청구 업무 고정 경제성 개정 ID"
    - button "청구 비교 범위 새 개정 확인"
    - paragraph: 고정 비교 범위 685795b3-72ea-48d4-80bc-3ae20c82dab1 · 개정 d498ea6d-ffc2-4901-a4da-0d605c9159d4 · generation 1 · hash ac6859d963d328f584db8505bbe9dc705bd0263c93e128c10c93168c24a05b36
    - paragraph: 업무 2f1210e1-f3a1-4330-88af-1a08f6e5b38f · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · USD · period_cost · charge
    - paragraph: 원장 451309c6-0a5e-400d-b50f-3cdc3f311db8 · 경계 e55e0f4a-ea28-4c8f-9c30-57258b784d7b · 정의 8cf0667e-2f00-40a1-bc32-b32159a77fb9 · 선택 비용행 26e32d57-e486-42ec-ad18-f3cffaa3d855
    - text: 청구 비교 연결
    - combobox "청구 비교 연결":
      - option "선택 비용만"
      - option "같은 범위의 성과·편익 확인" [selected]
    - button "선택 범위 청구 비교 새 조회"
    - button "이전 고정 청구 범위 조회"
    - button "매핑의 고정 경제성 결과 조회" [disabled]
    - paragraph: 현재 비교 fingerprint 0635381927b30a31e6deeb317558f27400f3aafe6de10a5c1d386453539e7d1c · synthetic · 현재 청구 48306b4f-85a7-49de-bf87-376b6db44920
    - paragraph: 계획 API 비용 25 USD · 같은 범위 청구 25 USD · 비용 차이 0 USD
    - paragraph: 전체 TCA false · 전체 절감액 미산정 · saving null
    - paragraph: 성과·편익 연결 unknown · COMPARISON_SCOPE_MISMATCH · 실현 ROI 미산정 · COMPARISON_SCOPE_MISMATCH
    - paragraph: 차이 설명 unknown · COUNTERFACTUAL_MISSING · 인과 효과 미확인
    - group: 고정 원문·파서·업무 매핑 근거
    - region "청구 업무의 합성 실적·가치 입력":
      - heading "청구 업무의 합성 실적·가치 입력" [level=2]
      - strong: 같은 업무·정의·기간
      - paragraph: 업무 2f1210e1-f3a1-4330-88af-1a08f6e5b38f · 정의 8cf0667e-2f00-40a1-bc32-b32159a77fb9. 기간 운영의 합성 공수·공동 품질·결과를 따로 고정합니다. 미래 코호트 완료나 실제 절감·재무 확인으로 표시하지 않습니다.
      - text: 청구 업무 실적 종류
      - combobox "청구 업무 실적 종류":
        - option "결과"
        - option "공수"
        - option "공동 품질·SLO" [selected]
      - text: 청구 업무 실적 JSON
      - textbox "청구 업무 실적 JSON": "[ { \"serviceId\": \"2f1210e1-f3a1-4330-88af-1a08f6e5b38f\", \"definitionRevisionId\": \"8cf0667e-2f00-40a1-bc32-b32159a77fb9\", \"populationId\": \"cohort-1\", \"period\": { \"start\": \"2026-10-01T00:00:00.000Z\", \"end\": \"2026-11-01T00:00:00.000Z\", \"timeZone\": \"UTC\" }, \"occurredAt\": \"2026-10-01T00:00:00.000Z\", \"kind\": \"quality\", \"evaluationStage\": \"joint_quality_slo\", \"sourceRecordKey\": \"billing-quality-1\", \"populationCount\": \"100\", \"eligibleCount\": \"100\", \"missingCount\": \"0\", \"qualityPassedCount\": \"90\", \"sloPassedCount\": \"90\", \"jointPassedCount\": \"80\", \"jointBasis\": \"assumed_joint\", \"sampleMethod\": \"full_population\" } ]"
      - button "청구 업무 실적 현재 조회"
      - button "청구 업무 실적 미리보기 저장"
      - button "청구 업무 실적 검증" [disabled]
      - button "청구 업무 실적 확정·정정 확인" [disabled]
      - paragraph: 27cfb1ad-f911-49f7-b381-332f1e42b074 · confirmed · 검증 오류 없음
      - paragraph: quality · dataset 59ee1099-dbf7-4281-8fe1-da4a50bde628 · 개정 c1cacfa7-4cf2-4ccf-97b3-5676a81cdb0f · generation 1 · assumed · 합성 true
      - text: 청구 업무 가치 가정 (USD)
      - textbox "청구 업무 가치 가정 (USD)": "40"
      - button "청구 업무 가치 초안 저장 확인"
      - paragraph: 개정 80b4cbe8-47c3-4b45-b530-0eb9b30e8d67 · draft · 합성 가정 · 실현 절감 미확인
      - button "현재 청구 업무 성과·가치를 비교 초안에 선택"
    - region "청구 원장 고정·새 TC·경제성":
      - heading "청구 원장 고정·새 TC·경제성" [level=2]
      - strong: 선택 청구를 새 기간 비용 원장으로 저장
      - paragraph: 고정 원문·mapping·현재 청구 지문을 서버가 대조합니다. 계획 원장은 보존합니다. 지급 근거가 없어 현금 일자는 미확인이고 다른 포함 비용의 누락은 남습니다.
      - alert: INVALID_SCENARIO · HTTP 422 · 요청 9b10ccc5-a4b9-4dda-a46f-e22d70810fd5 · 입력 보존
      - button "청구 native 원장 저장·정정 확인"
      - button "청구 native 고정 결과 현재 조회"
      - button "같은 청구 native 요청 재시도"
      - button "청구 원장의 새 TC 미리보기" [disabled]
      - button "청구 새 TC 고정 확인" [disabled]
      - button "청구 TC CSV 내려받기" [disabled]
      - text: 청구 경제성 투자 가정 (USD)
      - textbox "청구 경제성 투자 가정 (USD)": "100"
      - button "청구 원장으로 새 경제성 평가 확인" [disabled]
  - region "내부 자료 없는 합성 측정 계획":
    - heading "내부 자료 없는 합성 측정 계획" [level=2]
    - strong: 브라우저 시연 계획
    - paragraph: 내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가 아닙니다.
    - text: 첫 확인일
    - textbox "첫 확인일"
    - text: 자료 담당 역할
    - textbox "자료 담당 역할"
    - text: 필수 품질 확인 임계값
    - textbox "필수 품질 확인 임계값"
    - text: 유효 결과당 최대 비용 임계값
    - textbox "유효 결과당 최대 비용 임계값"
    - button "합성 측정 계획 저장" [disabled]
  - region "서버 실적 확인·정정":
    - heading "서버 실적 확인·정정" [level=2]
    - strong: 합성 실적 · 서버 고정 개정
    - paragraph: 미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재 개정·generation으로 저장합니다.
    - text: 실적 종류
    - combobox "실적 종류":
      - option "결과 완료" [selected]
      - option "품질 · 공동 판정"
      - option "공수 · 원단위 시간"
      - option "청구 · 위의 고정 합성 CSV 경로 이용" [disabled]
    - button "같은 종류의 합성 실적 예시 불러오기"
    - text: 실적 JSON 입력
    - textbox "실적 JSON 입력": "[{\"kind\":\"outcome\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"cross-0\",\"serviceId\":\"00000000-0000-4000-8000-000000001001\",\"definitionRevisionId\":\"00000000-0000-4000-8000-000000001002\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-31T00:00:00.000Z\",\"outcomeId\":\"cross-0\",\"attemptNo\":1,\"status\":\"accepted\",\"qualityPassed\":true,\"sloPassed\":true,\"jointBasis\":\"direct_joint\",\"acceptedDraft\":false}]"
    - text: 실적 코호트 ID
    - textbox "실적 코호트 ID": cohort-1
    - paragraph: 같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.
    - text: 합성 실적 파일
    - button "합성 실적 파일"
    - paragraph: "선택 파일: 합성 실적 기본 파일 · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위"
    - button "서버 실적 미리보기 저장"
    - button "서버 실적 검증" [disabled]
    - button "서버 실적 확정 확인" [disabled]
    - button "서버 import 반려" [disabled]
- alert
```

# Test source

```ts
  28  | }
  29  | async function billingSave(page: Page, name: string) {
  30  |   await page.getByRole('button', { name, exact: true }).click()
  31  |   await page.getByRole('button', { name: '청구 단계 저장', exact: true }).click()
  32  | }
  33  | async function resultSave(page: Page, name: string) {
  34  |   await page.getByRole('button', { name, exact: true }).click()
  35  |   await page.getByRole('button', { name: '청구 결과 서버 저장', exact: true }).click()
  36  | }
  37  | test('J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변', async ({
  38  |   page,
  39  |   request,
  40  | }) => {
  41  |   test.setTimeout(600000)
  42  |   await mkdir(output, { recursive: true })
  43  |   const before = await stats(request),
  44  |     commands: { path: string; key: string | null; body: unknown }[] = []
  45  |   page.on('request', (r) => {
  46  |     if (r.method() === 'POST' && r.url().includes('/enterprise/'))
  47  |       commands.push({
  48  |         path: new URL(r.url()).pathname,
  49  |         key: r.headers()['idempotency-key'] ?? null,
  50  |         body: r.postDataJSON(),
  51  |       })
  52  |   })
  53  |   await page.goto('/enterprise/synthetic-server/screens/actuals')
  54  |   const billing = page.getByRole('region', { name: '합성 청구 · 제한범위 비교', exact: true }),
  55  |     obs = page.getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }),
  56  |     native = page.getByRole('region', { name: '청구 원장 고정·새 TC·경제성', exact: true })
  57  |   await expect(
  58  |     billing.getByRole('button', { name: '청구 미리보기 저장 확인', exact: true }),
  59  |   ).toBeEnabled()
  60  |   await billingSave(page, '청구 미리보기 저장 확인')
  61  |   await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  62  |   await billingSave(page, '청구 확정·정정 확인')
  63  |   await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  64  |   const datasets = []
  65  |   for (const kind of ['labor', 'quality'] as const) {
  66  |     await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption(kind)
  67  |     await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
  68  |     await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
  69  |     await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
  70  |     await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
  71  |     await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  72  |     await page.getByRole('button', { name: '청구 업무 입력 취소', exact: true }).click()
  73  |     await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  74  |     await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  75  |     await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText(kind)
  76  |     await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText(
  77  |       'generation 1',
  78  |     )
  79  |     datasets.push(await obs.getByTestId('billing-native-measurement-dataset').innerText())
  80  |   }
  81  |   await obs.getByRole('button', { name: '청구 업무 가치 초안 저장 확인', exact: true }).click()
  82  |   await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  83  |   await expect(obs.getByTestId('billing-native-value')).toContainText('draft')
  84  |   await obs
  85  |     .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
  86  |     .click()
  87  |   await billing
  88  |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  89  |     .fill('j07-native-invoice-event')
  90  |   await billingSave(page, '청구 비교 범위 고정 확인')
  91  |   await expect(billing.getByTestId('billing-mapping')).toContainText('generation 1')
  92  |   await billing.getByLabel('청구 비교 연결', { exact: true }).selectOption('cost_outcome_value')
  93  |   await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  94  |   await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 25 USD')
  95  |   await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  96  |   const mappingId = await ref(page, 'billingMapping'),
  97  |     prefix = `billing-native:${org}:${mappingId}`
  98  |   await native.getByRole('button', { name: '청구 native 원장 저장·정정 확인', exact: true }).click()
  99  |   await page.getByRole('button', { name: '청구 결과 저장 취소', exact: true }).click()
  100 |   expect((await stats(request)).counts.billing_native_ledgers).toBe(
  101 |     before.counts.billing_native_ledgers,
  102 |   )
  103 |   await native.getByRole('button', { name: '청구 native 원장 저장·정정 확인', exact: true }).click()
  104 |   await page
  105 |     .getByRole('button', { name: '청구 결과 서버 저장', exact: true })
  106 |     .evaluate((el: HTMLButtonElement) => {
  107 |       el.click()
  108 |       el.click()
  109 |       el.click()
  110 |     })
  111 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('25 USD')
  112 |   const firstLedgerId = await ref(page, `${prefix}:ledger`),
  113 |     firstLedger = await read<BillingNativeLedgerView>(
  114 |       request,
  115 |       `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
  116 |     )
  117 |   expect(firstLedger.generation).toBe(1)
  118 |   expect(firstLedger.revision.lines[0]).toMatchObject({
  119 |     cashDate: null,
  120 |     origin: 'organization_record',
  121 |     evidenceLevel: 'assumed',
  122 |     provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  123 |   })
  124 |   expect((await stats(request)).counts.billing_native_ledgers).toBe(
  125 |     before.counts.billing_native_ledgers + 1,
  126 |   )
  127 |   await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
> 128 |   await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 25 USD')
      |                                                                 ^ Error: expect(locator).toContainText(expected) failed
  129 |   await resultSave(page, '청구 새 TC 고정 확인')
  130 |   await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 25 USD')
  131 |   const firstTcId = await ref(page, `${prefix}:tc`),
  132 |     firstTc = await read<TcaEvaluationView>(request, `tca-evaluations/${firstTcId}?dataMode=demo`)
  133 |   expect(firstTc.document!.inputManifest.ledgerRevisionId).toBe(firstLedgerId)
  134 |   expect(firstTc.document!.inputManifest.costLineRevisions).toEqual(
  135 |     firstLedger.revision.lines.map((l) => ({ id: l.id, hash: l.payloadHash })),
  136 |   )
  137 |   expect(firstTc.document!.result.total.status).toBe('unknown')
  138 |   const csvResponse = page.waitForResponse(
  139 |     (r) =>
  140 |       r.request().method() === 'POST' && r.url().includes(`/tca-evaluations/${firstTcId}/export`),
  141 |   )
  142 |   await native.getByRole('button', { name: '청구 TC CSV 내려받기', exact: true }).click()
  143 |   const csv = await csvResponse
  144 |   expect(csv.status()).toBe(200)
  145 |   const csvBytes = await csv.body()
  146 |   expect(csvBytes.toString('utf8').split('\n')[0]).toContain('recognitionBasis')
  147 |   expect(csvBytes.toString('utf8')).toContain('period_cost')
  148 |   await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  149 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 25 USD')
  150 |   const firstEconomicId = await ref(page, `${prefix}:economic`),
  151 |     firstEconomic = await read<ObservationViewDto>(
  152 |       request,
  153 |       `economic-evaluations/${firstEconomicId}?dataMode=demo`,
  154 |     )
  155 |   if (firstEconomic.revision.recordKind !== 'economic_evaluation')
  156 |     throw new Error('native Economic required')
  157 |   expect(firstEconomic.revision.document).toMatchObject({
  158 |     cost: { status: 'unknown', knownPartial: '25' },
  159 |     outcome: { status: 'calculated', value: '80', confidence: 'assumed' },
  160 |     value: { status: 'unknown' },
  161 |     roi: { status: 'unknown' },
  162 |     syntheticDependency: true,
  163 |   })
  164 |   expect(firstEconomic.revision.document.manifest.costLedgerRevisionId).toBe(firstLedgerId)
  165 |   const reportPanel = page
  166 |     .getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
  167 |     .last()
  168 |   await expect(
  169 |     reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }),
  170 |   ).toBeEnabled()
  171 |   await reportPanel.getByLabel('파일 형식', { exact: true }).selectOption('csv')
  172 |   const created = page.waitForResponse(
  173 |     (r) => r.request().method() === 'POST' && r.url().endsWith('/review-exports'),
  174 |   )
  175 |   await reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  176 |   await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  177 |   const receiptResponse = await created
  178 |   expect(receiptResponse.status()).toBe(201)
  179 |   const receipt = (await receiptResponse.json()) as EnterpriseReviewExportReceipt
  180 |   expect(receipt.fixed.runId).toBe(firstEconomicId)
  181 |   expect(receipt.fixed.fingerprint).toBe(firstEconomic.revision.payloadHash)
  182 |   const firstArtifactResponse = await request.get(
  183 |       `${base}/review-exports/${receipt.id}/download?dataMode=demo`,
  184 |       { headers },
  185 |     ),
  186 |     firstArtifact = await firstArtifactResponse.body()
  187 |   expect(createHash('sha256').update(firstArtifact).digest('hex')).toBe(receipt.contentHash)
  188 |   const countsBeforeRevisit = (await stats(request)).counts
  189 |   await page.reload()
  190 |   await expect(native.getByTestId('billing-native-ledger')).toContainText(firstLedgerId)
  191 |   await expect(page.getByTestId('server-native-economic')).toContainText(firstEconomicId)
  192 |   expect((await stats(request)).counts).toEqual(countsBeforeRevisit)
  193 |   // 같은 dataset에 품질을80→70으로 정정한다. 새 청구30은 별도 current billing mapping을 요구한다.
  194 |   await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption('quality')
  195 |   await obs.getByRole('button', { name: '청구 업무 실적 현재 조회', exact: true }).click()
  196 |   await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 1')
  197 |   const rows = JSON.parse(await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).inputValue())
  198 |   rows[0].jointPassedCount = '70'
  199 |   await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).fill(JSON.stringify(rows))
  200 |   await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
  201 |   await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
  202 |   await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
  203 |   await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
  204 |   await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  205 |   await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  206 |   await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 2')
  207 |   await obs
  208 |     .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
  209 |     .click()
  210 |   await billing.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  211 |   await billingSave(page, '청구 미리보기 저장 확인')
  212 |   await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  213 |   await billing.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  214 |   await billingSave(page, '청구 확정·정정 확인')
  215 |   await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  216 |   await billing
  217 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  218 |     .fill('j07-native-invoice-event')
  219 |   await billingSave(page, '청구 비교 범위 새 개정 확인')
  220 |   await expect(billing.getByTestId('billing-mapping')).toContainText('generation 2')
  221 |   await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  222 |   await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  223 |   await expect(billing.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  224 |   await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  225 |   await resultSave(page, '청구 native 원장 저장·정정 확인')
  226 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('generation 2')
  227 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('30 USD')
  228 |   const secondLedgerId = await ref(page, `${prefix}:ledger`),
```