# 수용 기준·구현 단계·추적 상세 설계

작성 기준일은 **2026-10-13 KST, 현재 설계 개정은 2**입니다. 기업의 공급 선택에 필요한 핵심 책임과 안전 경계를 기준으로 수정했습니다. [acceptance.json](acceptance.json)의 **64개 현재 기준은 모두 planned**, 별도 16개는 **retired_from_current_design**입니다. 실행한 시험·제품 PASS가 아닙니다. 기존 80개 ID와 원안은 [개정 1 보관본](history/20261013-full-design-v1.zip)에 보존합니다.

## 1. 번호·범위·현재 상태

현재 범위의 판단 원본은 [09 범위 수정](09-enterprise-scope-reduction.md)과 [scope-decisions.json](scope-decisions.json)입니다. 09는 기업 가치·운영 부담·의사결정 UX의 세 독립 검토를 통합한 판단이며 고객 관측의 증거는 아닙니다. [ux-spec.json](ux-spec.json)·[source-contracts.json](source-contracts.json)·[design-coverage.csv](design-coverage.csv)는 현재 책임·화면·원천·계산·명령·기준을 연결합니다. 이 자료는 runtime registry나 실행 증거가 아닙니다.

핵심 책임은 F01/F02/F03/F07/F09/F11/F12/F14/F15의 **9개**입니다. F09는 용량·마감이 공급 선택을 바꾸는 안건에 적용합니다. F05의 등록 평가와 F13의 능력/정책을 F02로, F08의 구성 비용을 F07로, F10의 선언한 공급안을 F09로 통합합니다. F04 범용 DAG·F06 H/A/M 곡선 solver와 F16의 신규 minimax·정보가치·직종 bucket 최적화는 현재 제품 책임에서 제외합니다. 기존 X01의 유한 조합·공유 root·현금 한도·자원·필수 인력·승인은 보존합니다.

연구 Q01~Q24는 추적 ID입니다. 현재 활성 14개·부분 지원 7개·신규 범위 밖 3개이며 Q03/Q05/Q07이 신규 범위 밖입니다. 모든 연구 질문을 완전 지원하는 완료 기준으로 쓰지 않습니다. 현재 분석 표현은 G01/G02/G07/G09/G11/G12/G15의 일곱 목적입니다. 필요한 그래프 또는 동등한 표를 기존 Main·Enterprise에서 재사용하며 일곱 개 신규 그래프나 기능별 1:1 그래프를 요구하지 않습니다. G03 전달 요약과 G14 변경 목록은 기본 표/목록입니다. 화면 책임 PUBLIC·D01·D02·D03·X01·D04·EVIDENCE와 기존 URL은 유지합니다.

| 질문의 현재 범위 | 추적 ID | 해석 |
| --- | --- | --- |
| 활성 14개 | Q02·Q09·Q10·Q11·Q12·Q13·Q14·Q15·Q18·Q19·Q20·Q22·Q23·Q24 | 현재 제품 책임에 연결하며 각 기준의 실제 증거가 있어야 완료합니다. |
| 부분 지원 7개 | Q01·Q04·Q06·Q08·Q16·Q17·Q21 | 등록 구성·결과·비용과 기존 공유 제약의 비교 범위만 지원합니다. 설계·튜닝·신규 최적화까지 포함하지 않습니다. |
| 신규 범위 밖 3개 | Q03·Q05·Q07 | 일반 작업 분할·추론 예산 곡선 solver·검색 모델 튜닝을 신규 책임에서 제외합니다. |

기존 55개 작업·11개 화면·180개 기준, 48개 DWI 작업과 기존 G/F 번호는 별도 기록입니다. 이번 기준을 기존 완료 수에 더하거나 ID·체크박스·BLOCKED/DELIVERED_WITH_LIMITATIONS 상태를 바꾸지 않습니다. 하나의 합성 여정이 여러 기준의 증거를 제공할 수 있으나 각 ID의 전제·관찰·잔여 제한은 별도로 남깁니다. 고정·선택·승인·예산·지급·적용·효과를 버튼 클릭 하나로 함께 통과시키지 않습니다.

## 2. JSON 필드와 판정 책임

| 필드 | 현재 의미 |
| --- | --- |
| id | 기존 80개에서 유지한 독립 기준 ID입니다. 재번호를 부여하지 않습니다. |
| featureIds / originFeatureIds | 현재 책임과 원안 책임을 분리합니다. 통합 기준을 원안 기능의 신규 구현 요구로 해석하지 않습니다. |
| questionIds | 해당 검증 과업의 연구 연결입니다. 전체 질문의 완전 지원 상태는 scope-decisions의 questionScope를 따릅니다. |
| graphIds / originGraphIds | 현재 분석 표현과 원안 표현의 참조입니다. 비어 있으면 표/목록으로 충분한 책임이며 기능당 별도 그래프를 만들지 않습니다. |
| surfaces | 과업·결과를 확인할 화면 책임입니다. 경로·상태는 02/ux-spec을 따릅니다. |
| priority | 현재 기준의 우선순위입니다. 공통 안전 경계는 필수 P0입니다. |
| preconditions | 합성/고정 원천·업무 정의·현재 scope/권한·개정·권리·동등성·coverage의 전제입니다. 각 기준의 상세 전제는 JSON을 따릅니다. |
| action / expectedResults | 독립 과업과 예상 결과·금지 해석·복구 경계입니다. 아래 표는 현재 JSON 문장을 사용합니다. |
| evidenceType / apiRefs | 증거 종류와 실제 재사용 책임/신규 제안 명령입니다. 분류·참조만으로 통과하지 않습니다. |
| status | criteria는 planned, retiredCriteria는 retired_from_current_design입니다. 시험 전에 passed/completed로 바꾸지 않습니다. |

현재 API 자료 모드는 demo/customer, feed 어댑터는 synthetic/customer이며 사실의 sourceKind는 별도 축입니다. 회사 사실은 합성 자료이고 공개 참조는 확인한 출처·기준일·권리를 유지합니다. customer 모드의 격리 fixture도 실제 고객 연결 증거가 아닙니다. 등록 결과의 집단·구성·기간·rubric·split/holdout metadata·표본·누락·정정은 확인하되 새 검증 계획·pack/holdout 운영을 선행 요구하지 않습니다.

후속 실행 기록은 ID·실행일·환경·코드/계산 정책 버전·scope·fixture/manifest·관찰·증거 위치·담당·잔여 제한을 포함합니다. 실패·미실행·권리 제한·고객 보류를 구분합니다. 문서 링크·수량 검사와 제품 시험·성능 달성은 다른 검증입니다.
### 2.1 증거 분류

