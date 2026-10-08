# R3 원시 p99 어댑터 격리 패치

승인한 세 파일의 parser→normalizer 경로에서 같은 원시 행의 p99 TTFT·ITL, 명시 단위, 행 ID·SHA-256·정규 원문을 보존한다. 평균·중앙값만 있는 행에도 null p99와 같은 행 근거를 전달한다. 기존 곡선의 평균·처리량 계산과 parser/snapshot 버전은 유지했다.

기준선은 341d17366cfcf4e6a0436bff646715165c5e677b이며 전용 worktree는 enterprise-tail-adapter, branch는 codex/windows-enterprise-tail-adapter다. 통합 작업본은 다른 실행계정 소유이므로 Git 보안 예외를 추가하지 않고, 정상 Git 권한이 있는 별도 작업본에서 구현했다.

## 소유 파일과 호출 계약

- src/infrastructure/ingestion/inferencex/inferencex-schema.ts: 알려진 p99 단위 필드와 탈락 전 전체 원시 행의 정규 JSON/hash를 보존한다.
- src/infrastructure/ingestion/inferencex/benchmark-rows.ts: 원문·hash·정규화 필드를 재대사하고 inferenceXTailLatencyRowOf를 제공한다. inferenceXRowOf가 parser의 행 근거를 BenchmarkRow.tailLatency로 전달한다.
- src/domain/platform/benchmarks/benchmark-group.ts: optional tailLatency와 BenchmarkTailLatencyRow 타입을 추가한다. 곡선 그룹·측정점의 기존 필드는 유지한다.
- 신규 owning 시험 2파일과 합성 fixture 1파일, 이 보고 디렉터리만 추가했다.

[소비 계약과 공통 연결 접점](consumer-contract.md), [공개 고정 자료 조사](public-fixed-field-audit.json), [기준별 상태](criterion-evidence.json), [과거 probe 기대 충돌](historical-probe-handoff.md)을 함께 읽는다. evidence 디렉터리는 원시 Vitest JSON·명령 로그다.

## 실제 검증 결과

| 검증 | 결과 | 근거 |
| --- | --- | --- |
| 최초 RED | 35개 중 34 FAIL·1 PASS | evidence/red.json |
| 근거 객체 경계 RED | 39개 중 1 FAIL·38 PASS | evidence/red-evidence-shape.json |
| 결측 행 근거 전달 RED | 39개 중 2 FAIL·37 PASS | evidence/red-missing-row-lineage.json |
| 최종 owning | 39 PASS | evidence/green.json |
| connector·곡선·스냅숏·정규화·leaf 회귀 | 122 PASS | evidence/regression.json |
| 과거 G04 probe | 1 FAIL·T08 1 SKIP | evidence/historical-probe.json |
| typecheck·scoped lint(경고 0)·format·arch·Graft | PASS | quality-checks.json |

과거 G04 probe는 p99 필드가 탈락한다는 기대값을 고정한 시험이다. 현재 실제 결과는 두 필드 모두 보존이다. 이 실패를 별도 기록했으며 전체 시험이 모두 통과했다고 주장하지 않는다. 과거 시험과 V3/V4 보고·공식 진행 기록은 변경하지 않았다.

## 공개 자료와 합성 양성

기존 공개 MiniMax-M3 원시 fixture 44행에는 mean_ttft와 median_tpot가 있으나 p99 TTFT·ITL은 없다. 파일 바이트 해시를 고정하고 실제 parser→normalizer→leaf에서 44행 모두 undetermined / P99_MISSING을 확인했다. 공개 p99 값이나 단위를 새로 만들지 않았다.

900ms·80ms, 충족 경계, 세밀한 소수·단위·변조 반례는 명시적 합성 fixture다. 실제 connector 클래스의 HTTP 경로는 mock fetch와 기존 고정 자료를 사용했다. 새 외부 수집과 실제 고객 데이터 연결은 실행하지 않았다.

## 남은 통합

G04 전체는 PARTIAL이다. 통합 담당은 과거 현행 probe의 기대값을 보존 계약으로 갱신하고, 공통 계산·typed 저장·HTTP·UI가 같은 행 근거를 유지하도록 연결해야 한다. 확인된 공개 p99 양성 자료를 확보한 뒤 공개 충족·위반을 별도 검증해야 한다.

기술 지연 비교는 공동 통과율·업무 E2E·실현 ROI를 산정하지 않는다. 운영 DB·credentials·push·merge·배포는 실행하지 않았다.
