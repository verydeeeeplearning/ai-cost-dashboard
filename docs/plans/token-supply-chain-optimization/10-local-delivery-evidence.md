# 최적화 설계의 현재 로컬 인수 증거

2026-10-13 작성했습니다. [08 대사 초안](08-acceptance-evidence-draft.md)의 기준별 지도와 [09 후속 검증 원장](09-live-verification-ledger.md)을 보존하고, 이후 실제 종료한 실행을 현재 64개 기준에 연결합니다. 이 문서는 설계 revision 2의 `planned` 상태, 기존 CSV·원장·작업 상태를 바꾸지 않습니다. 실제 고객 연동은 `held`이며 운영·고객 계정·지급·외부 수집·push·배포 완료를 주장하지 않습니다.

최신 기록은 아래12절의 **2026-10-13 11:52:07 UTC** 대사입니다. 원380개 실행93ff는336 PASS/41 FAIL/3미실행으로 중단됐고 마지막 coverage도 저장 예약 전검사에서 시험 전에 실패했습니다. 전체 coverage·platform·380개·64개 최종 PASS가 아닙니다. 사용자의 추가 개선 중단 결정과 미충족 기준은 [확인한 한계](11-known-limitations.md)에 연결합니다. 아래 초기 cutoff와6개 로컬 확인·58개 부분 확인 표는 당시 기록이며 미구현58개라는 뜻이 아닙니다.

**현재 64개 전체 PASS가 아닙니다.** 아래의 `verified_local`은 원기준 중 명시한 계산 또는 형식 계약을 양성 시험과 반례로 확인한 로컬 판정입니다. 제품 전체 품질·실제 고객 결과의 보증이 아닙니다. `partially_verified`는 구현·선택 실행은 있으나 원기준의 전 조건을 확인하지 못한 상태이며, 각 행의 `remaining_reason`을 그대로 남깁니다. 현재 대사는 로컬 확인 6개·부분 확인 58개입니다. 성능 목표 실패를 부분 확인이라는 말로 숨기지 않습니다.

이 문서의 실행 종료 기준은 **2026-10-13 02:43:19 UTC**, `tsc-lint-full-03`까지입니다. 문서 작성자가 시험·서버·DB·품질 명령을 실행한 기록은 없습니다. 자료 읽기와 아래 대사만 수행했습니다. 이후 종료 결과는 별도 후속 항목으로 추가합니다.

## 1. 실행 증거와 주장 범위

R1~R15와 C1~C12는 08의 실행/소비자 지도입니다. 아래 L 번호는 그 이후 증거입니다. 각 실행의 `-start.json`은 실제 명령·대상·시각, `-result.json`은 종료/가드, `.log`는 실제 시험 집계입니다. 공통 위치는 [native 원기록](../../operations/enterprise-decision-workflow/implementation-20261010/native/)입니다. 같은 시험을 여러 기준이나 재실행에서 참조해도 독립 시험 수로 더하지 않습니다. 혼합 실행에서 통과한 하위 파일은 전체 PASS와 구분합니다.

| 약호 | 실제 종료 증거 | 확인한 범위·남은 제한 |
|---|---|---|
| L01 | [METR/v3 소비 GREEN02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-metr-v3-consumers-green-02-result.json), 02:21:01→02:21:32 UTC, exit0/guardStopped=false, 9파일91시험 PASS | METR normalizer/pinned reader/DOM, Main, 형식3 schema/기존 투영/비교와 실제 JSON/HTTP repository입니다. 공개 이용 권리 미확인·미매핑 원천 모델·0/누락·CI·서로 다른 suite를 보존합니다. 운영 수집·기업 성공률·최신 실제 브라우저 증거는 아닙니다. |
| L02 | [78258 재현 GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-legacy78258-replay-green-01-result.json), 02:37:07→02:37:26 UTC, exit0/false, 3파일33시험 PASS | 78258 보존10·AA·format pin replay의 같은 실행 집계입니다. 모든 archive·전체 DB 복원을 뜻하지 않습니다. 최초 보존·checker·current 갱신 로그는 3절에 연결합니다. |
| L03 | [실제 DB·DOM GREEN08](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-db-dom-green-08-result.json), 01:08:11→01:10:30 UTC, exit0/false, 7파일20시험 PASS | 실제 review/persistence/합성3업무 HTTP·origin provenance·workspace/D04 DOM·joined scan입니다. DB 등록/선택/적용/capture 조회가 실제 동작합니다. 합성 관측은 고객 실측이 아니며 효과 미확인은 유지합니다. |
| L04 | [실제 PG GREEN03](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i21-postgres-green-03-result.json) 및 [복원 GREEN03](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i21-backup-green-03-result.json), 각각 exit0/false, 각각1 PASS/1 skipped | 고유 로컬 PostgreSQL 두 연결의 N06/N07 잠금·same-key·case CAS, 별도 실행의 선택 결과2/old-new bytes·receipt·현재권리 복원입니다. skipped는 PASS가 아닙니다. N02/모든 명령 경쟁·전 artifact 복원으로 확대하지 않습니다. |
| L05 | [권리·검토 GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-rights-proof-review-node-green-01-result.json), 11파일60 PASS; [홈/PUBLIC GREEN04](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-overview-public-node-green-04-result.json), 8파일37 PASS; [history/join GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-histories-joined-node-green-01-result.json), 4파일21 PASS | 각 exit0/false입니다. 현재 read/report·금액 원천·원문 불변·두 snapshot·홈 pin·공개 전달·joined scan의 선택 반례입니다. 서로 중복하므로 합산하지 않습니다. |
| L06 | [실제 Next browser55b36452](../../../output/playwright/55b36452-03de-4409-810c-a51a8bc0ee8f/token-supply-chain-ui/browser-results.json), 4 PASS; [서버 종료](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-next-browser-01-result.json) | 세 업무 N06→N07→D03, D04 기존 선택/적용 pin, D01·Main 무쓰기,320/390/1440·키보드·theme·Print CSS·Chrome 실제200%입니다. 서버 proof는 [4d63d799 원기록](../../operations/enterprise-decision-workflow/implementation-20261010/native/token-supply-chain-next-4d63d799-2448-47d2-9ebb-8010c1f7abd8/)입니다. 실제 Clerk·OS 인쇄/PDF 및 이후 METR/v3는 범위 밖입니다. |
| L07 | [scope proof/label 혼합01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-ui-label-red-scope-green-01-result.json), exit1/false, 15중13 PASS/2 FAIL | `enterprise-revision-fixed-proof-snapshot.test.ts`의6건은 통과했고 새 한국어 label2건은 RED였습니다. scope 부모/참조 정합의 하위 증거로만 사용합니다. |
| L08 | [v3 RED/label GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-v3-red-ui-label-green-01-result.json), exit1/false, 27중23 PASS/4 FAIL | D03/D04 label·기존 followup DOM은 통과, 신규 v3는 당시 실패했습니다. v3 후속 GREEN은 L01입니다. 이 혼합 실행을27 전체 PASS로 쓰지 않습니다. |
| L09 | [성능 GREEN06](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-green-06-result.json), exit1/false; [계측 원문](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-1791855575913-57bb26b3-f0ea-49ed-930e-f4f10e942661.json) | 같은 memory SQL DB의 50개 업무·동시 HTTP 요청 20건의 정합성은 통과했으나 p95 목표는 전부 실패했습니다. 4절에서 실측과 A079 기록 범위를 분리합니다. |

최신 타입 [typecheck11](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-11-result.json)과 계층 [arch03](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-arch-03-result.json)은 exit0입니다. 최신 전체 [lint03](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-full-03-result.json)은 **exit1, 오류5·경고53**입니다. [format04](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-format-check-04-result.json)도 exit1이며 그 뒤 서식 정리 실행은 전체 검사 PASS와 다릅니다. 09의 이전 lint/format PASS를 현재 소스의 PASS로 대체하지 않습니다. DB 정의 검사·운영 의존성 audit는 09의 선택 증거를 유지합니다.

독립 API 검토의 **P2 두 건은 수정·검증 중**입니다. 전체 coverage·build·Main/platform 전체 E2E와 이후 소스의 전체 static 최종 통과는 미확인입니다. [실제 Clerk 준비 시험](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-platform-readiness-02-result.json) 1 PASS는 로그인 준비 확인이며 전체 플랫폼 여정 PASS가 아닙니다.

## 2. 현재 64개 기준별 대사

각 행은 08의 원기준·소비자 연결을 유지한 현재 판단입니다. `remaining_reason`은 원기준을 축소하거나 예외를 추가하는 문장이 아닙니다. 같은 국소 증거를 여러 기준에서 읽어도 전체 인수로 승격하지 않습니다.

