# DWI-13 한전 공식 요금 leaf

한전 공식 공지의 실제 일반용(갑)Ⅱ·고압A·선택Ⅲ 프로필 한 개를 고정했습니다. 기본요금 7,170원/kW와 계절별 전력량 단가 142.6·98.6·130.3원/kWh는 [2026-05-26 공지](https://www.kepco.co.kr/home/media/newsroom/notice/boardView.do?boardMngNo=14&boardNo=2651)의 수치입니다. 계약종별을 산업용으로 바꾸거나 실제 고객 계약에 자동 적용하지 않습니다. 프로필 선택과 실제 계약 적합성은 별도 확인 대상입니다.

공지의 6월 1일 신설과 6~11월 기존 선택Ⅰ/신설 선택Ⅲ 전력량요금 비교는 고정했습니다. 연구 계산 창은 해당 한시 월 범위이며 공식 요금의 종료일을 뜻하지 않습니다. 현행 계절 월 배정, 지역 적합성, 후속 효력 종료, 조정요금과 세금·끝자리 처리 정책은 확보하지 못했습니다. 과거 약관의 월·시간대 표를 2026년 표로 전이하지 않았습니다. [2026-03-16 개편 공지](https://www.kepco.co.kr/home/media/newsroom/notice/boardView.do?boardMngNo=14&boardNo=2566)도 확인했지만 그 사실만으로 전체 청구 규칙을 완성했다고 판단하지 않습니다.

KepcoPublicElectricityLeaf는 기존 PublicEconomicInputReader를 구현합니다. 고정 ID와 정규화 hash로 항목을 선택하고 DB source binding은 기존 marker를 사용합니다. readInput의 tariff는 기존 KoreanElectricityTariff 타입입니다. 실제 기본단가를 전달하지만 계절 월 배정이 없는 전력량 단가는 null, 조정과 청구 정책도 null로 유지합니다. unsupportedRules로 한시 비교와 누락 범위를 보존합니다. 원본 HTML/PDF 바이트를 수집하지 않았으므로 rawBytesHash는 null입니다. 수동 공식 웹 조회 사실과 정규화 자료의 SHA256을 구분합니다. production HTML 수집을 새 구현하거나 Scrapling을 우회하지 않았습니다.

[한전 법적고지](https://www.kepco.co.kr/home/service/legalnotice/conts.do)는 개인·비상업적 이용 범위와 상업적·공공 목적 재사용 제한을 설명합니다. 이 자료를 기업 계산에 쓰는 제품 정책은 별도 허락이 확인되지 않은 동안 read=unconfirmed, store/process/report/redistribute=denied입니다. 이는 모든 경우의 법적 결론이나 별도 허락을 대신하지 않습니다. 다른 한전 통계 dataset의 자유이용 조건을 이 요금표에 전이하지 않았습니다. root의 공통 registry는 연구 metadata 발견만 연결하고 source 등록·production default 계산은 활성화하지 않습니다.

공식 공공데이터포털에서도 동일 요금표의 자유이용 원천을 짧게 조사했지만 확보하지 못했습니다. 전력사용량·평균판매단가·SMP 통계는 계약 요금표와 다른 자료이므로 대체 단가로 사용하지 않았습니다. 공개 가격에 가상 값을 넣거나 미확인 요금을 0으로 채우지 않습니다.

RED는 dwi13-kepco-red에서 leaf 모듈 부재를 확인했습니다. 실제 기본단가 7,170×합성 적용전력 100kW=717,000원과 배부율 0.5=358,500원을 기존 계산으로 확인했습니다. 전력량·조정·세금·최종 합계는 unknown이며 확정 부분합으로 승격하지 않습니다. 고정 프로필 선택, source binding과 권리 승인 구분, 추가키·단가·효력·권리 승격 거부와 기존 계산 회귀를 검증했습니다. 실제 실행 수와 최종 hash는 [result.json](DWI-13-kepco/result.json)에 기록합니다.

공식 원문 바이트 수집·정규화 파서, 명시적 재사용 허락, 현행 계절 달력과 청구 규칙, 실제 계산 활성화는 남아 있습니다. 이 leaf는 DWI-13 전체 완료나 운영·고객 연결 완료를 뜻하지 않습니다.
