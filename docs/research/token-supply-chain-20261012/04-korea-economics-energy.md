# 국내 전력·임금·환율·거시경제 자료 조사

확인일은 2026-10-12입니다. 목적은 공개 자료로 국내 자가 운영·클라우드·모델 API의 비용 범위를 비교하고, 고객에게 요구하는 연결을 줄이는 것입니다. 공개 평균을 고객 청구·급여·실현 절감액으로 표시하지 않습니다. 본문의 적용 방법과 수집 주기는 설계 제안입니다. 고객 계정과 인증 API는 호출하지 않았습니다.

## 1. 먼저 적용할 원칙

국내 자가 운영 전력비는 한국전력의 해당 계약 종별 요금으로 계산합니다. 미국 전기요금, 전국 평균 판매단가, 전력거래소 SMP를 국내 데이터센터의 소매 청구단가로 대입하지 않습니다. 클라우드 임대료에 전력이 포함돼 있으면 별도 전기요금을 다시 더하지 않습니다. GPU 전력 실측·서버 전력·시설 전력의 측정 경계를 구분합니다.

임금은 공개 직무별 통계로 검수·운영 시간의 비용 범위를 추정합니다. 이를 실제 인건비 지급 감소로 바꾸지 않습니다. 환율은 공개 기준 환율로 원가 민감도를 계산하고, 실제 결제 환율·수수료·헤지와 구분합니다. 거시경제는 상방·기준·하방 시나리오의 근거이며 고객 수요 성장률이나 회사 할인율을 자동 결정하지 않습니다.

## 2. 확보 후보와 의사결정 연결

P0는 초기 개발 계산에 직접 필요한 자료입니다. P1은 운영·투자 비교를 보강하는 자료이고 P2는 특정 안건에 필요한 확장입니다. 공개 문서 확인과 실제 API 응답 확인을 구분했습니다.