| ID | 현재 판정 | 실제 증거·확인 내용 | remaining_reason |
|---|---|---|---|
| TSC-A001 | partially_verified | R1/R8/R9 + L01/L06. AA 원값·CI·median과 Main 무쓰기 및 동일 pin을 확인했습니다. | 여러 recipe·시점의 표/그래프/근거 전체 조합은 미확인입니다. L06은 후속 METR/v3 추가 전 브라우저입니다. |
| TSC-A002 | verified_local | L01. 실제 METR TH1.0/1.1 원문·50/80 성공 수준·전문가 분·scaffold·CI·방법·갱신 종료를 별도 소비하며 runtime/latency/기업 성공률로 바꾸지 않습니다. | 로컬 원천→reader→DOM 계약을 확인했습니다. 공개 이용 권리는 unconfirmed이며 실제 고객 성공률·최신 브라우저를 보증하지 않습니다. |
| TSC-A003 | partially_verified | R8/R10 + L02/L03/L04/L05. 고정 fingerprint·old/new bytes·권리 회수·독립 archive 재현을 확인했습니다. | 모든 source head 정정·현재 차이 표시·전체 역사 artifact의 복원 조합은 미확인입니다. |
| TSC-A004 | verified_local | L01/L02. 생략/v2 원문 불변, 명시 v3 score/duration/CI·성공 기준과 지원 버전 1/2/3 오류를 reader·HTTP repository로 확인했습니다. | 해당 형식 계약의 로컬 확인입니다. 새로운 값을 기존 회사 품질 판정이나 운영 후보로 승격하지 않습니다. |
| TSC-A005 | partially_verified | R2/R3 + L03. 기존 kind=requirement 명령의 명시 공급 조건 저장과 실제 3업무 정의·요구 등록이 동작했습니다. | 모든 역할·scope·감사 조합과 요구 편집 UI 여정은 미확인입니다. R3의 skipped 4건은 증거가 아닙니다. |
| TSC-A006 | partially_verified | R2/R6/R7 + L03/L06/L08. 필수 위반 제외·미확인 보류·공개 점수와 회사 조건 분리를 실제 비교/검토로 소비했습니다. | 모든 필수 조건 조합과 각 필터·행렬의 전 경계는 미확인입니다. |
| TSC-A007 | partially_verified | R13의 등록 결과 하위 파일 + R9/L01/L08. 공개 proxy·related와 등록 업무 합격을 분리하고 누락 조건을 설명합니다. | 고득점 공개 후보와 고객 rubric의 모든 등록 상세 조합은 미확인입니다. |
| TSC-A008 | partially_verified | R2/R6. 요구·SLO 변경 시 실패 제외 및 다른 대상의 분모 재사용 금지 반례를 확인했습니다. | E11 요구 개정→현재 API/UI 재분석의 전 여정 증거는 부족합니다. |
| TSC-A009 | partially_verified | R6/R9 + L05/L06. 모델/GPU 고정 참조의 N01 무쓰기·현재 권리, Main 읽기 선택 및 price=null의 unknown을 확인했습니다. | 실제 Next에서 유효 가격 두 branch의 성공 preview 전체는 미확인입니다. 시연의 가격 적용일 미확인을 성공 전달로 바꾸지 않습니다. |
| TSC-A010 | partially_verified | R6 + L05. N02 UOW·same-key receipt·다른 body 409·현재 사적 근거 권리 재검사를 확인했습니다. | N02의 실제 SQL 동시 CAS·감사 원자성과 부모 revision 반영 전 경계는 미확인입니다. L04의 N06/N07 경쟁과 구분합니다. |
| TSC-A011 | partially_verified | R9. 늦은 preview 폐기·abort·409 편집 보존·stable key 재시도·권한 회수 반례를 확인했습니다. | 브라우저에서 응답 순서 역전·안건 전환·복구를 모두 유발한 증거는 없습니다. |
| TSC-A012 | partially_verified | R6 + L03/L04/L05/L06/L08. unknown N07 검토 고정→D03와 pending 선택 거부, 검토 요청이 승인/적용을 만들지 않음을 확인했습니다. | 독립 API 검토의 P2 두 건이 열려 있습니다. 모든 현재 권리·한도·예산 상태의 실제 소비는 추가 대사 대상입니다. |
| TSC-A018 | partially_verified | R13의 등록 결과 하위 파일 + R7/R8/L03/L07. definition/requirement/config/cohort/split/holdout·표본/누락·scope/currentrights를 검사합니다. | 정정·누락·holdout 조합 전체의 저장/재조회는 미확인입니다. 독립 ValidationPlan은 요구하지 않습니다. |
| TSC-A020 | partially_verified | R6 + L03/L06/L08. 표본/누락/unknown을 검토 packet에 고정하고 D03 후속 검토와 제한을 표시했습니다. | 생산자 구현만으로 완료 처리하지 않습니다. 모든 남은 조건의 실제 검토 consumer 연결과 API P2 수정 후 회귀가 필요합니다. |
| TSC-A025 | verified_local | R4/R5/R6 + L02의 AA 회귀. E02의 포함 cache/reasoning 중복 금지·write 별도·부분집합 초과 거부, 0.216USD 양성 oracle를 확인했습니다. | 정의된 meter 계산의 로컬 확인입니다. 실제 고객 meter와 전 화면 단위 대사는 별도이며 고객 연동은 보류입니다. |
| TSC-A026 | partially_verified | R4/R5/R8 + L03. trace 없는 청구5USD/direct joint2건=2.5USD와 선택 상세·누락 비용 부분합을 보존합니다. | 모든 tool/검수/retry/fallback 상세 등록 경로는 미확인입니다. 상세 attribution 부재만으로 유효 집계 원가를 차단하지 않습니다. |
| TSC-A027 | partially_verified | R5/R6/L05. invoice/estimate·net credit·원천 이용 권리와 미대사 부분합을 확인했습니다. | E02의 gateway/provider/list/effective/payment 전 관점 및 정정·환급·잔차 전체는 미확인입니다. |
| TSC-A028 | partially_verified | R5/R14의 cash 하위 파일 + R8/L05. joint0·같은 사건 중복·배부30→0과 공유 지급100 유지를 구분합니다. | E01/E06의 배부+미배부 조직 전체 등식과 재조회 전 경계는 미확인입니다. |
| TSC-A029 | partially_verified | R5/R6. 같은 기간·통화·basis의 등록 구성 원가 계약을 확인했습니다. | E03 indexing/retrieval/generation 전체 숫자 oracle와 실제 등록 소비의 대응 증거가 부족합니다. 튜닝 job은 비범위입니다. |
| TSC-A030 | partially_verified | R13의 결과 하위 파일 + R6. related·다른 QA를 업무 합격으로 승격하지 않습니다. | 등록 RAG 검색 지표와 최종 품질/SLO/채택을 함께 표시하는 양성 여정은 미확인입니다. |
| TSC-A031 | partially_verified | R2/R4/L01. 문맥 한도·token 부분집합/정수/null과 typed 공개 metric을 보존합니다. | tokenizer·입출력 여유·절단·domain 및 문자→token 가정 금지의 모든 소비 경로는 미확인입니다. |
| TSC-A033 | partially_verified | R5/R7/R10 + L03/L06. goodput의 길이/동시성/config, 공개량≠tenant 확보와 필요/확보/부족을 구분합니다. | QA/SLO 공동 범위와 모든 선언 공급안 배정량의 실제 표 대사는 미확인입니다. |
| TSC-A034 | partially_verified | R5/R10. p99 부재 unknown·p95/p99 구분·fallback 다음 호출만으로 종단 SLO 보증 금지 반례를 확인했습니다. | queue/burst/tail의 모든 등록 근거 및 실제 화면 조합은 미확인입니다. |
| TSC-A035 | verified_local | R5/R10. E04 정수 replica/물리칩/임대 묶음·유리수 정확 올림과 수요0의 최소 약정 유지 양성/경계 반례를 확인했습니다. | 정수 용량·비용 계산의 로컬 확인입니다. 운영 확보 사실이나 모든 현금/장비 화면 조합을 보증하지 않습니다. |
| TSC-A036 | partially_verified | R5/R7/R10. observed_total 선형 확대 금지·다른 길이/동시성/기간·related·미등록 loss 혼용을 거부합니다. | precision·공유 간섭·curve 밖 모든 경계의 실제 consumer 대사는 미확인입니다. |
| TSC-A037 | partially_verified | R7/R10/L03/L06. 유한 선언안별 원가·마감/확보·미확인과 batch/Flex 종단 제한을 보존합니다. | 동일 수요·마감의 실시간/batch/예비안 전 조합은 미확인입니다. scheduler·자동 배분은 만들지 않습니다. |
| TSC-A038 | partially_verified | R5/R10. fallback1초와 실패/대기 포함 종단p95 12초를 구분하고 E08 종단 측정 양성을 확인했습니다. | 전체 retry 비용과 종단 범위/기간을 함께 읽는 모든 화면 경로는 미확인입니다. |
| TSC-A039 | partially_verified | R5/R10. 같은 failure domain 독립 복구 보장 금지, 확보 부족·메모리 불가의 제외를 확인했습니다. | 금지 region/recovery/quota·정책 조합의 모든 실제 선언안은 미확인입니다. |
| TSC-A041 | partially_verified | R5/R7/R10/L03. 2replica/16칩·MIG7slice≠7칩, API 물리자원 비적용과 strict V2 참조를 확인했습니다. | API/임대/자가 동등 조건과 shared pool의 전 조합은 미확인입니다. |
| TSC-A042 | verified_local | R5/R14의 국내 비용 하위 파일. E09 IT2kW·PUE1.5·30kWh, 4500+고정요금=6720KRW 및 포함 전력 재가산 금지를 확인했습니다. | 등록 구성 원가의 로컬 확인입니다. 실제 국내 계약 전체 요금의 완전성이나 운영 청구를 주장하지 않습니다. |
| TSC-A043 | verified_local | R5/R14의 국내 비용 하위 파일. 누락 요금 unknown/knownPartial·동일 날짜/방향 FX와 원통화 보존을 확인했습니다. | affected 총액/순위 제한의 로컬 확인입니다. 실제 계약·전체 요금·환율 적용일은 추가 원천 확인 대상입니다. |
| TSC-A044 | partially_verified | R5/R14. 초기 자본1200과 3개월 기간원가300·정수 공급·최소 약정을 분리합니다. | 장비 수명·계약 효력·curve domain의 모든 조건과 실제 화면은 미확인입니다. |
| TSC-A045 | partially_verified | R13/R14 cash 하위 파일 + L05. E07 유지300/전환450/증분150/절감-150, 과거paid500 제외와 잔여 unknown을 확인했습니다. | 갱신·부분 해지·overdue 및 실제 선택된 안의 전 저장/재조회 조건은 미확인입니다. |
| TSC-A046 | partially_verified | R13/R14 cash 하위 파일 + L05. 배부 감소≠공유 지급 절감, 미사용 선납300≠환급을 확인했습니다. | 효력·잔여 최소 의무·미배부 합계 및 X01 전체 연결은 미확인입니다. |
| TSC-A047 | partially_verified | R9/R11 + L03/L05/L06. D03 기존 검토/선택·투자/승인/예산 경로와 지급 사건 근거의 분리를 확인했습니다. | 현재 fixture full TCA/실제 계약 일정 미확인은 정확한 사유로 잠깁니다. 모든 허용 승인/예산 해제·지급 여정은 미확인입니다. |
| TSC-A048 | partially_verified | R14 cash 하위 파일 + L03/L06/L08. 알려진 지급·누락·초기cash/기간원가와 검토 고정 제한을 보존합니다. | 부분 해지/임금/유효 단가의 전체 unknown 고정·payback 제한 소비는 미확인입니다. 구매·체결·지급 자동 실행 없음입니다. |
| TSC-A049 | partially_verified | R2/R7/L05/L08. processing/storage·보존·license·tenant 조건을 각각 검사하고 공개 근거를 tenant 적용 사실로 바꾸지 않습니다. | 모든 endpoint의 정책 개정·source/currentrights와 실제 지역 표시 조합은 미확인입니다. |
| TSC-A050 | partially_verified | R5/R10/L07. 공개 quota≠실제 확보, 확인된 집계chip0과 맥락없는0·시점/업무 배정을 구분합니다. | 예약/EOL/status/효력의 모든 source와 UI는 미확인입니다. |
| TSC-A051 | partially_verified | R2/R6 + L03/L05/L06/L08. unknown packet 검토 고정은 가능하지만 pending/필수 fail은 실행 적격 선택에서 제외합니다. | 모든 추천/선택·한도·승인 해제 조합과 P2 수정 후 회귀는 미확인입니다. |
| TSC-A052 | partially_verified | R5/R7/R8/L05. 공통 기반·대체 경로 정책·read/process/currentrights를 확인합니다. | 모든 복구 조합과 파생 출력의 권리 전 경계는 미확인입니다. status로 미래 장애 확률을 만들지 않습니다. |
| TSC-A053 | partially_verified | R8/R10 + L05/L06. D01의 정확한 fixedID/fingerprint·영향 링크·작업 목록과 현재권리를 확인했습니다. | 가격/모델/방법/EOL/정책 사건별 모든 dependency·다음 행동 매핑은 미확인입니다. |
| TSC-A054 | partially_verified | R8/R15 + L03/L05/L06. 조회·읽음·same-key 재시도에서 선택/job/신호 쓰기가 없음을 확인했습니다. | 동일 논리 source event의 신호 생성 경쟁·반복 알림 중복 억제 전체는 미확인입니다. |
| TSC-A055 | partially_verified | R8/L01/L06. 허용 과거 fixed 읽기·source 갱신 종료·coverage 설명을 보존합니다. | 모든 종료/지연 source의 D01/D04 빈 화면·오류·능력0 구분 브라우저는 미확인입니다. |
| TSC-A056 | partially_verified | R8/R15/L03/L05. 원값·fingerprint·old 선택 유지와 현재권리 회수의 원문 차단을 확인했습니다. | 영향 사건별 새 검토의 전 조합과 허용 metadata만 남기는 모든 출력은 미확인입니다. |
| TSC-A057 | partially_verified | R4/R5/R8/L03. 직접 joint·같은 cohort·전모집단·분모0과 주변율 곱 금지를 확인했습니다. | E01/E12의 안전/채택·공동 채택 전 집계 oracle와 출력 조합은 미확인입니다. |
| TSC-A058 | partially_verified | R8/R11 + L03/L06/L08. 실제 적용 pin과 등록 capture를 조회하고 coverage·합성 의존·기존 선택을 분리합니다. | 시연 QA Oct1..2는 적용 Oct13보다 앞섭니다. coverage 미고정/적용 전 관측은 unknown이며 적용 후 효과 달성의 증거가 아닙니다. |
| TSC-A059 | partially_verified | R8/R11/L03/L08. expected 불변·다른 config/cohort/기간/분모 거부·정정 및 causalEffect=false를 확인했습니다. | 모든 수요·난도·가격·동시 변경의 조정 비교 양성은 미확인입니다. 전후 차이를 고객 인과 절감으로 쓰지 않습니다. |
| TSC-A060 | partially_verified | R8/R9/R11 + L03/L08. 기간원가·현금·공수 원값과 financeConfirmed/realizedSavings=false를 구분합니다. | E12 재투입·매출·시간가치의 전체 oracle와 이중 편익 반례는 미확인입니다. 시연 미확인을 실제 ROI로 채우지 않습니다. |
| TSC-A065 | partially_verified | R6/R7/R8 + L03/L05/L07. org/mode/부모 scope·현재 actor/rights와 실제 SQL 고정 참조를 검사합니다. | 모든 cache/내보내기/상세의 교차 scope 조합과 API P2 두 건은 추가 확인 대상입니다. customer fixture≠고객 연동입니다. |
| TSC-A066 | partially_verified | R6/R8/R10 + L03/L05. receipt/cache/fixed/report/복원에서 현재 권리를 재검사하고 원문을 차단합니다. | 모든 membership/currentroles·CSV/print/bulk 전 경계 및 API P2 수정 후 회귀는 미확인입니다. |
| TSC-A067 | partially_verified | R6/R15 + L03/L04. 메모리 SQL과 실제 PG 두 연결에서 N06/N07 same-key·CAS·실패 시 중복/부분 쓰기 부재를 확인했습니다. | N02 포함 모든 명령/감사·멱등 경쟁 조합은 미확인입니다. PG 선택 시험 1건/skip1건을 전체 경쟁 PASS로 확대하지 않습니다. |
| TSC-A068 | partially_verified | R6/R15 + L03/L05/L06. N01 RO snapshot·인증POST와 D01/PUBLIC 조회 무쓰기·외부 재수집 부재를 확인했습니다. | 모든 GET/근거 경로와 로그의 금액·원문·비밀 출력 전수 감사는 미확인입니다. |
| TSC-A069 | partially_verified | R11 + L03/L06. 실제 DB와 Next에서 합성3업무 등록→분석→고정→선택/적용 pin→재조회가 동작했습니다. | 새 browser 이후 METR/v3/P2 변경의 전체 재실행은 미확인입니다. 실제 고객 API/지급/효과는 held입니다. |
| TSC-A070 | partially_verified | R6/R8/R9 + L03/L06/L08. known0/null/unknown·부분/제외를 보존하고 검토 고정과 실행 적격을 분리합니다. | 모든 graph/table/detail과 affected 출력의 상태 조합은 미확인입니다. |
| TSC-A071 | partially_verified | R10/L05. CSV 원값/basis·권리 회수·파생값 차단과 두 번째 snapshot 권리를 확인했습니다. | 차액/순위/좌표/CI/tooltip/count/bulk 및 실제 CSV/print의 역산 전 경계는 미확인입니다. CSS 인쇄 시험은 권리 전수 시험이 아닙니다. |
| TSC-A072 | partially_verified | R1/R6/R8/R10 + L01/L02/L03. old strict·형식1/2/3·new explicit job/fixed reader·구형 결과 재조회·78258 재현을 확인했습니다. | 모든 legacy model-costs·cost_graphs/sensitivity와 artifact 조합의 전체 회귀는 미확인입니다. 새 형식을 old decoder에 위장하지 않습니다. |
| TSC-A073 | partially_verified | R6/R8/R9 + L03/L04/L06. cancel/lease/CAS/hash·late preview 및 브라우저 고정 pin을 확인했습니다. | 실제 경쟁·권리 회수·늦은 완료/편집 복구 전 조합과 API P2 수정 후 회귀는 미확인입니다. |
| TSC-A074 | partially_verified | R4/R5/R8/R14 + L03/L05. 경제 사건 중복·credit·공동 분모·통화/basis·현금 부분집합을 대사합니다. | opening+delta+residual=closing와 조직 배부/미배부 합계의 모든 oracle는 미확인입니다. |
| TSC-A075 | partially_verified | R1/R12의 AA 하위 파일 + L01/L02. 누락null·coverage·원천 날짜/단위·종료·stable ID와 v3 범위를 보존합니다. | 모든 필터/페이지/총계/순위/cursor/asOf/dataThrough 경로는 미확인입니다. 한 페이지를 전사 총계로 만들지 않습니다. |
| TSC-A076 | partially_verified | R8/R15 + L03/L05. 같은 head 재사용·다른 head/권리 거부·원천 정정 및 fixed/current read를 구분합니다. | TTL 만료·모순 개정·sourceversion·유효기간 변경 전 조합은 미확인입니다. 자동 기록 삭제/TTL 튜닝은 비범위입니다. |
| TSC-A077 | partially_verified | L06의 실제 Next4 PASS + L08. 키보드 drawer 초점 복원·Light/Dark·Print CSS·단위/상태·한국어 조건을 확인했습니다. | 전체 화면/dialog/filter 복구와 OS 인쇄/PDF 출력은 미확인입니다. METR/v3 이후 새 화면은 DOM 확인이며 최신 실브라우저 증거는 아닙니다. |
| TSC-A078 | partially_verified | L06. 실제320/390/1440 화면·표 스크롤·키보드와 Chrome tabs.setZoom/getZoom 200%를 확인했습니다. | 모바일 전달 성공/거부·취소·복구의 모든 여정은 미확인입니다. CSS 확대만으로 대체하지 않았습니다. |
| TSC-A079 | partially_verified | L09. 동일DB50업무·동시20HTTP의 실제 handler, RO 권리·server pin·20응답 정합성 및 p95 실패/상한을 기록했습니다. | p95 70.038/70.261/71.599초는 2/3/2초 목표 FAIL입니다. timeout/quota/상한 전 경계와 최신 수정 재계측은 미확인입니다. |
| TSC-A080 | partially_verified | R10 + L02/L04/L05. old/new bytes·원 receipt·복원 뒤 현재권리와 78258 독립 SHA/원문 위조 거부를 확인했습니다. | 모든 보존/재배포 metadata와 artifact·retention·처분 조합은 미확인입니다. 자동 삭제/운영 처분/상한 변경 승인이 아닙니다. |

