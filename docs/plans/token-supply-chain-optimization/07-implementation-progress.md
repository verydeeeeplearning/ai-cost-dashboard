# 최적화 설계 구현 진행

2026-10-13 사용자가 계획 기반 구현을 승인했습니다. 원장은 새 24개 작업만 추적하며 기존 55개/180개·48 DWI의 완료와 보류 기록은 유지합니다.

사용자의 최신 지시는 “성능같이 안되는 영역들은 이제 그만하자 더이상 수정 못할것 같아”입니다. 이에 따라 성능 추가 최적화·반복 측정과 새 보강 범위 확대를 중단하고, 현재 구현의 필수 검증과 인수인계만 계속합니다. [확인한 한계](11-known-limitations.md)의 p95 목표 FAIL과 A029/A030의 일부 구현·양성 증거 부족을 유지합니다. 이 결정은 해당 기준의 완료·retired 전환이나 인수 면제가 아닙니다.

## 현재 구현과 증거

| 작업 | 현재 상태 | 로컬 증거와 남은 검증 |
| --- | --- | --- |
| I01 | implemented_local | 06 결정·기준선과 72개 계산 원문을 고정했습니다. 현재 공급망 SHA는 e77b60…입니다. 이전 6e7e61의 72개 원raw·독립 bundle8d7365…·재현 fixture f204…와 기존 f0536f 등5핀/그 이전4 legacy를 보존했습니다. 6e7 보존/기존5핀 2파일14시험이 통과했습니다. 전체 최종 gate는 진행합니다. |
| I02 | implemented_local | AA 가격·median·ECI/CI·METR 원문과 v3 reader/Main·PUBLIC을 연결했습니다. 국소91시험·slot/v3 회귀62시험에 이어 실제 Next a79d/browser1dba의4시험이 통과했습니다. Main/PUBLIC의 METR 패널·원값·지표 의미·읽기 전용과390px 스크린샷을 확인했습니다. 기업 성공·API 지연·원가 점수로 바꾸지 않으며 공개 이용 권리는 미확인입니다. 후속 Main CSS·TC 변경 전 증거입니다. |
| I03 | implemented_local | 기존 requirement 명령의 명시 공급 조건과 네 적격 축, old strict를 연결했습니다. 국소 회귀36개·선택 HTTP 저장1개와 실제 세 업무 정의/요구 등록이 통과했습니다. 고객 fixture를 실제 고객 검증으로 표시하지 않으며 전체 역할/scope 조합은 추가 확인 대상입니다. |
| I04 | implemented_local | 등록 원천·현재권리·정의/구성/집단/기간·QA/SLO cutoff/통과율·시도 한도·표본/누락 대사를 연결했습니다. 등록 결과/접근/codec의 통과 하위 파일과 fixed-result integrity를 원장에 연결했습니다. 당시 mixed green07의 job schema2실패는 보존합니다. producer 구현과 A020 고정/검토 consumer 확인은 별개입니다. |
| I05 | implemented_local | fact v1 원문을 유지하는 최소 관측 packet입니다. 집계-only·선택 상세·중복/정정·scope·부분집합/coverage의 신규17개 및 국소6파일47개 회귀가 통과했습니다. attribution 부족만으로 확인된 집계 원가를 차단하지 않습니다. |
| I06 | implemented_local | 확인 청구·추정·credit 대사, cache read/write·reasoning 포함 관계·직접 joint를 연결했습니다. I15/I16 및 기존 계산과 함께12파일241시험, 비교 fragment 연결 회귀가 통과했습니다. E03 등록 구성 전체 oracle·조직 합계의 모든 경우는 추가 확인 대상이며 제공 원가를 전체 TCA로 승격하지 않습니다. |
| I07 | implemented_local | 필수 예산/품질/공수·네 적격 축·비용 범위/직접 joint·선언 시나리오를 같은 fragment로 전달합니다. comparison/selection의 실제 국소 회귀와 D02 소비를 검증했습니다. 현재 표/그래프를 UI에서 다시 계산하지 않으며 전체 조건 조합 인수는 남습니다. |
| I08/I09 | implemented_local | 등록 공개 참조 N01 무쓰기 preview·현재권리·N02 provenance/CAS/멱등 초안 저장을 연결했습니다. 서버/HTTP/국소 저장 회귀와 PUBLIC 소비자가 통과했습니다. 실제 SQL N02 동시 경쟁과 모든 명령의 감사 원자성은 추가 확인 대상입니다. N06/N07 PG 증거를 N02 완료로 확대하지 않습니다. |
| I10/I11 | implemented_local | 현재 SQL09의2파일3시험에서 초안→result2→고정→현재권리 재열람·same-key/CAS·구형 원문을 확인했습니다. 실제 PG 두 연결의 N06/N07 경쟁과 선택 결과2 백업 복원은 각각1 PASS/1 skipped입니다. 과거 green06/07의 mixed 실패·timeout을 보존하며 모든 명령/복원 완료를 선언하지 않습니다. |
| I12 | implemented_local | 기존 Main mutation·익명 PUBLIC·선택적 읽기 callback을 유지했습니다. DOM 회귀와 실제 Next a79d/browser1dba에서 Main/PUBLIC 조회 무쓰기, METR/v3 원값·읽기 전용·390px 패널을 확인했습니다. 회사 전달의 모든 응답 경쟁·권리 조합이나 실제 Clerk 전체 여정으로 확대하지 않습니다. |
| I13 | implemented_local | 현재 안건→N06→N07→명시 재열람·PUBLIC drawer·용량/마감/지급 부분집합을 연결했습니다. 실제 Next a79d/browser1dba의 세 업무 분석→검토 고정→D03와 별도 기존 적용 pin의 D04가 통과했습니다. 새 검토 고정을 실제 적용으로 취급하지 않으며 후속 Main CSS·TC 변경 이후 재검증은 별도입니다. |
| I14 | implemented_local | 신형 고정 선택/보류·D01 정확 pin·기존 D03 검토/승인/한도/예산·지급 분류/파생 업무를 연결했습니다. node/DOM12개와 실제 HTTP 검토·재전송/CAS/파생 업무, 당시 실제 Next D03가 통과했습니다. full TCA/실제 지급 일정 미확인은 이유와 함께 제한하며 승인≠적용을 유지합니다. |
| I15 | implemented_local | 정수 replica·물리 GPU/MIG·묶음·tenant 집계 배정·종단 마감을 연결했습니다. 1/3시간 유리수의 정확 올림과 인접 수요,0수요 최소 약정·공개 quota≠확보·p95/p99/평균 구분이 통과했습니다. 등록 곡선 밖 선형 확장·fallback 다음 호출만의 SLO 보증은 금지합니다. |
| I16 | implemented_local | 기존 국내 전력·임금·GPU/FX·자본 함수를 연결했습니다. E09 PUE/IT·고정 요금·임대 포함 전력, 동일 날짜 FX·초기 자본/기간 원가·affected unknown과 기존 계산 회귀가 통과했습니다. I16 단독 원가와 I15 필요/확보·I17 현금의 전체 연결은 I18 증거로 구분합니다. |
| I17 | implemented_local | 기존 계약 timeline·선납·자본 지급을 재사용했습니다. cash8시험을 포함한 mixed 실행의 통과 하위 파일과 등록 금액/현재 보고 권리 회귀를 연결했습니다. 배부 감소·미사용 선납은 현금 절감이 아니며 지나간 due도 지급 확인 전 미확인입니다. |
| I18 | implemented_local | 등록 source/rights/capture·고정 공개 요금/임금/FX·유한 공급안의 자원/원가/현금/정책과 기존 X01을 연결했습니다. scenario·portfolio 참조 및 원천별 보고 권리/별도 지급 사건 근거가 통과했습니다. QA·가격·정책·전체 TCA 미확인을 그대로 유지합니다. |
| I19 | implemented_local | 적용·관측·현재 권리·고정 예상·직접 joint·청구/공수/현금과 A060 경계를 연결했습니다. 국소77시험·SQL09 관측 조회와 실제 Next a79d/browser1dba의 기존 적용 pin D04가 통과했습니다. 적용 전 QA·coverage 미고정의 unknown을 유지하며 새 고정안의 적용·인과 ROI·고객 성과를 보증하지 않습니다. |
| I20 | implemented_local | SQL09의2파일3시험과 실제 Next a79d/browser1dba에서 세 업무 등록·분석·검토 고정·D03 및 기존 선택/적용 자료의 D04 조회를 확인했습니다. 합성 의존·공개 가격 적용일·전체 TCA·지급 미확인과 고객 held를 유지합니다. 관측 기간 제한을 완화해 실제 성과로 표시하지 않습니다. |
| I21 | in_progress | 기존 report/CSV/PDF·X01·monitor·현재 권리·old-read/provider·TC/archive와 공유5ffc 정상 종료 증거를 보존합니다. 후속93ff의 security·evidence·shares·lineage4개 stage는 외부 guard까지 PASS입니다. 전체 관찰377개 중41 FAIL이 남아 전체 출력/권리/소비자 인수를 완료로 확대하지 않습니다. 41개는 미구현 기능 수가 아닙니다. |
| I22 | in_progress | 현재 빌드a22/static723 기준 원380개 실행93ff는18개 stage에서377개를 관찰해336 PASS/41 FAIL입니다. disabled3개는 미실행이며 interrupted=true·allRequiredPassed=false입니다. tsconfig/next-env 원문은 정확히 복원했습니다. 실패 수리·추가 보강·재실행 범위를 늘리지 않고 결과와 한계를 인계합니다. |
| I23 | in_progress | timeout32·DBlease6·storage12·clock/HTTP13과 type19·arch09·lint09(오류0/기존 경고53)·format14·현재 빌드a22/static723 PASS를 보존합니다. 93ff 뒤 조직 guard41981314775B(약39.10GiB)/상한42949672960B(40GiB)에서 새1GiB 예약이 불가했습니다. coverage adapter는 더 넓은 기존 보존 roots42712863334B(약39.78GiB)에768MiB를 더해 상한을 넘었고11:46:22 UTC 시험 전 실패했습니다. Vitest 시작 없이 coverage·platform·disabled3·modern Next4는 미실행입니다. p95 목표 FAIL을 유지하며 실패 수리·반복 측정·상한 확대·삭제·재실행을 하지 않습니다. |
| I24 | in_progress | 현재64/retired16·원안ZIP·08·CSV·실패/중단·계산 핀/원문·미커밋과 고객/운영/push held를 보존합니다. 93ff 집계·18개 stage 결과·정확 설정 복원과 저장 예약 보류를10/11 및 원장에 연결했습니다. 20 implemented_local·4 in_progress와64개 최종 수용false, A029/A030의 일부 구현·양성 증거 부족을 유지합니다. 소스 최종 동결 후 필수 검증 결과와 알려진 한계만 인계합니다. |