| evidenceType | 필요한 증거 | 그 증거만으로 주장할 수 없는 것 |
| --- | --- | --- |
| contract | DTO/codec·응답·부작용 전후·호환 fixture | 실제 고객 API 연결·운영 호환 완료 |
| synthetic_oracle | 04 독립 산술/불변식과 06 고정 입력의 결과 대사 | 고객 품질·실현 절감·현행 공개 가격 |
| synthetic_journey | 합성 여정의 상태·명령·재조회·실패 복구 | 실제 승인·지급·적용·인과 성과 |
| integration | parser→typed→계산→reader→고정의 같은 manifest/revision | 원천 field만 파싱하고 typed 소비까지 완료했다는 주장 |
| security | scope·현재 권한/권리·파생값·cache의 허용/거부 대조 | 새 역할·고객 활성화 승인 |
| interaction | 브라우저·키보드·모바일·표·theme·print·focus 확인 | 문장 독해만으로 UI·접근성 통과 |
| performance_measurement | 입력 규모·동시성·상한·latency 분포·실패 측정 | 측정 전 목표를 현재 p95 달성값으로 기록 |
| archival_review | 보존·이용권·처분 책임의 계약/모의 응답 대조 | 자료 삭제·이력 변경·보관 상한 변경 승인 |
### 2.2 API 참조 별칭

신규 제안은 **N01/N02/N06/N07의 네 책임**입니다. 방법·경로·strict 입력·권한·동시성은 [05 API 설계](05-api-storage-state-security.md)를 따릅니다. N01은 무쓰기 전달 preview, N02는 명시적 초안 저장, N06은 현재 범위 분석 job, N07은 같은 성공 receipt의 고정입니다. N03/N04/N05 신규 workflow는 현재 범위에서 제외합니다. 기존 요구·등록 결과 연결의 보안·개정 검사는 유지합니다.

| apiRefs 별칭 | 기존 책임·주의 |
| --- | --- |
| existing:public-read / existing:evidence-read | 허용 공개 snapshot·현재 권리 기반 source/근거 조회입니다. |
| existing:requirement-command | 기존 POST services/:serviceId/outcomes의 kind=requirement를 재사용합니다. 기존 업무/정의·권한·기대 개정을 검사합니다. |
| existing:registered-results-read / existing:registered-results-binding | 기존 measurement dataset/fact/evidence 결과와 실측 source binding을 읽고 연결합니다. 등록 원천·동등성·현재 권리·표본·누락·정정을 검사합니다. 새 ValidationPlan identity·결과 workflow가 아닙니다. |
| existing:decision-views | D01/D03/D04/X01 read와 D02 분석 projection입니다. |
| existing:model-costs-preview / existing:model-costs-freeze | strict query/body·period_cost의 호환 경로입니다. 새 전달·cash·구성 필드를 넣지 않습니다. |
| existing:analysis-jobs | 기존 등록/실행/취소·lease·receipt입니다. 기존 v1·cost_graphs/sensitivity를 보존합니다. |
| existing:fact-feed | 기존 fact·scope·정정·cursor, 필요한 token/attempt 상세의 명시 버전 경계입니다. 전체 raw trace 수집을 도입 조건으로 강제하지 않습니다. |
| existing:review-actions | 기존 검토·선택·승인의 action 정책과 transaction입니다. |
| existing:portfolio-actions / existing:investment-budget-actions | 기존 유한 조합·공유 사건·한도·자원/필수 인력·투자 승인·예산 연결·지급을 구분합니다. 신규 조합 optimizer나 자동 지급이 아닙니다. |
| existing:execution-observation-actions / existing:follow-up-actions | 적용 증거·같은 집단의 결과 관측·후속 안건/개정입니다. |
| existing:work-signals | 고정 참조의 변경·정정과 영향 안건 목록입니다. 전체 시장 타임라인이 아닙니다. |

## 3. 현재 핵심 책임과 개별 수용 기준

개별 기준은 48개, 공통 경계는 16개입니다. 기능당 같은 수를 배정하지 않습니다. 통합된 기준은 아래 현재 담당 책임에 포함합니다. 상세 preconditions·questionIds·현재/원안 표현과 API의 기계 참조는 JSON을 따릅니다. 모든 현재 행의 상태는 planned입니다.

| 현재 책임 | 개별 기준 | 선행 책임 | 현재 분석 표현 |
| --- | --- | --- | --- |
| TSO-F01 비교 근거 | TSC-A001·TSC-A002·TSC-A003·TSC-A004 | 없음 | TSO-G01 |
| TSO-F02 업무·정책 적격성 | TSC-A005·TSC-A006·TSC-A007·TSC-A008·TSC-A018·TSC-A020·TSC-A049·TSC-A050·TSC-A051·TSC-A052 | TSO-F01 | TSO-G02 |
| TSO-F03 공개 선택의 업무 전달 | TSC-A009·TSC-A010·TSC-A011·TSC-A012 | TSO-F01·TSO-F02 | 전달 요약표 / 변경 목록 |
| TSO-F07 전체 시도 총원가 | TSC-A025·TSC-A026·TSC-A027·TSC-A028·TSC-A029·TSC-A030·TSC-A031 | TSO-F01 | TSO-G07 |
| TSO-F09 SLO·공급 용량 | TSC-A033·TSC-A034·TSC-A035·TSC-A036·TSC-A037·TSC-A038·TSC-A039 | TSO-F01·TSO-F02·TSO-F07 | TSO-G09 |
| TSO-F11 API·GPU 임대·자가 운영 비교 | TSC-A041·TSC-A042·TSC-A043·TSC-A044 | TSO-F01·TSO-F02·TSO-F07 | TSO-G11 |
| TSO-F12 약정·현금·전환 | TSC-A045·TSC-A046·TSC-A047·TSC-A048 | TSO-F02·TSO-F07 | TSO-G12 |
| TSO-F14 결정 변경 영향 | TSC-A053·TSC-A054·TSC-A055·TSC-A056 | TSO-F01 | 전달 요약표 / 변경 목록 |
| TSO-F15 적용 후 결과·원가 | TSC-A057·TSC-A058·TSC-A059·TSC-A060 | TSO-F01·TSO-F02·TSO-F07 | TSO-G15 |

