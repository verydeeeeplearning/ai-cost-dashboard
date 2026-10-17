# DWI-45 현재 성능 실측 준비

DWI-45는 in_progress입니다. 목표는 제안 부하 50업무·12개월 일별 집계·동시 20조회에서 D01~D04 warm p95 1초 이내입니다. 고객 SLA로 주장하지 않으며 목표나 한도를 완화하지 않습니다.

정상 typed fixture는 각 native service의 고유 외부 key·usage/billing daily 사실과 source mapping을 저장하고 automatic workflow를 고정합니다. 50업무의 청구 daily aggregate는 18,250개, constituent source 사실은 36,500개입니다. ingest 500개 한도는 batch 분할로 지키며 각 업무의 연간 source 후보 730개는 1,001 조회 한도 안에 있습니다. 임의 SQL 복제나 기존 두 업무의 월별 자료를 50업무로 재표기하지 않습니다.

smoke03은 billing-only 자료가 원가 분류를 확정하지 못해 line0과 automatic freeze409로 거부됐습니다. decisionFactBillingCategory가 요구하는 동일 기간·serviceKey·provenance의 usage 한 개를 정상 자료로 보완했습니다. 이 실패는 fixture 계약 실패이며 성능 p95 RED가 아닙니다. 과거 DB와 로그를 보존했습니다.

일반 coverage에서는 명시 benchmark 환경이 없어 미실행되며 이를 성능 PASS로 집계하지 않습니다. 별도 실제 PG smoke/full 명령과 결과 JSON을 보존합니다. cold 표기는 seed 이후 첫 GET이며 OS·DB cache flush를 뜻하지 않습니다. 실제 wall latency·payload bytes·Drizzle logged SQL과 RO cache 진단을 구분합니다. raw begin/commit을 계측한 것으로 확대하지 않습니다.

light fixture는 D02 workspace에 fixed daily TCA를 제공하지만 모델·receipt가 없고 D04에는 선택만 있으며 실행/비교 목록이 없습니다. full50 p95가 통과해도 풍부한 검토 화면 목표 완료로 승격하지 않습니다. 정상 planning/approval/followup fixture의 모델·receipt·양수 승인/예약·nonempty comparison을 별도 rich profile로 측정하고 병목을 개선합니다.

GET 전후 실제 감사·개정·receipt·facts 수가 같은지, warm 이후 현재 membership 회수에도 고정 금액이 노출되지 않는지, pagination 마지막 페이지와 unavailable/unknown 상태를 보존하는지 확인합니다. 실제 고객 호출·Clerk·브라우저 렌더·TLS/network는 이 factory profile의 범위가 아닙니다.

### 2026-10-12 수정 fixture의 실제 PG 부분 측정

- `dwi45-views-pg-smoke-05`는 정상 사용량·청구 730건을 수집했습니다. 서비스 생성 12.5초, 자료 수집 누적 14.4초, 첫 고정 평가·선택 저장 누적 225.5초를 확인했습니다.
- 이후 GET 측정이 10분 이상 이어져 root와 조율한 뒤 이 시험만 중단했습니다(exit 1). DB와 로그를 보존했고 fixture 연결 0을 확인했습니다. GET 완료·warm p95·목표 통과를 주장하지 않습니다.
- 저장된 365개 비용 항목은 각 사용량 의존 1개이며 reconciliation 입력은 없었습니다. 이 fixture에서 각 v2 reconciliation 전체 입력이 반복된다고 단정하지 않습니다. 현재 원천 재인가와 고정 snapshot 반복 검증은 별도 계측 대상입니다.
- `dwi45-rich-pg-baseline-07`에서는 모델·receipt, 양수 승인·예약, 고정 실행 비교가 있는 기존 정상 fixture를 순차 사용합니다. endpoint 시작·종료 시간, 실행 SQL 수, 반복 SQL 상위 서명과 RO cache hit/miss/reset을 출력합니다. 실제 고객·브라우저·Clerk 성능 검증과 구분합니다.

