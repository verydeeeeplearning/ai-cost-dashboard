A02의 정상 API·원장·고정 평가 연결은 [구현 기록](gpu-cost-implementation.md)과 source-checkpoint-17.json을 따릅니다. 공개 권리·원문·인스턴스 시간 단위를 검사하고 A01~A06을 안건6개·TCA12개·workflow6개로 함께 준비했습니다. 관련9파일26시험과 마지막 GPU2시험(중복)을 확인했습니다. 소유211개 중 이전200개는 불변이며 공개 registry/HTTP3개를 명시적으로 확장했습니다. 고객 화면·전체60개 runtime·기능 조건·전체 품질은 남고 수용 기준5/84개를 유지합니다.

A02의 월·피크 GPU 용량 기반은 [구현 기록](gpu-capacity-foundation.md)과 source-checkpoint-16.json을 따릅니다. 입력·출력 합산 처리량 단위를 맞추고 4파일108시험을 확인했습니다. 이전15번 기록의 출력 전용 계산은 진단 이력이며 현재 결과로 쓰지 않습니다. 소유203개 중 기존200개는 그대로입니다. 정상 API·가격·원장/TCA·workflow·고객 화면은 아직 연결 전이며 전체5/84기준·진행 중 목표를 유지합니다.

최신 A06은 [품질·응답시간 구현 기록](response-time-implementation.md)과 source-checkpoint-14.json을 따릅니다. 기존 제약의 응답시간 공백을 보완했고 품질/응답 가정과 기준·미확인을 구분합니다. 과거6개 계산 아티팩트를 보존했습니다. 다음은 A02 GPU·피크 용량, A03 문맥·A04 캐시 최소 길이·A05 배치 기한의 고정 조건입니다. 고객 화면/CSV·전체 receipt/runtime/업무 기준일·J06·새 빌드와 전체 품질도 남습니다.

이전 A01·03·04·05의 토큰 비용 소비·원장·고정 평가는 [API 구현 기록](model-api-implementation.md)과 source-checkpoint-13.json을 따릅니다. 일반 입력 보호를 유지하고 별도 조건부 변환·정상 계산 API·선택 수치 native 근거를 추가했습니다. 아래 캐시·배치 소비가 없다는 문구는 조사 당시 이력입니다.

응답시간은 전체 생애주기의 같은 통계만 비교합니다. GPU의 TTFT/ITL·사용자별 토큰 속도를 전체 응답 p95로 옮기지 않습니다. A02는 기존 sizeGpus·evaluateSupplyChainCapacity·공개 GPU 저장 경로를 우선 확인하되, 회사 설정의 기존4개 업무 profile에 U02를 끼워 넣지 않습니다. 캐시 최소 길이는 과금된 쓰기 토큰 비중 자체와 같지 않습니다. 캐시 breakpoint의 전체 prefix 길이와 실제 적중 가정을 구분해야 합니다.

이전 E03은 [전환 구현 기록](transition-implementation.md)과 source-checkpoint-12.json을 따릅니다. 한 달 운영 중복을 한 번만 포함한 조건부 지급 계획과 남은 의무 미확인을 정상 원장·TCA·workflow 평가에 분리했습니다. 계약의 분기 서비스 기간과 미지급 의무를 임의 축소하지 않습니다.

이전 E06 기한 전·경과의 안건·고정 평가·보류·작업·홈 조회는 [갱신 구현 기록](renewal-implementation.md)과 source-checkpoint-11.json을 따릅니다. 한국 시간 기한의 native 저장 오류도 수정했습니다. 아래 E06 미연결 문구는 조사 당시 이력입니다.

이전 E05 두 공개 환율의 정상 수집·원장·평가 연결은 [환율 구현 기록](contract-fx-implementation.md)과 source-checkpoint-10.json을 따릅니다. 아래 한 판만 있다는 조사 문구는 당시 이력입니다. 기존9일 기본 선택은 보존하고15일은 명시 선택합니다.

최신 선납 정상 소비·계약 화면 연결은 [선납 구현 기록](prepayment-implementation.md)과 source-checkpoint-09.json을 따릅니다. 아래 E02 소비 미연결 문구는 조사 당시 이력이며 새 경로가 추가됐습니다. A와 E03/E05/E06, 전체 화면·runtime·전체 품질은 계속 남습니다.

# 다음 구현의 출발점

2026-10-16. 원래 60개 사례·28개 작업·84개 기준을 유지합니다. source-checkpoint-08.json의 106개 소유 파일과 contract-analysis-implementation.md가 최신입니다. A와 E의 미완료를 입력·계산·저장·고객 화면까지 연결한 뒤 P3/P4를 계속합니다. 이번 조사 자체는 구현 완료 증거가 아닙니다.