### TSO-F01 비교 근거

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A001 | PUBLIC에서 서로 다른 단위·recipe·시점의 후보를 선택하고 TSO-G01의 표와 근거 상세를 엽니다. | 그래프·표·상세가 같은 snapshot·원값·단위·설정·효력일·coverage를 표시합니다. 비교할 수 없는 조건은 차이와 제한 사유를 설명하며 통합 순위를 만들지 않습니다. | PUBLIC·D02·D03·EVIDENCE; existing:public-read·existing:evidence-read; contract |
| TSC-A002 | METR의 성공 수준과 scaffold를 바꾸며 시간 지평과 CI 설명을 확인합니다. | 사람 전문가 과제 길이와 agent runtime·API latency·고객 성공확률을 구분합니다. 성공 수준·CI 수준·측정/외삽·방법론·갱신 종료를 각각 표시합니다. | PUBLIC·D02·D03·EVIDENCE; existing:public-read·existing:evidence-read; interaction |
| TSC-A003 | source head가 바뀐 뒤 현재 읽기 권리가 유지되는 D03의 고정 근거를 조회합니다. | 과거 원값·조건·manifest는 바뀌지 않으며 현재 차이는 별도로 표시합니다. 원문이 없으면 hash만으로 완전 재현했다고 표시하지 않습니다. | PUBLIC·D02·D03·EVIDENCE; existing:decision-views·existing:evidence-read; integration |
| TSC-A004 | schemaVersion이 생략되었거나 2인 기존 공개 snapshot, 새 score·duration·CI의 v3 및 미지원 지표 버전을 각각 요청합니다. | 기존 index/accuracy 의미와 payload를 유지합니다. 새 단위·CI·성공 기준을 typed 값으로 소비하고 미지원 버전은 지원 정보와 안전한 오류를 반환합니다. | PUBLIC·D02·D03·EVIDENCE; existing:public-read·existing:evidence-read; contract |

### TSO-F02 업무·정책 적격성

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A005 | 기존 /services/:serviceId/outcomes kind=requirement 명령으로 합성 업무의 필수 조건 개정을 저장합니다. | 기존 WorkloadRequirementRevision과 결과 정의·서비스 scope·권한·transaction·감사를 재사용합니다. 필요한 능력/정책 필드는 명시적 호환 확장하며 새 requirement profile 집약·동일 의미 route를 만들지 않습니다. | PUBLIC·D02; existing:requirement-command; integration |
| TSC-A006 | 같은 업무 조건에서 pass/fail/unknown 후보의 TSO-G02 행렬과 필터를 확인합니다. | 확인한 평가 범위와 가능·불가·미확인을 분리합니다. 필수 위반은 excluded, 미확인은 pending_validation이며 공개 점수로 eligible로 바꾸지 않습니다. | PUBLIC·D02; API-N06·existing:decision-views; synthetic_oracle |
| TSC-A007 | 높은 공개 지수와 related benchmark applicability를 D02 업무 요구에 대조합니다. | 공개 지수와 고객 업무 합격률을 별도 근거로 표시합니다. related는 실측 품질 binding이 아니며 검증할 rubric과 누락 근거를 제시합니다. | PUBLIC·D02; API-N01·existing:public-read; interaction |
| TSC-A008 | 04 E11 조건의 저가 후보가 있는 업무의 requirement 개정을 바꾸고 새 분석을 요청합니다. | 새 requirement 기준으로 필수 조건을 다시 판정합니다. 04 E11처럼 조건부 원가는 보존하되 SLO fail·정책 unknown 후보를 확정 추천하지 않습니다. | PUBLIC·D02; existing:requirement-command·API-N06; synthetic_oracle |
| TSC-A018 | 등록된 합성 measurement dataset/fact/evidence 결과 참조를 기존 안건·대안/요구에 연결해 조회합니다. | 현재 scope·권리·같은 정의/pack·cohort·config·기간·split/holdout metadata와 표본·누락·정정을 검사합니다. 동등하지 않은 결과 연결을 거부하거나 제한하며 공개 proxy·합성·관측을 구분합니다. 임의 점수를 실측으로 받지 않고 독립 검증 계획 생성이 선행 조건이 아닙니다. | D02·D03; existing:registered-results-binding·existing:fact-feed; contract |
| TSC-A020 | 등록 결과의 표본/누락·필수 unknown과 남은 확인 조건을 보고 허용된 검토 packet을 고정합니다. | 확인 부분·누락·현재 허용 결론을 같이 고정하고 남은 조건을 기존 검토 기록에 연결합니다. 고정은 실행 적격/고객 검증 완료가 아니며 새 검증 계획·시험 실행을 자동 생성하지 않습니다. | D02·D03; API-N07·existing:decision-views; synthetic_journey |
| TSC-A049 | 데이터 등급 정책과 endpoint별 processing/storage·retention·license를 TSO-G02의 정책 열에서 확인합니다. | 한국 저장과 한국 처리를 다른 조건으로 판정합니다. 필수 확인·위반·미확인을 표시하고 공개 정책을 tenant 적용 사실로 바꾸지 않습니다. | PUBLIC·D02·D03·X01; existing:requirement-command·API-N06; contract |
| TSC-A050 | 공개 quota·합성 tenant 배정·예약·EOL/status로 수요별 가능 경로를 조회합니다. | 공개 quota를 확보 용량으로 쓰지 않고 효력·배정 범위를 표시합니다. 부족한 근거는 unknown, 확인한 필수 위반은 fail/excluded입니다. | PUBLIC·D02·D03·X01; API-N06; synthetic_oracle |
| TSC-A051 | 04 E11 후보의 성공 분석을 검토용으로 고정하고 추천·선택을 확인합니다. | unknown packet은 제한을 기록해 고정할 수 있으나 후보는 pending_validation입니다. 싸다는 이유로 fail/unknown 후보를 확정 실행 적격 추천/선택에 포함하지 않습니다. | PUBLIC·D02·D03·X01; API-N06·API-N07·existing:review-actions; synthetic_oracle |
| TSC-A052 | 같은 기반 또는 처리 권리가 없는 대체 region으로 preview·분석을 요청합니다. | 공통 기반과 복구 정책·권리를 확인해 제외/미확인 이유를 제공합니다. status를 미래 확률로 바꾸거나 같은 기반을 독립 대체로 보장하지 않습니다. | PUBLIC·D02·D03·X01; API-N01·API-N06; security |

### TSO-F03 공개 선택의 업무 전달

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A009 | PUBLIC의 모델 endpoint와 GPU recipe 선택을 각각 접근 가능한 기존 회사 안건으로 보내 N01 preview를 요청합니다. | 서버가 등록 원천과 고정 조건을 해석해 대상 업무·정규화 조건·previewHash를 반환합니다. 탐색/preview만으로 case·alternative·evaluation·선택·승인을 생성하지 않습니다. GPU 측정 recipe를 공급 offer/배정으로 간주하지 않으며 가격/offer 미확인은 unknown입니다. 서버가 고정 참조를 해석하고 전달 branch를 검사합니다. | PUBLIC·D02; API-N01; integration |
| TSC-A010 | 같은 preview 입력·expectedCaseRevisionId·expectedPreviewHash와 현재 권한으로 N02 저장 후 재조회합니다. | 새 case/alternative revision에 선택 원천·조건을 보존하며 동일 멱등 요청은 같은 receipt입니다. freeze·선택·승인·지급·runtime을 자동 생성하지 않습니다. | PUBLIC·D02; API-N02·existing:decision-views; integration |
| TSC-A011 | preview 후 개정/조건을 바꾸거나 응답 순서를 뒤집은 상태에서 저장을 시도합니다. | 실패/충돌을 성공으로 표시하지 않고 선택·필터·가정·대상 업무를 보존합니다. 예전 응답이 현재 조건을 덮어쓰지 않으며 다시 읽기/새 preview를 제공합니다. | PUBLIC·D02; API-N01·API-N02; synthetic_journey |
| TSC-A012 | 성공 receipt와 필수 근거 unknown이 있는 대안을 N07로 검토용 고정하고 D03을 조회합니다. | 목적·manifest·미확인과 제한된 다음 행동을 함께 고정합니다. 미확인 packet 고정은 검토 기록이며 실행 적격 선택·추천·승인 완료가 아닙니다. | PUBLIC·D02; API-N07·existing:review-actions; integration |

