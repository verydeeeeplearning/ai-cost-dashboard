# Enterprise 중복 UI 정리와 Main 재사용

2026-10-10 사용자가 불필요한 Enterprise legacy 코드 정리와 Main 코드·UI/UX의 적극 재사용을 요청했습니다. 통합 worktree에서 진행하며 Main 기준은 `origin/main`의 `512834de`입니다. 원본 바탕화면 폴더·시연 서버·기존 근거·고정 계산·DB 이력은 보존합니다.

## 1 정리 범위

이번 정리는 Main의 공통 화면 틀과 탭을 Enterprise에 연결하고 중복 구현과 남은 스타일을 제거합니다. 네 화면의 신규 백엔드 전체 구현이나 기존 합성 저장 흐름의 폐기는 별도 기능 작업입니다. 사용 중인 코드의 이름에 legacy가 있다는 이유만으로 삭제하지 않습니다.

| 후보 | 확인 결과 | 처리 |
| --- | --- | --- |
| EnterpriseShell의 grid·main·본문 바로가기 | Main AppShell과 같은 역할을 별도 구현 | Main AppShell 재사용 후 중복 JSX/CSS 제거 |
| ScreenTabs와 관련 스타일 | 상세 7개와 서버 검토 1개 화면에서 Main PlatformTabs의 키보드 이동을 중복 구현 | 8개 호출부를 PlatformTabs와 연결된 tabpanel로 전환한 뒤 제거 |
| PortfolioScreen의 근거 탭 | 화살표 이동·선택 상태·고정 ID를 별도 구현 | PlatformTabs 재사용, 화면별 고유 ID 적용 |
| PortfolioScreen.amount | formatScreenAmount와 같은 Decimal 문자열 표시 코드 | 기존 formatScreenAmount 재사용 |
| ScreenDialog의 native dialog 보완 | dialog 미지원 환경의 명시적 호환 경계이며 임의 숫자 fallback이 아님 | 현재 동작과 회귀 시험 유지. ConfirmDialog와 폼 내용·행동이 달라 무조건 치환하지 않음 |
| demo 경로 기본값 | 자료 모드가 demo일 때만 선택하는 시연 경로 | 고객 모드가 demo로 바뀌지 않는 조건 유지 |
| legacy plan bridge와 replay | Main 고정 계산을 Enterprise 원장에 연결하고 과거 결과를 재현 | 재사용 기반으로 유지 |
| 기존 demo·server·customer 포트 | 사용 경로·저장/권한 계약이 있는 기능 | 후속 새 화면으로 대체하고 참조가 없어졌을 때 제거 |

Main AppShell·PlatformTabs·SideDrawer의 통합 코드와 origin/main 비교에서 차이가 없음을 확인했습니다. 공통 코드의 원래 역할과 Main 화면 동작을 유지합니다. Main의 금액 formatter는 Number 기반 축약 표기가 포함되어 있으므로 정확한 Decimal 문자열을 보여주는 Enterprise 원문 표시를 무조건 대체하지 않습니다.

## 2 진행 순서

- [x] 기존 Enterprise 여정·공통 AppShell·탭 회귀 시험을 실행합니다.
- [x] 탭 접근성·고유 ID·초점 이동의 RED 시험을 추가하고 공통 틀의 기존 회귀를 유지합니다.
- [x] EnterpriseShell이 AppShell을 사용하도록 연결하고 중복 레이아웃을 제거합니다.
- [x] 상세 7개·서버 검토 1개의 탭과 투자 근거 탭을 PlatformTabs로 통합합니다.
- [x] 중복 함수·CSS와 참조가 없는 기존 export를 제거합니다.
- [x] 관련 DOM/단위 시험, 타입·린트·서식·계층 검사를 실행합니다.
- [x] 실제 브라우저의 컴포넌트 harness에서 데스크톱·모바일의 영향 범위를 확인하고 근거와 한계를 기록합니다.
- [x] 상세 설계와 인수인계에 Main 우선 재사용 원칙·정리 결과·후속 대체 조건을 연결합니다.

기존 사용 흐름의 경제적 의미, 저장·취소·현재 권한 확인, 합성 표시, 고객 연결 보류를 유지합니다. 탭을 실제 tab/tabpanel로 연결하면서 시험의 역할 선택자도 같은 접근성 계약에 맞춥니다. 테스트 기대값을 약화해 실패를 숨기지 않습니다.

## 3 재사용 방향

Main의 AppShell, PageHeader, SideDrawer, PlatformTabs, 기존 차트 renderer/view-model, 입력 검증·금액/단위 표기를 먼저 검토합니다. 목적·단위·상태가 맞으면 그대로 사용하고 Enterprise의 자료 형태만 명시적으로 매핑합니다. 새로운 컴포넌트는 이 기반으로 충족되지 않는 조직·안건 문맥에 한정합니다.

Main의 기술 대안 계산을 Enterprise의 전체 TCA·승인·실현 가치와 동일시하지 않습니다. 기존 legacy bridge는 이러한 범위 차이를 보존하는 연결입니다. 제거 대상은 대체 후 불필요해진 구현이며 계산·권한·과거 결과 호환은 삭제 대상이 아닙니다.

## 4 검증과 운영 조건

저장 상한 8GiB와 최소 여유 16GiB를 유지하고 기존 guard를 사용합니다. 새 테스트는 이름과 실행 ID를 분리합니다. 사용자 3192/3193 서버를 재시작하거나 기존 자료를 삭제하지 않습니다. 전체 빌드·전체 브라우저 실행이 저장 예약 범위를 넘으면 수행한 국소 검증과 남은 범위를 구분합니다. push·배포는 이 요청에 포함하지 않습니다.

## Notes & Learnings

Main과 Enterprise의 기능 범위는 다르지만 공통 레이아웃·접근성·탭 제어는 재사용할 수 있습니다. 무조건적인 파일 삭제보다 실제 공통 컴포넌트로 호출부를 전환하고 참조가 사라진 구현을 제거하는 순서를 사용합니다.

기존 회귀 42개 PASS 뒤 새 접근성 반례 7개 FAIL을 확인했고, 공통 탭 연결 뒤 7개 PASS를 확인했습니다. 전체 타입 검사에서 서버 검토의 추가 호출부를 발견해 함께 전환했습니다. 최종 회귀는 58개 파일·297개 시험 PASS이며 타입·변경 파일 lint·format·계층 검사도 통과했습니다. [작업 결과](../operations/enterprise-ai-economics/main-reuse-20261010/README.md)는 브라우저 harness의 범위와 전체 Next E2E·빌드 미실행을 구분합니다.
