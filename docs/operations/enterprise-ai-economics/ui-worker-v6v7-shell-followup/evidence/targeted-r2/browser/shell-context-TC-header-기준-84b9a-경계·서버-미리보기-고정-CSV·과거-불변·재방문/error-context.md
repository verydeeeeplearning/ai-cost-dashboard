# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: shell-context.spec.ts >> TC header 기준 전환: 취소 무쓰기·새 경계·서버 미리보기/고정/CSV·과거 불변·재방문
- Location: test\e2e\enterprise-ui-v6v7\shell-context.spec.ts:50:5

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('region', { name: '서버 TC 미리보기 결과', exact: true })
Expected substring: "nominal_cash"
Timeout: 30000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByRole('region', { name: '서버 TC 미리보기 결과', exact: true }) with timeout 30000ms
  - waiting for getByRole('region', { name: '서버 TC 미리보기 결과', exact: true })

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
  - button "메뉴 접기" [expanded]
- banner:
  - heading "비용·경제성" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - term: 조직
  - definition: 00000000-0000-4000-8000-000000000201
  - term: 업무
  - definition: 월간 합성 문의 업무 · 85de9253-9eb6-4928-b51e-399fb8c8844d
  - term: 기간
  - definition: 2026-10-01T00:00:00.000Z ~ 2027-04-01T00:00:00.000Z · UTC
  - term: 기준 대안
  - definition: 36f10a03-9284-8f60-8f0c-f1961aade2ca
  - text: 금액 기준
  - combobox "금액 기준":
    - option "현금 기준" [selected]
    - option "기간 비용 기준"
  - text: 새 경계 저장·재계산 후 적용 표시 통화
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
      - /url: /enterprise/synthetic-server/screens/overview
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product
  - region "공급 후보 고정 계획 원장 채택":
    - heading "공급 후보 고정 계획 원장 채택" [level=2]
    - strong: 원래 실행을 보존하는 합성 계획 채택
    - paragraph: 원래 고정 run과 workload 등록, 비용 경계 및 명시적 기간 연결이 필요합니다. 미리보기는 저장하지 않습니다. 채택은 새 원장과 근거를 만들며 TC 고정·선택·승인·지급은 별도 행동입니다.
    - text: 채택 원천 run ID
    - textbox "채택 원천 run ID"
    - text: 채택 원장 경계 ID
    - textbox "채택 원장 경계 ID"
    - text: 고정 공급 선택
    - combobox "고정 공급 선택":
      - option "선택 공급 후보" [selected]
      - option "기준 공급 후보"
    - text: 채택 기간 ID · 쉼표 구분
    - textbox "채택 기간 ID · 쉼표 구분"
    - text: 명시적 기간 연결 JSON
    - textbox "명시적 기간 연결 JSON": "[]"
    - button "고정 원천 채택 미리보기" [disabled]
    - button "새 계획 원장 채택" [disabled]
    - button "현재 권한으로 채택 근거·TC 다시 조회"
    - button "채택 원장 TC 미리보기" [disabled]
    - button "채택 원장 새 TC 고정" [disabled]
  - region "서버 비용 가정 원장 편집":
    - heading "서버 비용 가정 원장 편집" [level=2]
    - strong: 수동 가정 · 합성 원장
    - paragraph: 입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지 않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
    - strong: 일부 비용 확인
    - paragraph: 확인 비용 1행 · 남은 포함 분류 1개. 미확인과 적용 불가를 0원으로 바꾸지 않습니다.
    - button "비용 가정 입력" [disabled]
    - button "남은 비용 가정 입력"
    - button "비용 가정 수정" [disabled]
    - group:
      - text: 비용 포함 분류와 기간 편집
      - paragraph: 제외·적용 불가 사유를 확인합니다. 편집한 범위는 새 원장 개정에만 적용합니다.
      - text: 비용 경계 시작 시각
      - textbox "비용 경계 시작 시각": 2026-10-01T00:00:00.000Z
      - text: 비용 경계 종료 시각
      - textbox "비용 경계 종료 시각": 2027-04-01T00:00:00.000Z
      - group "월간 API 포함 경계":
        - text: 월간 API 포함 경계 포함 분류 · 월간 API
        - combobox "포함 분류 · 월간 API":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 월간 API
        - textbox "경계 사유 · 월간 API": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "AI 좌석 포함 경계":
        - text: AI 좌석 포함 경계 포함 분류 · AI 좌석
        - combobox "포함 분류 · AI 좌석":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · AI 좌석
        - textbox "경계 사유 · AI 좌석": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "컴퓨팅 포함 경계":
        - text: 컴퓨팅 포함 경계 포함 분류 · 컴퓨팅
        - combobox "포함 분류 · 컴퓨팅":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 컴퓨팅
        - textbox "경계 사유 · 컴퓨팅": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "시설·전력 포함 경계":
        - text: 시설·전력 포함 경계 포함 분류 · 시설·전력
        - combobox "포함 분류 · 시설·전력":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 시설·전력
        - textbox "경계 사유 · 시설·전력": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "데이터·검색 포함 경계":
        - text: 데이터·검색 포함 경계 포함 분류 · 데이터·검색
        - combobox "포함 분류 · 데이터·검색":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 데이터·검색
        - textbox "경계 사유 · 데이터·검색": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "플랫폼 포함 경계":
        - text: 플랫폼 포함 경계 포함 분류 · 플랫폼
        - combobox "포함 분류 · 플랫폼":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 플랫폼
        - textbox "경계 사유 · 플랫폼": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "인력 포함 경계":
        - text: 인력 포함 경계 포함 분류 · 인력
        - combobox "포함 분류 · 인력":
          - option "포함" [selected]
          - option "미확인"
          - option "제외"
          - option "적용 불가"
        - text: 경계 사유 · 인력
        - textbox "경계 사유 · 인력"
      - group "보안·통제 포함 경계":
        - text: 보안·통제 포함 경계 포함 분류 · 보안·통제
        - combobox "포함 분류 · 보안·통제":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 보안·통제
        - textbox "경계 사유 · 보안·통제": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "모델 개발 포함 경계":
        - text: 모델 개발 포함 경계 포함 분류 · 모델 개발
        - combobox "포함 분류 · 모델 개발":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 모델 개발
        - textbox "경계 사유 · 모델 개발": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
      - group "교육비 포함 경계":
        - text: 교육비 포함 경계 포함 분류 · 교육비
        - combobox "포함 분류 · 교육비":
          - option "포함" [selected]
          - option "미확인"
          - option "제외"
          - option "적용 불가"
        - text: 경계 사유 · 교육비
        - textbox "경계 사유 · 교육비"
      - group "유지·지원 포함 경계":
        - text: 유지·지원 포함 경계 포함 분류 · 유지·지원
        - combobox "포함 분류 · 유지·지원":
          - option "포함"
          - option "미확인"
          - option "제외"
          - option "적용 불가" [selected]
        - text: 경계 사유 · 유지·지원
        - textbox "경계 사유 · 유지·지원": 이 합성 검토 범위에서 적용 불가를 명시적으로 확인
    - group "인력 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41":
      - text: 인력 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41 비용 상태 · 인력
      - combobox "비용 상태 · 인력":
        - option "금액 확인 · 합성 가정" [selected]
        - option "미확인"
        - option "적용 불가"
      - text: 인력 비용 가정
      - textbox "인력 비용 가정": "54000000"
      - checkbox "수량·단가 입력 · 인력" [checked]
      - text: 수량·단가 입력 · 인력 수량 · 인력
      - textbox "수량 · 인력": "6"
      - text: 수량 단위 · 인력
      - textbox "수량 단위 · 인력": month
      - text: 단가 · 인력
      - textbox "단가 · 인력": "9000000"
      - text: 단가 분모 · 인력
      - textbox "단가 분모 · 인력": "1"
      - text: 서비스 시작 · 인력
      - textbox "서비스 시작 · 인력": 2026-10-01T00:00:00.000Z
      - text: 서비스 종료 · 인력
      - textbox "서비스 종료 · 인력": 2027-04-01T00:00:00.000Z
      - text: 인식 정책 · 인력
      - combobox "인식 정책 · 인력":
        - option "명시한 서비스 기간 원금" [selected]
        - option "월 균등 배분"
        - option "일 균등 배분"
      - text: 비용 가정 설명
      - textbox "비용 가정 설명": 인력 비용 · 합성 사용자 가정
      - text: 담당 역할 · 인력
      - textbox "담당 역할 · 인력": finance
      - text: 총비용 포함 · 인력
      - combobox "총비용 포함 · 인력":
        - option "별도 합산" [selected]
        - option "제외"
        - option "포함 미확인"
        - option "다른 행에 포함"
        - option "배부 분해"
      - paragraph: 원통화 KRW · 담당 finance · nominal_cash · 합성 가정 · unallocated
      - button "이 비용 행 삭제 · 인력"
    - group "교육비 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54":
      - text: 교육비 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54 비용 상태 · 교육비
      - combobox "비용 상태 · 교육비":
        - option "금액 확인 · 합성 가정"
        - option "미확인" [selected]
        - option "적용 불가"
      - text: 교육비 가정
      - textbox "교육비 가정"
      - checkbox "수량·단가 입력 · 교육비"
      - text: 수량·단가 입력 · 교육비 서비스 시작 · 교육비
      - textbox "서비스 시작 · 교육비": 2026-10-01T00:00:00.000Z
      - text: 서비스 종료 · 교육비
      - textbox "서비스 종료 · 교육비": 2026-11-01T00:00:00.000Z
      - text: 인식 정책 · 교육비
      - combobox "인식 정책 · 교육비":
        - option "명시한 서비스 기간 원금" [selected]
        - option "월 균등 배분"
        - option "일 균등 배분"
      - text: 교육비 가정 설명
      - textbox "교육비 가정 설명": 교육비 비용 · 합성 사용자 가정
      - text: 담당 역할 · 교육비
      - textbox "담당 역할 · 교육비": finance
      - text: 총비용 포함 · 교육비
      - combobox "총비용 포함 · 교육비":
        - option "별도 합산" [selected]
        - option "제외"
        - option "포함 미확인"
        - option "다른 행에 포함"
        - option "배부 분해"
      - paragraph: 원통화 KRW · 담당 finance · nominal_cash · 합성 가정 · unallocated
      - button "이 비용 행 삭제 · 교육비"
    - text: 추가 비용 분류
    - combobox "추가 비용 분류":
      - option "월간 API"
      - option "AI 좌석"
      - option "컴퓨팅"
      - option "시설·전력"
      - option "데이터·검색"
      - option "플랫폼"
      - option "인력"
      - option "보안·통제"
      - option "모델 개발"
      - option "교육비" [selected]
      - option "유지·지원"
    - button "비용 행 추가"
    - button "비용 가정 원장 개정 저장"
    - button "비용 초안 초기화"
    - button "초안 되돌리기"
    - button "현재 권한으로 비용 원장 다시 조회"
    - paragraph: 원장 개정 6d56111e-961f-495b-983c-eb8d53d565c0 · 세대 2 · 경계 3557c5a7-cdb6-44ed-a53e-71933fea158b · manual_assumption · 합성 의존
  - region "서버 고정 TC 검토":
    - heading "서버 고정 TC 검토" [level=2]
    - strong: 합성 입력 · 실제 로컬 HTTP·DB 저장
    - paragraph: 고정 원장과 근거 개정을 서버에서 확인합니다. 고객 청구·실제 절감액으로 해석하지 않습니다.
    - text: TC 검토 이름
    - textbox "TC 검토 이름": synthetic-set
    - text: 예상 유효 결과
    - textbox "예상 유효 결과"
    - checkbox "같은 합성 코호트의 결과 정의·기간 완료 확인" [checked]
    - text: 같은 합성 코호트의 결과 정의·기간 완료 확인
    - paragraph: 결과 정의 00000000-0000-4000-8000-000000001002 · 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · cohort-1 · item · 공동 품질·SLO 합성 가정
    - button "서버 TC 미리보기"
    - button "서버 TC 고정 저장"
    - paragraph: 저장 전 미리보기 · 지문 f1766586681a77be3228faa17790233e5abda43cf64e278a47781e91437190b6 · 미산정 · CASH_DATE_UNCONFIRMED · DB 고정 전
    - paragraph: 비용 기준 nominal_cash · 포함 범위 부분 · 누락 2개 · 합성 의존 있음
    - paragraph: 총비용 미산정 · CASH_DATE_UNCONFIRMED
    - paragraph: 고정 기간 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
    - paragraph: Goodput unknown · OUTCOME_NOT_MEASURED
    - paragraph: 유효 결과당 단가 미산정 · OUTCOME_NOT_MEASURED
    - paragraph: 미배분 미산정 · CASH_DATE_UNCONFIRMED · 실현 절감 주장 불가
    - button "총비용 근거 상세"
    - region "서버 미리보기 TC 비용 행 가로 스크롤":
      - table "서버 미리보기 TC 비용 행":
        - rowgroup:
          - row "고정 행 비용 총비용 포함 근거":
            - columnheader "고정 행"
            - columnheader "비용"
            - columnheader "총비용 포함"
            - columnheader "근거"
        - rowgroup:
          - row "personnel-0ca904be-4c75-4217-8eec-f011b2a69e41 a33a9608-fb52-4dab-92b4-958a8d1f2879 미산정 · CASH_DATE_UNCONFIRMED 포함 근거 상세 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41":
            - rowheader "personnel-0ca904be-4c75-4217-8eec-f011b2a69e41 a33a9608-fb52-4dab-92b4-958a8d1f2879"
            - cell "미산정 · CASH_DATE_UNCONFIRMED"
            - cell "포함"
            - cell "근거 상세 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41":
              - button "근거 상세 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41"
          - row "change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54 192b5e87-69b1-4851-bc24-fb7b3da28223 미산정 · CASH_DATE_UNCONFIRMED 포함 근거 상세 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54":
            - rowheader "change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54 192b5e87-69b1-4851-bc24-fb7b3da28223"
            - cell "미산정 · CASH_DATE_UNCONFIRMED"
            - cell "포함"
            - cell "근거 상세 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54":
              - button "근거 상세 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54"
    - strong: 미확인 비용 확인 필요
    - paragraph: personnel-0ca904be-4c75-4217-8eec-f011b2a69e41, change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54. 확인 부분은 전체 TCA가 아닙니다.
    - text: 저장 TC 실행 ID
    - textbox "저장 TC 실행 ID"
    - button "서버 TC 실행 조회" [disabled]
    - region "서버 고정 TC 결과":
      - paragraph: 서버 실행 4e3c8eea-57b0-43bd-aa6f-550670350743 · Input7 / Result3 · 고정 지문 0b0dfe80d4348b292a3b5640695b274cca284128e83b96b080b69548d718e0ab
      - paragraph: 엔진 아티팩트 97937767c6163a749f9a8df19c634ee4bf4d578e9e3526f9952373a02c8874ed
      - paragraph: 검토 synthetic-set · 총비용 미산정 · AMOUNT_UNCONFIRMED · 확인 부분 54,000,000 KRW
      - paragraph: 비용 기준 period_cost · 포함 범위 부분 · 누락 1개 · 합성 의존 있음
      - paragraph: 총비용 미산정 · AMOUNT_UNCONFIRMED · 확인 부분 54,000,000 KRW
      - paragraph: 고정 기간 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
      - paragraph: Goodput unknown · OUTCOME_NOT_MEASURED
      - paragraph: 유효 결과당 단가 미산정 · OUTCOME_NOT_MEASURED
      - paragraph: 미배분 미산정 · AMOUNT_UNCONFIRMED · 확인 부분 54,000,000 KRW · 실현 절감 주장 불가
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
            - row "personnel-0ca904be-4c75-4217-8eec-f011b2a69e41 2793b608-9e1f-4bcd-9838-52f5b892841e 54,000,000 KRW 포함 근거 상세 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41":
              - rowheader "personnel-0ca904be-4c75-4217-8eec-f011b2a69e41 2793b608-9e1f-4bcd-9838-52f5b892841e"
              - cell "54,000,000 KRW"
              - cell "포함"
              - cell "근거 상세 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41":
                - button "근거 상세 · personnel-0ca904be-4c75-4217-8eec-f011b2a69e41"
            - row "change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54 1f8c1e5a-c590-4485-af49-55726715c049 미산정 · AMOUNT_UNCONFIRMED 포함 근거 상세 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54":
              - rowheader "change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54 1f8c1e5a-c590-4485-af49-55726715c049"
              - cell "미산정 · AMOUNT_UNCONFIRMED"
              - cell "포함"
              - cell "근거 상세 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54":
                - button "근거 상세 · change_management-7554bbae-9a2e-489a-b5d6-fbe1b34a9f54"
      - strong: 미확인 비용 확인 필요
      - paragraph: amount. 확인 부분은 전체 TCA가 아닙니다.
      - button "서버 전체 CSV 받기" [disabled]
      - button "서버 제한 메타 CSV 받기" [disabled]
      - button "현재 권한으로 TC 다시 조회"
    - status: 변경한 기준의 TC를 다시 미리보기·고정한 뒤 CSV를 받습니다. 과거 고정 결과는 원래 기준으로 보존합니다.