### TSO-F07 전체 시도 총원가

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A025 | 04 E02의 원천 meter 계약으로 TSO-G07의 비용과 원값 표를 조회합니다. | 부분집합 토큰을 일반 input/output에 다시 더하지 않고 04 E02와 일치합니다. 원천 단위·요율을 보존하고 부분집합 위반은 invalid입니다. | D02·D04; API-N06·existing:fact-feed; synthetic_oracle |
| TSC-A026 | 같은 집단의 전체 시도 비용·직접 joint 결과만 있는 집계 경로와, 선택된 root/attempt/retry/fallback 상세가 있는 경로를 각각 조회합니다. | 성공한 마지막 호출뿐 아니라 해당 집단의 고유 유료 시도와 도구/검수 비용을 포함합니다. 추적 누락·미귀속·coverage를 표시하고 token/attempt를 typed 계산에 소비합니다. 집계만으로 비용·직접 공동 분모를 확인할 수 있으면 그 범위의 업무당 원가를 계산합니다. 원인별 상세가 없으면 그 분해만 partial이며 전수 raw trace 수집을 선행 요구하지 않습니다. | D02·D04; API-N06·existing:fact-feed; integration |
| TSC-A027 | 04 E02의 gateway 추정·provider 청구·credit·effective/cash를 basis별로 조회합니다. | 같은 사건의 관점을 더하지 않고 oracle과 일치합니다. 정정·환급·잔차를 표시하며 누락 조정을 0 또는 알려진 하한으로 단정하지 않습니다. | D02·D04; API-N06·existing:fact-feed; synthetic_oracle |
| TSC-A028 | 04 E01/E06의 공유 배부와 공동 채택 분모로 안건/조직 합계·단위 원가를 조회합니다. | 배부+미배부를 보존하고 공유 사건은 한 번만 합산합니다. 공동 분모 0은 미산정이며 요청당 비용과 성공 업무당 원가를 구분합니다. | D02·D04; API-N06·existing:decision-views; synthetic_oracle |
| TSC-A029 | 등록된 RAG 구성의 indexing·retrieval·generation 비용과 같은 기간/수요로 04 E03의 공통 구성 원가를 조회합니다. | 일회 비용과 조회별 비용·공동 채택을 같은 범위로 계산해 E03 원값과 일치합니다. 정의된 구성의 비용을 F07에 포함하며 top-k/chunk/TTL 튜닝 또는 RAG 설계 job을 요구하지 않습니다. | D02; API-N06; synthetic_oracle |
| TSC-A030 | 이미 등록된 검색 구성의 검색 지표와 같은 평가 집단의 최종 품질·SLO·채택 결과를 대조합니다. | 검색 지표가 최종 답변 합격률로 바뀌지 않습니다. 같은 pack의 인용/품질/채택과 미측정 범위를 별도로 표시합니다. | D02; existing:registered-results-binding·API-N06; synthetic_oracle |
| TSC-A031 | 등록 후보의 입력량·tokenizer·문맥 한계를 대조해 같은 기간의 비용/적격성을 조회합니다. | 문자 수를 근거 없이 같은 token 수로 바꾸지 않습니다. 모델별 문맥/출력 여유·절단·domain을 설명하고 불가/미확인을 구분합니다. | D02; API-N06; contract |

### TSO-F09 SLO·공급 용량

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A033 | 같은 길이·동시성·engine의 goodput과 합성 배정으로 TSO-G09의 필요/확보/부족을 조회합니다. | 공개 peak·공개 quota·측정 goodput·tenant 배정량을 구분합니다. 안건 배정량을 다른 안건이나 전사 확보량으로 확대하지 않습니다. | PUBLIC·D02·X01; API-N06; synthetic_oracle |
| TSC-A034 | 평균만 있는 후보와 p95/p99·queue·burst coverage가 있는 후보의 SLO를 비교합니다. | 평균 latency/peak throughput으로 p99·SLO를 보증하지 않습니다. 측정 범위·여유·공동 품질/SLO에 따라 pass/fail/unknown을 반환합니다. | PUBLIC·D02·X01; API-N06; synthetic_oracle |
| TSC-A035 | 04 E04 수요를 자원 경계 양쪽과 0으로 바꾸어 용량·비용을 조회합니다. | 정수 칩·묶음·비용 계단이 04 E04 oracle과 일치합니다. 수요 0에서도 취소 불가 최소 의무가 남습니다. | PUBLIC·D02·X01; API-N06; synthetic_oracle |
| TSC-A036 | 측정과 다른 길이·정밀도·동시성·공유 간섭의 분석을 요청합니다. | 등록 curve 밖은 근거 제한/미확인을 표시합니다. 임의 선형 확대·품질 보존을 가정하지 않고 검증 조건을 제공합니다. | PUBLIC·D02·X01; existing:registered-results-read·API-N06; contract |
| TSC-A037 | 같은 수요와 명시한 마감에 대해 선언한 실시간/batch/예비 공급안을 비교합니다. | 해당 요금·마감·확보 조건과 부족/미확인을 같은 표로 반환하며 batch/Flex를 실시간 SLO 충족으로 자동 해석하지 않습니다. root별 일정·시간대 최적 배분은 생성하지 않으며 관측되지 않은 queue/마감 충족을 확정하지 않습니다. | D02·X01; API-N06; synthetic_oracle |
| TSC-A038 | 등록된 fallback 구성의 종단 관측 또는 선언한 지연 한계를 같은 기준안과 비교합니다. | 첫 실패·재시도 비용과 관측된 종단/대기 포함 범위를 보존합니다. fallback 자체 지연만으로 마감 충족을 확정하지 않으며 상세 trace가 없으면 원인별 분해를 partial로 제한합니다. | D02·X01; API-N06; synthetic_oracle |
| TSC-A039 | 같은 기반의 다른 브랜드 및 금지된 복구 경로를 예비 조합으로 요청합니다. | 브랜드 수를 독립 복구 수·독립 장애 확률로 쓰지 않습니다. 정책·quota·실제 배정으로 조합을 제한하며 허용되지 않은 조합을 적격으로 선택하지 않습니다. | D02·X01; API-N06; synthetic_oracle |

