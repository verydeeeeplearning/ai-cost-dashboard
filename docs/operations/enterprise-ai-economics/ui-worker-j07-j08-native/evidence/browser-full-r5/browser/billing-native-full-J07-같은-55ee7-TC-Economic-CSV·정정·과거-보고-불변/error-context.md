# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: billing-native-full.spec.ts >> J07 같은 청구 업무 공수·품질/가치→native 원장→새 TC/Economic/CSV·정정·과거 보고 불변
- Location: test\e2e\enterprise-ui-v6v7\billing-native-full.spec.ts:38:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }).getByTestId('billing-native-measurement-import')
Expected substring: "preview"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }).getByTestId('billing-native-measurement-import') with timeout 30000ms
  - waiting for getByRole('region', { name: '청구 업무의 합성 실적·가치 입력', exact: true }).getByTestId('billing-native-measurement-import')

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
  - button "메뉴 접기" [expanded]
- banner:
  - heading "실적 정정" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - term: 조직
  - definition: 00000000-0000-4000-8000-000000000201
  - term: 업무
  - definition: 월간 합성 문의 업무 · 67e7afa0-0bed-44b3-9ff0-283cdffd329e
  - term: 기간
  - definition: 2026-09-01T00:00:00Z ~ 2026-10-01T00:00:00Z · UTC
  - term: 기준 대안
  - definition: b93ccea1-d709-87c5-8c93-550a9cfb20ab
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
      - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=c8326b33-ba97-429f-b499-9b803ec4a046&periodStart=2026-09-01T00%3A00%3A00Z&periodEnd=2026-10-01T00%3A00%3A00Z&timeZone=UTC&recognitionBasis=period_cost&baselineAlternativeRevisionId=b93ccea1-d709-87c5-8c93-550a9cfb20ab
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
    - paragraph: 청구 import e0fdc56a-f962-4f03-952c-879f67ed3d8a · confirmed · complete · 원문 a38d8875f10182282a54ebbe513dc1a7e9ae1c24493d6656dc13b26f623145a9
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
    - paragraph: 고정 비교 범위 de18b387-5924-4e08-98b9-394346d5a6ee · 개정 a7418624-3ddd-461d-a569-a7ab952a1cfb · generation 1 · hash ba90b84cb07ff3ac3928c64bfc743d63735d77a94a620b32338e3bdc61f52273
    - paragraph: 업무 ebab2e6a-dabd-4cb7-8d8a-9f6004e47a27 · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z UTC · USD · period_cost · charge
    - paragraph: 원장 04fc34ae-98a8-4a40-a24c-98fdedba13f6 · 경계 845febe3-2eef-4214-81fe-a7c41ce44542 · 정의 acbdd7ec-ec74-41f3-a673-4d735c50e653 · 선택 비용행 98825159-5a25-46c5-81ca-47b43e67c8d6
    - text: 청구 비교 연결
    - combobox "청구 비교 연결":
      - option "선택 비용만" [selected]
      - option "같은 범위의 성과·편익 확인"
    - button "선택 범위 청구 비교 새 조회"
    - button "이전 고정 청구 범위 조회"
    - button "매핑의 고정 경제성 결과 조회" [disabled]
    - paragraph: 현재 비교 fingerprint 3630c8f111f9479df946611248a63b1e2dd01f09b637dfb2eeac4cee9db57cc4 · synthetic · 현재 청구 e0fdc56a-f962-4f03-952c-879f67ed3d8a
    - paragraph: 계획 API 비용 25 USD · 같은 범위 청구 25 USD · 비용 차이 0 USD
    - paragraph: 전체 TCA false · 전체 절감액 미산정 · saving null
    - paragraph: 성과·편익 연결 unknown · OUTCOME_VALUE_NOT_SELECTED · 실현 ROI 미산정 · OUTCOME_VALUE_NOT_SELECTED
    - paragraph: 차이 설명 unknown · COUNTERFACTUAL_MISSING · 인과 효과 미확인
    - group: 고정 원문·파서·업무 매핑 근거
    - region "청구 업무의 합성 실적·가치 입력":
      - heading "청구 업무의 합성 실적·가치 입력" [level=2]
      - strong: 같은 업무·정의·기간
      - paragraph: 업무 ebab2e6a-dabd-4cb7-8d8a-9f6004e47a27 · 정의 acbdd7ec-ec74-41f3-a673-4d735c50e653. 기간 운영의 합성 공수·공동 품질·결과를 따로 고정합니다. 미래 코호트 완료나 실제 절감·재무 확인으로 표시하지 않습니다.
      - alert: INVALID_IMPORT · HTTP 422 · 요청 5ad84522-6f8f-4580-82dc-97fcde9d59e1 · 입력 보존
      - text: 청구 업무 실적 종류
      - combobox "청구 업무 실적 종류":
        - option "결과"
        - option "공수"
        - option "공동 품질·SLO" [selected]
      - text: 청구 업무 실적 JSON
      - textbox "청구 업무 실적 JSON": "[{\"serviceId\":\"ebab2e6a-dabd-4cb7-8d8a-9f6004e47a27\",\"definitionRevisionId\":\"acbdd7ec-ec74-41f3-a673-4d735c50e653\",\"populationId\":\"cohort-1\",\"period\":{\"start\":\"2026-10-01T00:00:00.000Z\",\"end\":\"2026-11-01T00:00:00.000Z\",\"timeZone\":\"UTC\"},\"occurredAt\":\"2026-10-01T00:00:00.000Z\",\"kind\":\"quality\",\"evaluationStage\":\"joint_quality_slo\",\"sourceRecordKey\":\"billing-quality-1\",\"populationCount\":\"100\",\"eligibleCount\":\"100\",\"missingCount\":\"0\",\"qualityPassedCount\":\"90\",\"sloPassedCount\":\"90\",\"jointPassedCount\":\"70\",\"jointBasis\":\"assumed_joint\",\"sampleMethod\":\"full_population\"}]"
      - button "청구 업무 실적 현재 조회"
      - button "청구 업무 실적 미리보기 저장"
      - button "청구 업무 실적 검증" [disabled]
      - button "청구 업무 실적 확정·정정 확인" [disabled]
      - text: 청구 업무 가치 가정 (USD)
      - textbox "청구 업무 가치 가정 (USD)": "40"
      - button "청구 업무 가치 초안 저장 확인"
      - button "현재 청구 업무 성과·가치를 비교 초안에 선택" [disabled]
    - region "청구 원장 고정·새 TC·경제성":
      - heading "청구 원장 고정·새 TC·경제성" [level=2]
      - strong: 선택 청구를 새 기간 비용 원장으로 저장
      - paragraph: 고정 원문·mapping·현재 청구 지문을 서버가 대조합니다. 계획 원장은 보존합니다. 지급 근거가 없어 현금 일자는 미확인이고 다른 포함 비용의 누락은 남습니다.
      - button "청구 native 원장 저장·정정 확인"
      - button "청구 native 고정 결과 현재 조회"
      - paragraph: 원장 7cfe9f4a-99a8-42f7-a4c1-1a0bac52cfbe · 개정 fcb6cc3a-643b-4d3c-a754-6cb486add4ee · generation 1 · boundary ac1dc6c2-633c-4111-9d72-71a1472f174e · period_cost
      - paragraph: mapping a7418624-3ddd-461d-a569-a7ab952a1cfb · bindingHash bce90acd0019e846656e74043a3db15386ce992fd8a9d489a4180b919679f038 · 현재 선택 매핑 일치
      - paragraph: billing:d4c44005-f52b-4450-a625-643657b88a34 · 25 USD · 현금 일자 미확인 · organization_record · assumed · hash 290be07da6ed7bc6358b03d04e5087e64c89d2c62544ca5ae84bfbf3c36f5f98
      - button "청구 원장의 새 TC 미리보기"
      - button "청구 새 TC 고정 확인" [disabled]
      - paragraph: run a3cbc4a3-0ed1-46e4-9e4d-7c8610f6d6a4 · fingerprint b3c643768bb2af4b1626028fa9b9675514a424bac9c397714091360358fd31fa · available
      - paragraph: 비용 기준 period_cost · 포함 범위 부분 · 누락 9개 · 합성 의존 있음
      - paragraph: 총비용 미산정 · LEDGER_INPUTS_MISSING · 확인 부분 25 USD
      - paragraph: 월 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
      - paragraph: Goodput 80 item · joint_quality_slo · 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · cohort-1 · 코호트 미완료 · 합성 가정
      - paragraph: 유효 결과당 단가 미산정 · OUTCOME_COHORT_OPEN
      - paragraph: 미배분 25 USD · 실현 절감 주장 불가
      - button "총비용 근거 상세"
      - region "서버 고정 TC 비용 행 가로 스크롤":
        - table "서버 고정 TC 비용 행":
          - rowgroup:
            - row "고정 행 비용 총비용 포함 근거":
              - columnheader "고정 행"
              - columnheader "비용"
              - columnheader "총비용 포함"
              - columnheader "근거"
          - rowgroup:
            - row "billing:d4c44005-f52b-4450-a625-643657b88a34 4a319e4b-f228-428b-bcfd-f7b0d68749bd 25 USD 포함 근거 상세 · billing:d4c44005-f52b-4450-a625-643657b88a34":
              - rowheader "billing:d4c44005-f52b-4450-a625-643657b88a34 4a319e4b-f228-428b-bcfd-f7b0d68749bd"
              - cell "25 USD"
              - cell "포함"
              - cell "근거 상세 · billing:d4c44005-f52b-4450-a625-643657b88a34":
                - button "근거 상세 · billing:d4c44005-f52b-4450-a625-643657b88a34"
      - strong: 미확인 비용 확인 필요
      - paragraph: category.ai_seats, category.compute, category.facility_energy, category.data_search, category.platform, category.personnel, category.security_controls, category.model_development, category.change_management. 확인 부분은 전체 TCA가 아닙니다.
      - button "청구 TC CSV 내려받기"
      - text: 청구 경제성 투자 가정 (USD)
      - textbox "청구 경제성 투자 가정 (USD)": "100"
      - button "청구 원장으로 새 경제성 평가 확인"
    - region "서버 고정 검토 출력 · P01":
      - heading "서버 고정 검토 출력 · P01" [level=2]
      - strong: 합성 자료 · 서버 저장 출력
      - paragraph: 고정 실행과 현재 허용된 범위로 PDF/CSV를 저장합니다. 실제 고객 자료·승인·지급·외부 공유는 별도입니다.
      - text: 출력 범위
      - combobox "출력 범위":
        - option "전체 고정 문서" [selected]
        - option "제한 메타정보"
      - text: 파일 형식
      - combobox "파일 형식":
        - option "PDF" [selected]
        - option "CSV"
      - button "고정 출력 저장"
      - button "현재 권한으로 출력 다시 조회"
      - button "저장 원본 다운로드" [disabled]
      - article "고정 서버 보고":
        - heading "고정 TCA 검토" [level=3]
        - paragraph: 기간 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · UTC · 통화 USD
        - paragraph: 자료 demo · 합성 의존 · 출력 full
        - paragraph: 고정 검토와 선택·투자 승인·지급·실행은 각각 별도 기록입니다. 합성 고정 검토로 승인을 생성하지 않습니다.
        - term: 고정 실행
        - definition: a3cbc4a3-0ed1-46e4-9e4d-7c8610f6d6a4
        - term: 고정 fingerprint
        - definition: b3c643768bb2af4b1626028fa9b9675514a424bac9c397714091360358fd31fa
        - term: 입력 hash
        - definition: d3dda73afc8749d9fc950c3a43eec97b89e20acc126e7b80514a6364022a2ccf
        - term: 결과 hash
        - definition: 614d03def4b605512574fea62f3c60c9540b111222c0fb490200d64045b2ed6f
        - term: 엔진
        - definition: tca-1.0.0
        - term: 출력 projection hash
        - definition: 94ff433a26f31f7f7b4c2ab873874005e4903c8b339856b9f9b93b8b98d6f8be
        - group: 고정 문서·연결 입력·검토 위치
      - link "P01 고정 출력 페이지":
        - /url: /enterprise/synthetic-server/review-output?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&kind=tca&runId=a3cbc4a3-0ed1-46e4-9e4d-7c8610f6d6a4&fingerprint=b3c643768bb2af4b1626028fa9b9675514a424bac9c397714091360358fd31fa&returnPath=%2Fenterprise%2Fsynthetic-server%2Fscreens%2Factuals&returnPeriod=%7B%22start%22%3A%222026-10-01T00%3A00%3A00.000Z%22%2C%22end%22%3A%222026-11-01T00%3A00%3A00.000Z%22%2C%22timeZone%22%3A%22UTC%22%7D
    - region "서버 고정 경제성 결과":
      - heading "서버 고정 경제성 결과" [level=2]
      - strong: 고정 입력과 계산 상태
      - paragraph: 자료 모드 demo · 합성 의존 true. 비용·성과·가치·ROI는 각각의 서버 상태로 표시합니다. 이 조회는 승인·지급을 실행하지 않습니다.
      - paragraph: run 7ea4b9d1-7a1f-44a7-97fc-4f0dc3ea8b9b · 업무 ebab2e6a-dabd-4cb7-8d8a-9f6004e47a27 · 기간 2026-10-01T00:00:00.000Z~2026-11-01T00:00:00.000Z · UTC
      - paragraph: 비용 unknown · LEDGER_INPUTS_MISSING · 알려진 부분 25 USD · 미입수 category.ai_seats / category.compute / category.facility_energy / category.data_search / category.platform / category.personnel / category.security_controls / category.model_development / category.change_management
      - paragraph: 성과 calculated · 80
      - paragraph: 가치 unknown · COST_INCOMPLETE · 근거 미확인
      - paragraph: ROI unknown · VALUE_UNKNOWN · 근거 미확인
      - paragraph: 입력 hash 68d264618ef03d01301b1420af6639a1d03c603b853b4e4ac4c743dd04626081 · 결과 hash 670d72a297dc00b800cc1218b19323a0358c34ff9e62c4b7b9cf535361ce768c · 고정 개정 지문 c414732bce0dabfe36d31bd64a9ee2dcda2984d72c233490072828cf90805f0c
      - paragraph: 원장 fcb6cc3a-643b-4d3c-a754-6cb486add4ee · 306acc6dede943c8f19b1e43289c4765e1d5124c7cd57471215fece17cbe2b12 · 경계 ac1dc6c2-633c-4111-9d72-71a1472f174e · 1684a8e4baab861855d4bdef3f1ad5055913d1c6ddcb1e7118ece7f0ab0606ac
      - paragraph: 성과 자료 9eba99b6-2e23-4d03-b18f-80c2a1d3fb7f · c42a6ac03e82138ce964328c09fc96791209b1c0339b89cb1cc7309cecbc0593 · 정의 acbdd7ec-ec74-41f3-a673-4d735c50e653 · be949f3221f202864cbe38feb82d6d5ae8f120d0eed9c780dcde25ff53c952e6
      - paragraph: 가치 개정 b51a65ab-1a61-4173-9b40-34011d8fd2cd · 34b2b0a52da322da2c179bc819b599417913a583fa5e820b61c61b945b26e4e2 · 투자 가정 100 · 제한 COST_INCOMPLETE / ROI_INVESTMENT_ASSUMPTION
    - region "서버 고정 검토 출력 · P01":
      - heading "서버 고정 검토 출력 · P01" [level=2]
      - strong: 합성 자료 · 서버 저장 출력
      - paragraph: 고정 실행과 현재 허용된 범위로 PDF/CSV를 저장합니다. 실제 고객 자료·승인·지급·외부 공유는 별도입니다.
      - text: 출력 범위
      - combobox "출력 범위":
        - option "전체 고정 문서" [selected]
        - option "제한 메타정보"
      - text: 파일 형식
      - combobox "파일 형식":
        - option "PDF"
        - option "CSV" [selected]
      - button "고정 출력 저장"
      - button "현재 권한으로 출력 다시 조회"
      - button "저장 원본 다운로드"
      - article "고정 서버 보고":
        - heading "고정 경제성 검토" [level=3]
        - paragraph: 기간 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · UTC · 통화 USD
        - paragraph: 자료 demo · 합성 의존 · 출력 full
        - paragraph: 고정 검토와 선택·투자 승인·지급·실행은 각각 별도 기록입니다. 합성 고정 검토로 승인을 생성하지 않습니다.
        - term: 고정 실행
        - definition: 7ea4b9d1-7a1f-44a7-97fc-4f0dc3ea8b9b
        - term: 고정 fingerprint
        - definition: c414732bce0dabfe36d31bd64a9ee2dcda2984d72c233490072828cf90805f0c
        - term: 입력 hash
        - definition: 68d264618ef03d01301b1420af6639a1d03c603b853b4e4ac4c743dd04626081
        - term: 결과 hash
        - definition: 670d72a297dc00b800cc1218b19323a0358c34ff9e62c4b7b9cf535361ce768c
        - term: 엔진
        - definition: enterprise-economic-1.0.0
        - term: 출력 projection hash
        - definition: b980b42cf52298c09873da0d4295cb5f94b603c3c9d73bf0566db68f05cf02ba
        - term: 저장 출력 receipt
        - definition: 88f6eab6-4db3-4d9b-bb20-c16453739d6d
        - term: 파일
        - definition: CSV · full
        - term: 원본 SHA-256
        - definition: 521405060eebbbb7d306ae938ea43567da91446e3aa83e7beaf8871dbca6dc99
        - term: 저장 시각
        - definition: 2026-10-09T02:32:28.385Z
        - term: 저장 위치 참조
        - definition: enterprise-review-export/88f6eab6-4db3-4d9b-bb20-c16453739d6d
        - group: 고정 문서·연결 입력·검토 위치
      - link "P01 고정 출력 페이지":
        - /url: /enterprise/synthetic-server/review-output?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&kind=economic&runId=7ea4b9d1-7a1f-44a7-97fc-4f0dc3ea8b9b&fingerprint=c414732bce0dabfe36d31bd64a9ee2dcda2984d72c233490072828cf90805f0c&exportId=88f6eab6-4db3-4d9b-bb20-c16453739d6d&returnPath=%2Fenterprise%2Fsynthetic-server%2Fscreens%2Factuals&returnPeriod=%7B%22start%22%3A%222026-10-01T00%3A00%3A00.000Z%22%2C%22end%22%3A%222026-11-01T00%3A00%3A00.000Z%22%2C%22timeZone%22%3A%22UTC%22%7D
      - link "합성 검토 화면으로 돌아가기":
        - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&kind=economic&runId=7ea4b9d1-7a1f-44a7-97fc-4f0dc3ea8b9b&fingerprint=c414732bce0dabfe36d31bd64a9ee2dcda2984d72c233490072828cf90805f0c&exportId=88f6eab6-4db3-4d9b-bb20-c16453739d6d&returnFilter=%7B%22period%22%3Anull%2C%22targetKind%22%3Anull%2C%22status%22%3Anull%2C%22search%22%3A%22%22%2C%22limit%22%3A20%2C%22sort%22%3A%22created_desc_id_asc%22%7D&returnPeriod=%7B%22start%22%3A%222026-10-01T00%3A00%3A00.000Z%22%2C%22end%22%3A%222026-11-01T00%3A00%3A00.000Z%22%2C%22timeZone%22%3A%22UTC%22%7D&returnPath=%2Fenterprise%2Fsynthetic-server%2Fscreens%2Factuals
      - paragraph: "서버 저장 복귀 위치: /enterprise/00000000-0000-4000-8000-000000000201/reviews · 합성 화면 링크는 별도 브라우저 복귀 경로입니다."
      - region "현재 인증으로 조회하는 공유 참조":
        - heading "현재 인증으로 조회하는 공유 참조" [level=2]
        - strong: 현재 조직 자격과 자료 권리 필요
        - paragraph: 이 링크는 접근 권한을 부여하지 않습니다. 작성자가 취소하면 공유 링크의 원본 다운로드가 중단됩니다. 저장 출력과 고정 실행은 유지됩니다.
        - button "공유 참조 만들기"
        - button "공유 상태 다시 조회" [disabled]
        - button "공유 원본 다운로드" [disabled]
        - button "공유 참조 취소" [disabled]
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
  115 |       request,
  116 |       `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
  117 |     )
  118 |   expect(firstLedger.generation).toBe(1)
  119 |   expect(firstLedger.revision.lines[0]).toMatchObject({
  120 |     cashDate: null,
  121 |     origin: 'organization_record',
  122 |     evidenceLevel: 'assumed',
  123 |     provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  124 |   })
  125 |   expect((await stats(request)).counts.billing_native_ledgers).toBe(
  126 |     before.counts.billing_native_ledgers + 1,
  127 |   )
  128 |   await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
  129 |   await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 25 USD')
  130 |   await resultSave(page, '청구 새 TC 고정 확인')
  131 |   await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 25 USD')
  132 |   const firstTcId = await ref(page, `${prefix}:tc`),
  133 |     firstTc = await read<TcaEvaluationView>(request, `tca-evaluations/${firstTcId}?dataMode=demo`)
  134 |   expect(firstTc.document!.inputManifest.ledgerRevisionId).toBe(firstLedgerId)
  135 |   expect(firstTc.document!.inputManifest.costLineRevisions).toEqual(
  136 |     firstLedger.revision.lines.map((l) => ({ id: l.id, hash: l.payloadHash })),
  137 |   )
  138 |   expect(firstTc.document!.result.total.status).toBe('unknown')
  139 |   const csvResponse = page.waitForResponse(
  140 |     (r) =>
  141 |       r.request().method() === 'POST' && r.url().includes(`/tca-evaluations/${firstTcId}/export`),
  142 |   )
  143 |   await native.getByRole('button', { name: '청구 TC CSV 내려받기', exact: true }).click()
  144 |   const csv = await csvResponse
  145 |   expect(csv.status()).toBe(200)
  146 |   const csvBytes = await csv.body()
  147 |   expect(csvBytes.toString('utf8').split('\n')[0]).toContain('recognitionBasis')
  148 |   expect(csvBytes.toString('utf8')).toContain('period_cost')
  149 |   await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  150 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 25 USD')
  151 |   const firstEconomicId = await ref(page, `${prefix}:economic`),
  152 |     firstEconomic = await read<ObservationViewDto>(
  153 |       request,
  154 |       `economic-evaluations/${firstEconomicId}?dataMode=demo`,
  155 |     )
  156 |   if (firstEconomic.revision.recordKind !== 'economic_evaluation')
  157 |     throw new Error('native Economic required')
  158 |   expect(firstEconomic.revision.document).toMatchObject({
  159 |     cost: { status: 'unknown', knownPartial: '25' },
  160 |     outcome: { status: 'calculated', value: '80' },
  161 |     value: { status: 'unknown' },
  162 |     roi: { status: 'unknown' },
  163 |     syntheticDependency: true,
  164 |   })
  165 |   expect(firstEconomic.revision.document.manifest.costLedgerRevisionId).toBe(firstLedgerId)
  166 |   const fixedQuality = await read<MeasurementDatasetViewDto>(
  167 |     request,
  168 |     `measurement-datasets/${firstEconomic.revision.document.manifest.outcomeDatasetRevisionId}?dataMode=demo`,
  169 |   )
  170 |   expect(fixedQuality).toMatchObject({
  171 |     syntheticDependency: true,
  172 |     revision: { measurementKind: 'quality', datumBasis: 'assumed', cohort: { closed: false } },
  173 |   })
  174 |   expect(firstTc.document!.scenario.tca.outcome).toMatchObject({
  175 |     status: 'calculated',
  176 |     confidence: 'assumed',
  177 |     cohortComplete: false,
  178 |   })
  179 |   const reportPanel = page
  180 |     .getByRole('region', { name: '서버 고정 검토 출력 · P01', exact: true })
  181 |     .last()
  182 |   await expect(
  183 |     reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }),
  184 |   ).toBeEnabled()
  185 |   await reportPanel.getByLabel('파일 형식', { exact: true }).selectOption('csv')
  186 |   const created = page.waitForResponse(
  187 |     (r) => r.request().method() === 'POST' && r.url().endsWith('/review-exports'),
  188 |   )
  189 |   await reportPanel.getByRole('button', { name: '고정 출력 저장', exact: true }).click()
  190 |   await page.getByRole('button', { name: '출력 저장 확인', exact: true }).click()
  191 |   const receiptResponse = await created
  192 |   expect(receiptResponse.status()).toBe(201)
  193 |   const receipt = (await receiptResponse.json()) as EnterpriseReviewExportReceipt
  194 |   expect(receipt.fixed.runId).toBe(firstEconomicId)
  195 |   expect(receipt.fixed.fingerprint).toBe(firstEconomic.revision.payloadHash)
  196 |   const firstArtifactResponse = await request.get(
  197 |       `${base}/review-exports/${receipt.id}/download?dataMode=demo`,
  198 |       { headers },
  199 |     ),
  200 |     firstArtifact = await firstArtifactResponse.body()
  201 |   expect(createHash('sha256').update(firstArtifact).digest('hex')).toBe(receipt.contentHash)
  202 |   const countsBeforeRevisit = (await stats(request)).counts
  203 |   await page.reload()
  204 |   await expect(native.getByTestId('billing-native-ledger')).toContainText(firstLedgerId)
  205 |   await expect(page.getByTestId('server-native-economic')).toContainText(firstEconomicId)
  206 |   expect((await stats(request)).counts).toEqual(countsBeforeRevisit)
  207 |   // 같은 dataset에 품질을80→70으로 정정한다. 새 청구30은 별도 current billing mapping을 요구한다.
  208 |   await obs.getByLabel('청구 업무 실적 종류', { exact: true }).selectOption('quality')
  209 |   await obs.getByRole('button', { name: '청구 업무 실적 현재 조회', exact: true }).click()
  210 |   await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 1')
  211 |   const rows = JSON.parse(await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).inputValue())
  212 |   rows[0].jointPassedCount = '70'
  213 |   await obs.getByLabel('청구 업무 실적 JSON', { exact: true }).fill(JSON.stringify(rows))
  214 |   await obs.getByRole('button', { name: '청구 업무 실적 미리보기 저장', exact: true }).click()
> 215 |   await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('preview')
      |                                                                      ^ Error: expect(locator).toContainText(expected) failed
  216 |   await obs.getByRole('button', { name: '청구 업무 실적 검증', exact: true }).click()
  217 |   await expect(obs.getByTestId('billing-native-measurement-import')).toContainText('validated')
  218 |   await obs.getByRole('button', { name: '청구 업무 실적 확정·정정 확인', exact: true }).click()
  219 |   await page.getByRole('button', { name: '청구 업무 입력 저장', exact: true }).click()
  220 |   await expect(obs.getByTestId('billing-native-measurement-dataset')).toContainText('generation 2')
  221 |   await obs
  222 |     .getByRole('button', { name: '현재 청구 업무 성과·가치를 비교 초안에 선택', exact: true })
  223 |     .click()
  224 |   await billing.getByLabel('고정 합성 청구 원문', { exact: true }).selectOption('B-CASH-CORRECTED')
  225 |   await billingSave(page, '청구 미리보기 저장 확인')
  226 |   await expect(billing.getByTestId('billing-import')).toContainText('previewed')
  227 |   await billing.getByLabel('현재 청구 배치 대체를 명시합니다').check()
  228 |   await billingSave(page, '청구 확정·정정 확인')
  229 |   await expect(billing.getByTestId('billing-import')).toContainText('confirmed')
  230 |   await billing
  231 |     .getByLabel('청구 사건 ID · synthetic-invoice-1', { exact: true })
  232 |     .fill('j07-native-invoice-event')
  233 |   await billingSave(page, '청구 비교 범위 새 개정 확인')
  234 |   await expect(billing.getByTestId('billing-mapping')).toContainText('generation 2')
  235 |   await billing.getByRole('button', { name: '선택 범위 청구 비교 새 조회', exact: true }).click()
  236 |   await expect(billing.getByTestId('billing-comparison')).toContainText('같은 범위 청구 30 USD')
  237 |   await expect(billing.getByTestId('billing-comparison')).toContainText('비용 차이 5 USD')
  238 |   await expect(billing.getByTestId('billing-comparison')).toContainText('saving null')
  239 |   await resultSave(page, '청구 native 원장 저장·정정 확인')
  240 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('generation 2')
  241 |   await expect(native.getByTestId('billing-native-ledger')).toContainText('30 USD')
  242 |   const secondLedgerId = await ref(page, `${prefix}:ledger`),
  243 |     secondLedger = await read<BillingNativeLedgerView>(
  244 |       request,
  245 |       `billing-ledger-materializations/${secondLedgerId}?dataMode=demo`,
  246 |     )
  247 |   expect(secondLedger.ledgerId).toBe(firstLedger.ledgerId)
  248 |   expect(secondLedger.materialization.bindingHash).not.toBe(firstLedger.materialization.bindingHash)
  249 |   await native.getByRole('button', { name: '청구 원장의 새 TC 미리보기', exact: true }).click()
  250 |   await expect(native.getByTestId('billing-native-tc-preview')).toContainText('확인 부분 30 USD')
  251 |   await resultSave(page, '청구 새 TC 고정 확인')
  252 |   await expect(native.getByTestId('billing-native-tc')).toContainText('확인 부분 30 USD')
  253 |   await resultSave(page, '청구 원장으로 새 경제성 평가 확인')
  254 |   await expect(page.getByTestId('server-native-economic')).toContainText('알려진 부분 30 USD')
  255 |   await expect(page.getByTestId('server-native-economic')).toContainText('성과 calculated · 70')
  256 |   const secondTcId = await ref(page, `${prefix}:tc`),
  257 |     secondTc = await read<TcaEvaluationView>(
  258 |       request,
  259 |       `tca-evaluations/${secondTcId}?dataMode=demo`,
  260 |     ),
  261 |     secondEconomicId = await ref(page, `${prefix}:economic`),
  262 |     secondEconomic = await read<ObservationViewDto>(
  263 |       request,
  264 |       `economic-evaluations/${secondEconomicId}?dataMode=demo`,
  265 |     )
  266 |   expect(secondTc.fingerprint).not.toBe(firstTc.fingerprint)
  267 |   expect(secondEconomicId).not.toBe(firstEconomicId)
  268 |   expect(
  269 |     await read<BillingNativeLedgerView>(
  270 |       request,
  271 |       `billing-ledger-materializations/${firstLedgerId}?dataMode=demo`,
  272 |     ),
  273 |   ).toEqual(firstLedger)
  274 |   expect(
  275 |     await read<TcaEvaluationView>(request, `tca-evaluations/${firstTcId}?dataMode=demo`),
  276 |   ).toEqual(firstTc)
  277 |   expect(
  278 |     await read<ObservationViewDto>(
  279 |       request,
  280 |       `economic-evaluations/${firstEconomicId}?dataMode=demo`,
  281 |     ),
  282 |   ).toEqual(firstEconomic)
  283 |   const afterArtifact = await request.get(
  284 |     `${base}/review-exports/${receipt.id}/download?dataMode=demo`,
  285 |     { headers },
  286 |   )
  287 |   expect(await afterArtifact.body()).toEqual(firstArtifact)
  288 |   const materializeCommand = commands
  289 |       .filter((c) => c.path.endsWith('/ledger-materializations'))
  290 |       .at(-1)!,
  291 |     counts = (await stats(request)).counts
  292 |   const replay = await request.post(materializeCommand.path, {
  293 |     headers: {
  294 |       ...headers,
  295 |       Origin: 'http://localhost:3192',
  296 |       'Idempotency-Key': materializeCommand.key!,
  297 |     },
  298 |     data: materializeCommand.body,
  299 |   })
  300 |   expect(replay.status()).toBe(201)
  301 |   expect((await stats(request)).counts).toEqual(counts)
  302 |   const sourceId = secondLedger.materialization.binding.admissions[0]!.source.id
  303 |   await request.post('/__ui-fixture/billing-control', {
  304 |     headers,
  305 |     data: { sourceId, process: 'denied' },
  306 |   })
  307 |   const deniedReplay = await request.post(materializeCommand.path, {
  308 |     headers: {
  309 |       ...headers,
  310 |       Origin: 'http://localhost:3192',
  311 |       'Idempotency-Key': materializeCommand.key!,
  312 |     },
  313 |     data: materializeCommand.body,
  314 |   })
  315 |   expect(deniedReplay.status()).toBe(422)
```