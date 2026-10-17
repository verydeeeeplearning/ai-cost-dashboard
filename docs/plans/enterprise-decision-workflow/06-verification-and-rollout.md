# 검증·이행·운영 실행계획

[전체 구현계획](../PLAN_enterprise-decision-workflow-implementation.md)의 검증 계약입니다. 이 문서의 명령·기대 결과는 앞으로 실행할 계획입니다. 제품 시험을 이번 문서 작성에서 실행했다는 의미가 아닙니다.

## 1 검증 수준과 증거

| Gate | 적용 대상 | 실행 내용 | 완료 증거 |
| --- | --- | --- | --- |
| Q0 계획·계약 | 모든 작업 착수 | 설계/기존 기준 대조, 파일·API·권한·fixture·불변식 확정 | contract_ready 근거, 변경 전 baseline |
| Q1 국소 구현 | 계산·mapper·상태·UI | RED/GREEN, 독립 산술·금지 전이·상태 렌더링, 타입·변경 lint | 시험 파일·명령·expected/actual·SHA |
| Q2 저장·HTTP | 신규/수정 query/command | 실제 adapter와 HTTP boundary, 조직/mode·현재 접근·CAS·멱등·rollback | DB 상태 전후·request/receipt·오류 응답·비밀 제거 로그 |
| Q3 사용자 흐름 | 화면 단계 종료 | 실제 Next server에서 browser→API→DB→새로고침·다른 세션 | 행동·응답·저장·화면 캡처·console 오류·viewport |
| Q4 통합·운영 | DWI-42~46 |180+40 대사, 실제 PG 동시성, 성능·복원·접근성 | 기준별 실행 ID·합법 결과·복원 hash·성능 표 |
| Q5 최종 | DWI-47~48 |11공통 품질 명령, 현재 candidate 검토 문서 | 명령별 성공/실패/미실행, 사용자 확인·운영 상태 분리 |

단위 테스트의 동일 함수 호출 결과를 기대값으로 쓰지 않습니다. 산술은 독립된 식, 상태는 허용 전이 표, SQL은 쓰기 전후 row/참조/보존식, 브라우저는 실제 사용자 행동과 저장 결과로 검증합니다. 구현이 이미 조건을 만족하면 기존 회귀로 증명하며 형식적인 RED를 위해 코드를 깨지 않습니다.

## 2 시험 경로와 명령의 구체화

현재 시험 구조는 `test/unit/domain/enterprise`, `test/unit/application/enterprise`, `test/unit/presentation/enterprise`, `test/integration/http`, `test/integration/db/enterprise`, `test/integration/infrastructure`, `test/e2e/platform`을 사용합니다. 작업 카드의 제안 파일은 해당 책임의 위치를 설명합니다. 기존 같은 역할의 파일이 있으면 그 파일을 확장하고 원장에 실제 경로를 기록합니다.

| 대상 | 명령 예시 | 주의 |
| --- | --- | --- |
| 순수 계산 | `pnpm exec vitest run test/unit/domain/enterprise/decision-sensitivity-breakpoints.test.ts` | 제안 파일 생성 후 실행 |
| view·권한 | `pnpm exec vitest run test/unit/application/enterprise/decision-view-access.test.ts` | 현재 권한/파생값 반례 포함 |
| DB/HTTP | `pnpm exec vitest run <실제-작업-시험-파일>` | 실제 경로와 adapter를 증거에 기록; 운영 DB 사용 금지 |
| UI 국소 | `pnpm exec vitest run test/unit/presentation/enterprise/decision-workspace-screen.test.tsx` | jsdom 성공은 브라우저 성공과 별개 |
| 플랫폼 브라우저 | `pnpm exec playwright test --config playwright.platform.config.ts <실제-spec>` | 현재 config의 testMatch·서버·인증 fixture를 먼저 확인 |
| 타입/계층 | `pnpm typecheck`, `pnpm lint:arch` | 변경된 domain의 외부 import 금지 |
| 변경 파일 품질 | `pnpm exec eslint <변경-파일>`, `pnpm exec prettier --check <변경-파일>` | 최종 전체 lint/format gate를 대체하지 않음 |