### 풍부한 검토 화면의 부분 baseline과 첫 최소 개선

`dwi45-rich-pg-baseline-07`은 정상 GET을 모두 측정했으나 조직 멤버십 제거 뒤 기존 404 계약을 403으로 기대한 시험 오류로 3건 실패했습니다. 정상 측정값은 raw 로그 SHA와 실패 조건을 함께 `DWI-45-rich-baseline-partial-result.json`에 보존했습니다. 전체 시험 PASS 또는 목표 완료로 집계하지 않습니다. SQL 수는 계측했지만 반복 SQL 서명은 최종 assertion 전에 메모리에만 있어 이번 baseline 결과에 포함하지 못했습니다.

첫 개선은 저장소가 실제로 생성하는 TCA 단순 SELECT의 명시 테이블 목록만 RO raw cache에 추가합니다. 고정 문서 파싱·산술 재현·현재 원천 권리와 목적 판단은 변경하지 않았습니다. `dwi45-tca-raw-cache-red-09`는 새 반례 1건 실패·기존 5건 통과, `dwi45-tca-raw-cache-green-10`은 6건 통과입니다. 동일 snapshot 실행 공유, 새 snapshot 재조회, 원본 DB 쓰기 경로 분리와 기존 매개변수·반환 복사·잠금/함수/실패 제외를 확인했습니다. format11·scoped lint12도 통과했습니다.

성능 개선 효과는 아직 확인하지 않았습니다. 다음 실제 PG 재측정은 권한 제거 뒤 404와 자료 미노출, 조회 무쓰기, endpoint별 반복 SQL·cache 통계를 함께 확인합니다. 50업무·12개월·동시20명의 최종 목표는 미검증입니다.

### 첫 raw-cache 실제 PG 회귀와 다음 고정 proof 재사용

`dwi45-rich-pg-cache-13`은 기존 정상 fixture 3건을 순차 실행해 163.82초에 통과했습니다. 정상 GET·조회 무쓰기·현재 멤버십 제거 뒤 404와 자료 미노출을 확인했습니다. 전체 측정값과 raw log SHA는 `DWI-45-rich-raw-cache-result.json`에 보존합니다. 실행 SQL 감소를 확인했지만 단일 환경·동시1·warm 3회 측정이므로 통계적 효과나 전체 성능 목표 완료를 주장하지 않습니다.

다음 최소 개선은 `getWorkflowById`와 TCA 평가 read의 고정 본문·참조 무결성 검증만 같은 명시 RO snapshot 안에서 공유합니다. 과거 evidence binding·고정 processing-rights pin·고정 원장/지원료/legacy 재현 경로를 확인했습니다. 현재 권리·목적·retention/시간 판단은 기존 애플리케이션 호출마다 남겨 둡니다. 쓰기 insert 검증과 일반 저장소는 passthrough입니다. 키에 전체 raw row와 본문을 포함하며 ID·주장 해시만 쓰지 않습니다. 반환 값은 복사하고 실패는 제거하며 종료·새 snapshot·세션/volatile SQL에서 공유하지 않습니다.

`dwi45-fixed-proof-red-14`는 새 helper 부재로 2건 실패했고 `dwi45-fixed-proof-green-15`는 기존 raw-cache 포함 8건 통과했습니다. 변조 본문과 세션 SQL 반례를 추가한 `dwi45-proof-unit-20`은 10건 통과, format19와 scoped lint18은 통과했습니다. 이 고정 proof 재사용의 실제 성능 효과는 아직 미검증입니다. 쓰기 준비 시간 225.5초를 이번 RO 변경으로 개선했다고 기록하지 않습니다.

### 고정 proof 부분 PG 측정과 actor raw 행 재사용