실행 근거는 [작업 원장](implementation-ledger.json)의 각 `executionEvidence`에 실제 result/start/log와 해당 시험 파일로 연결했습니다. 같은 실행을 여러 작업에서 참조해도 시험 수를 합산하지 않습니다. mixed 실행은 통과 하위 파일과 전체 exit1을 구분하며 `productAcceptanceVerified=false`를 유지합니다.

앞선 **2026-10-13 07:39:01 UTC** 종료 결과와 아래 증거 표는 당시 기록으로 보존합니다. 현재 요약은 **2026-10-13 11:52:07 UTC 작성 시점**의93ff 종료·중단과 [coverage 전검사 실패](../../../output/token-supply-chain-final-quality-20261013/native/coverage-preflight-blocked-20261013.json)를 대사했습니다. 구현 상태는 **20개 implemented_local·4개 in_progress**입니다. 현재 빌드a22/static723과 선택한 필수 회귀 PASS를 유지하지만, 원380개 중336 PASS/41 FAIL/3미실행으로 전체 통과는 아닙니다. 소스는 최종 동결했고 마지막 coverage 시도도 저장 예약 전검사에서 시험 전에 실패했습니다. coverage·platform·추가1GiB 실행은 미실행이며 전체64개 최종 수용false입니다. 일반352MiB 예약도 불가해 이 문서 갱신 뒤 전역 format 재검사는 미실행입니다. 제품 소스는 format14 이후 바꾸지 않았습니다. 고객/운영/push 보류를 유지하고 실패 수리·성능 반복 측정·상한 확대·삭제·재실행·예약 축소·guard 우회·새 기능은 진행하지 않습니다.

