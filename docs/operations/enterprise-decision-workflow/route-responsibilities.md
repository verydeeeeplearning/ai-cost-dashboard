# 기존 11개 화면과 새 결정 흐름의 연결

2026-10-12 소스 기준입니다. 모든 경로의 실제 브라우저 검증을 마쳤다는 뜻은 아닙니다. 조직·자료 모드·고정 평가를 전달하며, 선택한 평가나 안건을 임의의 최신 자료로 바꾸지 않습니다.

아래 경로는 `/enterprise/{organizationId}` 뒤에 붙습니다. `dataMode=demo`가 명시된 UUID 조직만 새 서버 시연 경로로 연결합니다. 기존 `demo` 조직 경로와 고객 연결 보류 상태는 유지합니다.

| 기존 책임 | 현재 새 경로·위치 | 기존 경로의 처리 | 남은 확인 |
| --- | --- | --- | --- |
| S01 전사 현황 | `/decision-home` D01 | 조직 첫 화면은 명시 demo일 때 D01로 연결하고 query를 보존합니다. | 실제 조직 URL의 브라우저 연결 |
| S02 업무 상세 | D01의 업무 범위와 D02 안건 문맥 | `/services/{serviceId}`는 보존합니다. 업무 하나에 여러 안건이 있으므로 안건을 추측해 이동하지 않습니다. | 지속 업무·결과 정의·프로젝트 연결의 기존 회귀 |
| S03 대안 | `/decision-cases/{caseId}/workspace` D02 | 안건 첫 화면은 명시 demo일 때 workspace로 연결합니다. | 이전 평가·권한 제한 상태의 실제 URL 회귀 |
| S04 비용·결과 | D02 비용 비교·근거 상세 | `/decision-cases/{caseId}/economics`는 같은 query의 workspace 비용 비교 위치로 연결합니다. | 새 전력·GPU 자료를 포함한 그래프·표·근거 대사 |
| S05 업무 운영 | D02의 운영 모델·역할별 임금 근거 | `/services/{serviceId}/operations`는 보존합니다. 기존 운영 개정의 소비자가 남아 있습니다. | 운영 단계·재투입·다중 역할의 화면 회귀 |
| S06 공유 자원 | D02 근거와 X01 G09 | `/resources/{resourceId}`는 보존합니다. 자원 하나를 특정 안건으로 자동 선택하지 않습니다. | 공유 원천 1회·배부·미배부·용량의 실제 화면 |
| S07 계약·현금 | D03 계약 전환·G06 지급 일정 | `/commercial-contracts/{contractId}`는 보존합니다. 계약 개정의 상세 소비자가 남아 있습니다. | 계약·기간 원가·현금·지급 분류의 확대 화면 |
| S08 투자 조합 | `/portfolios/{portfolioId}/decision` X01 | 명시 demo인 기존 portfolio 진입은 새 결정 화면으로 연결합니다. | 저장 조합·제약·공유 자원·예산 그래프의 전체 회귀 |
| S09 고정 검토·승인 | `/decision-cases/{caseId}/review` D03 | 기존 `/portfolios/{portfolioId}/review`는 투자 조합 검토 책임으로 보존합니다. 안건 검토와 같은 대상으로 취급하지 않습니다. | 실제 Next에서 선택·승인·배정·해제의 연속 여정 |
| S10 실적·후속 | `/decision-cases/{caseId}/follow-up` D04 | `/services/{serviceId}/actuals`는 보존합니다. `decisionRecordId`가 없는 업무 URL에서 고정 선택을 추측하지 않습니다. | 전체 자동 수집·관측·정정·재검토와 새로고침 |
| S11 상품 제공 | `/commercial-plans/{planRevisionId}` X02 | `/services/{serviceId}/commercial`는 보존합니다. 고정 상품 조건이 선택된 경우에만 해당 X02로 이동합니다. | 실제 Next에서 가격 가정·매출·환불·CSV |

새 D03과 D04는 고정 평가·선택 ID로 진입합니다. 다른 평가를 선택하면 새 query로 이동하고, 뒤로 가면 이전 query의 결과를 복원합니다. 같은 ID의 금액을 바꾸거나 현재 상태와 과거 고정을 하나로 합치지 않습니다.

## 확인한 근거

- `dwi38-route-bridges-red-01`에서 연결 누락 5건을 재현했습니다. `dwi38-route-bridges-green-01`은 4개 파일·68건을 통과했습니다. query 배열과 고정 평가·지급 분류 전달, 고객/기존 demo 경로, 잘못된 조직 ID를 포함합니다.
- `decision-next-browser-02`는 실제 Next의 D02→D03 이동·뒤로/앞으로 이동, 390px·1280px 화면과 근거창 초점 복귀를 확인했습니다. 이후 추가한 기존 URL 연결과 모든 11개 책임을 검증한 결과로 확대하지 않습니다.
- `enterprise-full-webpack-build-02`는 현재 경로의 컴파일·타입·정적 생성을 통과했습니다. 실제 Clerk 로그인과 사용자 행동의 성공은 별도입니다.
- 공통 셸·표·폼·드로어·비용 표시를 재사용합니다. 현재 소비자가 있는 이전 조립 코드는 [보존 판정 원장](retirement-manifest.csv)에 따라 보존합니다.

실제 고객 연결은 [CUSTOMER-01~05](../../plans/enterprise-ai-economics/05-current-delivery-scope.md)의 보류 상태를 따릅니다. 기존 URL을 유지하는 것은 고객 연결을 활성화한다는 뜻이 아닙니다.
