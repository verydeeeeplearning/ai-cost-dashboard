# ACP Token Supply Chain Optimizer 전체 상세 설계

현재 문서는 **2026-10-13 개정 2**입니다. 사용자의 Enterprise 관점 진단 요청에 따라 기업의 공급 선택에 작은 영향을 주는 신규 책임을 덜어냈습니다. [범위 축소 판단](09-enterprise-scope-reduction.md)이 현재 범위의 원본입니다. GPT-6.1 Sol의 구매/FinOps·운영/최소 연동·의사결정 UX 독립 검토와 실제 소스 재사용 확인을 반영했습니다.

제품은 **필요한 품질·시간·보안·용량·예산에 맞는 업무 결과를 어떤 모델·공급·처리 구성으로 제공할지 결정**합니다. 공개 후보를 회사 업무에 연결하고, 같은 조건의 총원가·필수 제약·추가 현금으로 검토한 뒤, 적용 후 결과를 확인합니다. 현재 문서 수정은 제품 구현·고객 연결·운영 검증 완료가 아닙니다.

## 1. 무엇을 덜어냈는가

| 부분 | 현재 범위 |
| --- | --- |
| 핵심 기능 책임 | F01/F02/F03/F07/F09/F11/F12/F14/F15의 9개입니다. F09는 용량/마감 공급 결정에서 적용합니다. |
| 통합 | F05의 결과 근거와 F13 정책은 F02, F08 구성 비용은 F07, F10 선언한 공급안은 F09로 합칩니다. |
| 신규 책임 제외 | 범용 Agent DAG·작업 분할 설계, H/A/M 예산 개선곡선 solver, RAG 세부 튜닝, root별 공급 scheduler, 신규 minimax·직종·정보가치 최적화입니다. |
| 기존 기능 보존 | X01의 유한 조합·공유 원천 비용 한 번·한도/자원/필수 인력 제약·선택/승인은 유지합니다. 기존 Main/Enterprise 코드·URL·계산을 제거하지 않습니다. |
| 표현 | G01/G02/G07/G09/G11/G12/G15의 7개 분석 목적을 재사용합니다. 필요한 표/그래프를 선택하며 7개 새 차트나 기능당 그래프를 의무화하지 않습니다. G03은 전달 요약, G14는 변경 목록입니다. |
| 신규 HTTP 제안 | N01 preview, N02 초안, N06 분석, N07 고정의 4개입니다. 요구는 기존 outcomes kind=requirement 명령, 결과는 기존 dataset/fact/evidence binding을 사용합니다. |
| 수용 기준 | 64개 planned와 16개 retired_from_current_design입니다. 원래 80개 ID와 제외 사유를 보존하며 기존 55/180·DWI 완료 상태는 바꾸지 않습니다. |

기능을 뒤쪽 고급 메뉴로 접는 축소가 아닙니다. 제외한 편집·실험·튜닝·solver 책임은 현재 API·저장·계산·여정·수용 기준에서도 제거합니다. 등록된 구성의 검수·재시도·검색 비용, 종단 SLO, 공유 제약과 근거 검사는 남깁니다. 제외 항목은 전부 필수 후속 백로그로 미루지 않습니다.

## 2. 문서와 기계 계약

| 문서 | 현재 책임 |
| --- | --- |
| [01 제품·의사결정](01-product-and-decision-contracts.md) | 핵심 9개, 연구 질문 24개의 활성/부분/비범위, 사용자 책임·제품 불변식 |
| [02 화면·상호작용](02-screen-and-interaction-design.md) | 후보 비교표 우선의 D02, 조건별 정보·다음 행동, 표/그래프·모바일·테마·접근성 |
| [03 데이터·근거](03-data-and-evidence-contracts.md) | 실제 기존 요구 개정·근거·집계 재사용, 필요한 원천만 확보, 단위·집단·권리·호환 |
| [04 의사결정 계산](04-decision-calculation-spec.md) | 적격성·전체 시도 원가·공동 분모·등록 구성·선언 공급안·국내 TCA·현금·동등 관측, 수치 예제 11개 |
| [05 API·저장·권한](05-api-storage-state-security.md) | 신규 제안 4개, 기존 strict/요구/결과/job 재사용, preview/초안/고정 경계·범위·현재 권한 |
| [06 합성 회사·검증](06-synthetic-scenario-and-validation.md) | 기업 A의 기존 3개 업무, V01~V05, 축소 여정과 보호 규칙 |
| [07 구현 순서·수용](07-delivery-traceability-acceptance.md) | 현재 의존 관계·4단계 이관·64개 planned·16개 제외 기준·완료 증거 |
| [08 현재 설계 대사](08-design-review-and-open-decisions.md) | 개정 2의 정합성·보호 범위·후속 구현 판단. runtime PASS와 구분 |
| [09 Enterprise 범위 판단](09-enterprise-scope-reduction.md) | 독립 관점의 공통점/차이, 16개 후보 전수 판단, minor 책임을 덜어낸 이유와 재도입 조건 |
| [문서 검증 기록](document-validation-20261013.json) | 현재 계약·링크·ID·범위·수치 점검. 제품 시험 증거가 아님 |

현재 범위의 구조화된 원본은 [scope-decisions.json](scope-decisions.json)입니다. [ux-spec.json](ux-spec.json), [source-contracts.json](source-contracts.json), [synthetic-scenarios.json](synthetic-scenarios.json), [acceptance.json](acceptance.json), [design-coverage.csv](design-coverage.csv)를 함께 사용합니다. CSV 16행은 원래 ID의 유지/통합/제외/기존 재사용을 추적하는 것이며 16개 현행 모듈을 뜻하지 않습니다.

