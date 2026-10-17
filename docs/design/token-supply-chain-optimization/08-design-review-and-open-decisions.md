# 개정 2 설계 대사와 후속 결정

검토일은 **2026-10-13, 현재 설계 개정은 2**입니다. 최종 판정은 **현재 범위의 문서 정합성 충족·후속 구현 준비도 조건부 적합**입니다. 기업의 모델·구성·공급·용량·약정·전환·적용 후 선택을 바꾸는 근거와 보호 규칙을 유지하면서 새 설계·시험 운영·튜닝·최적화 책임을 제거했습니다.

이 판정은 문서·계약의 준비도입니다. 현재 64개 기준은 모두 planned이며 제품 시험·브라우저·부하·고객 효과·운영 인수의 PASS가 아닙니다. 기존 55개 작업·180개 기준·DWI·미커밋 자료·BLOCKED/DELIVERED_WITH_LIMITATIONS와 고객 연결 보류를 유지합니다. 한국어 독해와 원래 조건·수치·확정 수준의 보존을 구분해 검토했습니다.

## 1. 판정의 원본과 확인 범위

[09 범위 판단](09-enterprise-scope-reduction.md)과 [scope-decisions.json](scope-decisions.json)을 현재 범위의 원본으로 사용했습니다. README·01~07·ux/source/synthetic/acceptance JSON·CSV를 교차 대조하고, 현재 명령과 버전의 재사용 근거는 03·05에 연결된 실제 소스에서 확인했습니다. 연구의 24개 질문·16개 후보·12개 원천군을 모두 제품 필수로 해석하지 않습니다.

세 독립 보고서는 당시의 서로 다른 의견을 보존한 자료입니다. 통합 후 현재 범위는 09와 scope-decisions가 정하며 보고서를 현재 구현 완료나 별도 필수 backlog로 읽지 않습니다. 원안은 [개정 1 ZIP](history/20261013-full-design-v1.zip)으로 보존합니다. 이번 대사에서 새 검증 플랫폼·운영 통제 체계는 추가하지 않았습니다.

## 2. 현재 범위의 정합성

| 항목 | 확인한 현재 계약 | 판정 |
| --- | --- | --- |
| 기능 | F01/F02/F03/F07/F09/F11/F12/F14/F15, 9개입니다. F09는 용량·마감이 선택을 바꾸는 안건의 조건부 책임입니다. | scope·UX·01/02·03~07이 일치합니다. |
| 통합/제외 | F05/F13→F02, F08→F07, F10→F09입니다. F04/F06은 제외, F16은 기존 X01만 사용합니다. | CSV 16행은 8 active·1 conditional·4 merged·2 excluded·1 reuse_existing_only입니다. |
| 연구 질문 | 24개 중 active 14·partial 7·신규 범위 밖 3개입니다. Q03/Q05/Q07은 새로운 설계 도구를 제공하지 않습니다. | 01의 질문 표·scope·07의 범위가 일치하며 전체 24개 지원을 보장하지 않습니다. |
| 분석 표현 | G01/G02/G07/G09/G11/G12/G15의 7개 목적입니다. G03 전달 요약·G14 변경 목록은 별도 분석 그래프가 아닙니다. | UX·02/04·scope가 일치합니다. 같은 payload의 표도 허용하며 신규 차트 7개를 강제하지 않습니다. |
| API | 신규 N01/N02/N06/N07의 4개입니다. 요구는 기존 outcomes kind=requirement, 결과는 등록 dataset/fact/evidence binding입니다. | 05·UX·현재 수용 기준에 retired N03/N04/N05가 실행 책임으로 남지 않습니다. |
| 기준 | 현재 64개 planned, 16개 retired_from_current_design, 전체 고유 ID 80개입니다. | 64개 담당은 현재 9개 책임 안에 있고 CSV의 current_owner/통합 행과 연결됩니다. retired 집합은 scope와 일치합니다. |
| 여정·수치 | 기존 합성 업무 3개·J01~J16, V01~V05와 E01~E04/E06~E12의 16개 산술·상태 점검입니다. | 새 개발 agent 시나리오·E05 곡선/E13 minimax를 현재 요구에서 제거하고 번호/원안은 보존합니다. |
| 이관 | DP1 최소 계약→DP2 전달/고정→DP3 관련 공급/현금/관측→DP4 통합 검증입니다. | 제외한 검증 계획·DAG·curve·튜닝이 핵심 기능의 선행 조건으로 남지 않습니다. |

현재 수용 기준의 featureIds는 9개, graphIds는 7개 목적 안에 있으며 새 apiRefs는 4개만 사용합니다. CSV의 current_owner_feature_id와 active_acceptance_ids를 기준별로 확인했습니다. 원안 ID·originalFeatureIds/originGraphIds·retired 이력에 이전 번호가 남는 것은 정상입니다. 이를 활성 기능 요구와 구분했습니다.

## 3. 덜어낸 책임의 보호 규칙

축소는 정확도를 낮추거나 누락을 채우는 작업이 아닙니다. 아래 조건은 현재 핵심·공통 기준에 남아 있습니다.

