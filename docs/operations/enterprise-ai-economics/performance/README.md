# 규모 평가 성능과 고정 엔진 보존

최종 `95fe799e6dd1df97f220770cea85ada3b581120b59c059346b5ce0127b5a7968` 엔진에서 아래 합성 규모의 순수 평가가 통과했다. Windows/Node22.20.0, Core Ultra9 185H, 논리 CPU22, 메모리33.8GB이며 외부 API와 SQL 호출은 각각0이다.

| 평가 | 최초 평가 | warm p50 | warm p95 | 기준 |
| --- | ---: | ---: | ---: | ---: |
| TC1,000행·50업무·20선택 ID | 151.707ms | 88.248ms | 109.910ms | p95≤300ms |
| Portfolio100업무·30안건·90대안·24개월·20,000원천행 | 153.133ms | 107.687ms | 135.371ms | p95≤2,000ms |

각 평가를 최초1회와 warm30회 실행했다. TC를 먼저 측정하고 Portfolio의 고정 자료를 준비한 뒤 그 평가를 측정했다. 모듈 수입·fixture 준비·사후 동등성 검사는 타이머 밖이다. `coldMs`는 첫 평가의 경과 시간이며 프로세스 기동·DB·HTTP cold start는 아니다. 모든 반복의 문서 전체가 최초 결과와 같아야 한다. 원본30표본별 경과 시간·heap/RSS·응답 크기와 CPU/Node/기준을 [최종 결과](optimized-node-hasher-green.json)에 보존했다.

TC의20개 option은 선택 ID이며20개 실제 공급가격·Goodput 평가를 의미하지 않는다. Portfolio는30안건의90대안 중30개 선택을 평가한다. 전체 최적 조합 검색, DB·HTTP·현재권한 조회·대량 수입·목록 페이지·브라우저/네트워크의 성능과 전체 E08-5는 별도 미검증이다. 데이터는 demo 합성이며 실제 고객의 실측/계약/승인 성능이 아니다.

RED에서는 기존 JavaScript SHA256으로 TC p95747.38ms, Portfolio2,564.65ms였다. 당시 전체 coverage가 동시에 실행됐다. 분리 재측정은601.32/1,623.60ms였다. Node 표준 SHA256만 교체했을 때469.32/1,684.40ms로 TC는 계속 미달했다. 프로파일을 포함한 추가 측정도 TC342.37ms로 실패했다. [CPU 요약](node-profile-summary.json)은 fixture 준비·동등성 검사·두 평가의 반복을 포함한 전체 프로세스이며 `assertEnterprisePeriod` 자체 샘플37.1초와 날짜 parts 계산의 병목을 확인했다.

서버 구성과 Portfolio strict 복원은 `NodeSha256Hasher`를 사용한다. 표준 벡터·UTF-8·BOM/원문·버퍼 부분 범위·블록 경계·100만 문자에서 기존 브라우저 해시와 같은 값을 검증했다. 기간 검증은 최대128개의 유효 IANA 이름만 재사용하고 날짜 인식은 최대128개의 formatter를 재사용한다. 날짜·기간·자정·금액·현재 역할과 이용권은 계속 확인한다. 금액·완결성·분모는 보관 엔진의 계산 결과와 같고 Portfolio의 문서 전체 hash도 최적화 전과 동일하다.

순수 엔진 source identity 변경 전에 `a57e3c...`의49개 원문·생성기·manifest와 독립 실행 bundle을 append-only 보관했다. [보관 절차](../tca-engine-artifact.md)의 유한 registry는 engine/policy/schema/artifact를 정확히 선택한다. 과거 골든 전체 JSON과 실제 SQL 문서/입력해시/결과해시/지문을 복원하며 과거 아티팩트의 새 저장은 거부한다. 알 수 없는 버전이나 artifact는 최신 엔진으로 대체하지 않는다. 운영 DB는 변경하지 않았다.

최적화의 최초 실험 `1e56cfb8...` 원문도 `optimized-node-hasher-prototype-green.json`에 보존했다. 직렬화 DTO가 보관 hash도 표현하도록 최종 타입 계약을 확정한 source identity는 위의 `95fe799e...`이며 최종 결과를 다시 측정했다. 이전 중간 실험 hash는 실행 실험의 이력이고 등록된 제품 아티팩트는 현재95fe와 보관a57이다.

[자료 manifest](evidence-manifest.json)는 계측 JSON의 raw bytes SHA256을 기록한다. 최초 `local-scaled-evaluations.json`과 `javascript-hasher-concurrent-red.json`은 같은 원본의 보존본이다. 계측 원문은 자동 서식에서 좁게 제외하며 제품 소스·시험 기준은 그대로 검사한다.

재현 명령은 `node --conditions=react-server --import tsx test/performance/enterprise-benchmarks.ts`다. `ENTERPRISE_BENCHMARK_HASHER=node|javascript`, `ENTERPRISE_BENCHMARK_REPORT`, `ENTERPRISE_BENCHMARK_CONCURRENT_WORK`로 어댑터·출력 위치·동시 실행 조건을 명시할 수 있다.

최종95fe 엔진의 생산 빌드 후 fresh disk PGlite와 mock identity를 사용하는 실제 Chromium 서버 흐름9개도 PASS했다(2026-10-07T17:41:07.581Z 시작,39.311초). TC 고정·재방문·취소·CSV·지문409·역할별 금액 마스킹·read/process 회수, 측정 preview/검증/확정/CAS 정정, Economic replay·권리 복원, 서버503/감사 rollback 후 같은 키 재시도, 철회 자료의 과거 조회 및 비회원404를 확인했다. [서버 브라우저 manifest](server-browser-manifest.json)는23개 runner JSON·HTTP 증거·스크린샷의 원본 byte SHA256을 기록한다. 이9개 흐름은 전11화면의 서버 연결과 실제 Clerk/고객 검증을 대신하지 않는다. 전용3183 서버는 자신의 검증 후 종료했다.
