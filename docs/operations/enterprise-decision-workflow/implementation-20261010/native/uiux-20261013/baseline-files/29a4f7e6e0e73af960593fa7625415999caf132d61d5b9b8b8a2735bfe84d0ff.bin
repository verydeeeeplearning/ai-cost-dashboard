# 확인한 한계와 추가 작업 중단 범위

2026-10-13 사용자는 다음과 같이 지시했습니다.

> 성능같이 안되는 영역들은 이제 그만하자 더이상 수정 못할것 같아

root는 이 지시를 **성능 추가 최적화·반복 측정과 새 보강 범위 확대는 중단하고, 현재 구현의 필수 검증과 인수인계 정리는 계속하는 범위**로 해석했습니다. 이 작업 범위는 root의 해석이며 사용자의 직접 인용과 구분합니다. 미달한 목표나 미완료 기준을 완료·retired로 바꾸거나, 특정 기준의 인수를 면제받았다고 기록하지 않습니다. 이 문서는 새 기능·시험·실행 계획을 추가하지 않습니다.

## 성능 목표 미달

[실제 성능 green07 결과](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-green-07-result.json)와 [계측 원문](../../operations/enterprise-decision-workflow/implementation-20261010/native/tsc-i23-performance-1791863107176-0a647b4a-f0e0-43ee-a087-3d8d325c1957.json)은 같은50업무·동시20요청을 측정했습니다. 응답 정합성20개는 통과했지만, 예열 p95는 다음 목표를 모두 초과했습니다.

| 경로 | 실제 p95 | 목표 | 판정 |
|---|---:|---:|---|
| 요약 | 62217.7145ms | 2000ms | FAIL |
| preview | 62462.4532ms | 3000ms | FAIL |
| enqueue | 63847.7344ms | 2000ms | FAIL |

예열 SQL 조회는23010회로, 직전28610회보다5600회·19.57% 줄었습니다. 조회 감소와 정답 응답을 시간 목표 달성으로 바꾸지 않습니다. 표본은 경로별7/7/6개이며 p95는 각 최댓값입니다. 한 PGlite memory SQL DB의 실제 handler를 process 안에서 계측한 결과로, 운영 PostgreSQL·네트워크/TLS·브라우저·운영 SLO 실측이 아닙니다. enqueue 시간에는 job 완료를 포함하지 않습니다. 사용자 지시에 따라 이 목표에 대한 추가 최적화와 반복 측정은 중단합니다.

## A029와 A030의 확인 부족

[현재 수용 기준](../../design/token-supply-chain-optimization/acceptance.json)의 A029/A030은 등록한 RAG 구성의 원가와 검색 지표·최종 결과를 구분하는 기준입니다. 실제 고객 연동 보류나 합성 자료 사용만으로 기준을 충족했다고 판단하지 않습니다.

**A029:** 기존 `SupplyChainAdditionalCost`와 `evaluateSupplyChainObservationCosts`는 같은 기간·비용 기준의 부가비용을 합산하고 이미 포함된 비용의 중복을 제외합니다. 공통 fragment의 `observationCosts` → `row.providedCosts` → D02 표·drawer가 제공 범위 총액과 직접 joint당 단가를 표시하는 경로도 있습니다. 그러나 [04 E03](../../design/token-supply-chain-optimization/04-decision-calculation-spec.md)의 indexing20원 + query2건×7.7원 = **35.4원**, direct joint2건당 **17.7원/건**을 확인하는 등록 pack과 양성 node·DOM 증거는 부족합니다. 계산 출력에는 indexing·retrieval·rerank·compression·generation의 일회·조회별 내역이 별도로 남지 않습니다. 일반 원가5USD/joint2건 = 2.5USD의 양성 시험을 E03 전체 증거로 대신하지 않습니다.

**A030:** 기존 등록 결과 binding은 pack 개정·hash와 구성·집단을 고정하고 최종 QA/SLO 공동 결과를 전달합니다. 다만 기업 검색·인용·채택 지표를 각각 전달하는 전용 필드와 같은 pack의 양성 소비 증거가 부족합니다. 공개 참고의 generic metric 표시 경로를 회사 검색 결과의 공개 출처로 위장해 사용하지 않습니다. 검색 Recall을 최종 답변 합격률이나 직접 joint 분모로 승격하지 않습니다.

두 기준의 일반 재사용 경로와 특정 양성 증거 부족을 구분합니다. 이번 중단 결정은 A029/A030의 완료·retired 전환이나 특정 사용자 면제를 뜻하지 않으며 추가 보강 개발을 시작하지 않습니다.

## 현금·ROI 증거의 구분