### TSO-F11 API·GPU 임대·자가 운영 비교

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A041 | API/임대/자가 운영의 모델·engine·품질·부하·물리 칩·strictV2로 TSO-G11을 조회합니다. | 동등 조건과 같은 basis 곡선을 직접 비교합니다. TP/EP·prefill/decode를 무조건 곱하지 않고 고유 물리 자원·공유 pool을 구분합니다. | PUBLIC·D02·X01; API-N06; synthetic_oracle |
| TSC-A042 | 04 E09의 GPU 포함 IT·PUE·시설 kWh·임대료로 원가 상세를 비교합니다. | GPU를 IT에 다시 더하거나 PUE를 중복 적용하지 않고 oracle과 일치합니다. 임대 포함 전력을 참고 추정과 다시 합산하지 않습니다. | PUBLIC·D02·X01; API-N06; synthetic_oracle |
| TSC-A043 | 국내 요금 일부 누락 또는 04 E10의 교차 환율 날짜 불일치 상태에서 원화 총액을 조회합니다. | 확인한 kWh·에너지 부분합·원 통화는 보존합니다. 전체 요금/같은 날짜 FX가 없으면 affected 총액·순위는 partial/unknown이며 0으로 바꾸지 않습니다. | PUBLIC·D02·X01; API-N06·existing:evidence-read; synthetic_oracle |
| TSC-A044 | 보유/신규 장비·정수 자원·최소 약정·curve domain으로 기간 원가와 현금을 각각 조회합니다. | 기간 원가와 초기 자본/미래 지급을 같은 손익으로 합치지 않습니다. 계단·domain 때문에 없는 전환점을 만들지 않고 확인한 구간·가정을 표시합니다. | PUBLIC·D02·X01; API-N06·API-N07; synthetic_oracle |

### TSO-F12 약정·현금·전환

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A045 | 04 E07의 잔여 의무·새 공급·전환·과거 지급으로 유지/이전/갱신을 비교합니다. | 잔여·새·전환 지급을 포함하고 과거 지급은 미래 비교에 다시 넣지 않습니다. 증분 미래 지급=변경−기준, 현금 절감=기준−변경을 구분해 04 E07과 일치합니다. | D02·D03·X01; API-N06; synthetic_oracle |
| TSC-A046 | 04 E06의 공유 배부 변경과 minimum·미사용·잔여 약정을 비교합니다. | 배부 감소를 유지되는 공유 계약의 지급 절감으로 계산하지 않습니다. 최소 지급·초과·미사용·잔여 의무의 계약 효력 범위를 설명합니다. | D02·D03·X01; API-N06; synthetic_oracle |
| TSC-A047 | D03/X01에서 합성 계약 일정·한도·승인·예산 연결·지급을 조회합니다. | 각각 사건과 자료 성격을 유지합니다. 공개 정가 할인/승인 기록을 실현 현금 절감으로 표시하지 않습니다. | D02·D03·X01; existing:investment-budget-actions·existing:decision-views; integration |
| TSC-A048 | 해지·갱신·전환 공수·유효 가격이 일부 unknown인 전환 대안을 고정합니다. | 알려진 지급과 누락을 보존하며 확정 절감·회수기간을 만들지 않습니다. 고정·선택이 구매·체결·지급·공급 계정 생성을 시작하지 않습니다. | D02·D03·X01; API-N07·existing:review-actions; synthetic_journey |

### TSO-F14 결정 변경 영향

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A053 | 가격·모델·방법론·EOL·정책의 새 revision에 영향받는 D01 안건을 조회합니다. | 고정 dependency에 연결된 영향·조건·다음 행동을 제공합니다. 모든 안건을 무조건 영향 대상으로 하거나 과거 평가를 새 값으로 쓰지 않습니다. | D01·D04; existing:decision-views·existing:work-signals; integration |
| TSC-A054 | 같은 source event를 재전송하고 D01/알림을 반복 조회합니다. | 같은 논리 사건의 신호를 중복 생성하지 않습니다. GET/읽음은 신호 해결·선택·승인·source 재수집이 아닙니다. | D01·D04; existing:decision-views·existing:work-signals; contract |
| TSC-A055 | 종료/갱신 중단/지연 source와 허용 과거 snapshot을 D01/D04에서 조회합니다. | 종료/지연을 오류·빈 시장·모델 능력 0과 구분합니다. 과거 coverage·새 자료 미제공·재검토 범위를 표시합니다. | D01·D04; existing:decision-views·existing:evidence-read; interaction |
| TSC-A056 | 변경 영향을 받은 안건의 새 검토를 시작하고 과거 선택/승인 packet을 비교합니다. | 새 안건/개정으로 검토하고 과거 선택/승인을 자동 수정하지 않습니다. 권리 회수는 현재 접근을 제한하되 허용된 식별자/hash/metadata를 보존합니다. | D01·D04; existing:follow-up-actions·existing:review-actions; integration |

### TSO-F15 적용 후 결과·원가

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A057 | 04 E01/E12의 같은 root/cohort 완료·품질·SLO·안전·채택을 D04에서 확인합니다. | 직접 joint를 분모로 쓰고 주변 비율을 곱하지 않습니다. 분모 0과 채택/공동 채택 차이를 04 oracle대로 유지합니다. | D04; API-N06·existing:fact-feed·existing:decision-views; synthetic_oracle |
| TSC-A058 | 고정 configuration·시점·대상/실제 적용·합성 actual을 D04에 연결합니다. | 호출/승인 자체를 적용 완료로 쓰지 않고 별도 증거를 확인합니다. 적용 coverage·합성 의존·같은 기간/recipe/cohort를 표시합니다. | D04; existing:execution-observation-actions·existing:decision-views; integration |
| TSC-A059 | 수요·난도·가격·개정·동시 적용이 다른 expected/actual의 원 비교와 조정 비교를 엽니다. | frozenExpected를 최신 조건으로 덮어쓰지 않습니다. 조정/제한 사유를 설명하며 관측 전후 차이를 고객 인과 절감으로 선언하지 않습니다. | D04; existing:decision-views·existing:follow-up-actions; synthetic_journey |
| TSC-A060 | 04 E12 공수·API·급여와 미확인 재투입/매출의 가치 및 ROI를 확인합니다. | 시간 가치·확보 여력·재투입·현금 절감·매출을 별도 표시합니다. 같은 편익을 원가와 ROI에 중복 반영하거나 실제 고객 성과/매출을 만들지 않습니다. | D04; API-N06·existing:decision-views; synthetic_oracle |