고객 연결은 활성화하지 않습니다. 기존 플랫폼 시험의 인증 환경과 실제 고객 데이터 연동은 별개입니다. 플랫폼 자격증명이 준비되지 않았다면 해당 브라우저 시험을 명확히 미실행으로 기록하고 합성 도메인·HTTP·DB 구현을 계속합니다.

## 3 합성 fixture와 독립 산술

가상 국내 전자상거래 A의 상담·정책 검색·상품 콘텐츠를 사용합니다. seed·generatorVersion·fixed clock·조직/mode·source key·공개 snapshot hash·정책/engine을 기록합니다. 계층별 fixture가 다른 단가·기간을 몰래 사용하지 않도록 하나의 원천 생성기를 사용하되 기대값 oracle은 별도로 작성합니다.

| Fixture | 독립 기대값 | 책임 |
| --- | --- | --- |
| OR01 기준 비용 | Q=100,000/월,36개월. 현행396,000,000; 개선305,400,000; GPU340,400,000원 | DWI-16 |
| OR02 범위 | 현행360,000,000~432,000,000; 개선269,400,000~359,400,000; GPU285,800,000~413,000,000원 | DWI-15·19 |
| OR03 차이·교차 | 개선−현행=−90,600,000원, 개선−GPU=−35,000,000원. 첫 교차215,000,000/1,800건/월 | DWI-20 |
| OR04 용량 계단 | Q150,000 GPU376,400,000. Q150,001 GPU452,400,720/API431,402,520원. 다음 교차291,000,000/1,800건/월 | DWI-20 |
| OR05 워터폴 |9,000,000+2,000,000+400,000+300,000−700,000=11,000,000원. 누락 기여는 같은 차이의 residual | DWI-18 |
| OR06 품질 |960/1000=96%,955/1000=95.5%,GPU null. 예시95% 대비+1.0%p/+0.5%p/null | DWI-19 |
| OR07 배부 |60+30+미배부10=100, 공유 원천은 조합에서1회 | DWI-09·36 |
| OR08 대사 |100건 추정 후60건 확정이면 해당60건만 교체, 미확정40건 추정 유지 | DWI-17 |
| OR09 요금 경계 | 고정 tariff A/B의 효력 경계와 시간대별 kWh를 구간별로 계산 | DWI-13 |
| OR10 멱등·고정 | 동일 source10회=논리 사건1회. 정정 후 이전 evaluation/hash/승인 금액 동일 | DWI-07·08·27 |

OR01~06의 원가는 계산 검증용 가상 값입니다. 실제 GPU 견적·KEPCO 요금·임금 통계라고 표시하지 않습니다. 실제 공개 연결 시험은 출처·효력·권리·단위가 확인된 별도 fixture를 사용합니다. OR09도 순수 산술 요금 fixture와 실제 고정 공공 요금 fixture를 구분합니다.

추가 반례에는 음수 credit,0수요,분모0,겹치는 기간,윤일/월말,Asia/Seoul 날짜 경계,원통화 혼합,빈 환율,큰 Decimal,부담 포함 임금,전력 포함 임대,부분 비용,권한 회수를 포함합니다. 허용된0과 unknown을 구분하고 음수 금액을 무조건 잘못된 자료로 처리하지 않습니다.

## 4 실제 브라우저 여정

이 계획의 ID는 DWJ01~08입니다. [상세 설계06](../../design/enterprise-decision-backend/06-demo-verification-and-delivery.md)의 J01~08에 대응하며 과거 브라우저 J01~J10과 별도 실행입니다.