현재 공급망 hash는 `e77b60e6ce52e71433f0ff8b0510b0be53c9a4e48348d20e5b265f5d808c3c79`(72개 원문)입니다. 이전 `6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382`의 독립 bundle은 `8d7365c363da8fe3db3e64ce4dc43cd6b321aa2389f9da583ef92a5eec88cc7d`이고, 원 재현 fixture16890B의 SHA는 `f20471236355bff56944e4d75675e9292927be55b2ae5410732552456659b55d`입니다. 기존5 archive/그 이전4 legacy·78258 원문도 유지합니다. source 수정 전 정확한 원문을 보존했으며 current metadata에 old hash를 붙여 대신하지 않았습니다.

[08](08-acceptance-evidence-draft.md)·[09](09-live-verification-ledger.md)·[10](10-local-delivery-evidence.md)은 각 종료 시점의 원기록으로 보존합니다. 고객 연동은 `held`입니다. 실제 고객·운영 DB·키·push·배포를 활성화하지 않았으며 제품 전체 quality gate나64개 기준 PASS로 확대하지 않습니다.

아래는 위 상태를 뒷받침하는 추가 종료 증거입니다. 같은4시험이나5시험을 여러 작업에 연결해도 합산하지 않습니다.

| 증거 | 실제 결과와 확인 범위 |
|---|---|
| [Next parent a79d](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-next-browser-02-result.json)·[browser1dba](../../../output/playwright/1dbae90e-678e-4d2b-abab-38ad149068f2/token-supply-chain-ui/browser-results.json) | parent06:31:40→06:42:28 UTC, exit0/guardStopped=false. 브라우저4 PASS/0 skip/0 FAIL. Main/PUBLIC METR 참고 패널의390px [Main](../../../output/playwright/1dbae90e-678e-4d2b-abab-38ad149068f2/token-supply-chain-ui/main-metr-reference.png)·[Enterprise](../../../output/playwright/1dbae90e-678e-4d2b-abab-38ad149068f2/token-supply-chain-ui/enterprise-metr-reference.png) 원문을 보존합니다. 실제 고객·Clerk·OS 인쇄 검증은 아닙니다. |
| [old-read/provider GREEN04](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-stored-read-and-provider-final-green-04-result.json) | exit0·2파일5 PASS. 과거 고정 자료의 GET/decisions 조회·현재 권리 거부422·위조 거부·신규 처리의 current pin과 기존 승인/예산 여정입니다. |
| [type16](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-16-result.json)·[arch07](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-arch-07-result.json)·[lint07](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-full-07-result.json)·[format10](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-format-check-10-result.json) | 각각 exit0/guardStopped=false. lint 오류0/기존 경고53입니다. 이후 소스·harness 변경의 최종 통과로 확대하지 않습니다. |
| [전체 빌드 e96](../../../output/token-supply-chain-final-quality-20261013/native/e96d551d-b1b5-4609-ae13-89059acba9e0/build-result.json)·[Main c9](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-c9e9b354-0346-47ef-90bc-c608b3bc3cfb/fixture-main-result.json)·[집계](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-c9e9b354-0346-47ef-90bc-c608b3bc3cfb/required-suite-aggregate.json) | 빌드 exit0. Main exit1·252개230 PASS/22 FAIL/0 skip, 원380개 중128개 미실행·전체false입니다. 원 ID와 원/현재 줄 번호를 보존했습니다. |
| [SDK GREEN05](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-sdk-bundle-alias-green-05-result.json)·[static7be](../../../output/token-supply-chain-final-quality-20261013/native/7be327e1-a808-47a9-aa9a-49fca35607a6/static-result.json) | SDK10 PASS. 정적 경로·클라이언트 검사 다음 TC63f66 manifest의 원문2개 불일치로 static exit1입니다. TC 독립 보존과 새 identity 검증은 진행 중이며 공급망 관련5핀은 그대로입니다. |
| [coverage 중단](../../../output/token-supply-chain-final-quality-20261013/native/19ebf6e0-4e62-4910-878d-848a956024ba/coverage-interrupted-for-isolated-debugging.json)·[종료](../../../output/token-supply-chain-final-quality-20261013/native/19ebf6e0-4e62-4910-878d-848a956024ba/coverage-result.json) | 04:49:43 UTC 중단, exit4294967295/guardStopped=false, completeSuiteExecuted=false입니다. 부분 출력·임시 V8 자료는 전체 coverage나 threshold PASS가 아닙니다. platform 전체 여정은 미실행입니다. |