| 보호 대상 | 현재 책임·기준에서 확인한 경계 |
| --- | --- |
| 전체 비용·동일 사건 | F07·A025~031/A074/A076입니다. 실패·timeout·fallback·tool·검수와 credit를 포함하고 gateway 추정·청구·effective/cash·상위/하위 합계를 중복 가산하지 않습니다. |
| 최소 feed | A026은 전체 시도 비용·직접 joint만 있는 집계와 선택 상세가 있는 경로를 모두 다룹니다. 전체 원가/분모가 확인되면 업무당 원가를 계산하고 원인 귀속 부족은 분해만 partial입니다. 모든 raw trace를 선행 조건으로 강제하지 않습니다. |
| 공동 분모·품질 | F02/F15·A018/A020/A028/A049~052/A057/A070입니다. 같은 업무/recipe/cohort·표본/누락·필수 안전·품질/SLO/채택을 구분합니다. 주변 비율 곱·공개 지수·가짜 균일 품질로 직접 joint나 합격을 만들지 않습니다. |
| 등록 구성·종단 시간 | F07/F09/F15·A026/A034/A038/A057/A060/A074와 E08입니다. DAG 편집을 없애도 시도/검수 비용·최종 결과·공통 실패·마감은 남습니다. 단계 p95 합/최대·평균을 종단 p95/p99로 쓰지 않습니다. |
| 등록 검색/cache | F07·A029~031, 공통 A065/A066/A071/A076입니다. Recall과 최종 채택을 분리하고 등록 cache의 권리·TTL/효력·source 정정 뒤 재사용 가능 여부를 다시 확인합니다. 새 TTL 튜닝·자동 삭제는 없습니다. |
| 선언 공급안·확보량 | 해당 F09·A033~039/A050/A052입니다. 실시간/batch/예비의 같은 수요·마감·배정·공통 기반을 비교합니다. scheduler 없이도 근거 없는 SLO·독립 장애·확보량 승격을 금지합니다. |
| 칩·전력·국내 비용 | F11·A035/A041~044입니다. 고유 물리 칩·정수 묶음·GPU/IT/시설·PUE·임대 전력 포함·국내 전체 요금/FX의 단위·효력을 보존합니다. 누락 전체 요금은 partial이며 0이 아닙니다. |
| 약정·현금·공유 제약 | F12·A045~048/A074와 기존 X01입니다. 배부 감소·시간 가치·정가 차이는 지급 감소가 아닙니다. 잔여 의무·초기 자본·이중 운영·공유 root 한 번·한도·필수 자원/인력·승인을 유지합니다. |
| 적용 후 비교 | F15·A058~060/A074/A076입니다. 고정 expected와 적용 증거·동등 actual을 연결하며 가격/난도/집단 차이를 제한합니다. 전후 차이·확보 시간을 인과 절감·매출·실현 ROI로 만들지 않습니다. |
| 권한·상태·이력 | A065~080입니다. 조직/mode·현재 action/권리·파생 역산·unknown/0·legacy·멱등/CAS·취소/늦은 결과·범위/접근성·처분 경계를 유지합니다. 고정/선택/승인/예산/지급/적용/성과는 별도 사건입니다. |

독립 검증 계획을 제외해도 결과 동등성·구성·평가 방법·표본·누락·split/holdout의 **제공된 메타**는 검사합니다. 새 pack/holdout 설계와 시험 운영을 다시 요구하지 않습니다. 과거 고정 입력은 최신 가격·정책·정정으로 덮어쓰지 않으며 현재 권리는 반환 직전에 다시 확인합니다.

## 4. 자료·API 재사용의 실제 경계

12개 source family는 inventory입니다. source-contracts의 productRole/productScope·adapterPlan은 현재 제품 범위를 구분합니다. AA/ECI·관련 가격/필수 정책·FX와 합성 feed가 기본입니다. InferenceX·국내 전력/임금·taskbench는 해당 결정에 선택하며 METR는 제한된 외부 참고입니다. workforce_ref는 research-only이고 거시 수요·날씨/탄소·전체 Actions/trace/CollectiveX 진단은 현재 제품 책임이 아닙니다.

실제 공개 응답·문서 확인·부분 연구·권리·runtime activation은 별개입니다. AA OpenAPI 확인을 인증 응답 확보로 쓰지 않고 공개 GPU availability를 재고로 쓰지 않습니다. METR human minute·성공 수준·CI를 고객 runtime/성공확률/시간 ROI로 변환하지 않습니다. 공개 임금·FX·전력의 추정 범위는 표시하며 미확인 계약·기본요금·credit를 0으로 채우지 않습니다.

현재 WorkloadRequirementRevision과 outcomes kind=requirement의 저장/현재 권한/감사 경로는 존재합니다. 언어·능력·정책의 typed 소비는 좁은 확장입니다. 기존 MeasurementDataset/fact/evidence의 참조를 새 대안에 연결하려면 **binding·동등성·현재 권리 검증 확장**이 필요합니다. 별도 요구 profile·applicability registry·ValidationPlan을 만드는 전제는 제거했습니다.