## 3. 현재 핀과 과거 원문 보존

현재 공급망 source hash는 `6e7e617693c90dc52e42c36600ea5c97146e62e2fa79380279f4b43d86109382`입니다. 현재 legacy projection hash는 `ed13a0046649160ffe799a3c7634e36e28be3da8504b61d96423eb11b4f30062`입니다. source hash 일치는 현재 이용 권리나 완전한 재현·전체 품질 PASS를 대신하지 않습니다.

과거 `78258dacb94c8d4c00c7856263ec1da458df63c8dd3002c096c485f54b962a30` manifest112개 중111개는 현재 LF SHA/bytes와 일치했습니다. 유일한 차이는 모델 성능 계약의 I02 확장입니다. 과거 원문 `00cfb1aaf9b66321ff5e906b01e41fe2bb49f23387467abe8c80cd225b0af53f`/5675B를 기존 archive에서 정확히 복원했으며 현재 `a668f453a3ae1048f2e73b7219c9de7f7a3e50492033d2815a84b03a418e8f64`/6649B의 계약 확장을 제거하지 않았습니다.

[최초 guarded 보존](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-legacy78258-preserve-01-result.json), [strict checker](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-legacy78258-check-01-result.json), [current 갱신](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-legacy78258-current-refresh-01-result.json)은 모두 exit0/guardStopped=false입니다. 새 독립 archive bundle SHA는 `0442888ee01f6af31900ab247ff582ef44255ce5648a33a4d5092c51479ab7b8`입니다. 새 원문/metadata/bundle을 wx로 추가하고 registry의 과거 exact hash 분기를 current보다 먼저 둡니다. L02는 current와 다른 핀에서도 실제 legacy replay를 확인하며 metadata와 함께 바꾼 위조를 거부합니다. 기존9 archive·서식 전5 archive·그 이전4 legacy 원문을 덮어쓰지 않았습니다.