## A의 기존 계산 경로

- `claude-api-public-reference.ts`와 고정 공개 자료에는 Haiku 4.5/Sonnet 4.6의 일반·캐시·배치 14개 가격이 있습니다. 현재 권리와 published source 준비 경로도 있습니다. 조건·발효일 미확인과 observed_snapshot/1 가정을 보존합니다.
- `plain-decision-api-price.ts`는 input/output 일반 가격만 소비하며 캐시·배치를 거부합니다. 이 보호를 없애거나 캐시 단가를 일반 단가로 해석하지 않습니다.
- `src/domain/services/api-cost.ts`의 기존 `calculateApiCost`는 cacheReadShare/cacheWriteShare/batchShare와 cache read/write 가격을 지원합니다. PriceSelection을 쓰는 `calculateApiOptionCost`와 내부 revision 경로도 있습니다. 새 토큰 계산 엔진을 만들기 전에 이 경로의 실제 계약을 사용합니다.
- `resolve-price.ts`는 공개 가격의 발효 기간이 없으면 PRICE_EFFECTIVE_DATE_UNKNOWN을 반환합니다. 고정 공개 자료에 임의 발효일을 추가하지 않습니다. 관측 스냅숏의 계획 적용과 공급자가 보장한 유효 가격을 구분합니다.
- 정상 TCA unitCharges는 수량×단가·단위·환율과 증거를 고정하지만 일반 수동 가정입니다. publicRates는 원천 가격을 읽으며 발효일/조건이 미확인인 공개 자료를 정상 산정으로 승격하지 않습니다. 캐시·배치를 단순 publicRates 호출로 완성했다고 판단하지 않습니다.
- 기존 provider input 소비는 서버 고정 단가를 읽지만 단일 단가×수량 경로입니다. 다중 토큰·캐시 조건을 기존 계약과 대조합니다.
- 정상 supply-chain 분석 API는 비동기 job·manifest·preview/freeze를 사용하며 commandId는 UUID입니다. 기본 seed 명령의 64자리 키를 그대로 본문 commandId로 넣지 않습니다.
- `registered-supply-chain-scenario-money.ts`의 공개 GPU 경로는 고정 sizing의 칩 수·과금 시간·bundle·공개 gpu_hour 가격·FX·범위를 검사합니다. 기존 회사 설정 스키마의 4개 업무 단위를 임의 확장해 U02를 끼워 넣지 않습니다.

공개 가격·GPU·환율 자료를 추가할 때는 공식 원문을 확인하고 별도 고정 출처·권리·기준일을 보존합니다. 고객 데이터의 가정 대체를 공개 가격까지 가상 수치로 바꾸라는 뜻으로 해석하지 않습니다.

## E의 남은 경로

- E02: 원문·정책·소비·날짜 비교는 준비했습니다. `recognizeContractPrepayment`가 미사용 금액·월별 인식·환급을 계산하지만 정상 application/API 소비 연결은 아직 없습니다. 기존 도메인을 재사용하고 금액은 고정 계약 지급 사건에서 읽습니다. 3,000,000원은 현재 가정 지급 계획이므로 paid/confirmed로 바꾸지 않습니다.
- E03: 기존 의무의 해지·면제 근거가 없어 미지급 사건을 계속 보존합니다. 원천의 한 달 중복 비용 가정과 계약 서비스 기간 전체 겹침을 같은 뜻으로 표시하지 않습니다. 검증을 지우거나 원래 due 사건을 0원/paid로 바꿔 확정 전환액을 만들지 않습니다.
- E05: 고정 공개 ECB 자료는 현재 `public-economic/ecb-fx-2026-10-09.json` 한 판입니다. 두 환율 개정과 KRW 고정 평가를 위해 필요한 추가 공식 자료를 확인합니다. 기존 C05의 public-fx-reference→public evidence applicability→TCA freeze 경로를 재사용합니다.
- E06: 계약 기한 전/후의 정상 미리보기는 해지 조건 미확인을 보존합니다. 안건 deadline, 고정 평가, selectionType defer와 보류 이유, 작업 조회를 정상 명령으로 연결해야 합니다. 비교 asOf를 바꾸려고 인증·권리·감사 시각을 과거로 돌리지 않습니다.

E의 전환 미리보기 12개는 persisted:false입니다. 저장된 정책·계약 참조로 재계산할 수 있는 문서이며 고정 평가·투자 승인이나 60개 receipt 완성을 대신하지 않습니다.