N06은 고정 evaluationRunId가 없는 초안에 대해 새 immutable fixed-input 분기가 필요합니다. 현재 job 엔티티 schemaVersion=2와 result format.version=1은 서로 다른 축입니다. 새 입력/결과 format·codec·executor adapter·reader·receipt/UOW를 같은 의미로 연결해야 하며 현재 API가 그대로 받는다고 판정하지 않습니다. N07은 같은 성공 결과·input/source/projection/hash·현재 권리를 검사해 기존 evaluation 책임으로 고정합니다. 기존 period_cost model-costs strict body와 cost_graphs/sensitivity는 재해석하지 않습니다.

## 5. 이번 대사에서 보완한 작은 공백

| 발견 | 반영한 현재 계약 |
| --- | --- |
| A026이 root/attempt 상세 경로만 설명했습니다. | 집계만으로 전체 원가/직접 joint를 확인하는 정상 경로와 원인별 partial을 추가했습니다. 07의 기준 표와 JSON도 일치합니다. |
| retired A032의 cache 만료 보호가 활성 기준에 충분히 드러나지 않았습니다. | A076에 권리·TTL/효력·source 개정의 재사용 제한을 연결했습니다. 튜닝·자동 삭제는 부활시키지 않았습니다. |
| 일부 source adapterPlan에 trace·날씨/탄소·직무 템플릿 실행 제안이 남았습니다. | 현재 productScope와 맞춰 선택 전력·읽기 참고·연구 inventory로 정리했습니다. 원안 variants/접근 기록은 보존했습니다. |

active 요구에서 retired N03~N05·G05/G13·E05/E13을 다시 실행하는 잔여 계약은 확인하지 못했습니다. 통합·제외·원안 이력 설명의 언급은 유지합니다. 현재 scope와 문서 사이에 남은 구현 차이는 아래의 좁은 결정이며 범위 복구나 신규 플랫폼 도입 요구가 아닙니다.

## 6. 후속 구현에서 정할 좁은 결정

| 담당 | 무엇을 정해야 하는가 | 현재 진행 조건 |
| --- | --- | --- |
| 서버·도메인 | 기존 요구/결과 binding의 strict 버전·필드·부모/동등성·audit/UOW 매핑 | 기존 identity·권한·old decoder를 보존하고 필요한 참조만 확장합니다. |
| 계산·서버 | N06 draft fixed-input과 N07 receipt 고정의 입력/결과 format·codec·artifact/reader | live head를 실행 중 다시 읽지 않고 동일 manifest로 재현합니다. 새 job 엔티티·범용 solver는 요구하지 않습니다. |
| 자료 담당 | 실제 소비할 AA/ECI/가격·정책/FX·선택 GPU의 응답 coverage·단위·rights/publication | 기존 고정 허용 참조를 사용하고 미확인 source는 documented/draft로 둡니다. 전체 inventory 활성화는 불필요합니다. |
| 업무·품질 | 같은 산출물·rubric/SLO·필수 안전·검수/실패·등록 결과의 동등성·표본/누락 | 합성 개정과 기존 결과로 흐름을 구현합니다. 공개 점수로 고객 합격을 대신하지 않습니다. |
| FinOps·구매·플랫폼 | 관련 계약/배정·전체 요금·임금 포함·FX·추가 지급/공유 한도의 범위 | 확인한 부분합과 affected unknown을 함께 제공합니다. 개인 급여·BMS·전체 ERP 연결은 선행이 아닙니다. |
| 구현·검증 | 해당 상한·표/필요 그래프·모바일/접근성·취소·legacy·저장/재조회·성능 | 현재 64개 planned와 기존 품질 gate를 실제 증거로 확인합니다. 목표 p95는 아직 달성이 아닙니다. |
| 업무·사업 | 고객 재개·실제 적용/지급·동등 관측과 효과 주장의 방법 | 합성 성공을 고객 검증으로 승격하지 않습니다. 실제 연결·운영·유료 실행은 기존 승인 경계를 따릅니다. |

## 7. 보존과 판정의 한계

ZIP에는 원안 15개 파일과 archive-manifest가 있습니다. 원안 15개 파일의 SHA256을 ZIP 내부 bytes에서 다시 계산해 manifest와 일치함을 확인했습니다. 원안 acceptance의 80개 planned도 보존돼 있습니다. 현재 64개 planned와 16개 retired는 ID를 재사용하지 않으며 기존 독립 보고서·연구·제품 코드·보관 자료를 삭제하지 않습니다.

[문서 검증 기록](document-validation-20261013.json)은 현재 JSON·ID·링크·scope·수치의 정합성 기록입니다. 이번 판정은 제품 코드·시험·빌드·서버·DB·고객/공급자 호출·push·배포·자료 처분을 실행한 결과가 아닙니다. 실제 고객의 과업 빈도·사용성·절감 효과는 미검증이며 자료가 부족한 결론은 partial/unknown·확인 조건으로 제한해야 합니다.