| ID·공식 출처 | 자료·확보 방법 | 접근·갱신·권리 | 제품에서 제공할 정보·한계 | 우선 |
| --- | --- | --- | --- | --- |
| K01 [한국전력 2026 시간대별 요금 변경 안내](https://www.kepco.co.kr/KEPCO_FILE/html/2026_08/issue.html) | 적용 종별·계절·시간대 변경. [기본공급약관 변경 공고](https://www.kepco.co.kr/home/media/newsroom/notice/boardView.do?boardMngNo=14&boardNo=2566)의 첨부 약관·요금표로 유효 버전 고정 | 공개 HTML/첨부, 개정 시 갱신. 표·첨부별 재이용 조건 확인 필요 | 국내 전력비와 지연 가능한 배치의 시간대 비용. 현재 전체 요금표 숫자를 추출·실호출 검증한 것은 아님 | P0 |
| K02 [KEPCO 계약종별 전력 사용](https://www.data.go.kr/data/15101360/openapi.do) | 계약종별 사용량·고객 수·판매액·평균 판매단가. KEPCO 데이터 포털 연결 API, JSON/XML | 별도 등록 필요. 포털은 무료·이용범위 제한 없음으로 표시. 관측 월과 수집일 분리 | 평균 비용의 교차 확인. 평균 판매단가는 고객의 한계 전력단가가 아님 | P1 |
| K03 [KPX 하루전 SMP·수요예측](https://www.data.go.kr/data/15131225/openapi.do) | 육지/제주 시간대별 도매 가격·예측 수요, REST JSON/XML | 키·활용 신청 필요. 공식 설명은 하루 한 번 23시경 갱신. 정확한 요청 경로는 이번 추출에서 확보하지 못했으므로 포털 계약을 구현 때 확인 | 전력시장 변화·부하 이동 시나리오. KEPCO 소매 요금과 별도 | P1 |
| K04 [KPX EPSIS 갱신 기록](https://epsis.kpx.or.kr/epsisnew/selectEkccRecentDbList.do?menuId=090203)·[전력 수급](https://epsis.kpx.or.kr/epsisnew/selectEkgeEpsMepChart.do?locale=e&menuId=030100) | 수급·설비·발전·정산 통계, 웹 차트/다운로드 | 자료마다 일·월·연 주기가 다름. 원 제공기관·재이용 조건 보존 | 시설 투자 시나리오와 전력 공급 위험 참고. 국가 예비율은 특정 시설의 전력 인입 여유가 아님 | P2 |
| K05 [KPX 공개데이터 2026 제공 문서](https://www.kpx.or.kr/boardDownload.es?bid=0045&list_no=71003&seq=2) | 5분 연료원별 발전량의 문서화된 API. 기준시각·수력/유류/석탄/원자력/양수/가스/재생/태양광/합계 | 키·운영 승인과 quota 확인 필요. API 명세 확인이며 응답 미호출 | 전력 구성 변화 참고. 운영 EMS나 시설 계측에 접근할 수 있다는 뜻은 아님 | P2 |
| K06 [KPX REC 현물시장](https://www.data.go.kr/data/15099762/openapi.do) | `apis.data.go.kr/B552115/RecMarketInfo2`, JSON/XML, 거래일·육지/제주·거래량·평균 가격 | 무료·이용범위 제한 없음 표시, 키 필요, 개발 자동 승인·운영 심의. 거래일별 | 재생에너지 조달 비용의 공개 참고. REC 소유·소각·고객 RE100 증빙을 대신하지 못함 | P2 |
| K07 [GIR 국가 배출계수 게시물](https://www.gir.go.kr/home/board/read.do?menuId=36&boardMasterId=2&boardId=82)·[국가 통계 목록](https://www.gir.go.kr/home/index.do?menuId=36) | 승인 연도·대상 연도·적용 지침·전력 배출계수 첨부 | 공개 게시물·첨부, 승인/개정 시 갱신. 목록의 2024 승인 전력계수 게시일은 2025-03-31. 첨부 수치·최신 적용성·권리는 별도 검증 필요 | 추정 kWh의 배출량 참고. 연간 국가 계수로 시간대별 한계 탄소배출을 만들지 않음 | P2 |
| K08 [한국에너지공단 EG-TIPS](https://tips.energy.or.kr/carbon/Ggas_tatistics02.do) | 국가/산업/사업장 온실가스 통계와 산정 범위 설명, 발열량·계수 자료 링크 | 공개 웹·다운로드, 원 통계 연도와 기관 보존. 자료별 권리 | 직접/간접·공급/소비·사업장 경계 구분. 서로 다른 통계를 하나의 배출량으로 합산하지 않음 | P2 |
| K09 [기상청 단기예보](https://www.data.go.kr/data/15084084/openapi.do)·[API허브](https://apihub.kma.go.kr/apiInfo.do) | 기온·습도·바람 등, 격자·발표시각·예보시각. 단기/초단기/버전 서비스 | 무료 키·승인 필요, 발표 주기별. 원 자료의 이용 조건 보존 | 냉각/PUE 민감도와 폭염 위험 참고. 날씨만으로 시설 PUE나 냉각 전력 확정 불가 | P2 |
| K10 [기상청 자동기상관측](https://www.data.go.kr/data/15139433/openapi.do) | 관측소·시각·기온·습도·기압·풍향/풍속, 분/시간/일 자료, LINK TEXT | 무료, 공공누리 1유형 표시, 운영 심의. 관측소 위치 변경 이력 필요 | 냉각 추정의 과거 부하 조건. 실제 시설 계측의 대체 자료가 아님 | P2 |
| K11 [KOSA 2026 SW 기술자 임금](https://www.sw.or.kr/site/kipa/ex/board/View.do?bcIdx=64717&cbIdx=304&gubun=G) | 17개 직무의 월/일/시간 평균, 첨부 XLSX의 분포 자료. 2025 조사, 2026 적용 | 공개 공표/첨부, 연간. 첨부별 재이용 조건 확인. 적용 기간 2026-01-01~12-31 | 개발·운영·검수의 직무별 비용 범위. 실제 고객 급여나 감원 효과가 아님 | P0 |
| K12 [고용노동부 임금·근로시간 통계](https://stathtml.moel.go.kr/statHtml/statHtml.do?orgId=118&tblId=DT_118N_LCE0001&conn_path=I2&language=ko) | 고용형태별 노동실태조사의 임금·근로시간. 직무/업종 관련 표는 KOSIS 메타 검색으로 선택 | 공개 통계·KOSIS API, 조사 주기·표 갱신일별. 표 단위 이용조건 | 비SW 검수·상담·사무 업무의 시간 가치. 직종·고용형태·표본을 맞춰 적용 | P1 |
| K13 [고용노동부 2026 상반기 인력 조사](https://www.moel.go.kr/news/enews/report/enewsView.do?news_seq=19590) | 구인·채용·미충원·부족·채용 계획, 업종/직종별 첨부 | 반기 공표, 공식 보고서/통계표. 2026-06-30 발표 | 채용 난도·자동화 우선순위 참고. 국가 미충원 인원을 고객 채용난 숫자로 대입하지 않음 | P2 |
| K14 [KOSIS OpenAPI 명세](https://kosis.kr/openapi/devGuide/devGuide_0201List.do)·[통계 설명](https://kosis.kr/openapi/devGuide/devGuide_0401List.do) | 통계목록·자료·메타·설명·검색·대용량. orgId/tblId·분류·단위·기간·기관 | 등록 키 필요. [최근 안내](https://kosis.kr/openapi/?sso=ok)에 맞춰 HTTPS 사용. [이용 지침](https://kosis.kr/nsistN/kosisUseGuide.do)은 국내 통계와 국제/북한·타 저작물을 구분 | 임금·생산성·물가·업종 활동의 공통 수집 경로. 국제 통계 재배포를 국내 통계 권리로 처리하지 않음 | P0 |
| K15 [한국은행 ECOS](https://ecos.bok.or.kr/)·[공식 API](https://ecos.bok.or.kr/api/) | 원/달러 환율·금리·CPI/PPI·GDP·기업경기·경제 시계열과 메타데이터 | 등록 키, 계열별 일/월/분기/연. API 안내는 SPA라 이번 도구에서 서비스별 전체 명세 추출 미완료. 작성기관별 이용 조건 확인 | 국내 원가·환율·인플레이션·투자 시나리오. 고객 할인율이나 업무 수요 증가율로 자동 전환하지 않음 | P0 |
| K16 [ECB SDMX API 예제](https://data.ecb.europa.eu/help/api/data-examples)·[참고 환율](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.fr.html) | `data-api.ecb.europa.eu/service/data/EXR/`의 USD/EUR·KRW/EUR, CSV/SDMX. 무인증 GET 실검증 | 영업일 발표. [재이용 정책](https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.de.html)은 출처·원통계/메타 보존, 타기관 자료 예외 | 공개 원가 환산·국내 계열의 교차 확인. 실제 결제 환율이 아님. 교차 환산을 파생값으로 별도 기록 | P0 |
| K17 [World Bank Indicators API](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392)·[라이선스](https://datacatalog.worldbank.org/public-licenses) | v2 국가/지표/기간 JSON/XML와 다운로드, API 키 없음 | 자료별 공표·개정. 자체 공개 데이터 기본 CC-BY-4.0, 개별 예외/제3자 조건 존재 | 국가·업종 장기 비교와 성장/물가 가정. 고객 프로젝트 수요의 직접 예측 자료가 아님 | P2 |
| K18 [FRED API](https://fred.stlouisfed.org/docs/api/fred/)·[observations](https://fred.stlouisfed.org/docs/api/fred/series_observations.html) | 금리·물가·생산 등, 관측일·값·realtime/vintage; v1 계열 조회와 v2 bulk | 등록 키 필요. 계열별 주기·수정 이력. 제3자 계열의 저작권 별도 | 금리/달러/가격 스트레스와 과거 시점 재현. 현재 개정값으로 과거 판단을 다시 쓰지 않음 | P2 |
| K19 [IMF API 안내](https://data.imf.org/en/Resource-Pages/IMF-API)·[WEO 전환 안내](https://data.imf.org/-/media/iData/External-Storage/Documents/2C2B2F3E671A4B11ABE756E2441FD6F0/en/WEO-Database-Transition-Guide.pdf) | SDMX 2.1/3.0, WEO 성장·물가 전망과 공표 vintage/다운로드 | 현재 Swagger 접근은 계정 로그인 안내. 구형 endpoint의 무인증 이용을 전제하지 않음. 자료별 권리 확인 | 전망 시나리오와 가정 범위. 전망은 확정 실적과 별도 표시 | P2 |

## 3. 국내 전력 요금의 계산 계약

요금표에는 `tariff_class`, `voltage`, `option`, `season`, `time_band`, `effective_from/to`, `basic_charge_unit`, `energy_charge_unit`, `fuel_adjustment`, `climate_charge`, `tax_status`, `fund_rule`와 출처를 보존합니다. 데이터센터라는 시설 이름만으로 산업용 요금을 선택하지 않습니다. 확정 계약이 없으면 해당 가능한 종별·전압·옵션의 범위를 비교합니다. [한국전력 변경 안내](https://www.kepco.co.kr/KEPCO_FILE/html/2026_08/issue.html)

2026 시간대 변경은 비주택 일부 종별에 해당합니다. 과거 고정 peak/off-peak 시각을 계속 쓰거나 안내의 평균 인하/인상액을 완전한 요금표로 쓰면 안 됩니다. 시간대별 검침 가능한 계약인지도 조건입니다. 요금표 버전과 계산 기간을 연결해야 합니다. [약관 변경 공고](https://www.kepco.co.kr/home/media/newsroom/notice/boardView.do?boardMngNo=14&boardNo=2566)

계산은 다음 항목을 나눕니다. 이는 구현 제안이며 현재 청구 계약을 재현했다는 뜻은 아닙니다.

1. 변동 전력비: 해당 시간대 kWh × 해당 유효 요율입니다.
2. 기본·수요 요금: 계약 전력·최대 수요·적용 규칙을 사용합니다. 평균 GPU 부하만으로 계산하지 않습니다.
3. 조정·세금·기금: 기준 시점과 항목별 산정 대상을 보존합니다.
4. 자가 운영의 시설 전력: GPU 실측 외에 CPU/RAM/NIC/팬·유휴 전력·냉각을 계산합니다. IT 전체 kWh에 PUE를 한 번 적용하고, 이미 시설 전체를 측정한 kWh에는 다시 적용하지 않습니다.

SMP는 별도 시장 자료입니다. 새 API의 시간 06시는 05:00 직후~06:00의 종료 시각을 나타내며, 과거 API의 시각 해석을 그대로 복사하지 않습니다. 공식 설명은 기존 SMP API가 삭제 예정이라고 밝힙니다. [새 SMP 서비스](https://www.data.go.kr/data/15131225/openapi.do)

배치 시간 이동은 마감·지역·보관·용량·기동/종료 비용을 만족할 때만 후보입니다. 소매 시간대 요금과 도매 SMP를 섞어 예상 절감액을 만들지 않습니다. 단순 TDP × 시간은 상한 성격의 추정이며 측정 전력과 구분합니다. InferenceX 측정 경계는 [하드웨어 조사](02-inference-hardware.md)를 따릅니다.

## 4. 공개 임금으로 줄일 수 있는 고객 연결

KOSA 임금은 기본급 외에 수당·상여·퇴직급여충당·사업주 사회보험 부담 등을 포함합니다. 공개 단가에 같은 항목을 다시 가산하지 않습니다. 월→일은 조사상의 평균 근무일 20.5일, 일→시간은 8시간을 사용합니다. 일반 고객의 실제 근무일이나 계약 단가와 같다고 표시하지 않습니다. [2026 임금 공표](https://www.sw.or.kr/site/kipa/ex/board/View.do?bcIdx=64717&cbIdx=304&gubun=G)

예상 검수비는 직무별 공개 시간 단가와 합성 검수·재작업 시간을 조합해 범위로 제공합니다. 자동화로 줄어든 시간은 처리 여력 또는 시간 가치입니다. 현금 절감은 실제 외주·초과근무·채용 회피·계약 변경 같은 실행 근거가 있는 항목만 별도로 주장할 수 있습니다. 개인 급여·인사 원장을 초기 연결에 넣을 필요는 없습니다.

실제 성과를 확인하는 단계에서만 기존 업무 시스템의 익명 집계 `completed_work`, `accepted_work`, `review_minutes`, `rework_count`가 필요합니다. 업무 분류와 공개 직무의 매핑은 한 번 정하고 버전으로 보존합니다. 담당자가 매월 임금을 수동 입력하는 운영을 기본 경로로 삼지 않습니다.

## 5. 환율·개정값·시나리오의 재현

무인증 공개 GET으로 `EXR/D.USD+KRW.EUR.SP00.A?lastNObservations=3&format=csvdata`를 조회했습니다. 2026-10-08·09·12의 두 계열 6행을 [04-ecb-fx-sample.csv](04-ecb-fx-sample.csv)에 보관했습니다. 필드는 `CURRENCY`, `TIME_PERIOD`, `OBS_VALUE` 외에 계열 메타를 포함합니다. 이 파일은 조사 시점의 소규모 원응답이며 항상 최신을 보장하는 운영 feed가 아닙니다. [공식 예제](https://data.ecb.europa.eu/help/api/data-examples)

`KRW/USD = KRW/EUR ÷ USD/EUR`는 같은 관측일을 연결한 파생값입니다. 원통계와 파생값·계산식을 분리하고, 한 계열이 빠지면 다른 날짜와 조용히 결합하지 않습니다. ECB의 참고 환율은 결제용 가격이 아닙니다. 비용 환산에는 원 통화·원 단위·요금 유효일·환율 관측일·수집일을 남깁니다. [ECB 참고 환율 안내](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.fr.html)

국내 통계는 KOSIS의 단위·분류·조사 기간·원 작성기관을 함께 수집합니다. ECOS/FRED/IMF도 수정 이력과 vintage를 남기면 결정 당시의 계산을 재현할 수 있습니다. 월 CPI·연 GDP·일 환율을 동일한 실시간 지표로 표현하지 않습니다. 거시 시계열을 모델 성능이나 GPU 처리량의 근거로 사용하는 것도 피합니다.

## 6. 최소 수집 순서와 확인 범위

먼저 유효한 국내 전력 요금표, KOSA/KOSIS 직무별 단가, 국내 환율 계열을 고정합니다. 이어 공급 가격·측정 전력·합성 부하를 연결해 원화 총비용과 민감도를 계산합니다. 날씨·탄소·REC·국제 전망은 관련 안건이 있을 때 추가합니다. 모든 고객에게 시설 BMS·HR·ERP 연결을 요구하지 않습니다.

공식 문서·포털·공표 자료와 ECB 소규모 무인증 응답을 확인했습니다. 한국전력 전체 현행 요금표 숫자 추출, 국내 등록키 API 응답, 고객 계약 종별·실제 전기 청구·PUE·급여·결제 환율은 검증하지 않았습니다. 미확인 항목은 추정 범위 또는 보완 필요로 남겼습니다. 사실·계산 제안·고객 확인 사항의 의미를 먼저 검토한 뒤 한국어 독해를 별도로 검토했습니다.