## 4. 공통 필수 경계 16개

공통 기준 TSC-A065~080을 모두 유지합니다. 조직·mode·현재 권한/권리·파생값·cache·멱등/CAS·무쓰기·legacy strict·취소/늦은 응답·unknown/0·원가 대사·동일 joint 분모·정정/보존·접근성·모바일·상한 검사는 범위 축소 때문에 제외하지 않습니다.

| 기준 | 확인 과업 | 예상 결과 | 연결·증거 |
| --- | --- | --- | --- |
| TSC-A065 | 조직/mode를 바꾸어 view·상세·분석·저장·cache·출력을 요청합니다. | 현재 조직·dataMode·부모 참조를 확인하고 다른 scope 자료를 반환/변경하지 않습니다. PUBLIC은 허용 public-published만 반환하며 customer fixture를 실제 고객 연결로 기록하지 않습니다. | PUBLIC·D02·D03·D04·EVIDENCE; API-N01·API-N02·API-N06·API-N07·existing:decision-views; security |
| TSC-A066 | 과거 요청을 재전송하고 cache hit·고정 상세·내보내기를 요청합니다. | 과거 역할/hash/receipt를 현재 권한 증명으로 쓰지 않습니다. 현재 action·membership·권리를 확인하고 금지된 원문/파생값을 반환하지 않습니다. | D02·D03·X01·EVIDENCE; API-N01·API-N02·API-N07·existing:evidence-read·existing:review-actions; security |
| TSC-A067 | 같은/다른 body의 멱등 재시도와 동시 저장/freeze를 요청합니다. | 같은 key/body는 같은 receipt, 다른 body는 충돌입니다. expected revision·preview/input/projection hash·현재 권리를 검사하고 실패 transaction은 부분 저장하지 않습니다. | D02·D03·X01; API-N02·existing:requirement-command·existing:registered-results-read·existing:registered-results-binding·API-N07; contract |
| TSC-A068 | GET·근거 조회·N01을 반복해 전후 업무/신호/job/승인 기록을 대조합니다. | case·alternative·evaluation·선택·승인·job·신호를 생성하지 않습니다. 조회 응답에서 외부 원천을 재수집하지 않으며 로그에 원문/금액을 무조건 남기지 않습니다. | PUBLIC·D01·D02·D03·D04·EVIDENCE; API-N01·existing:public-read·existing:decision-views; contract |
| TSC-A069 | preview·초안·등록 합성 결과 연결·job·freeze·재조회를 진행합니다. | 합성 저장/재조회는 동작하며 dataMode·adapterKind·sourceKind를 구분합니다. 실제 고객 API/파일/운영 자료를 활성화하거나 고객 검증·지급·효과를 주장하지 않습니다. | D02·D03·D04; API-N01·API-N02·existing:registered-results-read·existing:registered-results-binding·API-N06·API-N07; integration |
| TSC-A070 | 그래프·표·근거·고정·선택 행동을 확인합니다. | 상태를 같은 0으로 바꾸지 않고 affected 출력과 필요한 근거를 표시합니다. unknown packet은 검토 목적 고정이 가능해도 실행 적격 추천/선택은 금지하며 pending_validation을 보존합니다. | PUBLIC·D01·D02·D03·X01·D04·EVIDENCE; API-N06·API-N07·existing:decision-views; synthetic_journey |
| TSC-A071 | 차액·순위·좌표·interval·tooltip·count·CSV/print·bulk를 요청합니다. | 문자만 숨기고 제한 금액을 역산할 수 있는 값은 제공하지 않습니다. 허용 요약/제한을 표시하며 식별 가능한 파생 자료에 무제한 이용권을 가정하지 않습니다. | PUBLIC·D02·D03·X01·EVIDENCE; API-N01·API-N06·existing:evidence-read·existing:decision-views; security |
| TSC-A072 | 기존/신규 명시 버전·미지원 버전·알 수 없는 field를 각각 요청합니다. | model-costs strict GET/body·period_cost와 cost_graphs/sensitivity를 유지합니다. 새 공급망/cash/pipeline을 old decoder에 넣지 않으며 DTO/codec/executor/reader를 함께 등록하고 미지원 입력을 거부합니다. | PUBLIC·D02·D03·EVIDENCE; API-N06·API-N07·existing:model-costs-preview·existing:model-costs-freeze·existing:analysis-jobs; contract |
| TSC-A073 | 취소/조건 변경 뒤 이전 완료 결과와 새 응답을 수신합니다. | lease/CAS·cancel·입력 hash·현재 처리 권리를 검사하고 늦은 결과를 자동 freeze하지 않습니다. 옛 응답/실패/처리 미확인을 최신 성공으로 쓰지 않고 현재 편집/job 문맥을 보존합니다. | D02·D03·X01; API-N06·API-N07·existing:analysis-jobs; integration |
| TSC-A074 | 비용 분해·조직 합계·단위 원가·관측을 대사합니다. | 고유 사건·배부+미배부·opening+delta+잔차=closing·같은 cohort 분자/분모를 보존합니다. 표시 반올림·주변 비율·다른 기간/통화/basis로 재계산하거나 직접 합산하지 않습니다. | D02·D03·X01·D04; API-N06·existing:fact-feed·existing:decision-views; synthetic_oracle |
| TSC-A075 | 필터/페이지를 이동하며 총계·순위·범위·재시도를 확인합니다. | 한 페이지를 전사/전체 후보 결과로 표시하지 않습니다. coverage·cursor·asOf/dataThrough·집계 범위를 표시하고 실패를 빈 시장/확인된 0으로 바꾸지 않습니다. | PUBLIC·D01·D02·X01·D04; existing:public-read·existing:fact-feed·existing:decision-views; integration |
| TSC-A076 | 정정 재처리와 등록 cache 조건/TTL 만료 후 현재 projection·cache 재사용·신호·과거 packet을 조회합니다. | 정정 체인/경제 사건 키로 대사하며 모순 revision은 invalid입니다. 과거 금액·선택·승인을 수정하지 않고 현재/고정 차이와 재현 한계를 표시합니다. 등록 구성/cache의 권리·TTL/유효기간·source 개정 조건이 바뀌면 재사용 가능 여부를 다시 검사하고, 금지된 cache를 최신 결과로 반환하거나 고정하지 않습니다. 기존 기록 자동 삭제·새 TTL 튜닝 기능은 요구하지 않습니다. | D01·D03·D04·EVIDENCE; existing:fact-feed·existing:work-signals·existing:decision-views; integration |
| TSC-A077 | 키보드 필터·drawer/dialog·복구·표 전환을 수행하고 양 theme·인쇄를 확인합니다. | hover 없이 단위·상태·제외·다음 행동을 읽고 focus를 복원합니다. 같은 payload의 정확한 표를 제공하며 theme/print에서도 scope·source·합성 의존·고정 기준·제한을 보존합니다. | PUBLIC·D01·D02·D03·X01·D04·EVIDENCE; existing:public-read·existing:decision-views·existing:evidence-read; interaction |
| TSC-A078 | 모바일에서 읽기·근거·전달·허용 명령·취소/복구를 수행합니다. | desktop의 필수 범위·단위·basis·제외/누락·합성 의존·다음 행동을 같은 의미로 제공합니다. 조밀한 표에 접근 가능한 대안/스크롤 안내를 제공하고 잘림으로 명령 확인 조건을 잃지 않습니다. | PUBLIC·D01·D02·D03·X01·D04·EVIDENCE; API-N01·API-N02·API-N07·existing:decision-views; interaction |
| TSC-A079 | 상한 경계/초과·timeout·quota·긴 계산을 검증하고 후속 구현에서 p95를 측정합니다. | 분할/집계/명시적 거부·재시도 조건을 제공하며 조용한 잘림·가짜 0을 반환하지 않습니다. 측정 전 목표를 현재 달성/PASS로 기록하지 않고 기존 상한을 변경하지 않습니다. | PUBLIC·D02·D03·X01; API-N01·API-N06·existing:analysis-jobs; performance_measurement |
| TSC-A080 | 계약·모의 응답으로 접근·보존 metadata·처분 책임을 확인합니다. | 고정 불변성과 계속 조회/재배포 권리를 구분하고 허용 metadata/hash 범위를 설명합니다. 이번 기준은 자료 자동 삭제·이력 변경·상한 변경·운영 처분 승인이 아니며 구체적 처분 승인을 별도로 남깁니다. | D01·D03·D04·EVIDENCE; existing:evidence-read·existing:decision-views; archival_review |