- alert
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import { click, laborUnknown } from './repair-flows'
  4   | const root = '/enterprise/synthetic-server/screens',
  5   |   headers = { Authorization: 'Bearer synthetic-session' },
  6   |   base = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise'
  7   | const output = () => `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT}/shell-context`
  8   | test('shell 모바일 320/390·Escape·항목 재선택·키보드 초점·다른 경로와 뒤로가기', async ({
  9   |   page,
  10  | }) => {
  11  |   const proof = []
  12  |   for (const width of [320, 390]) {
  13  |     await page.setViewportSize({ width, height: 900 })
  14  |     await page.goto(`${root}/overview`)
  15  |     const opener = page.getByRole('button', { name: '전사 메뉴', exact: true }),
  16  |       nav = page.locator('#enterprise-navigation')
  17  |     await expect(nav).toBeHidden()
  18  |     await opener.focus()
  19  |     await opener.press('Enter')
  20  |     await expect(nav).toBeVisible()
  21  |     await opener.press('Tab')
  22  |     await page.keyboard.press('Escape')
  23  |     await expect(nav).toBeHidden()
  24  |     await expect(opener).toBeFocused()
  25  |     await opener.press('Enter')
  26  |     await page.getByRole('link', { name: '전사 현황', exact: true }).click()
  27  |     await expect(nav).toBeHidden()
  28  |     await expect(opener).toBeFocused()
  29  |     await opener.press('Enter')
  30  |     await page.getByRole('link', { name: '대안·비용', exact: true }).click()
  31  |     await expect(page.getByRole('heading', { level: 1 })).toHaveText('대안 비교')
  32  |     await expect(nav).toBeHidden()
  33  |     await page.goBack()
  34  |     await expect(page.getByRole('heading', { level: 1 })).toHaveText('업무·검토 요약')
  35  |     await expect(nav).toBeHidden()
  36  |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  37  |     expect(overflow).toBe(false)
  38  |     proof.push({
  39  |       width,
  40  |       closedMenuHidden: true,
  41  |       escapeFocusReturned: true,
  42  |       currentReselectFocusReturned: true,
  43  |       backClosed: true,
  44  |       overflow,
  45  |     })
  46  |   }
  47  |   await mkdir(output(), { recursive: true })
  48  |   await writeFile(`${output()}/mobile.json`, JSON.stringify(proof, null, 2))
  49  | })
  50  | test('TC header 기준 전환: 취소 무쓰기·새 경계·서버 미리보기/고정/CSV·과거 불변·재방문', async ({
  51  |   page,
  52  |   request,
  53  | }) => {
  54  |   await page.goto(`${root}/economics`)
  55  |   await laborUnknown(page)
  56  |   await click(page, '서버 TC 고정 저장')
  57  |   await click(page, '고정 저장 확인')
  58  |   await expect(page.getByTestId('tca-fingerprint')).toBeVisible()
  59  |   const ledgerId = new URL(page.url()).searchParams.get('editableLedger')!,
  60  |     oldRun = new URL(page.url()).searchParams.get('tcaRun')!,
  61  |     oldView = await (
  62  |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  63  |     ).json(),
  64  |     oldLedger = await (
  65  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  66  |     ).json(),
  67  |     before = await (await request.get('/__ui-fixture/stats', { headers })).json(),
  68  |     basis = page.getByLabel('금액 기준', { exact: true })
  69  |   await expect(basis).toHaveValue('period_cost')
  70  |   await basis.selectOption('nominal_cash')
  71  |   await page.keyboard.press('Escape')
  72  |   await expect(basis).toBeFocused()
  73  |   await expect(basis).toHaveValue('period_cost')
  74  |   expect((await (await request.get('/__ui-fixture/stats', { headers })).json()).counts).toEqual(
  75  |     before.counts,
  76  |   )
  77  |   await basis.selectOption('nominal_cash')
  78  |   await click(page, '금액 기준 새 경계 저장')
  79  |   await expect(basis).toHaveValue('nominal_cash')
  80  |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeDisabled()
  81  |   await click(page, '서버 TC 미리보기')
  82  |   const preview = page.getByRole('region', { name: '서버 TC 미리보기 결과', exact: true })
> 83  |   await expect(preview).toContainText('nominal_cash')
      |                         ^ Error: expect(locator).toContainText(expected) failed
  84  |   await expect(preview.getByTestId('tc-preview-total')).toContainText('미산정')
  85  |   await click(page, '서버 TC 고정 저장')
  86  |   await click(page, '고정 저장 확인')
  87  |   await expect(page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true })).toBeEnabled()
  88  |   const newRun = new URL(page.url()).searchParams.get('tcaRun')!
  89  |   expect(newRun).not.toBe(oldRun)
  90  |   const newView = await (
  91  |       await request.get(`${base}/tca-evaluations/${newRun}?dataMode=demo`, { headers })
  92  |     ).json(),
  93  |     newLedger = await (
  94  |       await request.get(`${base}/tca-ledgers/${ledgerId}?dataMode=demo`, { headers })
  95  |     ).json()
  96  |   expect(newView.document.result.recognitionBasis).toBe('nominal_cash')
  97  |   expect(newView.document.scenario.tca.boundaryRevisionId).toBe(newLedger.boundary.id)
  98  |   expect(newLedger.boundary.id).not.toBe(oldLedger.boundary.id)
  99  |   expect(newView.fingerprint).not.toBe(oldView.fingerprint)
  100 |   await click(page, '서버 전체 CSV 받기')
  101 |   await expect(page.getByLabel('서버 CSV 본문', { exact: true })).toContainText('nominal_cash')
  102 |   expect(
  103 |     await (
  104 |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  105 |     ).json(),
  106 |   ).toEqual(oldView)
  107 |   await page.reload()
  108 |   await expect(basis).toHaveValue('nominal_cash')
  109 |   await expect(page.getByTestId('tca-fingerprint')).toContainText(newView.fingerprint)
  110 |   await mkdir(output(), { recursive: true })
  111 |   await writeFile(
  112 |     `${output()}/basis.json`,
  113 |     JSON.stringify(
  114 |       {
  115 |         oldRun,
  116 |         newRun,
  117 |         oldView,
  118 |         newView,
  119 |         oldLedger,
  120 |         newLedger,
  121 |         beforeCounts: before.counts,
  122 |         missingCashDate: 'unknown retained',
  123 |       },
  124 |       null,
  125 |       2,
  126 |     ),
  127 |   )
  128 | })
  129 | test('서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문', async ({
  130 |   page,
  131 |   request,
  132 | }) => {
  133 |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  134 |     proof = []
  135 |   for (const width of [320, 390, 768, 1440, 1920]) {
  136 |     await page.setViewportSize({ width, height: 1080 })
  137 |     await page.goto(`${root}/comparison`)
  138 |     await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  139 |     await expect(page.getByRole('banner')).toContainText(b.operatingService.revision.name)
  140 |     await expect(page.getByRole('banner')).toContainText(
  141 |       b.decision.revision.baselineAlternativeRevisionId,
  142 |     )
  143 |     await expect(page.getByRole('banner')).toContainText(b.decision.revision.period.start)
  144 |     await expect(page.getByLabel('금액 기준', { exact: true })).toBeVisible()
  145 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  146 |     expect(overflow).toBe(false)
  147 |     await mkdir(output(), { recursive: true })
  148 |     await page.screenshot({ path: `${output()}/context-${width}.png`, fullPage: true })
  149 |     proof.push({ width, overflow, header: await page.getByRole('banner').innerText() })
  150 |   }
  151 |   await page.getByRole('link', { name: '대안·비용', exact: true }).click()
  152 |   await expect
  153 |     .poll(() => new URL(page.url()).searchParams.get('organizationId'))
  154 |     .toBe(b.scenario.tca.organizationId)
  155 |   expect(new URL(page.url()).searchParams.get('baselineAlternativeRevisionId')).toBe(
  156 |     b.decision.revision.baselineAlternativeRevisionId,
  157 |   )
  158 |   await page.reload()
  159 |   await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  160 |   await writeFile(`${output()}/context.json`, JSON.stringify(proof, null, 2))
  161 | })
  162 | 
```