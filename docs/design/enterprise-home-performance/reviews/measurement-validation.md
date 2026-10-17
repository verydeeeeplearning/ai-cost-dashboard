# 성능 실험·회귀 검증 검토

2026-10-15 작성입니다. 현재 소스와 보관된 보고서를 읽어 설계안을 검토했습니다. 시험·DB·서버·제품 코드는 실행하거나 변경하지 않았습니다. 아래 새 수치와 실험 순서는 제안이며, 기존 목표나 승인 범위를 바꾸지 않습니다.

## 1. 서로 다른 측정을 하나의 baseline으로 합치면 안 됩니다

| 측정 | 확인한 결과 | 비교할 수 없는 범위 |
| --- | --- | --- |
| 실제 3201 개발 서버의 브라우저 재조회 | all/mine/all 3회가 1,407/1,322/1,357ms, 모두 200·작업 3건입니다. | warm p95, 서버의 실제 SQL trace, 생산 빌드, 부하 시험이 아닙니다. |
| 별도 메모리 PGlite의 3건 route 재현 | `sql-profile-keys.json`은 Node v22.20.0, limit25 두 번 590.28/560.24ms·259 callback, limit1 한 번 526.03ms·249 callback입니다. | Next·Clerk·브라우저·실제 서버 seed 전체가 제외됐습니다. 브라우저 1.3초 중 SQL이 0.56초라고 분해할 수 없습니다. |
| 공급망 50업무·혼합 동시20의 최신 보관 결과 | summary/preview/enqueue의 nearest-rank p95가 62,217.71/62,462.45/63,847.73ms입니다. 7/7/6개 응답 정합성은 모두 통과했고 2/3/2초 목표는 모두 실패했습니다. warm 23,010 callback, seed 124.34초, warm batch 63.85초입니다. | 단일 메모리 PGlite의 handler 혼합 부하입니다. 실제 PostgreSQL·12개월 일별 자료·브라우저 측정이 아닙니다. 현재 소스의 재측정도 아닙니다. |
| DWI-45 실제 PostgreSQL 검토 화면 | 50업무·365일·동시20의 D01~D04 warm p95 1초 목표는 미완료입니다. rich102는 독립 rich fixture 3개, 동시1·warm3입니다. D03 범위는 3,566.87~5,580.99ms입니다. | light full50와 rich fixture, 준비 비용과 GET 지연, 동시1과 동시20을 서로 대체할 수 없습니다. |

3건 재현의 259회는 **SELECT257회와 트랜잭션 설정2회의 Drizzle logger callback**입니다. begin/commit과 직접 driver/control SQL까지 포함한 wire 전체 명령 수가 아닙니다. 첫 FROM 기준 표는 JOIN 참여 테이블의 접근 횟수나 실제 읽은 행·바이트를 뜻하지 않습니다.

공급망 최신 이력은 [`tsc-i23-performance-1791863107176-0a647b4a-f0e0-43ee-a087-3d8d325c1957.json`](../../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-1791863107176-0a647b4a-f0e0-43ee-a087-3d8d325c1957.json)입니다. 기존 `performance-final-review.md`가 인용한 70~72초 보고서는 그보다 앞선 이력입니다. 어느 쪽도 현재 3건 진단과 직접 전후 비교하면 안 됩니다.

근거는 `output/enterprise-performance-diagnosis-20261015/REPORT.md`, 같은 폴더의 `probe.ts`·`sql-profile-keys.json`, `DWI-45-performance-next.md:3, 9, 11, 129, 134~147`입니다. 현재 `enterprise-evaluation-repository.ts:176`은 이미 `listAlternativeRevisions`를 사용합니다. 과거 개별 대안 reader 개선 권고를 새 미수정 결함으로 되풀이하지 않습니다.

## 2. 비교 가능한 기준선을 먼저 고정합니다

실행마다 고유 run ID, HEAD, **측정 대상의 미커밋 파일을 포함한 소스 해시 목록**, lockfile 해시, 실제 Node/Next/PGlite 또는 PostgreSQL 버전, build/dev 구분, CPU·RAM·전원 상태, 실행 프로세스, 다른 부하 유무를 기록합니다. DB의 migration 해시, fixture 생성 버전·자료 수·내용 해시, 조직·모드·역할·평가 형식 비율·페이지 크기·필터·정렬·현재시각도 함께 남깁니다. HEAD만으로 현재 실행본을 표시하지 않습니다.

