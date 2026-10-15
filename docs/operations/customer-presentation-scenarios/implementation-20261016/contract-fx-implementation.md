# 계약 통화와 보고 통화의 두 고정 환율 평가

2026-10-16. 전체 60개 사례·28개 작업·84개 기준을 유지합니다. E05의 USD 계약과 KRW 예산 검토를 위해 두 공개 환율의 고정 평가를 연결했습니다. 최신 소유 파일은 source-checkpoint-10.json을 따릅니다. 실제 브라우저·전체 receipt·전체 품질 완료 기록은 아닙니다.

## 출처 확인과 보존

ECB의 [공식 조회 화면](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html)과 [공식 PDF](https://www.ecb.europa.eu/stats/shared/pdf/eurofxref.pdf)에서 2026년 10월 15일 EUR 기준 USD 1.1208, KRW 1508.48을 확인했습니다. [공식 XML](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml)을 직접 가져와 날짜·두 인용이 일치하는지 검사했습니다. 1,547바이트의 원문과 SHA-256은 새 JSON의 rawCapture에 보존했습니다. 전체 웹 자료를 고객 합성 값으로 대체하지 않습니다.

새 파일은 `public-economic/ecb-fx-2026-10-15.json`입니다. 기존 10월 9일 파일과 고정 값은 수정하지 않았습니다. [ECB 이용 조건](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html)도 다시 확인해 출처·가공 고지·무료 원문 접근 안내와 전체 창 링크 제한을 유지합니다. 이 환율은 정보용 교차 참고값이며 실제 거래·정산·은행 수수료·미래 환율을 확인하지 않습니다.

기존 9일의 두 인용도 공식 [USD 월별 표](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html), [KRW 월별 표](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-krw.en.html)와 90일 XML 이력에서 다시 확인했습니다. USD 1.1206, KRW 1503.27이 기존 파일과 일치합니다. 이력 조회의 첫 연결은 시간 초과였고 같은 공식 주소의 재조회는 성공했습니다. 추출한 해당 일자 원문·전체 이력 hash·조회 시각은 fx-public-source-verification.json에 남겼습니다.

XML 원문 hash는 `7916554da9262b7b328e60aebe05e80d21ba2bfde257a8b6179c8c34277475d4`입니다. JSON의 두 인용과 정수 비율, 원문 날짜·인용·hash를 커넥터에서 대조합니다. 반환한 자료를 수정해도 등록 원본이 바뀌지 않도록 사본을 반환합니다.

## 정상 경로 연결

- 기존 고정 공개 FX 커넥터·공개 근거 writer·수집 실행·native FX revision 저장을 재사용합니다. 새 FX 테이블이나 금전 계산 엔진을 만들지 않습니다.
- 공개 자료 목록·고정 항목·계산 입력·출처 준비는 두 개정을 모두 반환합니다. 15일 입력을 9일의 전역 상수로 읽던 경로를 개정별 자료를 읽도록 일반화했습니다.
- 기존 `/public-fx-reference/from-fixed-capture` API에 등록된 referenceRevisionId 선택을 추가했습니다. 생략하면 기존처럼 9일입니다. 미등록 ID·임의 환율·임의 외부 URL은 받지 않습니다.
- 각 개정은 별도 고정 catalog source ID를 가집니다. 일반 수동 수집도 실제 source ID에 맞는 자료를 읽습니다. 둘 다 auto_publish:false이며 예약 수집을 활성화하지 않습니다. 조직 기본 환율과 기존 회사 설정의 기본 9일 참조는 그대로입니다.
- `seedPresentationContractFxCase`는 기존 E05 계약의 고정 개정을 정상 읽기로 확인합니다. 같은 USD 지급 사건 3개를 정상 TCA 원장 생성→개정→preview→freeze로 연결합니다. 계약 원천·자체 계획 원문·각 공개 환율 근거를 함께 넣어 현재 권리를 확인합니다.

## 결과와 의미

| 구분 | 10월 9일 고정 개정 | 10월 15일 고정 개정 |
| --- | --- | --- |
| EUR 인용의 정수 비율 | 150,327,000 / 112,060 | 150,848,000 / 112,080 |
| 고정 USD→KRW 환율 | 1,341.486703551669 | 1,345.895788722341 |
| 동일 분기 지급 계획 | USD 1,000 × 3개 사건 | 같은 3개 사건 |
| 고정 KRW 결과 | 4,024,460.110655007 | 4,037,687.366167023 |

환율을 기존 정책대로 소수 12자리 half-even으로 고정한 뒤 각 지급 계획을 환산합니다. 표는 그 원장 정밀도를 보존하며 실제 원화 지급 금액을 주장하지 않습니다. 이 비교는 계약의 직접 지급 계획 범위입니다. 전체 TCA·품질·실현 절감·투자 승인이 아닙니다. 기존의 cash 개념은 원장 계약인 nominal_cash에 대응했습니다.

원장 identity는 1개, 원장 개정과 고정 평가는 각각 2개입니다. 같은 지급의 economicEventId는 유지되고 새 환율은 새 경계·개정·평가에만 들어갑니다. 이전 평가·지문·고정 환율은 그대로 조회됩니다. 추가 예산 승인이나 실제 지급을 만들지 않습니다.

## 검증

관련 7개 파일·고유21개 시험이 통과했습니다(fx-revisions-regression.log). 두 환율의 커넥터·자료 목록·고정 입력, 실제 API/DB의 E05 준비, 기존 C05를 포함한 비용 사례, 공개 자료 저장, native FX 대사 시험을 포함합니다. 이전 집중 실행 수를 중복 합산하지 않습니다.

E05의 정상 API/메모리 PGlite 검사에서는 다음을 확인했습니다.

- 동일 입력 재실행에 원장·개정·평가·감사가 늘지 않고 같은 참조·지문을 반환합니다.
- 조직 기본 환율은 바뀌지 않습니다. 실제로 저장한 두 catalog source의 일반 수동 커넥터도 각 기준일을 반환합니다.
- native 근거 저장소에서 실제 XML이 포함된 고정 문서를 다시 읽고 원문 hash를 대조합니다.
- 15일 출처의 process 권리를 정상 권리 API로 회수하면 해당 환율을 쓰는 새 TCA 계산은 EVIDENCE_ACCESS_REVOKED입니다. 9일 자료의 새 계산과 read 권리가 유지된 두 과거 평가 조회는 계속 허용됩니다.
- viewer는 기존 계약 읽기 권한이 없어 새 준비를 할 수 없습니다. 권리 변경 감사 1개 외에는 쓰기가 늘지 않습니다.

RED의 미지원 개정·미등록 목록과 새 준비 모듈 부재는 각각 fx-revisions-red.log, contract-fx-seed-red.log에 보존했습니다. 첫 연결에서 잘못 쓴 원장 집계 요소와 cash/nominal_cash 대응을 수정했으며 기존 schema·권한·금전 검증을 약화하지 않았습니다. 중간 실패와 타입 로그도 보존합니다. 전체 타입·대상 lint·소유 서식·계층 결과는 source-checkpoint-10.json과 해당 로그를 따릅니다.

새 E05 시험의 인증·권리·감사는 실제 실행 시각을 사용합니다. 과거 계약 기간·고정 환율 기준일은 명시적 계획 비교 기준이며 과거 플랫폼 등록이나 실제 지급으로 승격하지 않습니다. 기존 회귀 fixture의 모의 시각과 실제 고객 동작을 혼동하지 않습니다.

실제 고객 연결·외부 모델·운영 DB·서버 시작·push·배포는 실행하지 않았습니다. 공개 원문 확인과 다운로드만 수행했습니다. E05의 고객 화면/CSV·전체60개 receipt·디스크 runtime, E03의 해지/중복 범위, E06 보류 작업, A전체와 전체 품질은 계속 남습니다. 전체 검증 완료 기준은 5/84개를 유지합니다.