설계 원안 [20261013-full-design-v1.zip](../../design/token-supply-chain-optimization/history/20261013-full-design-v1.zip)은 169027B, SHA256 `73ea836418b77d49ea2304d30bd30f621c5488cf7d7ab9a3b4cd498d56ee3b9a`입니다. 08 원문도 변경하지 않았습니다. 이 보존 기록은 운영 자료 처분·새 이용 허가·상한 변경 승인이 아닙니다.

## 4. 성능 실패와 시연 관측의 한계

L09는 초기 seed/등록 비용(132465.1197ms)과 cold/warm HTTP 측정을 분리합니다. 실제 Request/Response route handler를 process 안에서 호출했으며 서버 네트워크·TLS·브라우저·process cold start는 측정하지 않았습니다. 50개 업무는 service/definition/requirement/case 및 job/freeze를 같은 업무 DB에 등록했습니다. 등록 QA dataset은 0개이며 품질·제공 원가·확보량은 미확인입니다. 이 fixture의 전조직 조회 부담을 계측한 결과이지 등록 실측 QA 50개를 계산한 성능은 아닙니다. 실제 handler의 RO 권리·등록된 server pin·응답 정합성은 20건 모두 확인됐습니다. warm 표본은 요약7·preview7·N06 접수6이며, 작은 표본의 nearest-rank p95는 각 동작의 최댓값입니다.

| 동작 | 실제 warm p95 | 목표 | 목표 판정 |
|---|---:|---:|---|
| 요약 | 70038.3884ms | 2000ms | FAIL |
| preview | 70260.6071ms | 3000ms | FAIL |
| N06 접수 | 71598.7536ms | 2000ms | FAIL |

cold 값은 요약 9676.4523ms·preview 58.3408ms·접수 214.1697ms입니다. warm SQL 28610회이며 job 완료는 접수 측정에 포함하지 않습니다. A079의 실측·상한·실패/미확인 기록 증거와 시간 목표 미달을 별도로 유지합니다. 단순 mock 통계·SQL 감소·단위 시험으로 목표 달성을 주장하지 않습니다. 추가 timeout/quota/상한 경계와 후속 수정의 같은 50/20 재측정은 남아 있습니다.

현재 승인 상한 32GiB와 이전 24GiB 기록을 보존합니다. Node guard는 실행당 새 디스크 DB 최대 8개·fixture 512MiB·최소 free 16GiB를 검사합니다. fixture 수는 동시 HTTP 요청 20건이나 동시 run 8개과 다른 값입니다. Python reservation은 산술 검사이며 동시 예약 차단 증거가 아닙니다. 무거운 실행은 통합 담당이 직렬 관리합니다. 증거·DB·원문을 지워 상한이나 목표를 맞추지 않았습니다.