준비·첫 조회·warm 조회·정합성 확인·종료 시간을 분리합니다. `first_after_seed`는 seed 후 첫 GET이며 OS/DB cache flush나 process cold start가 아닙니다. 생산 빌드의 첫 프로세스 시작과 warm 상태는 별도 profile로 측정합니다. baseline과 후보는 같은 fixture의 검증된 복제본 또는 같은 정상 생성 절차를 사용하고, seed 직후 권리·시각이 달라진 결과를 비교하지 않습니다.

최소 계측 전후 실행을 ABBA 순서 등으로 번갈아 배치하고 동일 조건의 세 독립 block을 보존합니다. 한 번의 좋은 결과를 채택하거나 timeout·오류를 제외해 p95를 만들지 않습니다. 현재 3회와 과거 7/6회의 p95는 표본 최댓값에 가까운 진단 값입니다. 기존 계약 시험은 그대로 유지하고, 후보 효과 비교에는 endpoint별 warm 표본 100개를 제안합니다. 부담이 크면 먼저 20개 이하의 제한 실험으로 중단 여부를 판단하며, 작은 표본을 운영 SLO 근거로 승격하지 않습니다.

## 3. 계측은 세 경로로 분리합니다

| 경로 | 켜는 계측 | 용도 |
| --- | --- | --- |
| A: 지연 비교 | 요청 시작·응답 본문 읽기 종료, 상태, 최소 크기/정합성 자료만 수집합니다. | 성능 수용 판정의 주 측정입니다. CPU profiler·전체 SQL/row 직렬화는 끕니다. |
| B: 원인 진단 | 제한된 signature counter, SQL 소요 시간·행 수, snapshot/proof/decode/clone 계수, 제한된 매개변수 구분을 수집합니다. | 반복·대기·과도한 본문 처리를 찾습니다. A와 별도 수치로 보고합니다. |
| C: CPU·메모리 | CPU sampling, CPU user/system, RSS·heap·external·arrayBuffers, GC·event loop를 수집합니다. | CPU 비중·일시 peak·계속 남는 메모리를 확인합니다. profiler 결과로 A의 지연을 교체하지 않습니다. |

동일 입력에서 A와 B의 차이를 먼저 측정합니다. B의 중앙값 증가가 5%를 넘으면 계측 빈도·보관량을 줄이거나 B를 소수 진단 요청에만 사용합니다. 5%는 새 제안이며, 오버헤드를 단순 빼서 보정한 지연으로 통과시키지 않습니다. C는 sampling 간격과 시작·종료 범위도 기록합니다.

현 `probe.ts`는 매 요청 SQL 정규화·배열 보관·매개변수 JSON 직렬화·SHA256을 수행합니다. 두 번째 요청은 CPU profiler도 실행합니다. 이 자료는 반복 원인을 찾는 데 유효하지만 계측 없는 지연의 추정치는 아닙니다. 프로파일 시작의 약209ms를 요청 함수의 실행 비용으로 넣으면 안 됩니다. 소형 3건용 probe의 무제한 배열을 500건·동시20으로 그대로 확대하지 않습니다.

현재 `test/support/performance-query-counter.ts:3~4, 40~112`의 signature512개·preview1024자 제한을 재사용합니다. `total = retainedTotal + overflowStatementCount`를 확인하고 overflow가 있으면 topIncomplete를 유지합니다. 이 counter는 매개변수 종류를 수집하지 않습니다. 새 진단이 필요하면 같은 요청/실행 안에서만 비교 가능한 타입 보존 매개변수 식별자를 별도 집계합니다. 실제 값·SQL literal·본문을 출력하지 않고 run별 비공개 키로 HMAC한 식별자 등을 사용합니다. 키는 결과에 저장하지 않습니다. 구분 map도 전체4096개 등 명시한 상한을 두고 초과 시 고유 조합 수를 하한으로 표시합니다. 기존 단순 JSON hash가 숫자·문자열·undefined·바이트의 모든 DB 의미를 보존한다고 전제하지 않습니다.

## 4. 필요한 지표와 해석 경계