`dwi45-rich-pg-proof-21`은 108.71초에 종료했고 D03/P06 fixture 1건은 통과, D02/D04 2건은 공개 ECOS 권리 출처의 SPA fragment URL 검사로 setup에서 실패했습니다. B가 고정 불투명 문서 식별자로 수정한 시점과 모듈 로드 시점 차이가 있었으며 memo 결함이나 정상 GET 실패로 집계하지 않습니다. 원본 로그 SHA와 부분 측정을 `DWI-45-rich-proof-partial-result.json`에 보존합니다. D03 warm 3.6~4.0초, P06 warm 1.6~1.7초이며 목표에는 미달합니다.

추가 최소 변경은 같은 RO RR snapshot에서 actor raw SELECT 행만 재사용하는 것입니다. roles의 action별 판단과 새 snapshot의 재조회는 유지합니다. actor guard 성공을 memo하지 않습니다. RED24의 새 반례 실패 뒤 GREEN25에서 11건 통과했습니다. 실제 효과는 아직 미검증입니다.

### 현재 측정 상태

`dwi45-rich-pg-actor-27`은 실제 PG 3fixture를 순차 실행해 135.48초에 통과했습니다. 정상 조회, 현재 멤버십 제거 뒤 404·자료 미노출, 조회 무쓰기를 확인했고 각 결과에 raw SQL 및 고정 proof hit/miss와 반복 SQL 서명을 보존했습니다. 고정 hash·원천 권리·목적 검사와 금융 한도는 변경하지 않았습니다.

| endpoint | warm 3회 범위 | 실행 SQL/회 |
|---|---:|---:|
| D02 workspace | 663~704 ms | 303 |
| D02 분석 상태 | 1,352~1,546 ms | 594 |
| D02 저장 receipt | 317~324 ms | 130 |
| D03 고정 평가·현재 승인/예산 | 3,541~3,674 ms | 841 |
| P06 현재 명령 선택 옵션 | 1,593~1,688 ms | 192 |
| D04 고정 실행 비교 | 1,208~1,444 ms | 732 |

D03은 RO snapshot 15개와 고정 proof hit 200/miss 36, P06은 RO snapshot 2개와 proof hit 142/miss 6을 기록했습니다. raw SQL을 줄인 뒤에도 현재 source/evidence/provider graph의 반복 파싱·복사가 남을 가능성이 있어 다음 병목을 분리해야 합니다. raw metadata와 고정 무결성만 재사용하며 권한판정·snapshot 사이 검증을 합치지 않았습니다.

동시1·3회 warm 샘플이며 50업무·12개월·동시20의 최종 p95 시험은 실행하지 않았습니다. 세 독립 fixture는 실측 환경과 한계가 있는 정상 검토 회귀이며 성능 목표 완료가 아닙니다. 다른 담당 source 작업이 측정 사이에 이어졌으므로 전후 숫자를 통계적 인과 효과로 해석하지 않습니다. seed 준비225.5초도 별도 미해소 비용입니다.

### 고정 hydration 추가 checkpoint

공급 revision의 schema/hash decode와 측정 dataset의 고정 definition 대사만 명시 RO snapshot에 한정해 재사용합니다. 공급 현재 offering head와 owner/parent/proof 호출, dataset 현재 head와 모든 consumer 현재 접근은 밖에 남겨 둡니다. RED30/31을 확인한 뒤 GREEN32에서 4파일 21건, format33·scoped lint34가 통과했습니다. source는 root Next 검증을 위해 고정했습니다. 새 실제 PG와 seed1service 준비 비용 측정은 브라우저 종료 뒤 실행하며 이 변경의 성능 효과는 미확정입니다.

### 정상 자료 준비의 분리 실측

`dwi45-seed-one-pg-38`은 실제 PG 1업무·365일의 정상 명령 준비를 202.87초 시험 시간에 통과했습니다. 자료 준비 자체는 189.89초/167,221 SQL이며 730개 사용량·청구 fact를 정상 저장했습니다. 조회 GET은 수행하지 않았습니다.