### 4.1 현재 범위에서 제외한 16개 기준

아래 ID는 현재 구현의 필수 수용 기준이 아니며 상태는 retired_from_current_design입니다. 원안 문장을 active 기준 뒤에 붙여 신규 요구로 재해석하지 않습니다. 원본은 ZIP과 originFeatureIds로 추적합니다. 64개로 숫자를 맞추기 위한 삭제가 아니라 제외한 제품 책임·중복 workflow의 처리입니다.

| 제외 ID | 제외한 책임·사유 | 유지한 보호 |
| --- | --- | --- |
| TSC-A013~016 | 범용 DAG·작업 분할·node 스케줄의 신규 기능을 제외합니다. | 등록 구성의 전체 시도·종단 결과·검수/이관·같은 집단 비교는 F07/F09/F15와 A026/A028/A057/A060/A074에 남습니다. |
| TSC-A017·TSC-A019 | 독립 ValidationPlan·pack/holdout 설계/운영과 계획별 결과 workflow를 제외합니다. | A018/A020에서 집단·구성·기간·split/holdout metadata·표본·누락·권리·정정을 검사합니다. 동등하지 않은 결과는 거부/제한합니다. |
| TSC-A021~024 | H/A/M 예산–개선 곡선·효용·교점·중단 solver를 제외합니다. | 확인된 설정별 원가/업무 결과는 공통 비교에 남고 A070/A074에서 미확인·같은 비용/분모를 유지합니다. |
| TSC-A032 | cache TTL 튜닝 기능을 제외합니다. | A065/A066/A071/A076의 현재 scope·권리·cache/파생값 접근·정정 보호는 유지합니다. |
| TSC-A040 | 새 scheduler/routing 고정·실행 workflow가 없습니다. | A012/A068/A069/A073에서 고정 목적·무쓰기·합성 흐름·자동 실행 금지·늦은 결과를 보호합니다. |
| TSC-A061~064 | 신규 portfolio minimax·정보가치·직종 bucket 최적화를 제외합니다. | 기존 X01의 유한 조합·공유 root·한도·필수 인력/자원·승인/예산/지급과 A047/A065~080의 관련 공통 경계를 유지합니다. |

## 5. 현재 합성 oracle과 증거 연결

[04 계산 설계](04-decision-calculation-spec.md)의 현재 E 예제 11개(E01~E04·E06~E12)와 [06 합성 검증](06-synthetic-scenario-and-validation.md)의 V01~V05, 총 16개를 사용합니다. V06은 E 예제를 가리키는 연결 절이며 추가 oracle로 세지 않습니다. E05/E13은 개정 1 이력이며 현재 수용 요구에서 제외합니다. [synthetic-scenarios.json](synthetic-scenarios.json)의 활성/제외 구분도 함께 확인합니다. 기간·cohort·통화·basis·recipe가 다른 사례의 같은 숫자를 한 예상값으로 결합하지 않습니다.

| 현재 oracle | 주요 현재 기준 | 확인 의미 |
| --- | --- | --- |
| E01 | A028/A057/A070/A074 | 직접 공동 분모 0과 요청당 비용의 구분 |
| E02 | A025~027/A074 | 부분집합·모든 시도·청구/추정/credit 대사 |
| E03 | A029~031 | 등록 RAG 구성의 전체 비용·최종 공동 결과·문맥 한계 |
| E04 | A035/A044 | 정수 자원·최소 묶음·수요 0의 잔여 의무 |
| E06 | A028/A046/A047/A074 | 기존 공유 root·배부+미배부·추가 현금/한도 |
| E07 | A045~048 | 미래 증분 지급·절감 부호·과거 지급 제외 |
| E08 | A034/A038 | 등록 종단 trace와 단계 분위수 합/최대의 차이. 새 DAG 기능을 요구하지 않음 |
| E09 | A042~043 | 전력 경계·PUE·전체 요금 partial·임대 포함 |
| E10 | A043/A074 | 같은 날짜 교차 FX·affected unknown 전파 |
| E11 | A008/A051/A070 | fail/unknown 선택 제한·제한된 검토 고정 |
| E12 | A057/A060/A074 | 공수·시간 가치·기간 원가·현금·직접 joint |
| V01~V05 | A018/A025~028/A033~035/A042~043/A051/A057/A070/A074 | 합성 결과 연결·공동 분모·전체 시도·포함 관계·정수 자원/전력·저가 불합격 |

A 약칭은 모두 TSC-A입니다. 확인한 공개 값은 합성 가격으로 갈아 끼우지 않습니다. 산술 사례의 합성 단가는 실제 공개 가격 ID와 분리합니다. parser 값과 fixture는 각각 provenance·manifest로 추적합니다. UI에 예상 결론을 직접 하드코딩하지 않고 domain engine 결과와 대사합니다. 합성 회사는 기존 고객지원·정책 RAG·상품 콘텐츠의 세 업무이며 개발 agent 추가 시나리오는 현재 범위 밖입니다.

