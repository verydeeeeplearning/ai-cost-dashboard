# G04 raw p99 후속 oracle

R3 source `f9b0454fc73f52b81171b663679918e91adfa81e`를 `d4b44b63`로 통합했다. raw row의 같은 조건·source hash에 p99 TTFT와 ITL을 각각 유지하고 mean/median/TPOT를 p99로 바꾸지 않는 adapter 계약이다. 실제 고정 공개44행의 p99 부재는 null/undetermined로 보존한다. synthetic positive/violated oracle는 실제 공개 관측을 주장하지 않는다. 숫자 JSON canonical row hash는 원문 HTTP byte hash와 구분한다. 원래 report와 native numeric 증거를 덮어쓰지 않았다.

기존 `acceptance-tail-unit-contracts.test.ts`의 G04는 이전에 raw p99를 버리는 결함의 상태를 기록했다. 후속에서는 같은 synthetic row의 900ms/80ms를 독립 limit800ms/70ms와 비교하여 모두 violated, 1s/80000us와 비교하여 모두 satisfied로 확인한다. normalized mean-only 입력은 두 p99 모두 null/undetermined다. jointRate를 만들어내지 않는다. 부모 지시대로 결함 기대를 수정된 보존 계약으로 갱신했다.

원본 실행 명령은 `pnpm exec vitest run test/unit/domain/enterprise/acceptance-tail-unit-contracts.test.ts test/unit/infrastructure/ingestion/inferencex-tail-adapter.test.ts test/integration/infrastructure/inferencex-tail-public-fixed.test.ts -t G04 --reporter=json --outputFile=.data/support-charge-consumer/r3-oracle-green.json` 범위다. native에는 실제1PASS/40SKIP가 있으며3파일/41시험 전체PASS라고 주장하지 않는다. source worker의 owning39PASS와 regression122PASS는 worker 보고서에 있는 별도 결과다. 통합 시 raw native Git blobs180개 SHA 검증을 완료했다.

adapter→pure evaluator 국소 G04 oracle는 PASS다. application/HTTP에 tail evaluator를 소비하는 저장·조회·현재권리·고정 manifest·UI 연결은 아직 미완료이므로 전체 제품 G04는 PARTIAL_PASS로 유지한다. 기존 공개 actual 데이터가 없다는 이유로 허용된 synthetic oracle 구현을 중단하지 않는다. 향후 일반 consumer에 연결하여 별도 실제 PGlite/HTTP/UI 증거를 붙인다.