| 준비 단계 | 시간 | 실행 SQL |
|---|---:|---:|
| 서비스 생성 | 누적 10.82초 | 별도 단계 누적 |
| 730fact 수집 | 누적 12.42초 | 별도 단계 누적 |
| case 생성 | 0.10초 | 42 |
| 자동 workflow 고정 | 101.48초 | 89,244 |
| 개별 선택 저장 | 15.04초 | 14,044 |
| 검토 조건 저장 | 0.04초 | 20 |
| 검토 신호 저장 | 60.81초 | 61,939 |

반복 SQL은 fact identity/parent 조회 104,390회, 고정 mapping revision 조회 27,766회, 기존 billing materialization 포함 검사 22,995회입니다. 단순 수집보다 고정 자료·원장 재현을 반복하는 준비/신호 검증 경로가 병목입니다. 자료·로그·DB는 보존했고 fixture 연결은 종료했습니다. 이 시험은 GET p95 또는 50업무 목표 통과를 뜻하지 않습니다.

정적 대사에서 TCA fact 입력 validate는 같은 main/history fact와 같은 mapping revision을 비용 항목마다 다시 조회하며, input snapshot getByLedger 뒤 requiredReferences에서도 전체 validate를 다시 호출합니다. 후속 개선 후보는 단일 validate 호출 안의 조회만 재사용하면서 각 ref의 hash/recordId/ingestedAt 검사를 매번 유지하는 것입니다. 쓰기 snapshot 전체 cache를 도입하거나 현재 원천 권리·목적·시각 검사를 합치지 않습니다. 이 후보를 단일 validate 호출의 fact/mapping 조회에 적용했습니다. RED39는 중복 fact 조회 6회가 기대 3회와 달라 실패했으며, GREEN40은 관련 3파일 29건을 통과했습니다. hash·recordId·항목 시각 불일치는 재사용된 조회 결과에서도 거부하고, 다음 validate 호출은 다시 조회합니다. format41/lint42를 통과한 뒤 실제 PG seed43에서 준비 비용을 재측정합니다. 결과가 나오기 전에는 성능 개선으로 집계하지 않습니다.


### 단일 validate 조회 재사용 후 실제 PG 준비 측정 (seed43)

`dwi45-seed-one-dedup-pg-43`은 1업무·365일·730fact를 정상 저장하고 고정 평가·선택·검토 신호를 준비하는 시험을 187.12초에 통과했습니다. 준비 자체는 173.51초/134,749 SQL입니다. 이전 seed38의 189.89초/167,221 SQL과 비교하면 SQL은 19.4%, 준비 시간은 8.6% 줄었습니다. 같은 단일 fixture의 순차 측정이며 통계적 p95 비교는 아닙니다.

자동 workflow 고정은 96.78초/72,097 SQL, 선택 저장은 11.66초/11,125 SQL, 검토 신호 저장은 52.85초/49,533 SQL입니다. fact 조회 76,650회, mapping 조회 23,034회, billing materialization 포함 검사 22,995회가 남았습니다. 단일 호출 안의 중복 조회만으로 준비 병목을 충분히 해소하지 못했습니다. GET은 수행하지 않았으며 50업무·동시20·조회 p95 목표는 아직 미검증입니다. 원본 로그·결과 JSON·DB를 보존하고 연결을 종료했습니다.


### snapshot·참조 단일 조회 후 실제 PG 준비 측정 (seed52)

`dwi45-seed-one-batch-pg-52`은 같은 정상 1업무·365일·730fact 준비 시험을 156.70초에 통과했습니다. 준비 자체는 143.52초/108,349 SQL로, 직전 seed43 대비 시간 17.3%·SQL 19.6% 줄었습니다. 최초 seed38 대비 시간 24.4%·SQL 35.2% 줄었습니다. 순차 단일 측정이며 통계적 p95 비교는 아닙니다.

