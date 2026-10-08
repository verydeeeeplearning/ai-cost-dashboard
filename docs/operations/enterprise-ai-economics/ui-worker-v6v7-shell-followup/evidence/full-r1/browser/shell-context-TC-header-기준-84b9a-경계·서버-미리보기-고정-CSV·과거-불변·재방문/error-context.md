# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: shell-context.spec.ts >> TC header 기준 전환: 취소 무쓰기·새 경계·서버 미리보기/고정/CSV·과거 불변·재방문
- Location: test\e2e\enterprise-ui-v6v7\shell-context.spec.ts:50:5

# Error details

```
Error: expect(received).toContain(expected) // indexOf

Expected substring: "nominal_cash"
Received string:    "\"runId\",\"fingerprint\",\"projectionPolicyVersion\",\"projection\",\"dataMode\",\"syntheticDependency\",\"lineRevisionId\",\"status\",\"amount\",\"currency\",\"reasonCode\"
\"5dc73e23-2cee-4538-9cdd-5241c37267e2\",\"91b302232332002504122c9094f7b0cb759904e7eadad191d01063583e416c83\",\"enterprise-tca-1-full\",\"full\",\"demo\",\"true\",\"d1508f33-01e8-4fc7-8884-9e71e0d84c0f\",\"unknown\",\"\",\"\",\"CASH_DATE_UNCONFIRMED\"
\"5dc73e23-2cee-4538-9cdd-5241c37267e2\",\"91b302232332002504122c9094f7b0cb759904e7eadad191d01063583e416c83\",\"enterprise-tca-1-full\",\"full\",\"demo\",\"true\",\"1e40d7b7-b999-4d85-ba07-5c11c01c04b3\",\"unknown\",\"\",\"\",\"CASH_DATE_UNCONFIRMED\"
"
```

# Page snapshot