세 업무의 등록 QA 기간은 10월 1일 00:00Z~2일 00:00Z이며 실제 합성 선택·적용은 10월 13일입니다. D04는 별도 applied/capture pin을 읽지만 과거 QA를 적용 후 실측으로 바꾸지 않습니다. 현재 `APPLICATION_COVERAGE_UNFIXED`, 기간 대사 시 `COMPARISON_PRECEDES_APPLICATION` 제한을 유지합니다. 서로 다른 기간을 forecast로 승격하는 예외·과거 QA 날짜 수정·고정 문서 덮어쓰기·coverage-only 새 단계는 추가하지 않았습니다. 관측 연결/미확인 처리 증거와 적용 후 joint·원가·공수·현금 효과 증거는 별개입니다.

## 5. 계속 제외하는 16개와 후속 확인

제외 기준은 `TSC-A013`, `TSC-A014`, `TSC-A015`, `TSC-A016`, `TSC-A017`, `TSC-A019`, `TSC-A021`, `TSC-A022`, `TSC-A023`, `TSC-A024`, `TSC-A032`, `TSC-A040`, `TSC-A061`, `TSC-A062`, `TSC-A063`, `TSC-A064`입니다. 64개 분모에 넣거나 미구현 backlog로 되살리지 않습니다. 범용 DAG·독립 검증 계획/holdout 운영·예산 곡선 solver·TTL 튜닝·scheduler/routing·새 portfolio/minimax/정보가치/직종 최적화는 비범위입니다. 기존 결과 동등성·공유 자원·원가/현금·한도/승인·cache 권리/기간 보호는 위 현재 기준에서 유지합니다.

API P2 수정 후의 실제 회귀, 전체 coverage/build/static와 Main/platform 전체 E2E, 성능 개선 후 재계측은 다음 확인입니다. 이 문서는 소스 구현이나 시험 수로64개 최종 PASS를 선언하지 않습니다. 새 결과가 종료되면 시각·실행명·실제 범위·남은 조건을 후속 항목에 추가합니다.

## 6. 후속 로컬 보완과 실제 확인 범위

이 절은 **2026-10-13 03:42:37 UTC**까지 종료한 추가 증거입니다. 앞의02:43:19 UTC cutoff·L01~L09·64개 표는 당시 기록으로 보존합니다. 그 표의 “API P2 수정 중”, lint5오류, A060 확인 부족을 현재의 미구현 사실로 기계적으로 읽지 않습니다. 아래 추가 결과도64개 전체 PASS나 실제 고객 연결 완료를 선언하지 않습니다.

| 약호 | 실제 종료 결과 | 앞 기록과의 관계 |
|---|---|---|
| L10 | [v3 status GREEN/slot RED02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-v3-status-green-slot-red-02-result.json), 02:56:42→02:57:32, exit1·54PASS/2FAIL | v3 schema와 같은 GET status·발행 조회의52하위시험 PASS로 API P2 두 건을 보완했습니다. slot4시험의2PASS/2FAIL과 구분합니다. 이 혼합 실행 전체를 PASS로 기록하지 않습니다. |
| L11 | [METR slot/v3 최종 GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-metr-slot-v3-final-green-01-result.json), 03:08:16→03:08:51, exit0·6파일62시험 PASS | slot 닫기/unmount 후 ID가 도착해도 compare를 시작하지 않는 경계와 Main·METR·pinned reader·형식3 회귀입니다. 기관/조건/성공 수준/scaffold/전문가 분·CI/혼합 suite·원문 hash/권리 미확인을 보존합니다. 최신 실제 브라우저 증거는 아닙니다. |
| L12 | [A060 가치 경계 RED01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-followup-value-boundary-red-01-result.json), 03:30:07→03:30:25, exit1·6FAIL/20PASS; [가치/batch 최종 GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-followup-value-batch-final-green-01-result.json), 03:38:26→03:39:03, exit0·10파일77시험 PASS | 등록 재배치/unknown·공수/적용 제한·기존 부모 패널과 G07/가치 상세 역산 차단·원값과 독립 현금·인과/실현/재무 false, reader/DTO, 고정 대안 batch 반환순서 독립8시험 및 old archive14시험입니다. |
| L13 | [6e7 archive GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-6e7-archive-green-01-result.json), 03:31:47→03:32:06, exit0·2파일14시험 PASS | 6e7 과거72원문·strict bundle/declaration·원fixture/hash·archive 실제 재현/live 미호출·위조 거부입니다. L12에 같은14시험이 포함되므로 독립 시험 수로 더하지 않습니다. |
| L14 | [실제 SQL/persistence/followup GREEN09](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-sql-persistence-followup-green-09-result.json), 03:41:01→03:42:37, exit0·2파일3시험 PASS | 신규 pin·일괄 조회·실제 HTTP/SQL 세 합성 업무 여정의 후속 확인입니다. 실제 고객 연결·적용 후 효과 달성·최신 브라우저까지 확대하지 않습니다. |

모든 위 result는 `guardStopped=false`입니다. 현재 보완의 기준별 영향은 다음과 같습니다.

- **A002/A004/A075 및 P2 관련 A012/A020/A051/A065/A066/A073:** L10/L11로 실제 v3/GET·slot의 국소 보완을 확인했습니다. METR 시간 지평은 외부 전문가 과제 길이이고 회사 성공률·API 지연이나 self-host 후보로 변환하지 않습니다. 공개 원천 권리는 unconfirmed이며 현재 read/internal_report 제한을 보존합니다. 최신 실제 브라우저·전체 역할/출력 조합까지 확인한 것은 아닙니다.
- **A060 및 A058/A059/A070/A071:** L12로 새 관측 projection의 등록 재배치와 미등록 unknown, 현재 공수/적용 제한을 기존 부모의 공수·재배치·가치 귀속/G07 표시에도 적용했습니다. 초기 독립 검토의 “재배치·가치 화면 전체가 없다”는 추정은 정정했습니다. 기존 패널은 이미 있었고 신형 제한/값을 그 패널에 연결하지 않은 것이 실제 공백이었습니다. 새 공수 계산·재배치 UI·실현 편익 합산은 만들지 않았습니다. 과거 QA가 적용 후 효과로 바뀌거나 실제 고객 ROI가 확인된 것은 아닙니다.
- **A003/A065/A072/A080:** L12/L13은 고정 대안 batch의 반환 순서가 조회 정합을 바꾸지 않고 현재 scope/head/hash/child 검증을 보존하는8시험 및 이전6e7 원문 재현을 확인합니다. 모든 artifact 복원·권리·내보내기의 전체 인수로 확대하지 않습니다.
- **A003/A058/A065/A067/A069/A072:** L14는 `supply-chain-persistence` 및 `token-supply-chain-demo-journey`의 실제 SQL 저장·재조회와 합성 세 업무 등록→분석→고정→선택/적용→후속 capture 조회를 확인합니다. 기존3업무 관측의 기간/coverage unknown은 유지하며 실제 고객 성과를 주장하지 않습니다.

“부분 확인58개”는 “미구현58개”와 다릅니다. 실제 caller·DTO·reader·UI와 저장 여정이 존재하며 현재 후속 증거를 기준별로 더 연결할 수 있습니다. 한 기준의 전 조건·실제 출력/경쟁/최신 브라우저 증거가 부족한 경우는 남기되 같은 기능을 다시 구현하거나 retired16개를 새 backlog로 되살리지 않습니다. 원64개 표의 상태·CSV·07·계획 원장을 이 절에서 변경하지 않습니다.

### 현재 pin과 독립 원문

현재 공급망 pin은 **`e77b60e6ce52e71433f0ff8b0510b0be53c9a4e48348d20e5b265f5d808c3c79`**, manifest72파일입니다. 3절의6e7은 당시 현재 pin이며 지금은 별도 과거 원문입니다. [6e7 보존 실행](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-6e7-archive-preserve-01-result.json), 03:28:45→03:28:46, exit0은 strict archive bundle `8d7365c363da8fe3db3e64ce4dc43cd6b321aa2389f9da583ef92a5eec88cc7d`를 기록합니다. 원72개의 raw bytes와 재현 fixture **16890B/SHA256 `f20471236355bff56944e4d75675e9292927be55b2ae5410732552456659b55d`**를 그대로 보존했습니다. 원bundle/fixture/과거 요청 hash를 현재 값으로 덮지 않았습니다. L13은 source 보존과 실제 archive 재현을 함께 확인하며 현재 이용 권리 허용을 대신하지 않습니다.

### 전체 품질과 최신 브라우저의 남은 범위

[type12](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-12-result.json) 03:10:20 exit0, [arch04](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-arch-04-result.json) 03:11:13 exit0, [lint04](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-full-04-result.json) 03:13:22 exit0·오류0/경고53을 추가합니다. 이는 A060 생산 변경 전 검사이며 이후 소스까지 전체 통과했다고 기록하지 않습니다.

