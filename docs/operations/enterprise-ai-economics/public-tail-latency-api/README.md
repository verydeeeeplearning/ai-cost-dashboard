# 공개 p99 한도의 실제 API 전달

기존 공개 observations GET에 명시적인 TTFT/ITL 한도를 연결했다. 실제 Next route.ts export → 중앙 구성 → application → 번들 reader를 호출한다. 네 query를 모두 제공해야 하며 부분 한도·중복 query는400이다. 기존 한도 없는 wire 응답에는 tailLatency를 넣지 않는다.

예: `/api/enterprise/evidence/public-observations?revisionId=inferencex-observed-2026-10-05&model=dsv4&inputTokens=8192&outputTokens=1024&ttftLimitValue=800&ttftLimitUnit=ms&itlLimitValue=70&itlLimitUnit=ms`. value는 canonical 비음수 decimal, unit은 s/ms/us/ns다. 비교는 원문과 같은 행의 고정 ID/hash/조건/정확 단위만 사용한다. 공동 통과율 null과 customerQualityConfirmed:false를 유지한다.

실제154행→선택64/제외90, 모든 선택 행의 원문 hash·source pin·syntheticDependency:false·unconfirmed 권리를 확인했다. 단위 없는 공개 p99는64개 모두 undetermined이며 측정값 null이다. HTTP가 한도를 전달하지 못한 최초 RED1FAIL3SKIP 뒤 실제 진입점4 + application3 + 공개 적용3 =10PASS다. 타입·2파일 scoped ESLint warning0·Prettier·architecture1630modules8372dependencies도 exit0다. [native manifest](artifact-manifest.json)에 원래 bytes/hash를 연결한다.

실제 Web Request/Response export 호출이며 시험 DB resolver·합성 actor를 주입한 정식 migration PGlite다. live Next compiler/TCP·Clerk·실제 고객 검증으로 확대하지 않는다. 기존 TC 고정/replay/CSV·권한 회수·GET 무쓰기3흐름도 함께 통과했다. 과거 next-route-entry-composition의3흐름 증거를 바꾸지 않고 이번4흐름 findings를 별도로 보존했다.

G04의 저장된 TC Input7/Result3·보고서·UI binding과 전체 인수는 후속이다. 공식180은96PASS/0FAIL/84PARTIAL 유지이며 최신 whole gate는 미실행이다. 원래 R3 parser와 공개 원문은 수정하지 않았다.