자동 평가 고정은 75.21초/56,697 SQL, 선택 저장은 10.31초/8,925 SQL, 검토 신호 저장은 46.36초/40,733 SQL입니다. fact 조회 59,130회, mapping 조회 18,642회, billing materialization 포함 검사 18,615회가 남았습니다. 정상 자료·고정 평가·선택·신호의 검증은 유지됐으며 원본 DB·로그·결과를 보존했습니다. GET p95는 측정하지 않았고 50업무 목표도 여전히 미검증입니다. 다음 후보는 단일 검증 호출의 fact 조회를 source별로 모아서 기존 행 파싱과 각 참조 검증을 유지하는 것입니다. 아직 이 후보는 적용하지 않았습니다.


### source별 fact batch 후 실제 PG 준비 측정 (seed63)

`dwi45-seed-one-fact-batch-pg-63`은 같은 1업무·365일·730fact 정상 준비 시험을 122.81초에 통과했습니다. 준비 자체는 107.98초/70,078 SQL로, 직전 seed52 대비 시간 24.8%·SQL 35.3% 줄었습니다. 최초 seed38 대비 시간 43.1%·SQL 58.1% 줄었습니다. 순차 단일 측정이며 조회 p95 측정은 아닙니다.

자동 고정 56.33초/35,561 SQL, 선택 저장 7.76초/5,644 SQL, 검토 신호 저장 31.55초/26,879 SQL입니다. mapping 조회 18,642회, billing 포함 검사 18,615회와 두 fact를 묶은 조회 18,615회가 남았습니다. 원장 reader가 각 비용 항목마다 native fact 입력 검증을 호출하는 구조가 다음 병목 후보입니다. 전체 원장 호출의 명시 검증 결과를 사용하는 최소 개선은 아직 적용하지 않았습니다. 고정 hash·자료 수·선택·검토 신호의 정상 경로 검증은 유지했고 원본 로그·DB를 보존한 뒤 연결을 종료했습니다. 50업무 및 GET p95 목표는 여전히 미검증입니다.


### 원장·청구 batch 결합 후 실제 PG 측정 (seed78·billing84)

`dwi45-seed-one-ledger-billing-pg-78`은 정상 1업무·365일·730fact 준비를 85.27초 시험 시간에 통과했습니다. 준비 자체는 69.55초/18,441 SQL로, seed63 대비 시간 35.6%·SQL 73.7% 줄었습니다. 최초 seed38 대비 시간 63.4%·SQL 89.0% 줄었습니다. 순차 진단이며 실측 시작 시 root의 짧은 DOM Node 시험이 겹쳤을 가능성을 별도 기록합니다. Next/build/다른 SQL은 겹치지 않았습니다. 이전 자료·로그·DB는 보존합니다.

자동 고정 33.54초/11,195 SQL, 선택 저장 3.49초/189 SQL, 검토 신호 저장 17.78초/5,059 SQL입니다. 현재 top SQL은 actor 조회 2,268회, 단일 fact 조회 2,190회, 고정 mapping 조회 1,534회입니다. 준비 비용이 아직 충분히 낮지 않아 50업무를 단순 배수로 준비하는 full 시험은 실행하지 않았습니다. 다음은 최신 GET warm p95와 SQL 분류를 먼저 측정합니다.

`dwi45-billing-line-batch-http-green-84`은 기존 30USD HTTP 시험의 정상 fixture를 실제 PG helper로 치환해 27.22초에 통과했습니다. 고정 청구 생성·Input7/Result3 실행·서버 CSV·200 조회를 확인했습니다. 원본 HTTP 시험 파일은 바꾸지 않았습니다. 이름 필터로 다른 16건은 실행하지 않았으므로 해당 기준의 통과로 집계하지 않습니다. pg의 동일 client 병렬 query deprecation 경고를 로그에 보존했습니다. 이 시험은 현재 전체 acceptance 또는 full50/p95 목표 완료를 뜻하지 않습니다.