[format06](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-format-check-06-result.json)는03:14:55 exit1·e2e flows1파일이었습니다. [style07](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-style-write-07-result.json)과 [style08](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-style-write-08-result.json)은03:18:28/03:35:51 exit0이지만 후속 전체 format:check 결과는 이 절에서 아직 확인하지 못했습니다.

실제 SQL09의3시험 PASS는 L14로 추가했습니다. 통합 담당이 전체 coverage/build/static·최신 브라우저·후속 성능을 직렬 검증 중입니다. 성능 green07은 진행 중이며 아직 종료하지 않은 작업을 PASS로 기록하지 않습니다. L06의 과거 브라우저4PASS는 최신 METR/v3/P2/slot/A060 화면 검증을 대신하지 않습니다. L09의 동일50업무/20요청 p95 약70~72초 실패도 그대로 남습니다. 실제 고객 연결 held·합성 Auth와 real Clerk 전체 여정·운영 배포는 각각 별도입니다.

## 7. 후속 실제 성능 green07과 A079

6절의 진행 중 표시는03:42:37 UTC 당시 기록으로 유지합니다. 추가 증거 **L15**는 [tsc-i23-performance-green-07](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-green-07-result.json), **03:44:57→03:48:38 UTC, exit1·guardStopped=false·220.7423초**입니다. [계측 원문](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-1791863107176-0a647b4a-f0e0-43ee-a087-3d8d325c1957.json)에서 같은50업무·동시20요청의 정합성20개는 PASS이지만 p95는 목표를 계속 초과합니다.

| 동작 | warm 표본 | 실제 p95 | 유지한 목표 | 판정 |
|---|---:|---:|---:|---|
| 요약 | 7 | 62217.7145ms | 2000ms | FAIL |
| preview | 7 | 62462.4532ms | 3000ms | FAIL |
| N06 접수 | 6 | 63847.7344ms | 2000ms | FAIL |

warm SQL23010회는 직전28610회 대비5600회, **19.57% 감소**입니다. seed SQL92904회와 seed124343.6086ms는 warm 동시 배치63848.516ms와 별도입니다. 고정 대안의 ID map batch1조회/개별0·반환 순서 독립8시험과 L12의77 GREEN, L14 실제SQL3 PASS는 기능/정합성 증거입니다. 이 결과로 시간 목표나 A079 전체 PASS를 선언하지 않습니다.

한 PGlite memory SQL 업무 DB에50업무를 등록한 실제 handler의 process 내 Request/Response 계측입니다. Native PostgreSQL·네트워크/TLS·브라우저·process cold start·운영 SLO 실측과 구분하며, 접수에는 job 완료를 포함하지 않습니다. warm 표본7/7/6의 nearest-rank p95는 각 최댓값입니다. 조건/목표를 상향하거나 표본·권리·원문 검사를 줄이지 않았습니다. L15는 A079의 실제 재측정·실패 기록을 보강하며 시간 목표 미달은 남습니다. 전체 품질·최신 브라우저·현재64개 최종 수용·real Clerk 전체 여정은 별도이고 실제 고객 연결은 held입니다.

## 8. 06:03:43 UTC 추가 납품 증거와 남은 검증

2026-10-13의 실제 종료 결과를 append합니다. 앞의 판단 시점과 실패 원문을 보존하며 08 초안·기준64개/retired16개·원본 CSV의 상태는 바꾸지 않습니다. 세부 시각·결과는 [09 추가 종료 원장](09-live-verification-ledger.md)에 연결합니다. 아래 선택 시험 수는 서로 겹치므로 독립 기준 수로 더하지 않습니다.

| 증거 | 실제 결과 | 납품 범위와 한계 |
|---|---|---|
| L16 [긴 DB 국소 GREEN02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-long-db-isolated-green-02-result.json) | exit0·4파일4 PASS/32 skip, runner259.64초 | native GPU/FX, 고정 외부 대상 파일 DB, multi-axis, 합성 회사 설정의 선택한 실제 여정을 확인했습니다. 전체 coverage나 제품 p95 PASS가 아닙니다. |
| L17 [청구 조건 rollback GREEN02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-billing-condition-rollback-green-02-result.json) | exit0·1 PASS/6 skip, runner39.99초 | 감사 action3개와 work-signal 저장 실패의 rollback을 확인했습니다. |
| L18 [제공원가 RED01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-provided-cost-consumer-red-01-result.json) → [GREEN02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-provided-cost-consumer-green-02-result.json) | 4 FAIL/4 PASS → exit0·8 PASS, GREEN runner54.96초 | A026의 기존 D02 표·drawer가 제공원가5/직접joint2/단가2.5·partial 귀속·부분합·원 통화·청구 대사·분모0/null을 typed 원값으로 읽습니다. 전체 TCA·순위·승인 금액으로 승격하지 않습니다. |
| L19 [artifact/payment GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-artifact-storage-and-payment-green-01-result.json) | exit1·8 PASS/1 FAIL | 보관 producer의 중복 classification fixture 실패를 보존합니다. 이 실행의 이름만 보고 전체 PASS로 세지 않습니다. |
| L20 [old-read/analysis 혼합01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-old-stored-access-red-and-analysis-green-01-result.json) → [old-read RED02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-old-stored-access-red-02-result.json) | 혼합01은 analysis3 PASS·old suite import FAIL/0시험, RED02는 실제 N07 fixture의4시험3 FAIL/1 PASS | 실행되지 않은 assertion과 실제 현재 권리 경계 실패를 분리합니다. 과거 고정 원문은 당시 엔진으로 재현하고 현재 권리는 별도로 확인합니다. |
| L21 [artifact/old-read 최종 GREEN03](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-artifact-storage-old-read-final-green-03-result.json) | 실행 전체 exit1·7파일14시험 중12 PASS/2 FAIL | portfolio2+새 SC portfolio2+analysis3+지급/청구2의5파일9시험은 모두 PASS입니다. old-read 정상 GET·decisions·위조 거부3개도 PASS입니다. provider120초 timeout(본문132,018ms)과 권리 회수 응답의 실제422/기대403은 실패로 유지하며 다음 재시험을 기다립니다. |

0080의 현재/보관 해시 엄격 분기와 분석 null 거부, 새 SC의 unknown TCA overlay, 전체 재서명한 원가·scope·claims·선택·가짜 TCA pin의 SQLSTATE23514 거부를 L21의 선택9시험으로 확인했습니다. 원0072/0077·순수 계산·과거 archive는 보존했습니다. 지급 fixture는 등록된 합성 기간 해석 증거를 두 mapping에서 재사용하며 실제 지급·원본 예산 재승인으로 바꾸지 않습니다. 국소 DB 증거는 모든 역할·출력·고정 형식의 전체 인수를 대신하지 않습니다.

[DBcheck02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-db-check-after-artifact-02-result.json)는 exit0/16.86초, [type15](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-15-result.json)는 exit0/47.4초, [arch06](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-arch-06-result.json)는 exit0/25.53초·2480 modules/14157 dependencies, [lint06](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-full-06-result.json)는 exit0/134.07초·오류0/기존 경고53입니다. 작성 중 종료된 [format08](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-format-check-08-result.json)은06:02:18 UTC **exit1·old-read 시험1파일 서식 경고**입니다. 후속 formatter 실행이나 이후 전체 서식 검사 PASS는 별도입니다.

전체 coverage UUID **19ebf6e0-4e62-4910-878d-848a956024ba**는 [04:49:43 UTC 중단](../../../output/token-supply-chain-final-quality-20261013/native/19ebf6e0-4e62-4910-878d-848a956024ba/coverage-interrupted-for-isolated-debugging.json)·`completeSuiteExecuted=false`이며 [종료 result](../../../output/token-supply-chain-final-quality-20261013/native/19ebf6e0-4e62-4910-878d-848a956024ba/coverage-result.json)는 exit4294967295/guardStopped=false입니다. 실제 긴 시험 출력과 원 산출물은 보존하며 전체 coverage·threshold 통과를 선언하지 않습니다. 최신 브라우저, 전체 coverage/build/static와 Main·플랫폼 E2E의 완결 증거는 후속 검증 범위입니다.

현재 e77b60e6… 순수 source와72파일 원문·archive를 유지합니다. 저장 상한32GiB와 기존 고유 실행 제한, 실제 고객 연결 held·운영 push/배포 held, 성능2/3/2초 목표 FAIL, 현재64개 최종 수용 미완료를 그대로 둡니다. 이 문서 작성자는 formatter·시험·DB·서버를 실행하지 않았습니다.