## Notes & Learnings

아래 실패·중단·수정 기록은 당시 결과를 보존합니다. 현재 상태는 위 표와 각 종료 시각의 증거를 따릅니다. 후속 PASS로 앞선 실패를 삭제하거나 같은 시험 수를 중복 합산하지 않습니다.

- JSONB여도 고정 평가의 허용 format/engine CHECK는 필요합니다. 새 고정 형식의 최소 이행과 mixed reader를 함께 검증합니다.
- trace 없는 집계 원가와 세부 attribution 부족은 별개입니다. 서로 다른 source의 경제 사건 키가 같다는 이유로 합치지 않습니다.
- cache read와 cache write의 input 포함 관계는 각각 검사합니다. reasoning이 output에 포함되면 다시 청구하지 않습니다.
- 24GiB 당시에는 1GiB 전체 빌드 예약이 들어가지 않았습니다. 2026-10-13 사용자 승인으로 Python 예약과 Node 누적 자료 상한을 32GiB로 변경했고 원본을 native/storage-cap-32gib-20261013에 보존했습니다. 최소 여유·fixture 개수·크기 제한과 자료 삭제 금지는 유지합니다.
- Graft는 NO GRAPH와 별도 wiring 상태를 함께 반환했습니다. 실제 worktree 소스·타입·시험을 판단 근거로 사용하며 그래프 완전성이나 토큰 절감을 주장하지 않습니다.
- minimumQualityScore는 개별 QA 점수 한도입니다. 공급 요구의 선택적 minimumQualityPassRate/minimumSloPassRate와 구분하며 기존 필드에 새 기본값을 넣지 않습니다. 등록 QA/SLO cutoff가 달라지면 원 counts는 보존하고 대상 결과/단가는 미확인으로 남깁니다.
- 집계 eligible 범위·expected root·cohort 종료도 분모의 일부입니다. full_population 문구만으로 일부 표본을 전체 관측으로 바꾸지 않습니다.
- tsc-i12-selection-red-01은 project 이름 오류로 미실행입니다. dom을 사용한 red-02에서 의미 있는 4개 실패를 확인했습니다.
- tsc-i04-attempt-red-04는 앞 dom 실행과 예약이 겹쳐 해당 run과 소유 하위 process를 중단했습니다. 완료 증거로 쓰지 않습니다. 앞 실행 종료 뒤 새 red-05와 population-red-06에서 경계를 검증했습니다. 예약은 계속 직렬로 실행합니다.
- Design Autopilot의 build-and-repair·Impeccable·Emil 기준과 기존 ACP 체계를 적용합니다. 저장소 전체를 복사하는 자동 실행기의 스냅숏은 비활성 검토 자료·환경 파일 제외가 없어 실행하지 않습니다. 자동 실행기 lock/audit의 PASS를 주장하지 않으며 실제 브라우저·접근성 검증은 별도 격리 절차로 기록합니다.
- 미지원 조회 버전은 구형 reader로 대체하지 않습니다. 같은 평가 ID라도 명시 새 형식과 구형 선택 사건을 대사합니다.
- 고정 packet은 hash를 다시 만든 수치까지 실제 등록 원자료와 대사합니다. 현재 read/internal_report와 신규 process 권리는 별도로 검사합니다. 당시 허용 권리는 원수치 재현에만 사용합니다.
- 스코프 인자에 안건 전체를 펼치면 고정 맥락에 다른 필드가 들어갑니다. 조직/모드는 두 필드만 전달하고 관측 맥락도 폐쇄 계약으로 조립합니다.
- typecheck-02는 신규 fixture와 진행 중인 source의 오류를 발견한 실패 기록입니다. 단위 시험 PASS를 제품 전체 타입 검증으로 확대하지 않습니다.
- 성능 red01은 seed 단계에서 실패해 endpoint가 미실행입니다. green02는 잘못된 시험 파일 경로로 미실행입니다. green03의 응답 정합성 통과와 처리 시간 목표 실패를 구분합니다. 예열 20개 표본의 각 endpoint p95는 n=7/7/6의 최댓값이며 운영 SLO를 보장하지 않습니다.
- backup green02는 시험명 필터가 일치하지 않아 두 시험 모두 skipped입니다. exit0을 복원 PASS로 쓰지 않으며 실제 결과2 시험을 green03에서 다시 실행합니다.
- 독립 최종 검토는 국내 비용 원천의 보고 권리, 지급 사건의 별도 근거, 독립 배부 pool의 원천별 역할 검사 누락을 찾았습니다. money-rights-red01에서 신규 3개가 실제로 실패했고 기존 3개는 통과했습니다. 고정 원값을 바꾸지 않고 권리 경로를 보완합니다.
- performance green04는 조회 재사용 후에도 77~80초로 목표를 초과했습니다. first snapshot의 불필요한 화면 투영과 case/대안/관측의 반복 proof를 줄였고, scope·새 snapshot·쓰기·변조·실패 재시도·최종 권리 회수를 유지한 node 8파일37개가 통과했습니다. green05로 같은 50/20 조건을 다시 측정합니다.
- typecheck07의 두 타입 오류를 수정했습니다. lint:arch01의 타입 순환과 표현층 직접 domain 참조도 수정 소스를 준비했습니다. 아직 후속 전체 검사 통과로 기록하지 않습니다.
- 실제 HTTP/DB green07은 11개 중10개가 통과했고, 세 전체 여정의 첫 시험은 기본30초 제한을 넘어 실패했습니다. 해당 두 여정 시험만120초로 명시했으며 HTTP 지연 목표와 전역 제한은 바꾸지 않았습니다.
- 성능 green05는 같은50/20 조건의 응답 정합성20개가 통과했지만 p95는59~61초로 목표 실패입니다. 작업 scan의 N+1 조회를 한정 join으로 바꾸고 generation·schema·본문hash·현재 포인터·501개 초과를 검사했습니다. joined/histories node4파일21개가 통과했으며 실제 DB와 재측정은 남습니다.
- Windows 명령 길이로 style-write02는 실행 전 실패했습니다. style-write03은 실제 경고 파일만25개씩 나누어 정리했고 공개 고정 원문·비밀·비활성 자료·archive는 제외했습니다. before-format5핀의 독립 보존을 먼저 검사한 뒤 현재5manifest를 재생성했습니다. 서식 정리를 이유로 저장 원문이나 과거 해시를 바꾸지 않았습니다.
- db-check01은 이행 journal 검사와 schema drift 검사가 통과했습니다. 운영 DB 연결이나 이행 적용은 하지 않았습니다.
- METR TH1.1 원문에는 TH1.0 관측행3개가 섞여 있습니다. 문서 버전과 각 행의 평가 suite를 분리했고 실제 원문/hash는 유지합니다. 미매핑 모델을 자가구축으로 가정하지 않도록 v3 전용 source_model/null metadata를 사용합니다.
- I02의 기존 typed 참조 추가는 legacy projection78258의112개 source 중 model-performance-snapshot.ts 하나의 원문 SHA를 바꿨습니다. 해당5675B/00cfb1 원문을 기존 archive에서 정확히 회수해 독립78258 bundle로 보존하고 111개는 현재 원문과 대사했습니다. 보존·strict checker·current ed13a0… 재생성과 과거 실제 재현 3파일33시험이 통과했습니다. old78258 bundle044288…/원문을 유지합니다.
- 최신 type09·lint02(오류0/경고53)·arch02·db01·format03이 통과했습니다. 이후 추가 소스의 최종 품질 명령은 별도로 실행합니다.
- 실제 브라우저의 첫 실패는 초기 개발 컴파일 대기였고, 다음 두 실패는 follow-up 페이지 HTML을 API 응답으로 잘못 고른 시험 조건이었습니다. 정확한 API pathname과 JSON/no-store를 검사한 후 4시험이 통과했습니다. 캐시 정책을 완화하거나 HTML을 JSON 성공으로 처리하지 않았습니다.
- observation proof key에 호출자의 전체 scope 객체를 넣으면 같은 조직/모드의 원문을 반복 검증했습니다. 실제 RED에서 hash3회 대신1회 기대가 실패했고 scope 두 필드만 좁힌 GREEN 6시험이 통과했습니다. 현재 권리·raw row·다른 snapshot/조직/모드의 검사는 유지합니다.