### 동일 서비스 입력 조회의 매핑 원본 공유 (v11, 성능 미측정)

seed78에서 같은 source/serviceKey의 current mapping SELECT가 1,462회 남았습니다. `ReadDecisionServiceInputs.execute`의 한 조회 callback 안에서만 `(scope, sourceId, serviceKey)`별 조회 Promise를 공유합니다. 함수 안에는 쓰기가 없으며 현재 권리·종류·대상 검증과 두 번째 fresh snapshot은 그대로입니다. 다음 execute 호출, 다른 transaction/scope에는 공유하지 않습니다. 쓰기 transaction 전체 캐시를 추가하지 않았습니다.

RED87은 같은 호출 2회/두 호출 4회 조회가 각각 1회/2회 기대에 실패했습니다. GREEN88은 기본 3건을 통과했습니다. GREEN89의 새 다른 키 시험은 canonical 정렬 기대 오류로 실패했으며 record key로 기대 대상을 확인하도록 시험만 정정했습니다. 최종 GREEN92는 새 7건과 기존 fact/billing 반례를 포함해 4파일 30건을 통과했습니다. 매핑 부재·실패 뒤 재조회, 다음 호출·다른 조직·다른 키, 근거별 권리 회수를 확인했습니다. 이 단위 결과는 실제 PG 개선 수치나 p95 목표 통과를 뜻하지 않습니다. 최신 rich 실제 PG 조회는 root 슬롯 승인 뒤 실행합니다.


### rich95 실제 PG 조회와 다음 CPU 후보

`dwi45-rich-current-pg-95`은 3개 실제 PG fixture를 순차로 147.75초에 통과했습니다. warm3/동시1이며 workspace598~615ms/321SQL, status1491~1954ms/616SQL, receipt330~332ms/134SQL, D03 3698~3946ms/841SQL, P06 1532~1609ms/192SQL, D04 1039~1399ms/720SQL입니다. 모든 profile의 무쓰기와 현재 membership 회수 후404/no-canary를 확인했습니다. 첫 조회는 준비 직후이며 OS/DB cache를 비우지 않았습니다. 현재 full50/동시20/1초 목표는 미충족입니다.

D03은 snapshot15개에서 raw hit25,428/miss795, fixed proof hit3,728/miss156이고 reset은0입니다. 단순 raw SELECT 허용 목록 확대가 주요 해법이라고 볼 근거가 없습니다. status는 서로 다른 현재 조회와 모델 read/process를 대사하므로 snapshot을 합치지 않습니다. 다음 최소 CPU 후보는 같은 RO snapshot의 정확한 fact 행 decode/hash 대사만 공유하는 것입니다. 원천의 현재권리·scope·parent·retention·head 판단은 그대로이며 writable 저장소는 공유하지 않습니다. 공개 메서드는 기존 async 형식을 유지하고 내부 parse 호출 네 곳만 await합니다.

RED97은 같은 행의 decode4회가2회 기대에 실패했고 본문/hash 주장 변조 및 scope/고정열/시각 반례2건은 통과했습니다. RED96의 부분 실패는 잘못된 missingFields 입력과 sync/async 시험 대사 문제를 섞었으므로 제품 성능 결함의 정확한 RED는97로 기록합니다. GREEN98 5파일24건 통과는 CPU 경계·불변성 검증이며 실제 속도 향상이나 SQL 감소의 증거가 아닙니다. rich helper의 다음 개정은 동적 현재시각·권리를 제외한 explicit 고정 pin/body를 첫 조회와 warm조회에서 비교하고 누락 필드를 거부합니다. 이 보강은 rich95에 소급하지 않습니다.