## 9. 07:50 UTC 후속 실제 종료와 잔여 작업

[09 후속 종료 기록](09-live-verification-ledger.md)의 old-read/provider GREEN04는2파일5시험이 통과했습니다. 당시 type16·arch07·lint07(오류0/기존 경고53)·format10과 새 실제 빌드 e96도 통과했습니다. 이 숫자를64개 전체 인수 완료로 확대하지 않습니다.

e96의 Main 전용252개는230 PASS/22 FAIL입니다. 원380개의 나머지128개는 해당 실행에서 미실행이고 전체 집계는false입니다. 모바일 메뉴 부모 폭·환율 배치·입력 여백과 시험 포트/파일 경로를 보완했으나 후속 화면 통과는 남습니다. privacy 실패는 기대3100/설정3300의 불일치였으며 이번 trace의 쿠키는 없고 요청122건은 같은 origin입니다. 고객 인증·운영 개인정보 검증으로 확대하지 않습니다.

SDK 검사10개와 실제 빌드의 클라이언트 검사는 통과했습니다. static은 이어진 TC manifest63f66의 원문2개 불일치로 실패했습니다. 기존 archive에서 정확한 과거 원문을 확보했고, 과거 결과를 재현하는 독립 보존과 새 TC identity 검증을 진행합니다. 현재5개 공급망 관련 순수 핀은 유지합니다.

핵심20/24개 로컬 구현과 통합 검증·성능·최종 정리4개 진행 상태를 유지합니다. 전체 coverage·플랫폼·380개 전체 실행·64개 최종 수용이 남았으며 성능 목표 미달,32GiB 상한, 고객 연결·운영·push 보류는 그대로입니다.

## 10. 09:50 UTC 인수 기록과 A079 국소 GREEN 추가 대사

앞선 절의 cutoff·Main22 FAIL/128미실행·static 실패·32GiB는 당시 기록으로 보존합니다. 최신 [09 원장](09-live-verification-ledger.md)과 [HANDOFF09:50](../../../HANDOFF.md)을 대사했으며 핵심 **20/24개 implemented_local·4개 in_progress**, 현재64개 최종 수용 미완료·retired16개 제외는 유지합니다. 부분 확인을 미구현으로 바꾸거나 국소 통과를 전체 수용으로 승격하지 않습니다.

| 추가 종료 증거 | 실제 결과 | 확인 범위와 남은 검증 |
|---|---|---|
| [TC old63 GREEN05](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-tca-63f660-registry-green-05-result.json)·[현재 TC/p99/DB GREEN06](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-tca-current-and-tail-green-06-result.json) | 각각3파일21 PASS·3파일16 PASS | 과거63f66의66원문·생성기·identity·독립bundle007d3f…와 정확재현/위조거부를 보존하고 현재TC449971…/69파일을 검증했습니다. 공급망·분석·workflow·portfolio·multi-axis5핀과 old archive 원문은 유지하며 실제 고객/운영 DB 완료가 아닙니다. |
| type17·arch08·lint08·format13, [빌드311](../../../output/token-supply-chain-final-quality-20261013/native/31131655-fda5-44d2-bca6-dd94a552369f/build-result.json)·[staticd5](../../../output/token-supply-chain-final-quality-20261013/native/d5d6db40-c7e2-4a85-bdeb-27c25f1269bf/static-result.json) | 각각exit0, lint 오류0/기존경고53·빌드239.24초/static16.68초 | TC449 보완 뒤 당시 검사입니다. **후속 grid CSS/A079 수정 이전** 범위이며 변경 이후 최종 품질 통과로 쓰지 않습니다. |
| [원380개 실행493 집계](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-493759c6-d6ea-45e6-9263-0063e3f3175d/required-suite-aggregate.json) | observedUnique291/380, interrupted=true·allRequiredPassed=false | Main251 PASS/1 FAIL·API3 FAIL·demo15 PASS/3 FAIL입니다. security3/evidence6은 시험과 정상 종료까지 PASS입니다. shares4/exports5 raw 시험 PASS는 서버 종료 FAIL과 분리하며89개 ID는 관찰하지 못했습니다. 새 시험명·표본으로 실패를 지우지 않습니다. |
| [공유 재검증36](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-36cbf663-5c4e-4f89-afae-4778e87ee2d7/fixture-shares-result.json)·[용량 RED01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-storage-byte-count-red-01-result.json) | 공유 개별4 PASS/전체exit1, RED7시험6 PASS/1 FAIL | 소유 PID/journal 저장 확인과 정상 종료 실패를 보존합니다. 정확한 byte 합계·링크 거부·오류 전달을 유지한 후속GREEN과 실제 공유/내보내기 종료는 추가 검증 중입니다. |
| [HTTP bounds01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-supply-chain-request-limits-01-result.json) | exit0/guardStopped=false, 실제 SQL/HTTP1 PASS·40.69초 | 등록 scenario16/17·본문4000/4001 bytes·UTF-8/잘못된Content-Length와 거부 시 revision·평가·audit·idempotency 무쓰기를 확인했습니다. p95 응답 목표나 전체 권리 조합 인수가 아닙니다. |
| [A079 timeout/retry GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-analysis-timeout-and-retry-green-01-result.json) |09:49:23→09:49:57 UTC, exit0/guardStopped=false·2파일27 PASS·34.05초 | lease 내 비동기 응답 대기·timeout 뒤queued 재시도·late 결과 미저장·owner/gen/revision/CAS/현재권리와503 이전 완료 표/고정 차단의 국소 증거입니다. settlement 실패로 남은 **만료 running을 UI가 GET만 반복하는 P2** 및 관련 DB6는 추가 검증 중입니다. |

사용자는 저장 상한 **40GiB**와 전체 검증 진행을 승인했습니다. 실행493의32GiB manifest와40GiB 설정 계약이 충돌해 후속 시작이 실패했으며 소유 PID/tree만 중단하고 tsconfig/next-env 원문을 정확히 복원했습니다. 원 실행·291ID·실패·원 설정은 보존하고 새 UUID부터40GiB를 적용합니다. 최소 여유16GiB·실행당 새 디스크 DB최대8개/각512MiB와 기존 자료 삭제 금지는 유지합니다. 이8개는 동시8run이 아닙니다.

API3은 dev HMR origin 차단으로 HTTP fixture/시나리오 검증에 도달하지 못했고, demo의 전환월 label 부분검색 충돌과 native persistent profile 실행 timeout은 해당 원인으로 분리했습니다. locator/profile·후속 grid CSS와 A079 수정의 실제 재시험은 별도이며 기존 Chrome200% 검증을 CSS zoom/viewport로 바꾸지 않습니다. 전체 coverage·플랫폼·380개/64개 최종 수용, 같은50업무/동시20요청의2/3/2초 p95 목표 실패, 실제 고객 연결·운영·push·배포 held는 그대로입니다. 08 원초안·원안ZIP·CSV·과거 실패·원문/계산 핀은 변경하지 않았고 문서 작성 중 무거운 실행은 하지 않았습니다.

## 11. 10:20:45 UTC 종료 대사와 추가 개선 중단

[09 원장](09-live-verification-ledger.md)과 [HANDOFF](../../../HANDOFF.md)의 앞선 실패·중단을 보존하고 다음 종료 결과를 추가합니다. 문서 작성자는 시험·포매터·서버·DB를 실행하지 않았습니다. 아래 국소 시험 수는 서로 겹치므로 독립 수용 기준 수로 합산하지 않습니다.

