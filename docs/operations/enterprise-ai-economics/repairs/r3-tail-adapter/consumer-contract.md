# R3 어댑터 소비 계약

## 새 타입과 보존 규약

InferenceXBenchmarkRow는 기존 필드를 유지하고 optional rawRowEvidence를 제공한다. benchmarkRowsSchema.parse/safeParse의 실제 결과에는 rawRowEvidence가 있다. 수동 legacy 행과 기존 형식의 TypeScript 소비를 위해 타입은 optional이다.

InferenceXRawRowEvidence는 rowId, rawRowHash, hashVersion=inferencex-json-row/1, canonicalJson을 제공한다. canonicalJson은 JSON.parse 후 행의 전체 객체를 기존 canonicalJson 규약으로 직렬화한 문자열이다. 객체 키는 코드 단위 순서로 정렬하고 배열 순서는 유지한다. SHA-256은 그 문자열의 UTF-8 바이트에 적용한다. schema가 기존 출력에서 탈락시키는 원문 필드·측정 조건·평균·중앙값도 이 정규 원문에 포함한다.

이 hash는 producer 제공 hash나 파싱 전 HTTP 응답 바이트 hash를 뜻하지 않는다. 원천 응답 bytes·source URL·observedAt·권리·행 위치는 기존 source evidence와 함께 보존해야 한다. 파싱 전 숫자 token의 정확한 문자열 복원은 기존 JSON.parse 경로의 범위 밖이다.

BenchmarkRow.tailLatency는 optional BenchmarkTailLatencyRow다. BenchmarkTailLatencyRow는 기존 TailLatencyRow를 확장하고 rawRowCanonicalJson과 rawRowHashVersion을 더한다. 그대로 evaluateTailLatency의 입력으로 전달할 수 있다.

## p99 필드와 숫자

지원 필드는 metrics의 ttft_p99_s/ms/us/ns, p99_ttft_s/ms/us/ns 및 대응 itl 필드 16개다. 접미사가 단위를 명시한다. sourceField는 해당 원시 경로를 그대로 기록한다. 이 이름은 합성으로 검증한 추가 typed 계약이며 실제 고정 공개 44행에 해당 필드가 있다고 주장하지 않는다.

한 항목에 null이 아닌 복수 alias가 있으면 같은 값·동등 단위여도 임의로 선택하지 않고 parser에서 거부한다. 명시 null은 누락이며 0으로 채우지 않는다. 단위 없는 ttft_p99나 미지원 ticks 필드는 정규 원문에 보존하지만 사용 가능한 p99는 null이다. 평균·중앙값·TPOT·평균 TPS 역수를 p99로 대체하지 않는다.

문자열 지표는 소수 12자리·총 40자 이하의 0 이상 10진 값이며 원문 문자열을 유지한다. 숫자 지표는 이미 파싱된 JavaScript Number 표현을 문자열로 옮긴다. Number를 소수 6자리로 줄이지 않으며 지수 표현은 10진으로 펼친다. Number.MAX_SAFE_INTEGER를 넘거나 도메인 정밀도 밖인 값은 거부한다. 원래 HTTP 숫자 token과의 무손실 동일성은 주장하지 않는다. 그 수준의 원문 정밀도가 필요하면 원천 reader에서 decimal token을 문자열로 보존하는 별도 연결이 필요하다.

## 같은 행 재대사

inferenceXTailLatencyRowOf(raw)는 rawRowEvidence.canonicalJson을 다시 parser로 읽고 hash/version/rowId와 정규화 필드 전체를 대사한다. 다른 행의 metrics·evidence를 끼워 넣거나 hash·원문·version을 바꾸면 InvalidInputError(field=rawRowEvidence)로 거부한다. parser 근거가 없는 수동 행도 새 원시 근거로 가장하지 않는다.

결과의 TTFT·ITL은 같은 rowId/rawRowHash를 참조한다. 반환 측정값과 원문은 입력의 이후 변경에 영향을 받지 않는다. 별도 행의 두 지표를 같은 그룹이라는 이유로 합치지 않는다.

기존 inferenceXRowOf(raw)는 parser 근거가 있는 모든 행에 tailLatency를 전달한다. 따라서 평균 전용 행도 같은 행 ID/hash와 두 null p99를 갖는다. parser 근거가 없는 수동 legacy 행은 기존 형태를 유지한다. 기존 meanInteractivity·tputPerGpu의 기록 방식과 groupBenchmarkRows의 곡선 필드는 같다.

## 통합 담당의 호출 접점

1. InferenceXConnector.getBenchmarks의 typed raw row: inferenceXTailLatencyRowOf(raw)를 호출한다.
2. InferenceXSourceConnector.fetchPage의 benchmarkRows[i].row.tailLatency: 실제 기존 parser→inferenceXRowOf 경로가 자동 전달한다. 입력의 원천 bytes와 location도 함께 유지한다.
3. 공통 계산 factory: 같은 행 tailLatency와 명시 TTFT/ITL 한도를 evaluateTailLatency에 전달한다. 결과의 행 ref·측정 원문·항목별 사유를 같은 고정 근거로 보존한다.
4. build-snapshot/groupBenchmarkRows의 곡선 출력은 legacy 계약을 유지하며 tail 원문을 담지 않는다. tail은 그룹화 전에 별도 원시 projection으로 보존해야 한다. 곡선 평균이나 다른 측정점에서 tail을 재구성하지 않는다.
5. typed 저장·reader·HTTP·UI는 hashVersion과 원시 행 JSON/ID/hash·조건·원천 refs를 끝까지 대사한다. 저장된 원천 bytes와의 행 소유관계, 조직/서비스/기간, 현재 권한·사용 권리, 불변 개정·동일 tx 검증은 공통 담당 소유다.

공통 계산·저장·factory/HTTP/UI 등록은 이 패치에 포함하지 않았다. 확인된 공개 raw p99가 없어 공개 충족·위반과 실제 고객 인수는 UNRUN이다.
