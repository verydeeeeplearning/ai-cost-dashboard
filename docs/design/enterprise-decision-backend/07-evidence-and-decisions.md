# 구현 근거와 설계 결정

이 문서는 [전체 설계](../DESIGN_enterprise-decision-backend.md)가 재사용하는 코드와 새 제안을 구분합니다. 확인일은 2026-10-10입니다. 공개 사이트의 내용 확인은 해당 자료가 이미 제품에 수집·발행·연결됐다는 의미가 아닙니다.

## 1 현재 코드 근거

| 확인 내용 | 근거 파일과 위치 | 이번 설계의 영향 |
| --- | --- | --- |
| Enterprise 조직·mode·기간·출처·비용 기준 타입 | [context.ts](../../../src/domain/enterprise/context.ts), 5·14·36·52행 | 공통 봉투와 비교 범위 재사용 |
| TCA 11개 범주와 nominal_cash/period_cost | [cost-boundary-revision.ts](../../../src/domain/tca/cost-boundary-revision.ts), 16~47행 | 비용 경계와 enum 매핑 보존 |
| 안건 상태와 독립 선택 사건 | [decision-case.ts](../../../src/domain/enterprise/decision-case.ts), 72·103행 | 화면 진행 상태와 도메인 상태 분리 |
| 고정 평가·입력 manifest·결과 hash | [evaluate-decision.ts](../../../src/application/enterprise/use-cases/evaluate-decision.ts), 37행 | 그래프·표·승인의 동일 평가 참조 |
| 실제 preview/freeze/record body와 경로 | [enterprise-decisions-api.ts](../../../src/infrastructure/http/routes/enterprise-decisions-api.ts), 147·365·387·432행 | 기존 strict 계약 유지, 신규 view와 구분 |
| readSnapshot/writeSnapshot와 현재 접근 포트 | [enterprise-unit-of-work.ts](../../../src/application/enterprise/ports/enterprise-unit-of-work.ts), 30·106·124행 | 외부 계층 방향과 원자 저장 재사용 |
| 현황 mapper의 cash/hours/portfolio null | [customer-screens.ts](../../../src/application/enterprise/mappers/customer-screens.ts), 17·57행 | 신규 화면 조회·집계 필요 |
| 서버 현황에서 서비스 20개 조회 | [server-workspace-client.tsx](../../../src/app/enterprise/server-workspace-client.tsx), 37·41행 | 사용자 작업·신호·영향 조회 보완 |
| 필요 근거 유스케이스와 fixture 기반 HTTP 연결 | [list-required-evidence.ts](../../../src/application/enterprise/use-cases/list-required-evidence.ts), 8·44행; [enterprise-evidence-api.ts](../../../src/infrastructure/http/routes/enterprise-evidence-api.ts), 447·451행 | 실제 안건 의존성에서 필요 확인 도출 |
| 투자 preview/freeze/authorize/budget 분리 | [investments.ts](../../../src/application/enterprise/use-cases/investments.ts), 558·584·712·788행 | 선택·투자 승인·예산 연결의 의미 유지 |
| 선택 조합 평가의 optimal/realizedRoi=false | [portfolio-evaluation.ts](../../../src/domain/enterprise/portfolio-evaluation.ts), 50·76·133행 | 전역 최적해·실현 ROI 주장 제한 |
| 청구 정정 신호와 자연키 중복 검사 | [record-billing-correction-signals.ts](../../../src/application/enterprise/use-cases/record-billing-correction-signals.ts), 13·41행 | 다른 신호 유형 확장에 재사용 |
| 합성·잠재 인력 가치 재무 확정 거부 | [realized-value.ts](../../../src/domain/enterprise/realized-value.ts), 28행 | 성과·보고서에도 같은 제한 |
| 고정 공개 GPU/benchmark/FX reader | [bundled-public-evidence-reader.ts](../../../src/infrastructure/enterprise/bundled-public-evidence-reader.ts), 20행 | 전력·임금·거시 참조와 적용 정책 확장 필요 |
| action별 역할 권한 표 | [permissions.ts](../../../src/domain/platform/access/permissions.ts), 3·33행 | 새 업무 역할을 로그인 권한으로 오인하지 않음 |
| 고객 진입 보류 | [enterprise-customer-page.tsx](../../../src/app/enterprise-customer-page.tsx), 10행 | 합성 경로로 구현, 실제 연결 활성화 금지 |

실제 구현 상태와 과거 설계 상태는 [재개 기록](../../operations/enterprise-ai-economics/resume-20261010/README.md)과 [인수인계](../../handoff/AI_COST_DASHBOARD_HANDOFF.md)의 최신 상단을 우선합니다. 과거 미착수 문구만으로 현재 코드를 없는 것으로 판단하지 않습니다.

## 2 공개 출처와 이번 확인 범위