| 지표 | 수집 경계와 판정에 필요한 내용 |
| --- | --- |
| 사용자 대기 | navigation→셸 표시, `/api/me` 시작/종료, 홈 API 시작/종료, 응답→현재 페이지 행·요약·링크가 조작 가능한 시점, 필터 클릭→새 결과를 나눕니다. 실제 브라우저 navigation ID와 server request ID를 연결합니다. |
| 요청 지연 | endpoint·필터·페이지별 p50/p95/최댓값·표본 수·실패 수를 보존합니다. body read/JSON parse 포함 여부를 고정합니다. timeout·중단·stale 응답도 별도 원자료와 전체 실패 판정에 남깁니다. |
| DB 대기·실행 | pool 획득 대기, driver 요청→완료, 행 수, 오류·cancel을 구분합니다. driver 시간은 네트워크·DB 처리·decode를 포함할 수 있습니다. PostgreSQL의 서버 실행 시간·실행계획은 별도 로컬 PG 진단으로 확인하며 같은 값이라고 부르지 않습니다. |
| SQL 개수 | 요청·snapshot별 SELECT/설정·기타를 분리합니다. driver 직접 호출과 logger callback을 구분합니다. cache hit는 SQL 실행이 아니며 hit 수를 실행 수에 더하지 않습니다. |
| 중복 | SQL signature별 실행 수·고유 매개변수 조합 수·조합별 반복 수를 요청/snapshot에 귀속합니다. 같은 ID라도 다른 조직·모드·snapshot은 다른 경계입니다. |
| 전송·메모리 바이트 | 응답 JSON의 UTF-8 바이트, 브라우저 전송 바이트, driver 결과 행의 추정 직렬화 바이트를 서로 다른 이름으로 기록합니다. `JSON.stringify(body)` 크기는 압축/TLS wire 크기가 아닙니다. DB row 바이트 직렬화는 B의 일부 요청에서만 수행합니다. |
| 고정 proof와 본문 처리 | namespace별 proof lookup/hit/miss와 **실제 load 실행·완료·실패 수**를 구분합니다. decode/hash/canonicalJson/reproduce/clone 호출·처리 바이트·inclusive 시간을 수집합니다. 서로 중첩된 함수 시간을 더해 총CPU라고 하지 않습니다. |
| CPU·event loop | 순차 profile에서는 요청 CPU user/system과 wall을 비교합니다. 동시 요청의 process CPU 증분을 각 요청 CPU로 배분하면 중복 귀속됩니다. 동시 profile은 batch CPU·요청 처리량·활성 요청 수·event loop 지연으로 보고합니다. |
| 메모리 | 시작·seed 후·warm block 중 peak·동등한 idle 후를 구분합니다. RSS·heapUsed·external·arrayBuffers를 함께 수집합니다. PGlite는 Node 메모리에 포함될 수 있고 외부 PG는 별도 프로세스입니다. 요청 종료 샘플만으로 peak나 누수를 판정하지 않습니다. |
| 경계 보존 | 요청별 snapshot 개수, 종료·reset 사유, 현재 권리 확인 수와 실제 거부 결과, 반환 건수·summary·cursor·fingerprint·금액·링크를 연결합니다. |

현 `readonly-query-snapshot.ts:98~134`의 fixedProofMisses는 namespace 집계도 실행 완료 수 집계도 아닙니다. Promise에 등록된 load가 나중에 실패할 수 있습니다. hit 증가만으로 CPU 절감이나 권리 검증 완료를 주장할 수 없습니다. 같은 파일 `:70~86, 149~174`의 clone과 key 처리도 SQL 감소 뒤 남을 수 있는 비용입니다.

개발 화면은 `decision-home-page-client.tsx:19~45`와 `use-platform-organization.ts:23~35`에서 `/api/me` 뒤 홈 본문이 열립니다. `decision-home-client.tsx:116~167`은 필터 요청과 상태 갱신을 담당합니다. 따라서 API만 빨라졌는지, 사용자가 실제로 더 빨리 목록을 조작하는지 두 경로를 확인해야 합니다. 로딩 안내의 빠른 표시를 목록 데이터 완료 시간으로 세지 않습니다.

## 5. 한 번에 한 축씩 늘리는 제한 실험

총 work item 수, 페이지 크기, 평가 형식, 평가의 상세 이력, 동시 요청 수는 독립된 부하 축입니다. 표의 500건은 현재 홈의 작업 수 상한을 확인하는 별도 합성 profile입니다. 500개 모두에 365일 rich 자료를 만들겠다는 뜻이 아닙니다. light·rich·3형식 혼합의 구성과 정확한 개수를 각 실행에 명시합니다.