독립 의견은 [구매·FinOps](reviews/enterprise-value.md), [운영·최소 연동](reviews/operating-burden.md), [의사결정 UX](reviews/decision-ux.md)에 있습니다. 원안 15개 파일은 [원안 ZIP](history/20261013-full-design-v1.zip)에 바이트·manifest를 보존했습니다. 연구의 24개 질문·16개 후보·모든 원천 목록은 남기되 전부 제품 필수로 옮기지 않습니다.

## 3. 현재 의사결정 흐름

```mermaid
flowchart LR
  P["PUBLIC<br/>AA·ECI·가격·GPU 근거"] --> T["N01 조건 확인<br/>N02 명시적 초안"]
  H["기존 업무 요구·정책<br/>등록 결과·최소 비용 집계"] --> D["D02 후보 비교<br/>적격성·총원가·필요 공급/현금"]
  T --> D
  D --> F["N06 분석 / N07 고정<br/>D03 검토·선택·승인"]
  F --> E["기존 적용 증거"]
  E --> O["D04 같은 집단 관측"]
  O --> D
  C["D01 영향 안건"] --> D
  X["기존 X01<br/>공유 조합·한도"] --> F
```

D02는 기준안과 후보의 비교표, 필수 위반/미확인, 선택을 바꾸는 조건, 다음 행동 순으로 읽습니다. 같은 조건을 다음 화면에서 다시 입력하지 않습니다. 필요한 사실이 없는 후보는 그 한계와 확인 조건을 남기며 공개 점수로 고객 합격을 만들지 않습니다. 분석 packet 고정과 확정 적격 선택은 다릅니다.

PUBLIC·D01·D02·D03·X01·D04·공통 EVIDENCE의 기존 책임과 URL은 보존합니다. 모든 안건을 일곱 단계로 통과시키거나 모든 공급·현금·관측 panel을 항상 보여 주지 않습니다. 브랜드·색·Pretendard·공통 셸의 원본은 루트 [DESIGN.md](../../../DESIGN.md)의 ACP 현재 계약입니다. [ACP 화면 설계](../acp-token-supply-chain-optimizer/README.md)와 [기존 Enterprise 백엔드](../DESIGN_enterprise-decision-backend.md)를 재사용합니다.

## 4. 최소 자료와 보존할 판단 정확도

기본은 기존 ACP Cost Intelligence/gateway/FinOps의 읽기 집계와 업무 매핑입니다. 같은 집단의 전체 비용·직접 공동 결과가 있으면 해당 범위의 적격 업무당 원가를 계산할 수 있습니다. 상세 trace가 없으면 retry/단계별 원인 귀속을 partial로 제한합니다. 전수 trace·raw prompt·queue histogram·전체 HR/ERP·문서 저장소를 기본 도입 요건으로 요구하지 않습니다. 반복 수동 입력으로 자동 연동을 대신하지 않습니다.

AA 품질과 Epoch ECI, 관련 공급 가격·정책·고정 환율을 우선 소비합니다. 공개 GPU·국내 전력/임금은 공급 방식과 운영 원가에 필요한 범위에서 추정합니다. METR는 관련 장기 과제의 제한된 공개 참고이며 고객 runtime·성공확률·공수 절감으로 변환하지 않습니다. O*NET/직무 경제, 거시 수요·날씨·탄소, 전 평가·전 진단 자료는 연구에 남기고 기본 제품 수집에서 제외합니다.

계약·자원·공수·예산·적용/매출 fact는 해당 결정에서만 추가합니다. 9종 기존 fact kind를 보존한다고 고객의 9개 시스템 연결을 요구하지 않습니다. 실제 고객 연결은 보류하고 회사 사실은 합성 자료를 사용합니다. 공개 가격·성능을 전부 가상 값으로 바꾸지 않습니다. dataMode=demo/customer, adapterKind=synthetic/customer, sourceKind를 분리합니다.

unknown/0·직접 joint·분모 0·모든 유료 시도·cache/input 및 reasoning/output 포함 관계·credit 대사·물리 칩/IT/시설 경계·국내 비용·기간 원가/현금은 유지합니다. 공개/회사 scope·현재 권리·파생값 보호·고정 이력도 그대로입니다. 계산·저장·고정·선택·승인·예산·적용·실현 효과를 합치지 않습니다.

## 5. 후속 구현과 이번 점검 범위

DP1 최소 계약/실제 재사용 → DP2 공개 선택·회사 비교·고정 검토 → DP3 관련 공급/용량/현금·관측 → DP4 전체 검증 순으로 제안합니다. 신규 검증 플랫폼·DAG·곡선·RAG 튜닝을 공급/현금 기능의 선행 단계로 두지 않습니다. 구체적 codec·새 결과 binding·초안 고정 입력은 후속 구현이 필요합니다. 기존 model-costs의 strict body, job 엔티티와 입력/결과 format의 별도 version 축은 유지합니다.

문서·ID·JSON·링크·수치의 점검과 독립 설계 대사를 수행합니다. 11개 E 예제와 V01~V05의 16개 수치 점검은 합성 설계 oracle이며 제품 엔진 실행이 아닙니다. 64개 기준은 planned입니다. 이번에는 제품 코드·시험·빌드·서버·고객·DB·push·배포·시험 상한/보관 자료 변경을 하지 않습니다. 고객의 실제 과업·사용성·효과는 미검증입니다.