| ID | 시작·변화 | 실제 행동 | 끝에서 확인할 것 |
| --- | --- | --- | --- |
| DWJ01 | 상담 수요·모델 구성 변화 | 자동 공급→D01→D02 G01~05→고정→D03 선택→D04 | 같은 평가/근거, 선택과 실행 분리, 새로고침 유지 |
| DWJ02 | GPU 비용 유리·품질 없음 | 품질 미확인 확인→검증 계획→합성 품질 개정→새 평가 | 이전 결과 불변, 품질 도착 전 통과 없음 |
| DWJ03 | 계약 갱신·중복 운영·잔여 의무 | 기한 안건→계약/G06→고정→승인→예산 링크 | 총비용/승인 한도/지급 구분, P06 양수 경로 |
| DWJ04 | 두 안건이 동일 GPU·인력 공유 | X01 기반 포함 확인→조합 비교→제약→선택 | 공유 원천1회·용량 충돌·전역 최적 주장 없음 |
| DWJ05 | 청구 지연·일부 정정 | 마지막 결과→partial/지연→정정 도착→영향 안건 | 추정/청구 이중 합산 없음, 과거 hash 보존 |
| DWJ06 | 검토 도중 계약 접근 회수 | 화면·tooltip·detail·CSV·cache hit 재조회 | 금액/차액/순위 제한, 존재 정보·원문 누출 없음 |
| DWJ07 | 승인 후 실행 지연·부분 적용·롤백 | D04 확인→실행 증거→cohort 비교→재검토 | 예정·적용·관측·성과 구분, 인과 단정 없음 |
| DWJ08 | 상품 매출·환불 합성 사건 | X02 G10→가격 시나리오→관측 비교 | 가정/관측·환불·단위·합성 표시 일치 |

각 여정은 최소 정상 흐름과 하나 이상의 실패/제한 흐름을 포함합니다. 해당 상태를 단지 fixture를 바꿔 찍은 스크린샷으로 대체하지 않고 실제 요청과 저장 결과를 연결합니다. 사용자 결정이 없는 자동 구매·계약·지급·외부 메시지 전송은 만들지 않습니다.

## 5 40+180 기준의 대사 규칙

[DBE40 연결표](acceptance-map.csv)는 설계의 시험 입력·기대 결과를 그대로 보존하고 각각 주 책임 작업1개를 지정합니다. DWI-42는 전체 대사, DWI-47은 최종 gate 책임입니다. 주 작업 통과 뒤 다른 출력·브라우저에서 반례가 발견되면 기준은 다시 fail입니다.

[기존180 대사표](existing-acceptance-map.csv)는 기존 기준의 `primary_execution_task`를 새 작업의 `existing_tasks`와 연결한 후보 목록입니다. 이 관계만으로 모든 기존 criterion의 구현 책임이 확정되거나 충족됐다고 판정하지 않습니다. DWI-42에서 각 원문을 읽고 현재 시험·oracle·관련 후속 작업을 확정합니다. 후보가 여러 개면 하나의 주 시험 담당을 지정하고 나머지는 지원 시험으로 기록합니다.

기존 원장의 status·과거 evidence는 수정하지 않습니다. 새 실행 원장에 `criterion_id, source, current_sha, test_file, test_name, fixture, expected, actual, run_id, status, limitation`을 기록합니다. 기존180과 신규40을 함께 관리하되 같은 시험이 여러 기준을 입증하는 경우 실제 assertion과 근거를 각각 명시합니다.

## 6 실제 PostgreSQL·복원·성능

동시성은 서로 다른 connection과 명시적인 시작 barrier로 재현합니다. 동일 예산에 동시에 배정하는 요청, 같은 job lease를 회수하는 worker, stale generation의 결과 발행, 같은 원천 batch 재전송, 권한 회수 뒤 replay를 포함합니다. 합법적인 결과·row 수·잔액·audit·receipt를 확인합니다. sleep의 운이나 낮은 동시성으로 우연히 성공한 결과는 근거가 아닙니다.

복원은 운영 DB가 아닌 격리된 복제본에서 수행합니다. old snapshot과 새 스키마 reader, 불변 평가, 참조 hash, 권한, 멱등 receipt, 만료 lease를 확인합니다. 복원 후 동일 명령을 재전송해 업무 사건이 중복되지 않는지 시험합니다. 원본 백업·기존 로그를 보존하며 새 fixture·복원본의 크기도 저장 예산에 넣습니다.

성능의 초기 제안 조건은 합성50업무·12개월 일별 집계·동시20조회입니다. warm p95≤1초, preview5초 목표를 측정하며 실제 서버/DB/Node 버전·cold/warm·표본 수·query 수·payload·오류율을 함께 기록합니다. 목표 미달은 query/index/projection/계산량 제한으로 개선하고 결과를 현재 고객 SLA로 일반화하지 않습니다. 최대 대안·지점·기간·동시 job·재시도 횟수는 실제 계측 후 계약에 고정합니다.