| 단계 | 정상 자료와 부하 | 통과 후 다음 단계로 가는 조건 |
| --- | --- | --- |
| M0 | 현재 3건·동시1, limit1/25·all/mine/unassigned/overdue를 재현합니다. A/B/C를 분리합니다. | 200·정확한 반환·무쓰기·현재 권리 회수 보호, 동일 기준선 확보와 계측 상한을 확인합니다. |
| M1 | 총25건·동시1, 페이지1/25와 혼합 형식·미권한 항목을 포함합니다. | 페이지/요약 의미가 같고 중복 proof·SQL이 의도한 경계 안에서 줄었는지 확인합니다. |
| M2 | 총50건·동시1→2→5, 페이지1/25/50을 각각 측정합니다. | 단계별 지연·CPU·peak RSS·DB 대기 추이를 확인합니다. 한 번에 총량과 동시성을 함께 올리지 않습니다. |
| M3 | 총50건에서 동시10→20으로 올립니다. GET 전용 실행을 먼저 하고 기존 7/7/6 혼합 부하는 별도로 유지합니다. | 오류0, resource guard, 현재 권리·금액·fingerprint가 유지돼야 합니다. 혼합 부하에는 POST enqueue가 있어 GET 무쓰기 판정과 섞지 않습니다. |
| M4 | 총500건·페이지25·동시1→2→5를 먼저 측정합니다. | 정상 API로 생성한 자료의 DB·디스크 상한 준수, 첫/중간/마지막 페이지 정확성, 제한된 본문 처리량과 종료를 확인합니다. 결과를 본 뒤에만 더 큰 동시성을 계획합니다. |
| M5 | 기존 DWI-45의 50업무·365일·동시20×3wave와 rich profile을 각각 재측정합니다. | 원래 D01~D04 1초 목표와 rich 화면의 금액·모델·receipt·비어 있지 않은 비교를 따로 판정합니다. |
| M6 | 같은 소스의 로컬 생산 빌드에서 실제 브라우저를 측정합니다. | 최소 3건/25건, 최초 방문·warm·필터·권리 회수·취소를 포함하고 API 지연과 화면 완료를 연결합니다. |

이 표는 전체 Cartesian 조합을 자동 실행하는 지시가 아닙니다. 단계별 최소 진단으로 다음 단계의 비용을 계산하고 한도를 넘으면 중단 근거를 남깁니다. 일반 coverage의 skip은 성능 PASS가 아닙니다. 501번째 작업의 거부 계약은 별도 경계 검사로 유지합니다.

실제 PG helper는 `test/support/decision-workflow-postgres.ts:17~19, 28~32`에서 pool8·statement timeout15초·idle transaction timeout20초입니다. 동시20은 접수된 요청 수이며 SQL20개가 동시에 실행된다는 뜻이 아닙니다. PGlite 동시20 역시 DB의 실병렬 실행으로 표현하지 않습니다. timeout을 늘리거나 pool을 키워 원 목표에 맞춘 것으로 처리하지 않습니다.

## 6. 실행 중단과 보존

기존 `test/support/enterprise-test-storage-budget.mjs:4~9`의 누적120,000,000,000바이트·최소 디스크 여유16GiB·디스크 DB 최대8개/각512MiB와 서버 예약1GiB를 유지합니다. 이전 20/40/80GB 문구로 되돌리지 않습니다. 실행 전 잔여 공간·새 DB/출력 예상량·소유 PID/포트·최대 wall 시간·최대 Node/PG RSS·sampling/로그 상한을 등록합니다. CPU·RSS 한도는 아직 프로젝트의 확정 숫자가 아니므로 실행 전 로컬 가용량에 맞춰 정하고 결과와 함께 남깁니다. 한도가 비어 있으면 더 큰 단계로 진행하지 않습니다.

한 단계에서 timeout·OOM·DB 크기/보관 상한·정합성 실패가 생기면 새 요청 투입을 멈춥니다. 진행 중 요청을 관찰하고 소유한 client/pool/server만 정상 종료하며 close·설정 복원 결과를 기록합니다. 기존 보관본·다른 서버·다른 Agent의 실행을 삭제하거나 종료하지 않습니다. 실패한 실행이 정상 종료 증거를 남기지 못하면 정상 종료 PASS로 바꾸지 않습니다. 준비가 오래 걸린다는 이유로 typed fixture를 임의 SQL 복제로 대체하지 않습니다.

## 7. 회귀 수용과 되돌리기

다음은 향후 구현 단계의 수용 제안입니다. 현재 통과를 주장하지 않습니다.