- A060의 신규 반례는 실제 미실현 재투입/매출/ROI 공백을 확인했습니다. 당시6e7e61의72개 source·실제 replay fixture를 먼저 guarded/wx 보존하고 독립 bundleSHA를 고정한 뒤 현재 e77b60…로 갱신했습니다. value/batch/archive10파일77 PASS와 실제 SQL09의2파일3 PASS는 서로 다른 범위이며 더해 독립 기준 수로 쓰지 않습니다.
- METR/v3의 최신6파일62 PASS는 DOM/reader/normalizer 수명·현재 출처·자료 성격/지표 의미를 확인합니다. 새 E2E assertion·390px 패널 스크린샷 코드를 준비한 사실은 최신 브라우저 PASS가 아닙니다.
- 성능green06은50개 업무/동시20HTTP 정합성은 통과했지만 시간 목표는 실패했습니다. 서버 네트워크/TLS/브라우저·process cold start·job 완료는 측정하지 않았습니다. 후속 green07도 같은50/20 조건의20응답은 정합하지만 p95 62217.7145/62462.4532/63847.7344ms로 목표 FAIL입니다. warm SQL23010회, seed SQL92904회·seed124343.6086ms와 batch63848.516ms를 분리합니다. 목표·표본·상한을 낮춰 통과시키지 않습니다.