```yaml
- generic [active] [ref=f1e1]:
  - generic [ref=f1e2]:
    - link "본문으로 이동" [ref=f1e3] [cursor=pointer]:
      - /url: "#main-content"
    - navigation "전사 의사결정 메뉴" [ref=f1e4]:
      - generic [ref=f1e5]: AI 비용 의사결정 대시보드
      - generic [ref=f1e6]:
        - link "전사 현황" [ref=f1e7] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/overview?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&editableLedger=cc29f91e-2e23-43e4-af14-e22680e620a3&tcaRun=5dc73e23-2cee-4538-9cdd-5241c37267e2&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "업무·안건" [ref=f1e12] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/service?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&editableLedger=cc29f91e-2e23-43e4-af14-e22680e620a3&tcaRun=5dc73e23-2cee-4538-9cdd-5241c37267e2&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "대안·비용" [ref=f1e17] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/comparison?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&editableLedger=cc29f91e-2e23-43e4-af14-e22680e620a3&tcaRun=5dc73e23-2cee-4538-9cdd-5241c37267e2&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "자원·계약" [ref=f1e23] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/resources?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&editableLedger=cc29f91e-2e23-43e4-af14-e22680e620a3&tcaRun=5dc73e23-2cee-4538-9cdd-5241c37267e2&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "투자·승인" [ref=f1e29] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/portfolio?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&editableLedger=cc29f91e-2e23-43e4-af14-e22680e620a3&tcaRun=5dc73e23-2cee-4538-9cdd-5241c37267e2&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
        - link "실적·근거" [ref=f1e34] [cursor=pointer]:
          - /url: /enterprise/synthetic-server/screens/actuals?organizationId=00000000-0000-4000-8000-000000000201&dataMode=demo&serviceRevisionId=65074ff5-98fd-46d1-ad81-494dadedf6cb&periodStart=2026-10-01T00%3A00%3A00.000Z&periodEnd=2027-04-01T00%3A00%3A00.000Z&timeZone=UTC&recognitionBasis=nominal_cash&editableLedger=cc29f91e-2e23-43e4-af14-e22680e620a3&tcaRun=5dc73e23-2cee-4538-9cdd-5241c37267e2&baselineAlternativeRevisionId=36f10a03-9284-8f60-8f0c-f1961aade2ca
      - button "메뉴 접기" [expanded] [ref=f1e39] [cursor=pointer]
    - generic [ref=f1e43]:
      - banner [ref=f1e44]:
        - generic [ref=f1e45]:
          - generic [ref=f1e46]:
            - heading "비용·경제성" [level=1] [ref=f1e47]
            - generic [ref=f1e48]: 합성 시연 데이터
          - paragraph [ref=f1e49]: 합성 자료 · 로컬 서버 고정 개정
          - generic "현재 검토 문맥" [ref=f1e50]:
            - generic [ref=f1e51]:
              - term [ref=f1e52]: 조직
              - definition [ref=f1e53]: 00000000-0000-4000-8000-000000000201
            - generic [ref=f1e54]:
              - term [ref=f1e55]: 업무
              - definition [ref=f1e56]: 월간 합성 문의 업무 · 85de9253-9eb6-4928-b51e-399fb8c8844d
            - generic [ref=f1e57]:
              - term [ref=f1e58]: 기간
              - definition [ref=f1e59]: 2026-10-01T00:00:00.000Z ~ 2027-04-01T00:00:00.000Z · UTC
            - generic [ref=f1e60]:
              - term [ref=f1e61]: 기준 대안
              - definition [ref=f1e62]: 36f10a03-9284-8f60-8f0c-f1961aade2ca
        - generic [ref=f1e63]:
          - generic [ref=f1e64]:
            - text: 금액 기준
            - combobox "금액 기준" [ref=f1e65]:
              - option "현금 기준" [selected]
              - option "기간 비용 기준"
            - generic [ref=f1e66]: 새 경계 저장·재계산 후 적용
          - generic [ref=f1e67]:
            - text: 표시 통화
            - combobox "표시 통화" [disabled] [ref=f1e68]:
              - option "KRW" [selected]
        - generic [ref=f1e69]: 편집 중
        - button "검토안 고정" [disabled] [ref=f1e72]
        - generic [ref=f1e73]: 화면별 서버 저장 버튼을 이용합니다.
      - main [ref=f1e74]:
        - generic [ref=f1e75]:
          - generic [ref=f1e79]:
            - strong [ref=f1e80]: 전용 로컬 서버 저장
            - paragraph [ref=f1e81]: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
          - navigation "서버 11개 화면" [ref=f1e82]:
            - link "업무·검토 요약" [ref=f1e83] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/overview
            - link "대안 비교" [ref=f1e84] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/comparison
            - link "업무 정의·요구 조건" [ref=f1e85] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/service
            - link "비용·경제성" [ref=f1e86] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/economics
            - link "운영 공수·수요·재투입" [ref=f1e87] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/operations
            - link "공유 자원" [ref=f1e88] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/resources
            - link "계약 조건" [ref=f1e89] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/contracts
            - link "투자 조합" [ref=f1e90] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/portfolio
            - link "고정 검토·선택" [ref=f1e91] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/reviews
            - link "실적 정정" [ref=f1e92] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/actuals
            - link "상품 조건" [ref=f1e93] [cursor=pointer]:
              - /url: /enterprise/synthetic-server/screens/product
          - region "공급 후보 고정 계획 원장 채택" [ref=f1e94]:
            - heading "공급 후보 고정 계획 원장 채택" [level=2] [ref=f1e95]
            - generic [ref=f1e99]:
              - strong [ref=f1e100]: 원래 실행을 보존하는 합성 계획 채택
              - paragraph [ref=f1e101]: 원래 고정 run과 workload 등록, 비용 경계 및 명시적 기간 연결이 필요합니다. 미리보기는 저장하지 않습니다. 채택은 새 원장과 근거를 만들며 TC 고정·선택·승인·지급은 별도 행동입니다.
            - generic [ref=f1e102]:
              - generic [ref=f1e103]:
                - text: 채택 원천 run ID
                - textbox "채택 원천 run ID" [ref=f1e104]
              - generic [ref=f1e105]:
                - text: 채택 원장 경계 ID
                - textbox "채택 원장 경계 ID" [ref=f1e106]
              - generic [ref=f1e107]:
                - text: 고정 공급 선택
                - combobox "고정 공급 선택" [ref=f1e108]:
                  - option "선택 공급 후보" [selected]
                  - option "기준 공급 후보"
              - generic [ref=f1e109]:
                - text: 채택 기간 ID · 쉼표 구분
                - textbox "채택 기간 ID · 쉼표 구분" [ref=f1e110]
              - generic [ref=f1e111]:
                - text: 명시적 기간 연결 JSON
                - textbox "명시적 기간 연결 JSON" [ref=f1e112]: "[]"
            - button "고정 원천 채택 미리보기" [disabled] [ref=f1e113]
            - button "새 계획 원장 채택" [disabled] [ref=f1e114]
            - button "현재 권한으로 채택 근거·TC 다시 조회" [ref=f1e115] [cursor=pointer]
            - button "채택 원장 TC 미리보기" [disabled] [ref=f1e116]
            - button "채택 원장 새 TC 고정" [disabled] [ref=f1e117]
          - region "서버 비용 가정 원장 편집" [ref=f1e118]:
            - heading "서버 비용 가정 원장 편집" [level=2] [ref=f1e119]
            - generic [ref=f1e123]:
              - strong [ref=f1e124]: 수동 가정 · 합성 원장
              - paragraph [ref=f1e125]: 입력 금액은 합성 가정으로 저장합니다. 다른 포함 분류의 누락 비용을 0으로 확정하지 않습니다. 원장 정정은 이전 고정 TC 결과를 변경하지 않습니다.
            - generic [ref=f1e126]:
              - generic [ref=f1e130]:
                - strong [ref=f1e131]: 일부 비용 확인
                - paragraph [ref=f1e132]: 확인 비용 1행 · 남은 포함 분류 1개. 미확인과 적용 불가를 0원으로 바꾸지 않습니다.
              - generic [ref=f1e133]:
                - button "비용 가정 입력" [disabled] [ref=f1e134]
                - button "남은 비용 가정 입력" [ref=f1e135] [cursor=pointer]
                - button "비용 가정 수정" [disabled] [ref=f1e136]
              - group [ref=f1e137]:
                - generic "비용 포함 분류와 기간 편집" [ref=f1e138]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
                - option "포함" [selected]
                - option "미확인"
                - option "제외"
                - option "적용 불가"
                - option "포함"
                - option "미확인"
                - option "제외"
                - option "적용 불가" [selected]
              - group "인력 · personnel-063d5f18-9ab2-4444-8289-af171437ff1c" [ref=f1e139]:
                - generic [ref=f1e141]:
                  - text: 비용 상태 · 인력
                  - combobox "비용 상태 · 인력" [ref=f1e142]:
                    - option "금액 확인 · 합성 가정" [selected]
                    - option "미확인"
                    - option "적용 불가"
                - generic [ref=f1e143]:
                  - text: 인력 비용 가정
                  - textbox "인력 비용 가정" [ref=f1e144]: "54000000"
                - generic [ref=f1e145]:
                  - checkbox "수량·단가 입력 · 인력" [checked] [ref=f1e146]
                  - text: 수량·단가 입력 · 인력
                - generic [ref=f1e147]:
                  - text: 수량 · 인력
                  - textbox "수량 · 인력" [ref=f1e148]: "6"
                - generic [ref=f1e149]:
                  - text: 수량 단위 · 인력
                  - textbox "수량 단위 · 인력" [ref=f1e150]: month
                - generic [ref=f1e151]:
                  - text: 단가 · 인력
                  - textbox "단가 · 인력" [ref=f1e152]: "9000000"
                - generic [ref=f1e153]:
                  - text: 단가 분모 · 인력
                  - textbox "단가 분모 · 인력" [ref=f1e154]: "1"
                - generic [ref=f1e155]:
                  - text: 서비스 시작 · 인력
                  - textbox "서비스 시작 · 인력" [ref=f1e156]: 2026-10-01T00:00:00.000Z
                - generic [ref=f1e157]:
                  - text: 서비스 종료 · 인력
                  - textbox "서비스 종료 · 인력" [ref=f1e158]: 2027-04-01T00:00:00.000Z
                - generic [ref=f1e159]:
                  - text: 인식 정책 · 인력
                  - combobox "인식 정책 · 인력" [ref=f1e160]:
                    - option "명시한 서비스 기간 원금" [selected]
                    - option "월 균등 배분"
                    - option "일 균등 배분"
                - generic [ref=f1e161]:
                  - text: 비용 가정 설명
                  - textbox "비용 가정 설명" [ref=f1e162]: 인력 비용 · 합성 사용자 가정
                - generic [ref=f1e163]:
                  - text: 담당 역할 · 인력
                  - textbox "담당 역할 · 인력" [ref=f1e164]: finance
                - generic [ref=f1e165]:
                  - text: 총비용 포함 · 인력
                  - combobox "총비용 포함 · 인력" [ref=f1e166]:
                    - option "별도 합산" [selected]
                    - option "제외"
                    - option "포함 미확인"
                    - option "다른 행에 포함"
                    - option "배부 분해"
                - paragraph [ref=f1e167]: 원통화 KRW · 담당 finance · nominal_cash · 합성 가정 · unallocated
                - button "이 비용 행 삭제 · 인력" [ref=f1e168] [cursor=pointer]
              - group "교육비 · change_management-bf081fee-6334-41c9-83db-64b888a99da4" [ref=f1e169]:
                - generic [ref=f1e171]:
                  - text: 비용 상태 · 교육비
                  - combobox "비용 상태 · 교육비" [ref=f1e172]:
                    - option "금액 확인 · 합성 가정"
                    - option "미확인" [selected]
                    - option "적용 불가"
                - generic [ref=f1e173]:
                  - text: 교육비 가정
                  - textbox "교육비 가정" [ref=f1e174]
                - generic [ref=f1e175]:
                  - checkbox "수량·단가 입력 · 교육비" [ref=f1e176]
                  - text: 수량·단가 입력 · 교육비
                - generic [ref=f1e177]:
                  - text: 서비스 시작 · 교육비
                  - textbox "서비스 시작 · 교육비" [ref=f1e178]: 2026-10-01T00:00:00.000Z
                - generic [ref=f1e179]:
                  - text: 서비스 종료 · 교육비
                  - textbox "서비스 종료 · 교육비" [ref=f1e180]: 2026-11-01T00:00:00.000Z
                - generic [ref=f1e181]:
                  - text: 인식 정책 · 교육비
                  - combobox "인식 정책 · 교육비" [ref=f1e182]:
                    - option "명시한 서비스 기간 원금" [selected]
                    - option "월 균등 배분"
                    - option "일 균등 배분"
                - generic [ref=f1e183]:
                  - text: 교육비 가정 설명
                  - textbox "교육비 가정 설명" [ref=f1e184]: 교육비 비용 · 합성 사용자 가정
                - generic [ref=f1e185]:
                  - text: 담당 역할 · 교육비
                  - textbox "담당 역할 · 교육비" [ref=f1e186]: finance
                - generic [ref=f1e187]:
                  - text: 총비용 포함 · 교육비
                  - combobox "총비용 포함 · 교육비" [ref=f1e188]:
                    - option "별도 합산" [selected]
                    - option "제외"
                    - option "포함 미확인"
                    - option "다른 행에 포함"
                    - option "배부 분해"
                - paragraph [ref=f1e189]: 원통화 KRW · 담당 finance · nominal_cash · 합성 가정 · unallocated
                - button "이 비용 행 삭제 · 교육비" [ref=f1e190] [cursor=pointer]
              - generic [ref=f1e191]:
                - text: 추가 비용 분류
                - combobox "추가 비용 분류" [ref=f1e192]:
                  - option "월간 API"
                  - option "AI 좌석"
                  - option "컴퓨팅"
                  - option "시설·전력"
                  - option "데이터·검색"
                  - option "플랫폼"
                  - option "인력" [selected]
                  - option "보안·통제"
                  - option "모델 개발"
                  - option "교육비"
                  - option "유지·지원"
              - button "비용 행 추가" [ref=f1e193] [cursor=pointer]
              - generic [ref=f1e194]:
                - button "비용 가정 원장 개정 저장" [ref=f1e195] [cursor=pointer]
                - button "비용 초안 초기화" [ref=f1e196] [cursor=pointer]
                - button "초안 되돌리기" [disabled] [ref=f1e197]
            - button "현재 권한으로 비용 원장 다시 조회" [ref=f1e198] [cursor=pointer]
            - paragraph [ref=f1e199]: 원장 개정 f9c00687-f80e-4c41-964e-536cf29065f8 · 세대 2 · 경계 969ecd37-9d80-4bdc-a6e1-1a4a5be6b56f · manual_assumption · 합성 의존
          - region "서버 고정 TC 검토" [ref=f1e200]:
            - heading "서버 고정 TC 검토" [level=2] [ref=f1e201]
            - generic [ref=f1e205]:
              - strong [ref=f1e206]: 합성 입력 · 실제 로컬 HTTP·DB 저장
              - paragraph [ref=f1e207]: 고정 원장과 근거 개정을 서버에서 확인합니다. 고객 청구·실제 절감액으로 해석하지 않습니다.
            - generic [ref=f1e208]:
              - text: TC 검토 이름
              - textbox "TC 검토 이름" [ref=f1e209]: synthetic-set
            - generic [ref=f1e210]:
              - text: 예상 유효 결과
              - textbox "예상 유효 결과" [ref=f1e211]
            - generic [ref=f1e212]:
              - checkbox "같은 합성 코호트의 결과 정의·기간 완료 확인" [checked] [ref=f1e213]
              - text: 같은 합성 코호트의 결과 정의·기간 완료 확인
            - paragraph [ref=f1e214]: 결과 정의 00000000-0000-4000-8000-000000001002 · 2026-10-01T00:00:00.000Z ~ 2026-11-01T00:00:00.000Z · cohort-1 · item · 공동 품질·SLO 합성 가정
            - generic [ref=f1e215]:
              - button "서버 TC 미리보기" [ref=f1e216] [cursor=pointer]
              - button "서버 TC 고정 저장" [disabled] [ref=f1e217]
            - generic [ref=f1e218]:
              - text: 저장 TC 실행 ID
              - textbox "저장 TC 실행 ID" [ref=f1e219]
            - button "서버 TC 실행 조회" [disabled] [ref=f1e220]
            - region "서버 고정 TC 결과" [ref=f1e221]:
              - paragraph [ref=f1e222]: 서버 실행 5dc73e23-2cee-4538-9cdd-5241c37267e2 · Input7 / Result3 · 고정 지문 91b302232332002504122c9094f7b0cb759904e7eadad191d01063583e416c83
              - paragraph [ref=f1e223]: 엔진 아티팩트 97937767c6163a749f9a8df19c634ee4bf4d578e9e3526f9952373a02c8874ed
              - paragraph [ref=f1e224]: 검토 synthetic-set · 총비용 미산정 · CASH_DATE_UNCONFIRMED
              - paragraph [ref=f1e225]: 비용 기준 nominal_cash · 포함 범위 부분 · 누락 2개 · 합성 의존 있음
              - paragraph [ref=f1e226]: 총비용 미산정 · CASH_DATE_UNCONFIRMED
              - paragraph [ref=f1e227]: 고정 기간 TCA 분자 / Goodput 분모 · 같은 고정 정의·기간의 유효 결과당 비용
              - paragraph [ref=f1e228]: Goodput unknown · OUTCOME_NOT_MEASURED
              - paragraph [ref=f1e229]: 유효 결과당 단가 미산정 · OUTCOME_NOT_MEASURED
              - paragraph [ref=f1e230]: 미배분 미산정 · CASH_DATE_UNCONFIRMED · 실현 절감 주장 불가
              - button "총비용 근거 상세" [ref=f1e231] [cursor=pointer]
              - region "서버 고정 TC 비용 행 가로 스크롤" [ref=f1e232]:
                - table "서버 고정 TC 비용 행" [ref=f1e233]:
                  - rowgroup [ref=f1e234]:
                    - row [ref=f1e235]:
                      - columnheader "고정 행" [ref=f1e236]
                      - columnheader "비용" [ref=f1e237]
                      - columnheader "총비용 포함" [ref=f1e238]
                      - columnheader "근거" [ref=f1e239]
                  - rowgroup [ref=f1e240]:
                    - row [ref=f1e241]:
                      - rowheader "personnel-063d5f18-9ab2-4444-8289-af171437ff1c d1508f33-01e8-4fc7-8884-9e71e0d84c0f" [ref=f1e242]: personnel-063d5f18-9ab2-4444-8289-af171437ff1cd1508f33-01e8-4fc7-8884-9e71e0d84c0f
                      - cell "미산정 · CASH_DATE_UNCONFIRMED" [ref=f1e243]
                      - cell "포함" [ref=f1e244]
                      - cell [ref=f1e245]:
                        - button "근거 상세 · personnel-063d5f18-9ab2-4444-8289-af171437ff1c" [ref=f1e246] [cursor=pointer]
                    - row [ref=f1e247]:
                      - rowheader "change_management-bf081fee-6334-41c9-83db-64b888a99da4 1e40d7b7-b999-4d85-ba07-5c11c01c04b3" [ref=f1e248]: change_management-bf081fee-6334-41c9-83db-64b888a99da41e40d7b7-b999-4d85-ba07-5c11c01c04b3
                      - cell "미산정 · CASH_DATE_UNCONFIRMED" [ref=f1e249]
                      - cell "포함" [ref=f1e250]
                      - cell [ref=f1e251]:
                        - button "근거 상세 · change_management-bf081fee-6334-41c9-83db-64b888a99da4" [ref=f1e252] [cursor=pointer]
              - generic [ref=f1e256]:
                - strong [ref=f1e257]: 미확인 비용 확인 필요
                - paragraph [ref=f1e258]: personnel-063d5f18-9ab2-4444-8289-af171437ff1c, change_management-bf081fee-6334-41c9-83db-64b888a99da4. 확인 부분은 전체 TCA가 아닙니다.
              - generic [ref=f1e259]:
                - button "서버 전체 CSV 받기" [ref=f1e260] [cursor=pointer]
                - button "서버 제한 메타 CSV 받기" [ref=f1e261] [cursor=pointer]
                - button "현재 권한으로 TC 다시 조회" [ref=f1e262] [cursor=pointer]
  - button "Open Next.js Dev Tools" [ref=f1e268] [cursor=pointer]
  - alert [ref=f1e272]
```