1. **의미 보존이 선행 조건입니다.** 동일 fixture에서 항목 ID/순서·필터·summary·cursor·링크·가용성·금액·근거 pin·fingerprint가 baseline과 같아야 합니다. 동적 시각 필드를 비교에서 제외할 때는 제외 목록과 이유를 고정합니다. GET의 감사·개정·receipt·fact 수 불변뿐 아니라 read-only transaction과 금지 쓰기 계수도 확인합니다. 읽고 다시 지우는 동작을 개수 불변만으로 허용하지 않습니다.
2. **현재 권리와 경합을 다시 확인합니다.** warm 뒤 membership/원천 권리·목적·보존기한·현재 head가 바뀐 경우 새 조회에 반영돼야 합니다. 두 snapshot 사이 변경, 다른 조직·모드·사용자, 변조·누락 본문, 실패 후 재시도, 종료 뒤 늦은 완료, 빈/마지막 페이지를 포함합니다. 기존 응답별 200/403/404 계약은 그대로 유지합니다. 홈의 권한 제한 결과가 200·빈 링크인 경우를 일괄403으로 바꾸지 않습니다.
3. **구조적 감소를 수치로 확인합니다.** 3건·두 snapshot에서 같은 measurement import는 동일 snapshot의 같은 scoped ID당 최대1회 실행을 후보 목표로 둡니다. 세 ID가 두 snapshot에서 모두 필요하면 최대6회입니다. 현재45회와 비교하는 실행 가설이며 전체 SQL·지연이 반드시39회분만큼 줄었다고 선계산하지 않습니다. 현재 기본안은 전체 투영·fingerprint를 보존하는 batch 최적화이므로 페이지 밖 평가 검증을 단순 생략한 것을 수용 조건으로 삼지 않습니다. 페이지/상세 분리를 후속 계약으로 채택할 때만 선택되지 않은 항목의 전체 평가 재현·원문 clone 감소를 실제 load 수와 처리 바이트로 확인합니다. 전체 요약·현재 권리 확인 비용은 별도 집계합니다.
4. **효과와 자원 회귀를 함께 봅니다.** 동일 조건 A 경로의 세 block 모두 정상이며 p50/p95와 CPU/peak RSS를 함께 제시합니다. 새 단기 기준으로 p95의 명확한 감소, peak RSS·batch CPU의 10% 초과 악화 없음, 같은 idle 조건의 세 warm block 뒤 지속적인 heap 증가 없음으로 후보를 비교하는 것을 제안합니다. 통계 변동 폭과 계측 오버헤드보다 작은 차이는 효과 미확정으로 남깁니다. 10%는 새 로컬 회귀 기준 제안이며 기존 목표를 대신하지 않습니다.
5. **원래 목표는 별도 유지합니다.** DWI-45 50업무·12개월·동시20의 D01~D04 warm p95≤1초, 공급망 혼합20의 summary≤2초/preview≤3초/enqueue≤2초를 각각 보고합니다. 홈만 빨라졌다고 다른 endpoint를 완료 처리하지 않습니다. 새 브라우저 잠정 목표는 로컬 생산 빌드·페이지25에서 필터 클릭→현재 목록 조작 가능 p95≤1.5초, 최초 방문→목록 조작 가능 p95≤2.5초를 제안합니다. 이 수치는 기존 합의나 검증 결과가 아니며 실행 환경·인증 경계를 고정한 후 채택합니다. 500건 탐색 결과를 기존50업무 목표의 대체 증거로 쓰지 않습니다.

회귀 근거 파일은 `test/integration/http/enterprise/decision-home.test.ts:17~131`, `decision-work-items.test.ts:195~398`, `supply-chain-persistence.test.ts`, `test/unit/infrastructure/db/readonly-query-snapshot.test.ts:7~188`, `readonly-fixed-proof-snapshot.test.ts:10~97`입니다. 기존 성능 시험은 `test/integration/performance/enterprise-decision-views.test.ts:33~40, 152~183, 186~259`와 `test/performance/token-supply-chain-benchmarks.ts`를 유지합니다. 구현이 바뀌는 경계에 필요한 반례를 추가하며, 이 설계 문서 작성에 시험 실행을 붙이지 않습니다.

후속 구현은 변경을 작은 단위로 분리하고 각 단위의 이전 소스·baseline·결과를 보관합니다. 권리/정합성 실패·지연/자원 회귀가 확인되면 해당 변경만 직전 검증본으로 되돌리고 같은 집중 회귀를 다시 실행합니다. 캐시 초기화나 process 재시작은 효과의 원인으로 기록하며, 보관 DB·스냅숏·원본 증거를 되돌리기 과정에서 지우지 않습니다. schema 변경이 필요하지 않은 단계에 migration을 묶지 않습니다.