- 성능green07은 exit1/guardStopped=false, 실제 실행220.74초로 종료했습니다. SQL 감소와 정합한20응답을 시간 목표 PASS로 확대하지 않습니다. [실측 보고서](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-1791863107176-0a647b4a-f0e0-43ee-a087-3d8d325c1957.json)를 보존하며 최신 종료 실패를 작업 I23에 추가했습니다.

### 09:50 UTC 기록과 A079 국소 GREEN 추가 대사

[09 최신 원장](09-live-verification-ledger.md)과 [HANDOFF09:50](../../../HANDOFF.md)을 기준으로 I21~24의 현재 증거를 갱신했습니다. [A079 GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-analysis-timeout-and-retry-green-01-result.json)은09:49:23→09:49:57 UTC, exit0/guardStopped=false,2파일27 PASS,34.05초입니다. executor 응답 대기를 lease 내로 제한하고 timeout 뒤 queued 재시도·늦은 결과 미저장·owner/세대/개정·현재 권리와503 이전 완료 표/고정 차단을 확인했습니다. 독립 검토에서 찾은 **settlement 실패 뒤 만료 running을 UI가 GET만 반복하는 P2**와 관련 DB6시험은 추가 검증 중이며 이27개 통과로 완료 처리하지 않습니다.

실행493은291/380개 ID 관찰 뒤 중단됐습니다. security3·evidence6은 정상 종료까지 PASS이고 shares4·exports5는 raw 시험 PASS와 종료 FAIL을 분리합니다. 공유 재검증36도 개별4 PASS/전체 exit1입니다. 32GiB 실행 manifest와 새40GiB 상한 계약의 충돌, 소유 PID/tree 중단·설정 exact 복원 기록을 보존합니다. 새 UUID부터 승인된40GiB를 적용하고 여유16GiB·실행당 새 디스크 DB8개/각512MiB·기존 자료 삭제 금지를 유지합니다. 용량 RED7개 중6 PASS/1 FAIL의 후속 통과·정상 종료는 미확인입니다.

HTTP bounds의 실제 SQL/HTTP1시험은40.69초에 통과했습니다. 등록 scenario16/17·본문4000/4001 bytes·UTF-8/Content-Length의 거부와 무쓰기 경계를 확인했으며 p95 성능 목표를 뜻하지 않습니다. 당시 빌드311/staticd5의 PASS를 후속 CSS/A079 소스의 전체 품질로 확대하지 않습니다. 현재64개/retired16개,08 원초안과 원안ZIP·과거 실패·계산 핀·고객/운영/push 보류를 유지합니다.