| 종료 증거 | 실제 결과 | 확인 범위와 한계 |
|---|---|---|
| [timeout/만료 running GREEN02](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-analysis-timeout-and-expired-green-02-result.json) | exit0·3파일32 PASS·58.63초 | 남은 lease의 비동기 대기 제한·1/2초 backoff·3회 한도·late 결과 무저장·같은 claim/현재권리와503 이전 검증 결과 표시·고정 차단입니다. 만료 running도 기존 run에 전달하지만 실제 재claim은 서버 Clock/권리/owner/generation/CAS가 판단합니다. CPU·IO 강제 중단을 뜻하지 않습니다. |
| [기존 DB lease 회귀01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-analysis-job-lease-db-regression-01-result.json) | exit0·6 PASS·158.93초 | 실제 저장에서 성공/일반 실패의 만료 검사·새 worker·취소·rollback·현재 권리를 보존합니다. 전체 coverage나 운영 DB 검증은 아닙니다. |
| [용량 GREEN01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-storage-byte-count-green-01-result.json) | exit0·2파일12 PASS·11.45초 | 정확한 byte 합계·링크 거부·ENOENT/오류 전달과 최대32개 조회 묶음을 확인합니다. 저장 상한·서버 종료 시간 제한은 완화하지 않았습니다. |
| [공유5ffc 종료](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-5ffc682a-87d0-425f-a870-95d3b51bd59e/fixture-shares-result.json)·[stage proof](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-5ffc682a-87d0-425f-a870-95d3b51bd59e/shares/stage-proof.json) | stage exit0·4 PASS·232.84초, 종료4단계28.037초 | 같은 소유 PID/DB의 journal→fixture/budget→Next→normal exit를 확인했고 원 설정을 복원했습니다. 서버 exit0·signal null이며30초 종료 제한을 유지합니다. 공유4개만 선택한 실행으로 원380개 집계는false, 나머지376개는 미실행입니다. |
| [type18 실패](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-18-result.json)→[type19](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-current-typecheck-19-result.json)·[clock/HTTP 회귀01](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-request-limits-and-clock-regression-01-result.json) | type19 exit0·16.03초, 관련2파일13 PASS·34.02초 | readonly 요청 시각 변경과 입력 union 확인의 시험 오류를 fixture의 mutable clockState·명시적인 입력 검사로 보완했습니다. 생산 계약·lease/claim/CAS·상한 의미는 유지하며 type18 실패를 삭제하지 않습니다. |
| [arch09](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-arch-09-result.json)·[lint09](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-lint-full-09-result.json)·[format14](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-final-format-check-14-result.json) | 각각exit0·31.46/116.94/68.29초 | 당시 전체 소스 검사입니다. lint 오류0·기존 경고53이며 경고0은 아닙니다. 이 문서 갱신 이후 서식 대사는 별도입니다. |
| [현재 빌드a22](../../../output/token-supply-chain-final-quality-20261013/native/a22a4d8e-65a6-47e0-98d4-4f8385548fb9/build-result.json)·[static723](../../../output/token-supply-chain-final-quality-20261013/native/72384131-1784-43b6-9ba8-0cc95c779e89/static-result.json) | 각각exit0·257.8/9.93초 | grid CSS·A079 보완 뒤 현재 소스의 실제 빌드/정적 검사입니다. 과거 빌드311/staticd5와 구분하며 전체 browser/coverage/platform PASS로 확대하지 않습니다. |

최신 원380개 실행 **93ff9932-7c95-40a1-b343-a2d1b557eb62**는 진행 중입니다. 일부 출력이나 준비된 실행을 완료 결과로 추정하지 않습니다. 전체 coverage·threshold와 platform도 미완료입니다. 기존 coverage UUID19eb…의 중단, 원380 실행493의291개 관찰/전체false와 과거 실패는 유지합니다. 현재20개 implemented_local·4개 in_progress 및64개 최종 수용false, retired16개 제외는 그대로입니다.

사용자의 최신 지시는 다음과 같습니다.

> 성능같이 안되는 영역들은 이제 그만하자 더이상 수정 못할것 같아

이에 따라 성능 추가 최적화·반복 측정과 새 보강 범위 확대를 중단하고, 이미 구현한 범위의 필수 검증과 인수인계만 계속합니다. [11 확인한 한계](11-known-limitations.md)의 실제 p95 **62217.7145/62462.4532/63847.7344ms**와2/3/2초 목표 **FAIL**을 유지합니다. A029의 E03 구성별 일회/조회 원가 내역과35.4원/17.7원 양성 증거, A030의 같은 pack 검색·인용·채택 지표 소비의 일부 구현·증거 부족은 완료·retired·100% 인수 면제로 바꾸지 않습니다. I20의 unknown 원가·청구 종료null·cash null을 이 양성 증거로 대체하지 않으며 현금·ROI와 A030을 혼동하지 않습니다.

현재40GiB·여유16GiB·실행당 새 디스크 DB8개/각512MiB·기존 자료 보존과 실제 고객·운영·push·배포held를 유지합니다. 원08·ZIP·CSV·과거 실패·계산 핀·원문·미커밋 자료를 덮거나 삭제하지 않았습니다.

## 12. 11:52:07 UTC 전체 UI 종료와 저장 예약 차단

실행 **93ff9932-7c95-40a1-b343-a2d1b557eb62**의 [원 집계](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-93ff9932-7c95-40a1-b343-a2d1b557eb62/required-suite-aggregate.json)는 required380/observed377, **336 PASS/41 FAIL/3미실행**입니다. `interrupted=true`, `allRequiredPassed=false`, `outerGuardPassedCount=4`입니다. 앞11절의 진행 중 표시는 당시 시점으로 보존하며 지금은 종료·중단 결과를 기록합니다. 41 FAIL은 시험·환경·소비자 전체 인수의 부족이며41개 기능이 미구현됐다는 뜻이 아닙니다. 실패 수리나 시험 제외·완료 승격으로 바꾸지 않습니다.

아래18개 stage는 원 집계의 고유 ID 결과와 각각의 `fixture-<stage>-result.json`을 대조했습니다. PASS 수와 외부 stage의 전체 exit를 구분합니다. 시험이 통과했더라도 외부 guard/정상 종료까지 확인하지 못하면 stage PASS로 확대하지 않습니다.

| stage | PASS | FAIL | 외부 stage exit |
|---|---:|---:|---:|
| main | 251 | 1 | 1 |
| api | 2 | 1 | 1 |
| demo | 17 | 1 | 1 |
| security | 3 | 0 | 0 |
| evidence | 6 | 0 | 0 |
| shares | 4 | 0 | 0 |
| exports | 4 | 1 | 1 |
| final | 5 | 1 | 1 |
| server | 3 | 6 | 1 |
| server-demo | 17 | 1 | 1 |
| v6 | 19 | 13 | 1 |
| native | 3 | 1 | 1 |
| canonical | 0 | 5 | 1 |
| lineage | 1 | 0 | 0 |
| billing | 0 | 2 | 1 |
| materials | 1 | 3 | 1 |
| full-followup | 0 | 3 | 1 |
| counter | 0 | 2 | 1 |

마지막 **disabled3개는 미실행**이며 result가 없습니다. 이를 실패41개나 성공336개에 더하지 않습니다. 원380 stable ID와 baseline SHA `971d488cff386a5a3a38d25c146554f328de68f7f747912da4c2221c2fb63ed9`는 유지합니다. [원 설정 보존/복원](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-93ff9932-7c95-40a1-b343-a2d1b557eb62/preserved/preservation.json)에서 tsconfig.json의 before/restored SHA는 `977df5357c62b7824d83cec4fc8cf767fcbafa816d6442deaa27ad5f6c1fd418`, next-env.d.ts는 `fb51337aa1a56bc98b7080983953bfe1179c819f170f1324532c3b1844556f11`로 각각 정확히 같습니다. 원 산출물·변경 전후 보존본은 삭제하지 않았습니다.

93ff 조직 guard의 종료 총량은 **41981314775B(약39.10GiB)**, 승인 상한은 **42949672960B(40GiB)**입니다. 새1GiB(1073741824B) 예약이 불가해 disabled3개·platform·modern Next4의 새 실행을 보류했습니다. 마지막 coverage는768MiB(805306368B) 예약으로 시도했으나, adapter가 조회한 더 넓은 기존 보존 roots의 총량 **42712863334B(약39.78GiB)**와 합하면 상한을 넘었습니다. [실제 wx 전검사 원기록](../../../output/token-supply-chain-final-quality-20261013/native/coverage-preflight-blocked-20261013.json)은 **11:46:22 UTC, exit1/TEST_STORAGE_TOTAL, exec16037, beforeVitest=true**입니다. Vitest는 시작하지 않았습니다. 서로 다른 roots의 작은 합계를 실행 가능 근거로 쓰지 않습니다. coverage는 시도했으나 미실행이며 전체 coverage·threshold PASS가 아닙니다.

현재 소스는 최종 동결했습니다. 빌드a22/static723·type19/arch09/lint09/format14와 국소32/6/12/13 시험의 통과는 해당 범위로 보존합니다. 일반352MiB(369098752B) 예약도 현재 총량에 들어가지 않아 문서 갱신 뒤 전역 format 재검사는 미실행입니다. 제품 소스는 format14 이후 바꾸지 않았습니다. 사용자 지시에 따라 실패 수리·성능 최적화/반복 측정·새 보강/기능·상한 확대·자료 삭제·재실행·예약 축소·guard 우회는 하지 않습니다. 20 implemented_local·4 in_progress,64개 최종 수용false·retired16 제외, p95 목표 FAIL·A029/A030 일부 구현/양성 증거 부족과 고객/운영/push held를 유지합니다. 이 문서 보강에서 소스·시험·포매터·무거운 검증은 실행하지 않았습니다.