## 8. 아직 확인하지 못한 내용

- 3201 실제 서버의 요청별 SQL·CPU·peak RSS, SQL별 실제 소요 시간·행/바이트는 없습니다.
- 생산 빌드의 동일 경로, 운영 PostgreSQL 실행계획·락·인덱스·network·TLS·실제 Clerk 성능은 확인하지 않았습니다.
- measurement import 재사용·페이지/상세 분리의 실제 절감과 두 snapshot 사이 변경 보호는 새 실행으로 검증해야 합니다.
- 25/500건, 충분한 warm 표본, 원인별 계측의 오버헤드, 부하 중 요청별 귀속은 새 실험이 필요합니다.
- DWI-45 full 목표와 공급망 혼합20의 원 성능 목표는 현재 미충족입니다. 과거 rich102와 공급망 최신 JSON은 현재 미커밋 소스의 통과 증거가 아닙니다.
- 실제 고객 연동·자료·운영 DB/환경 변경·push·배포는 이번 설계의 범위가 아닙니다. 2026-10-14에 성능을 UI/UX 완료 범위에서 제외한 결정도 이 문서로 소급 변경하지 않습니다.

## 9. 통합 초안의 두 번째 검토

`docs/design/DESIGN_enterprise-home-performance.md`의 2/6/7/8/10절을 읽었습니다. 전체 투영·fingerprint를 보존하는 기본안과 raw→proof→batch 순서는 측정 결과를 분리해 판단할 수 있습니다. 다음 사항을 최종본에 명확히 남기는 것을 권고합니다.

- 7.1절에 최신 공급망 보관 결과62~64초를 추가하고70~72초를 이전 이력으로 표시합니다. 두 결과 모두 현재 소스의 baseline이 아니며 실패 목표를 유지합니다.
- 7.3절의 최소100개 **완료 표본**은 실패 요청을 빼고100개를 채우라는 뜻으로 읽힐 수 있습니다. 사전에 정한 전체 요청 수, 완료·오류·timeout·취소 수를 함께 기록하고 오류/미완료가 있으면 성능 수용 PASS를 내지 않는다고 명시합니다.
- 동시1 뒤 바로20을 실행하기 전에2/5/10의 제한 단계와 중단 조건을 둡니다. 500건은 작업 총량 축이며365일 rich 자료500개와 같은 부하로 묶지 않습니다. 초과501건의 오류 검증은 별도 경계 검사로 둡니다.
- CPU·RSS·최대 wall·계측 출력량의 실행별 상한과 서버 예약1GiB를 실행 전에 고정합니다. 현재 문서의 디스크 상한만으로 메모리 폭주·긴 실행이 제한된다고 판단할 수 없습니다. 새 전역 숫자를 이 문서에서 승인할 필요는 없지만, 한도가 없으면 큰 단계로 올리지 않는 절차는 필요합니다.
- 7.2절의 SQL 시간은 pool 대기/driver 전체 시간/PG 서버 실행 시간을 구분합니다. 응답 JSON UTF-8 바이트와 실제 브라우저 전송 바이트, 동시 batch CPU와 순차 요청 CPU도 구분합니다. 상세 계측 오버헤드를 A/B로 확인합니다.
- 8절 HP-15는 상태·개수 동일성 외에 read-only 설정과 금지 쓰기0을 확인합니다. HP-06은 같은 snapshot에서 정상 진행 중인 동일 요청은 공유하고, close 뒤 늦은 완료는 거부하며, reset 뒤 새 호출은 다시 조회한다는 뜻으로 구체화합니다.
- 이 검토의 브라우저1.5/2.5초·자원10% 수치는 채택 전 제안입니다. 통합 문서가 새 목표를 확정하지 않는다면 기존 목표와 별도의 선택 후보로 남기거나 제외해도 됩니다. 어느 경우에도 사용자가 목록을 조작하기까지의 시간·자료 정확성은 측정합니다.

문서 독해 검토와 의미 보존 검토를 나눠 수행했습니다. 특히 SELECT와 callback, 실제 서버와 별도 재현, 실패와 미실행, 과거 목표와 새 제안을 구분했습니다. 이번 결과는 측정·검증 설계이며 성능 시험 통과나 제품 최적화 완료 보고가 아닙니다.