## 6. 네 단계 구현 순서와 종료 조건

아래는 후속 구현 순서 제안이며 구현 재개·push·운영 변경 승인이 아닙니다. 모든 단계는 계획 상태입니다. source→typed→계산→reader→표/근거→고정의 의미가 끝까지 연결돼야 합니다. 단순 파싱·화면 열기를 완료로 판단하지 않습니다.

| 단계 | 현재 범위·의존 | 검토 가능한 결과·종료 조건 |
| --- | --- | --- |
| DP1 최소 계약·재사용 | F01→F02와 F01→F07. 기존 요구·등록 결과 binding·source/snapshot·fact·원가 대사·strict DTO·현재 권리·scope를 대조합니다. 소비하는 필드에 필요한 명시 버전/codec/reader만 준비합니다. | AA/ECI·공개 GPU/가격·업무/정책·등록 평가·전체 비용을 같은 조건 표에 연결합니다. A001~008/A018/A020/A025~031/A049~052와 적용 공통 경계의 최소 계약/산술 fixture를 마련합니다. N04/N05·전체 연구 원천·새 DW는 선행 조건이 아닙니다. |
| DP2 공개→D02→고정 검토 | F03은 F01/F02 뒤, F14는 F01 뒤. N01/N02/N06/N07과 기존 검토/선택/승인·D01 변경 목록을 연결합니다. | PUBLIC의 모델/GPU 선택→무쓰기 preview→명시적 초안→같은 조건 분석→고정 D03이 이어집니다. A009~012/A053~056과 현재 권리·CAS/멱등·GET 무쓰기·legacy·늦은 응답을 확인합니다. F05 계획 플랫폼의 완료를 요구하지 않습니다. |
| DP3 공급·용량·GPU·현금·관측 | F09/F11/F15는 F01/F02/F07 뒤, F12는 F02/F07 뒤. 관련 안건의 선언한 공급안·정수 자원·TCA·국내 전력/FX·약정·추가 현금·적용 결과를 연결합니다. 기존 X01 범위를 재사용합니다. | A033~039/A041~048/A057~060을 검증합니다. 실제 배정·전체 국내 요금·계약·joint 결과가 unknown이면 affected 판단을 제한합니다. 기존 공유 root·한도·필수 인력/자원·승인은 유지하며 scheduler·튜닝·신규 optimizer는 만들지 않습니다. |
| DP4 전체 QA·인수 | 현재 핵심 책임과 06 J01~J16·기존 Main/Enterprise 회귀·공통 경계를 대사합니다. | 현재 64개 기준의 실행/미실행/실패 증거를 남기고 제외한 16개 ID는 이력으로 유지합니다. 관련 기존 품질 gate·브라우저·모바일/테마/인쇄·권한·성능을 후속 구현에서 확인합니다. 고객/운영 보류와 실제 효과 검증은 별도로 기록합니다. |

기능 의존의 원본은 scope-decisions·ux-spec의 현재 dependsOn입니다. 새 검증 계획 F05나 제외한 DAG·곡선·튜닝 단계가 용량·GPU·관측의 필수 선행으로 남지 않습니다. P0/P1/P2 제품 우선순위와 DP 통합 순서는 다른 개념입니다. 기존 계획의 RED→GREEN→REFACTOR·로컬 품질·커밋 규칙과 공통 품질 명령·운영 반영 조건을 유지합니다. 플랫폼 E2E·운영 로그인·고객 검증의 기존 잔여/보류도 별도입니다.

### 6.1 독립 작업과 통합 경계

독립 작업이 허용된 경우에만 선행 계약이 준비된 범위를 나눕니다. source/typed 담당은 소비하는 참조·단위·권리·정정·unknown fixture를 전달합니다. 계산/저장 담당은 기존 job/UOW·멱등/CAS와 원값·분자/분모·manifest/receipt를 연결합니다. UI 담당은 같은 서버 payload를 표·필요한 그래프·근거·다음 행동으로 제공합니다. 통합 담당은 현재 기준별 scope·개정·권리·상태·재조회 증거를 대사합니다.

파일·모듈 소유권과 계약 버전을 정하고 다른 작성자의 변경을 덮어쓰지 않습니다. 공유 codec·receipt·고정 계약은 순서대로 통합합니다. 프런트엔드에서 원가·순위·joint를 따로 재계산하지 않습니다. 이 작업 분리는 새 agent 플랫폼·gateway·DW를 요구하는 근거가 아닙니다.

## 7. 보류와 별도 승인 경계

합성 구현·저장·계산·등록 결과 연결·격리 fixture는 고객 자료가 없다는 이유로 비워 두지 않습니다. 최소 자동 연동은 기존 CI/gateway/FinOps의 읽기 포트·고정 공개 원천·일회성 업무 매핑을 우선합니다. 반복 수동 가격·사용량·임금·전력 입력으로 운영을 대체하지 않습니다.

유료 모델/benchmark 실행·계정·약관·결제·key/환경 변수 설정·실제 고객 API/파일/운영 자료 활성화는 현재 설계의 실행이 아닙니다. 운영 DB DDL/migration·push·배포·태그·연동/정책 변경도 이번 문서에서 수행하지 않습니다. 기존 사용자 승인과 프로젝트 규칙에 따라 별도로 구체화합니다. 권리 만료 뒤 처분 책임과 기존 시험 증거/보관 자료 삭제 금지를 함께 확인하며 자동 삭제·과거 이력 변경을 승인하지 않습니다. 고객 연결 재개와 실제 효과 확인은 합성 기준 통과와 구분합니다.

## 8. 문서 정합성과 남은 검증

문서 대사는 현재 criteria 64개/planned, retiredCriteria 16개/retired_from_current_design, 전체 고유 ID 80개·핵심 책임 9개·현재 분석 표현 7개·화면 책임 7개·신규 명령 네 개를 확인합니다. 기능별 네 기준·16개 그래프 1:1·모든 24개 질문 지원은 현재 검증 조건이 아닙니다. 공통 A065~080과 통합 A018/A020·A029~031·A037~039·A049~052가 현재 담당 책임에 연결돼야 합니다. CSV·JSON·09 범위 판단과 아래 표의 연결을 대조합니다.

이는 문서 정합성 검사이며 runtime PASS가 아닙니다. 남은 구현 판단은 기존 계약과의 명시 버전 협상·최소 저장 매핑·현재 등록 구성의 계산 정책입니다. 업무/사업 판단은 같은 집단 joint·결과 동등성·현재 이용권·전력/요금/FX·tenant 배정·계약·효과의 주장 범위입니다. 미확인을 보존해 합성 기능을 구현할 수 있으며 실제 고객 권고·실현 효과·운영 인수는 필요한 근거와 별도 승인 뒤 판단합니다.
