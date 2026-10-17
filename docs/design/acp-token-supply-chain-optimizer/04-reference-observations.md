# 참고 화면 확인 기록

확인일은 2026-10-12입니다. 참고 원본은 사용자가 지정한 [ACP Cost Intelligence 배포본](https://acp-cost-intelligence.vercel.app/)과 로컬 `C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard`입니다. 로컬 원본을 수정하거나 배포 설정·외부 연결을 변경하지 않았습니다.

## 1 배포 화면에서 직접 확인한 내용

시연 계정 선택 후 `전체 관리자`의 비용 현황을 읽었습니다. 최초 접속 주소는 배포본 내부의 `dashboard-unified.html`로 이동했습니다. 아래는 해당 시연 화면의 관찰이며 실제 고객 데이터·외부 벤더 연결이 완료됐다는 증거가 아닙니다.

| 직접 확인한 요소 | 관찰 | Optimizer에 적용할 판단 |
| --- | --- | --- |
| 공통 셸 | ACP 로고, 밝은 메뉴, 기능 제목, 펼침/접기, 도움말·알림·테마 진입입니다. | 같은 제품군의 셸과 용어를 이어받고 Optimizer의 과업 메뉴를 사용합니다. |
| 범위 | 조직 범위, 벤더, 기간, 시작/종료, `조회 적용`과 적용 조건 요약입니다. | 조회 편집과 적용 결과를 구분하고 기본 상태에서는 범위 요약을 압축해 분석 공간을 확보합니다. |
| 자료 상태 | 원천 기준 시각·마지막 수집·확인 상태와 수집 근거입니다. | 총액·순위 가까이에 같은 자료 상태를 배치합니다. |
| 핵심 수치 | 조회 기간 사용 비용, 직전 동일 기간 차이, 중복 제거 인원과 현재 플랫폼 계정이 구분됩니다. | 다른 분모·기간·기준을 하나의 경제성 지표로 합치지 않습니다. |
| 다음 행동 | 한도 도달 근거, 미사용 확인, 현재 승인 요청이 각각 연결됩니다. | 발견한 후보와 실제 요청을 구분하는 행동 목록을 사용합니다. |
| 비용 추이 | 벤더별 누적/일별 전환, 공급자 범례, 설명과 차트 데이터가 있습니다. | 같은 payload의 그래프·표·고정 상세를 연결합니다. |
| 소비 전망 | 관측과 예상, 산정 기간·방법·청구와의 차이를 설명합니다. | 전망의 범위와 방법을 표시하고 Optimizer에서는 선 모양·문구로도 구분합니다. |
| 계약 주기 | 조회 교차 사용, 주기 전체 사용, 실제 배정과 주기별 도달률을 구분합니다. | 계약 주기·현금 일정·기간 원가·투자 예산을 서로 대체하지 않습니다. |
| 조직 변화 | 같은 수준의 조직을 비교하며 변화 기여를 원인 확정으로 해석하지 않습니다. | 비용 변화에서 필요한 확인으로 연결하되 검증된 인과 효과로 표현하지 않습니다. |

기본 브라우저 크기의 첫 화면에서는 조회 조건·수집 상태·큰 비용 요약과 변화 요약이 보였고, 차트는 아래로 이동한 뒤 보였습니다. Optimizer에서는 대안 판단과 필수 조건을 더 앞에 배치하는 구조를 제안합니다. 이것은 참고 제품에 대한 전체 사용성 점수나 고객 연구 결과가 아닙니다.

![ACP Cost Intelligence 비용 현황 참고](reference/acp-cost-intelligence-dashboard-20261012.png)

![ACP Cost Intelligence 비용 추이와 소비 전망 참고](reference/acp-cost-intelligence-chart-20261012.png)

이미지의 수치는 시연 화면의 내용입니다. Optimizer 계산의 새 입력이나 실제 고객 실적 근거로 사용하지 않습니다. 승인·예산·계약·설정 변경 명령은 실행하지 않았습니다. 화면의 모든 메뉴·모바일·접근성·원천 연결을 검증한 것은 아닙니다.

## 2 로컬 참고 코드에서 확인한 내용

| 근거 | 확인한 내용 |
| --- | --- |
| [DESIGN.md](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/DESIGN.md>)와 [theme.css](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/apps/web/src/theme.css:2>) | ACP 녹색·흰색·짙은 글자와 밝은/어두운 토큰, Pretendard를 정의합니다. |
| [통합 UX 설계](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/docs/design/redesign/integrated-design.md>) | 범위·자료 품질 → 비용 → 계약 주기·한도 → 변화 기여 → 상세 → 조정·승인 순서를 정의합니다. 문서의 요구가 모두 배포됐다고 판단하지 않습니다. |
| [query-context.js](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/apps/web/src/query-context.js:20>) | 적용 조회 문맥을 URL로 유지하는 구조입니다. |
| [shell.js](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/apps/web/src/shell.js:63>) | 모바일 메뉴 닫기·Escape·초점 복원 패턴입니다. |
| [analysis-tree.js](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/apps/web/src/redesign/analysis-tree.js:145>) | 검색·접기와 키보드 조직 탐색 패턴입니다. |
| [Observation·Metric 계약](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/packages/vendor-adapters/src/integration-types.ts:4>) | 비용·사용·활동·좌석·한도·identity·operational 자료와 Decimal 문자열·null·presence·basis·aggregation을 구분합니다. |
| [현재 통합 데이터 조회](<C:/Users/aquap/Desktop/Deloitte-Tokenomics Dashboard/apps/api/src/modules/integrations/integrations.ts:41>) | 활성 자료와 최대 2,000개 표시 행을 제공합니다. 화면용 조회를 완전한 정정·취소 feed로 사용하면 안 됩니다. |

현재 참고 코드의 `originMode`는 `fixture`와 `file_import`입니다. 화면에 공급자 이름·자료가 있다는 사실을 실제 고객 인증·HTTP 수집 완료로 해석하지 않습니다. Monitoring의 운영 시계열·분포 원천도 업무 성공 정의나 공동 품질/SLO 확인을 자동 대체하지 않습니다.

## 3 현재 Optimizer 기반에서 확인한 내용

| 근거 | 현재 구조와 설계 판단 |
| --- | --- |
| [screen-context](../../../src/application/enterprise/dtos/screen-context.ts:11) | S01~S11의 시연 경로가 있습니다. D01~D04를 이유로 기존 책임·직접 URL을 삭제하지 않습니다. |
| [EnterpriseShell](../../../src/presentation/enterprise/enterprise-shell.tsx:165) | 기존 `AppShell`과 6영역 메뉴를 사용합니다. Main과 공통 체계를 연결할 기반입니다. |
| [D02 클라이언트](../../../src/app/enterprise/decision-workspace-client.tsx:329) | 분석·임금·전력·GPU·모델 원가·선택 기록·검토 요청이 한 작업 화면에 연결됩니다. 주 비교와 설정 상세의 위계를 조정할 대상입니다. |
| [D03 클라이언트](../../../src/app/enterprise/decision-review-client.tsx:210) | 투자 연결 선택에서 평가 시각·식별 정보를 사용합니다. 목적·상태·금액 기준을 먼저 읽게 할 대상입니다. |
| [D04 화면](../../../src/presentation/enterprise/decision-followup-screen.tsx:368) | 적용·관측·비교 제한·가치 확인·후속 검토의 여러 패널이 있습니다. 진행 상태 요약을 앞에 둘 대상입니다. |
| [D01 화면](../../../src/presentation/enterprise/decision-home-screen.tsx:104) | 연결 안건의 대표 추이가 표시될 수 있습니다. 전사 총계와 구분할 대상입니다. |
| [DecisionAnalysisGraphs](../../../src/presentation/enterprise/decision-analysis-graphs.tsx:143) | 고정 근거와 민감도 축을 재사용할 기반입니다. |
| [DecisionFactFeed](../../../src/application/enterprise/ports/decision-fact-feed.ts:22) | CI의 별도 읽기 계약을 연결할 기존 애플리케이션 포트입니다. |

이 표의 UX 병목은 코드 구조에 근거한 판단입니다. 이번 작업에서 최신 Enterprise 전체 브라우저 여정이나 성능·고객 사용성을 새로 검증한 결과는 아닙니다. 기존 최종 검증의 미완료 상태를 유지합니다.

## 4 가져올 것과 가져오지 않을 것

| 가져올 기준 | 그대로 적용하지 않을 범위 |
| --- | --- |
| ACP 제품군의 색·서체·밝은 셸과 명확한 적용 조건 | 참고 제품의 26개 메뉴와 Web Components·NestJS 운영 구조입니다. |
| 근거 상태·기간·분모와 다음 행동의 연결 | 사용비용·활동을 업무 성과·절감액으로 해석하는 방식입니다. |
| 조직 계층·문맥 유지·근거 조회 | 이름 문자열에 의존한 제품 간 조직 매핑입니다. |
| 누적/구간·관측/전망·정확한 표 | 화면 표시용 제한 응답을 완전 분석 feed로 사용하는 방식입니다. |
| 공통 ACP 관계 | Deloitte·고객 로고나 미확인 제휴·공급 보장 표현입니다. |

제품 사실과 계산 기준은 기존 Enterprise 설계를 유지합니다. 새 디자인은 참고 화면과 제품의 다른 판단 범위를 함께 고려하는 제안입니다.