full 시험의 현재 구성은50서비스/36,500facts/pool8/GET20동시×3wave이며 준비가 순차입니다. seed78의 단순50배는57.95분이어서20분 시험으로 준비를 끝낸다고 주장할 수 없습니다. 전체 준비의 SQL 문자열 배열 보존은 계측 자체의 메모리 부담이 될 수 있습니다. 다음 설계는 정상 명령 의미를 유지한 signature별 count 계측과 독립 서비스 bounded 준비를 먼저2서비스에서 측정하는 것입니다. 공유 source 수집 cursor는 순차 유지하고, 평가/선택/신호 단계의 서비스별 context·CAS·멱등 key를 분리해야 합니다. 병렬 준비를 제품 조회 성능으로 집계하지 않으며 root의 최종 gates/B SQL 뒤 별도 슬롯에서 검증합니다. 실제 full 시간/RSS는 아직 미측정입니다.


### rich102 실제 PG 고정 본문 대사 결과

`dwi45-rich-fact-core-pg-102`은 같은3개 rich fixture를145.79초에 통과했습니다. 새 explicit 평가/job/비교 pin과 첫 조회↔warm 고정 본문 동등성, 무쓰기, 현재 membership 회수404/no-sensitive-body를 확인했습니다. DB와 로그는 보존하고 모든 pool을 닫았습니다.

warm3/동시1 중앙값의95→102 비교는 workspace610.38→615.69ms, status1690.73→1329.09ms, receipt330.72→302.03ms, D03 3876.50→4831.68ms, P06 1564.16→1900.35ms, D04 1098.67→1138.71ms입니다. 기록된 Drizzle SQL 수는 각각321/616/134/841/192/720으로 이전과 같습니다. 직접 pool.query/control DB SQL까지의 전체 wire SQL 수를 뜻하지 않습니다. D03 warm 범위3566.87~5580.99ms와 P06 1883.14~2303.69ms는 증가·분산이 있어 전반적 개선을 주장하지 않습니다.

fact 순수 decode memo의 fixed-proof 수는 D02/D04에서 늘었지만 D03의3728hit/156miss는 이전과 같습니다. 두 실행은 별도 DB·시각이고95에는CPU time/peak RSS가 없어 독립 CPU 개선의 인과 효과를 확정할 수 없습니다. 1초 목표와full50/동시20은 미충족입니다. P3 raw execute 지연 완료/close 경계의 미실행 반례 초안과 counter/bounded2 준비 계획은102에 적용하지 않았습니다.


### v14 관계 SELECT 최소 묶음과 계측 보관 상한 (실제 효과 미측정)

대안 목록의 세 immutable child table을 같은 목록 호출의 scoped revision IDs로 묶었습니다. 2개 alternative의 관계 SELECT는6회에서3회로 줄며 개별 본문/현재 target/policy/component 원천 대사는 그대로입니다. 소형 단위49건과 scoped lint를 확인했으나 새 실제 PG SQL/GET 성능은 아직 실행하지 않았습니다. raw execute의 지연 완료/close 뒤 active 재검사도 이번 source에 포함했습니다.

C의 performance-query-counter6건과 고정 계약을 재사용해 기존 정상 load fixture·seed profile·full benchmark의 무제한 SQL 배열을 제거했습니다. 기록하는 것은 Drizzle logger callback 수이며 lifetime total과 reset 뒤 window total을 분리합니다. 보관은 signature512개/preview1024자이고 full normalized SQL digest를 유지합니다. total=retainedTotal+overflowStatementCount를 확인하며 overflow가 있으면 topIncomplete를 명시합니다. 보고용 top SQL 배열 형식은 유지하되 digest/previewTruncated와 불완전 여부를 추가했습니다. 매개변수는 수집하지 않습니다. 이 계측 메모리 상한은 실제 프로세스 RSS나 PG 성능의 개선 측정이 아닙니다.

bounded2 정상 준비는 아직 미실행 draft입니다. source cursor/mapping은 순차, 이후 서비스별 독립 context/CAS/key의 정상 평가·선택·신호 준비만 bounded worker로 실행하는 계획이며 root의 구현/SQL 순서 조율을 따릅니다. full50/동시20/1초 목표는 계속 미완료입니다.
