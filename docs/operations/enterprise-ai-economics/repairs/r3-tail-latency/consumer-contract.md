# R3 소비 계약

evaluateTailLatency(row: TailLatencyRow, limits: TailLatencyLimits): TailLatencyEvaluation을 가져온다. 모두 신규 tail-latency.ts에서 export한다. 도메인은 외부 패키지·DB·수집기를 호출하지 않는다.

## 입력

rowId는 원시 행의 불변 식별자이며 앞뒤 공백 없는 200자 이하 문자열이다. rawRowHash는 소문자 SHA-256 64자리다. 두 값은 두 측정값의 row 참조와 정확히 같아야 한다. 동일 행 ID의 다른 해시도 거부한다. null은 미입수이며 undefined는 형식 오류다.

ttftP99와 itlP99에는 kind(ttft 또는 itl), statistic(p99), value(10진수 문자열), unit(s/ms/us/ns), sourceField(원시 JSON Pointer), row(ID·해시)를 제공한다. 값은 0 이상, 소수 12자리 이하, 총 40자 이하다. 지수 표기·NaN·Infinity·음수·숫자형 입력을 허용하지 않는다.

sourceField는 마지막 경로가 p99_ttft, ttft_p99, ttft/p99 또는 대응 ITL이어야 한다. 같은 명칭 뒤의 _s/_ms/_us/_ns 접미사는 명시 unit과 같아야 한다. 예를 들어 /metrics/ttft_p99_ms는 unit=ms로 소비한다. mean/avg/average/median/p50/p90/p95 경로는 거부한다. TPOT를 ITL로 바꾸거나 TTFT를 ITL 슬롯에 넣지 않는다. 원시 필드 이름이 이 계약과 다르면 그 이름과 정의를 확인한 뒤 계약 확장을 조율한다. 어댑터가 필드명을 임의로 바꾸어 통과시키지 않는다.

limits.ttft와 limits.itl은 각각 value와 unit을 필수 제공한다. 0 한도도 유효하다. 단위를 추정하지 않는다. 유한 길이의 10진 입력을 정수 비율로 교차 비교하므로 단위 변환과 한도 판정에서 반올림하지 않는다. 반환 값은 변환 전 원문 문자열을 보존한다.

## 어댑터의 원시 보존 책임

1. 승인된 자료의 원문 또는 재현 가능한 고정 원시 행 표현을 먼저 보존한다. source/retrieval/rights, 원문 파일 해시, 행 위치, 원시 행 ID와 해시 규약 버전을 별도 근거에 기록한다.
2. 모델·하드웨어·엔진·정밀도·ISL/OSL·동시성·분리 실행·측정일·실행 URL을 같은 행에 고정한다. 여러 행에서 지연을 따로 뽑아 합성하지 않는다.
3. 실제 제공된 지표가 p99 TTFT와 p99 ITL인지, 정의와 단위를 출처 계약으로 확인한다. mean_ttft, mean_intvty, median_tpot만 있다면 해당 p99를 null로 둔다.
4. 원문 decimal token을 문자열로 보존한다. 지연 값을 Number로 반올림하거나 평균 처리량의 역수로 채우지 않는다.
5. 입력의 각 row 참조를 보존한 같은 행에서 생성한다. 도메인 호출 전에 해시를 재계산해 변조를 검증한다. 도메인은 SHA-256을 계산하지 않으며 입력 메타데이터의 진실성까지 보증하지 않는다.
6. 해시 규약은 어댑터의 고정 버전으로 정한다. 이번 공개 fixture 시험의 행 해시는 기존 파일을 파싱한 뒤 객체 키를 재귀 정렬한 compact JSON(배열 순서 보존)의 UTF-8 SHA-256이다. producer 제공 해시나 원시 API 응답 바이트 해시를 뜻하지 않는다. 원본 fixture 파일 바이트 해시를 함께 고정해 파싱 전 자료를 보존했다.

이번 변경은 그 어댑터 구현이나 기존 BenchmarkRow 확장을 포함하지 않는다.

## 반환과 거부

checks.ttft와 checks.itl은 각각 status, reasonCode(P99_WITHIN_LIMIT/P99_LIMIT_EXCEEDED/P99_MISSING), row, sourceField, measured, limit를 제공한다. 누락 측정은 measured와 sourceField가 null이다. 두 충족은 전체 충족이며, 알려진 한 위반은 다른 항목이 누락되어도 전체 위반이다. 위반이 없고 하나라도 누락되면 전체 미확정이다.

형식·통계·단위·행 충돌은 InvalidInputError(code=INVALID_INPUT, field=문제 경로)로 거부한다. 두 측정의 입력을 모두 검증한 뒤 결과를 만들므로 첫 항목이 위반이어도 다른 행의 두 번째 지표를 무시하지 않는다.

출력은 입력 객체의 변경에 영향을 받지 않는 복사본이다. 기술 지연 한도의 AND 판정은 품질과 지연의 공동 확률·유효 처리량·고객 SLO 보증·업무 E2E·실현 성과를 뜻하지 않는다.

## 통합 회귀 제안

현재 parser가 p99 추가 필드를 탈락시키는 반례는 기존 V3/V4 근거에 보존되어 있다. 통합 담당은 공개 실제 원시 자료를 사용하는 parser → typed raw 보존 → 이 leaf → 같은 행 근거 재방문 시험을 추가한다. 저장·불변 해시·조직/권리·감사·동일 tx 검증은 해당 저장 계약이 확정된 뒤 공통 구현에서 수행한다.