현금·ROI를 A030의 증거로 해석하지 않습니다. 장비의 기간 원가와 초기 현금은 **A044**, E07의 유지300원·변경450원·추가 지급150원·현금 절감-150원은 **A045**, 공유 배부 감소와 유지되는 지급의 구분은 **A046**에 연결되는 국소 계산 증거입니다. 승인·한도·예산·지급 사건의 구분은 **A047**, 미확인 전환 조건과 확정 절감 제한은 **A048**입니다.

공수·시간 가치·여력·재투입·현금·매출·ROI의 의미를 분리하는 기준은 **A060**입니다. 기존 Economic1의 등록·저장·GET ROI0.55는 `investment_assumption`의 양성 수치이며 실제 고객의 실현 ROI가 아닙니다. 기존 화면의 ROI0.2 표시 시험과 NPV·회수기간 계산도 각각의 재사용 근거로만 구분합니다. NPV를 ROI로 부르거나 기존 양성 계산을 새 공급망 화면 전체 검증으로 확대하지 않습니다. I20 합성 자료의 `unknown`·청구 종료 `null`·현금 `null`은 양성 수치 증거로 대체하지 않습니다.

## 남은 검증과 보존 범위

현재20/24개 로컬 구현·4개 진행 중과64개 최종 수용 미완료를 유지합니다. 이전 원380개 실행493의291개 관찰·중단은 보존합니다. 현재 빌드a22/static723과 type19 등 공통 검사는 통과했으나 후속93ff는377개 관찰·336 PASS/41 FAIL/disabled3개 미실행이며 `interrupted=true`, `allRequiredPassed=false`입니다. 외부 guard까지 통과한 stage는4개입니다. 41 FAIL은 시험·환경·소비자의 인수 부족이며41개 기능이 미구현됐다는 판정이 아닙니다. 소스는 최종 동결하고 실패 수리·추가 보강·성능 반복 측정·새 기능·추가 상한 확대 요청을 진행하지 않습니다.

**2026-10-13 11:52:07 UTC 기록:**93ff의 조직 guard 종료 후 저장량은41981314775B(약39.10GiB), 승인 상한은42949672960B(40GiB)입니다. 새1GiB(1073741824B) 예약이 불가해 마지막 disabled3개·platform·modern Next4의 새 실행을 보류했습니다. coverage adapter는 더 넓은 기존 보존 roots를 조회했고 총42712863334B(약39.78GiB)+예약805306368B(768MiB)가 상한을 넘어 **11:46:22 UTC 시험 전 실패**했습니다. [wx 원기록](../../../output/token-supply-chain-final-quality-20261013/native/coverage-preflight-blocked-20261013.json)은 exit1/TEST_STORAGE_TOTAL·exec16037·beforeVitest=true이며 Vitest는 시작하지 않았습니다. coverage는 시도했으나 미실행입니다. 93ff와 coverage의 조회 roots가 다르므로 앞의 작은 합계에서768MiB가 들어간다는 산술 추정을 실제 실행 가능으로 쓰지 않습니다. 전체 coverage·threshold PASS가 아닙니다. 일반352MiB 예약도 불가해 이 문서 갱신 뒤 전역 format 재검사는 미실행이며 제품 소스는 format14 이후 바꾸지 않았습니다. 상한 확대·자료 삭제·재실행·예약 축소·guard 우회는 하지 않습니다.

93ff의 [원 집계](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-93ff9932-7c95-40a1-b343-a2d1b557eb62/required-suite-aggregate.json)와 [설정 보존/복원](../../../output/token-supply-chain-final-quality-20261013/native/fixture-suites-93ff9932-7c95-40a1-b343-a2d1b557eb62/preserved/preservation.json)을 유지합니다. tsconfig.json과 next-env.d.ts는 각각 beforeHash=restoredHash로 정확 복원했습니다. 전체 coverage·platform·380개 및64개 최종 인수는 미완료이며, A029/A030의 일부 구현·양성 증거 부족과 p95 목표 FAIL은 완료·retired·인수 면제로 바꾸지 않습니다.

세부 실행은 [09 검증 원장](09-live-verification-ledger.md), [10 로컬 인수 증거](10-local-delivery-evidence.md), [현재 진행](07-implementation-progress.md)을 따릅니다. 원08 초안·원안ZIP·기존 CSV·과거 실패/중단·현재 및 과거 계산 핀·원문·미커밋 자료는 보존합니다. 고객 연결·운영 변경·push·배포 held를 유지하며 합성 fixture를 실제 고객 검증으로 표시하지 않습니다. 이번 최종 보강은07·실행 원장·10·이 문서에 한정했습니다. 소스·시험·상한은 바꾸지 않았고 무거운 검증·포매터는 실행하지 않았습니다.