## 7 공통 품질 명령과 현재 남은 결과

명령 정의의 원본은 [package.json](../../../package.json)입니다. 변경 영역의 국소 시험 후 아래 전체 gate를 수행합니다.

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm lint:arch
pnpm db:check
pnpm test:coverage
pnpm test:e2e
pnpm test:e2e:platform
pnpm check:static
pnpm build
pnpm audit --prod
```

기존 전체 시험은8,245 PASS/48 skip이었지만 application 분기87.32%와 infrastructure79.37%가 각각90%·80% 기준에 못 미쳤습니다. 이는 [재개 기록](../../operations/enterprise-ai-economics/resume-20261010/README.md)의 당시 결과입니다. 새 코드에서는 현재 설정과 실제 결과를 다시 확인합니다. coverage 제외·기준 완화·의미 없는 assertion 추가로 통과시키지 않습니다.

최종 candidate에서 명령별 성공을 기록합니다. 파일 수·시험 수·skip 이유·빌드 종류·플랫폼 인증 조건이 다른 결과를 합쳐 하나의 전체 PASS로 만들지 않습니다. 기존 webpack 격리 빌드와 컴포넌트 harness 성공은 최신 일반 build/Next E2E 성공과 구분합니다.

## 8 저장 예산과 사용자 환경 보호

2026-10-11 사용자가 전체 구현·검증을 위해 저장 상한 16GiB를 승인했습니다. 현재 [시험 저장 guard](../../../test/support/enterprise-test-storage-budget.mjs)는 총16GiB·여유16GiB·개별fixture512MiB·fixture수8 기준을 둡니다. 실제 전체 보존 영역·활성 예약은 현재 운영 실행기와 대조합니다. 기본 guard 경로 하나만 재서 전체 예약을 충족했다고 주장하지 않습니다. 승인과 적용 기록은 [전체 진행 기록](../../operations/enterprise-decision-workflow/full-delivery-20261011/ACTIVE.md)을 따릅니다.

실행 전에는 현재 보존 바이트, 다른 실행의 예약, 이번 최대 증가분, 사용자 서버의 예상 증가분, 가용 디스크를 기록합니다. 계획 작성 당시에는 약7.62GB에1GiB 빌드 예약+320MiB 사용자 증가 예약을 합하면 당시 8GiB 상한을 넘어 전체 빌드를 보류했습니다. 최신 16GiB 승인 뒤에는 보존 자료를 그대로 둔 채 필요한 예약과 여유를 확인하고 전체 검증을 수행합니다.

후속 구현 때 예산이 부족하면 새 대용량 시험을 시작하지 않고 제한 사유를 기록합니다. 가능한 저용량 국소 검증·코드·문서 작업은 계속합니다. 기존 자료 삭제, 계산 경로 밖으로 옮겨 집계 회피, 기존 스냅숏 수정, 상한 임의 증가는 하지 않습니다. 추가 공간/상한 결정이 실제로 필요해지면 필요한 예약량과 보존 조건을 갖춘 구체적 요청으로 다룹니다.

사용자 서버3192 PID14192,3193 PID70116은 직전 기록입니다. PID는 재사용될 수 있으므로 매 실행 전에 포트·프로세스 소유를 확인합니다. 이 서버를 종료·재시작하거나 임의로 최신 코드 검증에 사용하지 않습니다. 검증 서버는 자신의 실행 ID·포트·PID를 기록하고 해당 프로세스만 종료합니다. 과거 로그·스크린샷은 정리하지 않습니다.

## 9 단계별 전환과 복원

| 단계 | 전환 조건 | 실패 시 동작 |
| --- | --- | --- |
| 새 DTO/query 추가 | 기존 명령·reader 회귀 통과 | 기존 화면 경로 유지; 새 query의 범위만 수정 |
| 합성 자동 feed 연결 | 재전송·정정·매핑·모드 격리 통과 | 마지막 허용 결과/지연 안내, batch 재시도; 기존 사실 삭제 없음 |
| D02→D01 연결 | 실제 Next 첫 여정·현재 접근 통과 | 해당 route 전환을 이전 경로로 복원; 고정 저장 자료 유지 |
| D03/D04 연결 | 선택/승인/실행 경계·P06 통과 | 신규 action 노출 중지, 기존 reader로 기록 조회 |
| legacy 제거 | 대체·소비자0·URL·replay·출력 회귀 | 제거 commit 국소 revert, 새 업무 사건 삭제 없음 |
| 로컬 DB 추가형 이행 | old/new reader·복원·재전송 통과 | 이행 중단, 격리 복제본으로 원인 확인; 운영 역이행 자동 실행 없음 |
| 운영 반영 | 사용자 명시 지시와 검토 가능한 commit/이행/복원 증거 | 승인 범위 내 운영 절차 적용; 미승인 변경은 수행하지 않음 |

전환 flag가 필요하면 현재 로컬 구성 패턴 안에서 추가하고 기본값·scope·rollback 방법을 문서화합니다. 실제 고객 연결 flag와 UI 전환 flag를 합치지 않습니다. 운영 환경 변수 변경은 별도 승인 범위입니다.

## 10 위험·반례·책임

| 위험 | 조기 확인할 반례 | 완화 작업 |
| --- | --- | --- |
| 연동 절감을 수동 운영으로 떠넘김 | 매일 upload/ID 입력이 있어야 다음 기간 갱신 | DWI-05~10·23·26 |
| 공개 추정이 실제 고객 사실로 보임 | 공개 단가×합성 사용량 또는 공개 임금을 observed로 표시 | DWI-06·11~15·39 |
| 국내 전기료 조건/기간 오류 | 산업용 일괄 적용·효력 소급·임대 전력 중복 | DWI-13 |
| 화면·검토·CSV 계산이 서로 다름 | 서로 다른 evaluation으로 만든 같은 안건 출력 | DWI-16·22·27·39 |
| partial/unknown을 저렴한 값으로 순위화 | 품질 없음·일부 비용만 확인한 GPU가 전체 최적 | DWI-02·15·16·19 |
| 그래프가 잘못된 확신을 줌 | 계단을 직선화·단일교차 강제·워터폴 인과 확정 | DWI-18·20·41 |
| 선택이 승인/실행으로 승격 | 선택1회 후 예산·계약·실행 완료 자동 생성 | DWI-28~35 |
| 권한이 파생값/캐시에서 누출 | 원가를 가린 뒤 차액·순위·tooltip에 남음 | DWI-03·39·44 |
| legacy 정리가 이력 재현을 깨뜨림 | old reader 제거 후 과거 고정 결과/URL 실패 | DWI-01·38·40·46 |
| 전체 검증을 못 했는데 완료로 보고 | 저장 한도 초과·미실행PG·harness를 전체E2E로 집계 | DWI-42~48 |

## 11 실행 증거 형식과 완료 보고

작업별 소형 요약의 제안 형식은 다음과 같습니다. 실제 evidence schema를 아직 구현했다는 의미는 아닙니다.

```json
{
  "taskId": "DWI-23",
  "status": "planned",
  "candidateSha": null,
  "runId": null,
  "fixture": {
    "generatorVersion": null,
    "seed": null,
    "dataMode": "demo",
    "syntheticDependency": true
  },
  "checks": [],
  "criteria": [],
  "artifacts": [],
  "limitations": ["아직 구현·제품 검증을 실행하지 않았습니다."],
  "customerConnection": "held",
  "productionRelease": "not_requested"
}
```

실행 후 checks에는 명령·시작/종료·exit·test 파일/이름·expected/actual·SHA·log hash를 넣습니다. artifacts에는 상대경로·보존 바이트·생성 주체를 기록합니다. 스크린샷만 있고 API/저장 근거가 없으면 해당 여정의 저장 완료를 입증하지 못합니다.

최종 보고는 구현 범위, Main 재사용/제거 목록, 계산·권한·저장 검증, 실제 브라우저 여정, 전체 기준 대사, 미완료·보류, 복원 방법을 제공합니다. 로컬 구현 완료, 사용자 화면 확인, 운영 배포 완료, 실제 고객 연결 완료는 각각의 증거와 날짜로 구분합니다.