# Test source

```ts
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
  83  |   await expect(preview).toContainText('nominal_cash')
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
  101 |   await expect(page.getByLabel('서버 CSV 본문', { exact: true })).toContainText(newView.fingerprint)
  102 |   const csv = await page.getByLabel('서버 CSV 본문', { exact: true }).inputValue()
  103 |   expect(
  104 |     await (
  105 |       await request.get(`${base}/tca-evaluations/${oldRun}?dataMode=demo`, { headers })
  106 |     ).json(),
  107 |   ).toEqual(oldView)
  108 |   await page.reload()
  109 |   await expect(basis).toHaveValue('nominal_cash')
  110 |   await expect(page.getByTestId('tca-fingerprint')).toContainText(newView.fingerprint)
  111 |   await mkdir(output(), { recursive: true })
  112 |   await writeFile(
  113 |     `${output()}/basis.json`,
  114 |     JSON.stringify(
  115 |       {
  116 |         oldRun,
  117 |         newRun,
  118 |         oldView,
  119 |         newView,
  120 |         oldLedger,
  121 |         newLedger,
  122 |         beforeCounts: before.counts,
  123 |         missingCashDate: 'unknown retained',
  124 |         csv,
  125 |         basisColumnPresent: csv.includes('recognitionBasis'),
  126 |         fixedResultAndCsvFingerprintSame: csv.includes(newView.fingerprint),
  127 |       },
  128 |       null,
  129 |       2,
  130 |     ),
  131 |   )
  132 |   await writeFile(`${output()}/cash-result.csv`, csv)
  133 |   // Full CSV must explicitly carry the server-fixed recognition basis. Keep RED until the common exporter adds it.
> 134 |   expect(csv).toContain('nominal_cash')
      |               ^ Error: expect(received).toContain(expected) // indexOf
  135 | })
  136 | test('서버 고정 header 문맥 320/390/768/1440/1920·문맥 포함 링크·재방문', async ({
  137 |   page,
  138 |   request,
  139 | }) => {
  140 |   const b = await (await request.get('/__ui-fixture/bootstrap')).json(),
  141 |     proof = []
  142 |   for (const width of [320, 390, 768, 1440, 1920]) {
  143 |     await page.setViewportSize({ width, height: 1080 })
  144 |     await page.goto(`${root}/comparison`)
  145 |     await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  146 |     await expect(page.getByRole('banner')).toContainText(b.operatingService.revision.name)
  147 |     await expect(page.getByRole('banner')).toContainText(
  148 |       b.decision.revision.baselineAlternativeRevisionId,
  149 |     )
  150 |     await expect(page.getByRole('banner')).toContainText(b.decision.revision.period.start)
  151 |     await expect(page.getByLabel('금액 기준', { exact: true })).toBeVisible()
  152 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  153 |     expect(overflow).toBe(false)
  154 |     await mkdir(output(), { recursive: true })
  155 |     await page.screenshot({ path: `${output()}/context-${width}.png`, fullPage: true })
  156 |     proof.push({ width, overflow, header: await page.getByRole('banner').innerText() })
  157 |   }
  158 |   await page.getByRole('link', { name: '대안·비용', exact: true }).click()
  159 |   await expect
  160 |     .poll(() => new URL(page.url()).searchParams.get('organizationId'))
  161 |     .toBe(b.scenario.tca.organizationId)
  162 |   expect(new URL(page.url()).searchParams.get('baselineAlternativeRevisionId')).toBe(
  163 |     b.decision.revision.baselineAlternativeRevisionId,
  164 |   )
  165 |   await page.reload()
  166 |   await expect(page.getByRole('banner')).toContainText(b.scenario.tca.organizationId)
  167 |   await writeFile(`${output()}/context.json`, JSON.stringify(proof, null, 2))
  168 | })
  169 | 
```