| 출처 | 이번에 확인한 범위 | 설계 적용과 남은 확인 |
| --- | --- | --- |
| [KEPCO 요금 개편 안내](https://www.kepco.co.kr/KEPCO_FILE/html/2026_08/issue.html) | 일반용·산업용 등 계약종별, 계절·시간대 및 시행시기 구분 | 단일 평균 단가 대신 조건·효력 기간을 관리. 정확한 기본/전력량/부가 항목의 전체 요금표와 고객 적합성은 별도 확보 |
| [고용노동통계](https://laborstat.moel.go.kr/) | 공식 임금·근로시간 통계의 진입점 | 직무·산업·규모·기간에 맞는 통계표 코드와 급여 포함 범위를 고정해야 함 |
| [KOSIS OpenAPI](https://kosis.kr/openapi/) | 출처 후보 주소. 이번 웹 조회는 오류로 본문 확인 실패 | API 이용·통계표·필드·갱신 계약은 확인 전. 수집 성공으로 기록하지 않음 |
| [한국은행 ECOS 안내](https://www.bok.or.kr/portal/bbs/B0000522/view.do?menuNo=201692&nttId=10070977) | 한국은행의 경제통계시스템 공식 안내 | 실제 사용할 계열·빈도·단위·공표/개정 정책을 별도로 선택 |
| [Epoch 하드웨어 자료](https://epoch.ai/data/machine-learning-hardware) | 하드웨어 데이터 페이지 | 사양·전력·가격의 정의와 개별 원출처·기준일을 보존. 현행 구매 견적으로 자동 해석하지 않음 |
| [MLPerf Datacenter](https://mlcommons.org/benchmarks/inference-datacenter/) | 공식 추론 벤치마크 페이지 | 비교할 모델·하드웨어·시나리오·측정 결과와 사용 조건 고정 |
| [OpenAI 가격](https://developers.openai.com/api/docs/pricing) | 공식 API 가격 문서 | 사용할 모델·모드·과금 단위별 고정 가격 개정이 필요 |
| [Anthropic 가격](https://platform.claude.com/docs/en/about-claude/pricing) | 공식 가격 문서 | cache·batch 등 적용 조건을 해당 항목과 함께 수집 |
| [Gemini 가격](https://ai.google.dev/gemini-api/docs/pricing) | 공식 가격 문서 | 모델·과금 방식·입출력 종류에 맞는 항목을 고정 |
| [Frankfurter](https://frankfurter.dev/) | 기준환율 API 공식 문서 | 제공기관과 기준/상대 통화·날짜를 명시. 기본 혼합 자료를 특정 기관 자료로 잘못 표시하지 않음 |

위 자료에서 현재 실제 단가를 새로 추출해 제품에 발행하지 않았습니다. 설계의 공식 출처와 수집 조건을 확인한 것입니다. 요금·임금·금리의 수치는 파서·권리·적용 범위·효력일 검증 후 별도 개정으로 저장합니다.

InferenceX는 기존 프로젝트의 [스냅숏 운영 절차](../../operations/benchmark-snapshot.md)와 고정 자료를 재사용합니다. 앱 코드를 복사하지 않습니다. 공개 source registry와 원문 이용 범위 검증은 기존 [공개 자료 조사](../../research/PUBLIC_DATA_enterprise-ai-economics.md)를 참고하되 조사 목록의 존재를 운영 연결 완료로 보지 않습니다.

## 3 설계 결정

| 결정 | 선택한 방향 | 이유와 후속 영향 |
| --- | --- | --- |
| 정보 제공 단위 | 업무·안건 중심의 화면별 조회 묶음 | 화면이 원장·계약·자원 API를 직접 조립하는 부담 감소 |
| 백엔드 경계 | 기존 서버의 도메인·유스케이스·포트 재사용 | 계산·권한·고정 결과를 복제하지 않고 단계적 연결 가능 |
| 데이터 확보 | 최소 자동 연동과 공개 참조 기반 추정 | 고객 고유 사실의 자동 갱신과 연동 비용을 함께 고려 |
| 불확실성 | 항목별 범위·누락·제약과 선택 전환 조건 | 모든 비교를 막거나 근거 없는 확신 점수를 만드는 문제 방지 |
| 승인 대상 | 사용자가 검토한 고정 평가 | 자료 갱신 중 승인 금액과 조건이 바뀌는 문제 방지 |
| 작업 처리 | 초기에는 기존 DB·예약 실행으로 내구성 있는 job | 새 큐·서비스 운영 부담을 선행 조건으로 만들지 않음 |
| 고객 연결 | 현재는 합성 어댑터, 실제 연결 보류 | 제품 기능을 구현하면서 자료 모드와 권한 경계 보존 |
| 도입 방식 | 신규 view를 합성 경로에서 검증 후 점진 연결 | 기존 reader·승인·스냅숏을 보존하며 결함 격리 |

이 표는 사용자 요구를 구현으로 옮기는 설계 제안입니다. 성능·데이터량·운영 환경에서 다른 제약이 확인되면 결정 사유와 영향 범위를 기록하고 개정합니다. 마이크로서비스·새 DW·통합 종합 점수·자동 구매는 현재 선택하지 않았습니다.

## 4 제안 기본값과 미확정 사항

| 항목 | 현재 제안 | 확정할 때 필요한 근거 |
| --- | --- | --- |
| 가상 기업 | 국내 전자상거래 기업 A, 상담·정책 검색·상품 콘텐츠 | 시연에서 검증할 의사결정의 적합성 |
| 관측·비교 기간 | 합성 관측 6개월, 안건 비교 12/36개월 | 각 안건의 계약·자산·투자 기간 |
| 요금 프로필 | 국내 운영 위치에 맞는 후보를 적합성 조건과 함께 비교 | 정확한 KEPCO 요금표와 계약종별·전압·선택요금 |
| 품질 승인 기준 | 조직 정책에 저장, 합성 산술 예시는 95% | 업무 성공 정의·표본 설계·허용 위험 |
| 추정 범위 | 근거별 시나리오 조합 | 공개 데이터의 조건·변동과 실제 업무 특성 |
| 조회·계산 성능 | 따뜻한 조회 p95 1초, 미리보기 5초 목표 | 합성 부하 측정과 실제 배포 자원 |
| 분석 상한 | 서버에서 대안·기간·지점·동시 실행 제한 | engine 시간·메모리 측정 |
| 검토 경로 | 기존 action과 정책 조합 | 자기 확인·복수 승인·금액별 정책 |
| 수집 주기 | 원천 공표·확정 주기에 맞춘 정기/사건 갱신 | 고객 API와 수집 비용·결정 기한 |
| 보존 기간 | 기존 보존 정책 준수, 신규 증거 삭제 정책 미설정 | 고객 계약·운영 요구와 사용자 결정 |

미확정 항목이 모든 설계·구현을 멈추는 사유는 아닙니다. 합성 정책 개정으로 관련 흐름을 검증하고, 실제 조직 정책이 필요한 승인만 제한합니다. 정확한 전기요금표가 아직 없으면 가상 숫자를 공개 가격으로 발행하지 않습니다.

## 5 기존 설계와 바뀌는 점

기존 엔터티·계산·고정 저장·권한 모델을 유지하면서 네 화면의 조회와 그래프를 보강합니다. 서비스 목록 중심의 현황을 담당 판단·기한·영향이 연결된 홈으로 확장하고, 여러 관리 폼에 흩어진 원가·계약·공수 정보를 한 안건의 비교로 조합합니다.

자료 확보의 기본 흐름은 자동 연동과 공개 기반 추정으로 정리합니다. 수동 입력·CSV 수입 포트를 삭제하는 것은 아니지만 반복 운영의 기본 진입점으로 사용하지 않습니다. 사용자가 입력할 목표·정책·선택 이유와 원천 시스템에서 자동으로 받아야 할 사실을 구분합니다.

기존 11개 화면의 기능을 네 개로 축소 삭제하지 않습니다. 원장·공수·자원·계약·상품 기능은 해당 결정의 상세로 연결합니다. 요구사항과 검증의 원본은 기존 55개 작업·180개 기준과 함께 유지합니다.

## 6 Main 공통 기반의 우선 재사용

2026-10-10 사용자는 불필요한 Enterprise legacy 코드를 제거하고 완성도가 높은 Main 코드·UI/UX를 최대한 활용하도록 지시했습니다. 이 지시는 새 Enterprise 기능의 공통 틀을 다시 복제하지 않는 기준으로 적용합니다.

| Main 기반 | 적용 원칙 |
| --- | --- |
| AppShell과 공통 디자인 토큰 | 본문·반응형·본문 바로가기·인쇄 레이아웃과 색상 기준을 재사용 |
| PlatformTabs | 키보드 이동·roving tabindex·tab/tabpanel 연결을 공통 구현으로 통일 |
| PageHeader·SideDrawer·ConfirmDialog | 제목·근거 탐색·확인의 의미가 맞는 곳에 적용. 입력 폼과 파괴적 확인을 혼동하지 않음 |
| 기존 차트 renderer와 view-model | 단위·비교 범위·unknown 상태가 맞는 경우 재사용하고 Enterprise 입력을 명시 매핑 |
| Main 계산과 고정 결과 | 기존 legacy bridge를 통해 연결. 전체 TCA·실현 ROI로 범위를 임의 확대하지 않음 |
| 기존 저장·권한·감사 | 현재 서버 계약 유지. UI 중복 제거를 데이터 호환 제거로 확대하지 않음 |

공통 기반으로 대체된 JSX·키보드 제어·표시 함수·스타일은 제거합니다. 현재 사용 중인 합성·서버 화면은 후속 의사결정 화면이 기능을 대체하고 URL·저장·권한 검증을 마친 뒤 제거합니다. 자세한 진행 기록은 [Main 재사용 계획](../../plans/PLAN_enterprise-main-reuse.md)에 연결합니다.
