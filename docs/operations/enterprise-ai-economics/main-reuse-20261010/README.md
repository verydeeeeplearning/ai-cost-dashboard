# Main 공통 UI 재사용과 Enterprise 중복 정리

2026-10-10 사용자의 Enterprise legacy 정리·Main 코드 및 UI/UX 재사용 요청에 따라 공통 UI 중복을 정리했습니다. 작업은 `codex/windows-enterprise-integration`에서 수행했으며 Main 기준은 `512834de`, 시작 HEAD는 `e76cc07b`입니다. 원본 바탕화면 폴더에 소스를 덮어쓰거나 push·배포·DB 변경을 수행하지 않았습니다.

## 변경 내용

- EnterpriseShell이 Main의 AppShell을 사용합니다. 별도의 grid·main·본문 바로가기·중복 반응형 스타일을 제거하고 Main의 본문·반응형·인쇄 경계를 재사용합니다.
- Enterprise의 색상 변수는 Main 공통 토큰을 참조합니다. 별도 색상 상수와 accent 재정의를 정리했습니다.
- ScreenTabs를 제거하고 상세 7개·서버 검토 1개의 호출부를 Main PlatformTabs로 연결했습니다. tablist·tab·tabpanel 관계와 roving tabindex를 적용했습니다.
- 투자 화면의 별도 탭 키보드 처리와 고정 근거 탭 ID를 제거했습니다. 화면별 useId를 사용해 두 화면에서 초점이 섞이는 문제를 수정했습니다.
- 투자 화면의 중복 금액 표시 함수를 기존 formatScreenAmount로 통합했습니다. Decimal 문자열의 정확한 표기와 계산의 의미는 유지했습니다.
- 더 이상 사용하지 않는 localTabs·topTabs·evidenceTabs와 shell 보조 스타일을 제거했습니다. Main 탭은 독립적으로 사용해도 글꼴·여백·모바일 터치 크기를 유지하도록 기본 스타일을 보완했습니다.
- 영향을 받는 DOM·E2E 시험의 역할 선택자를 tab/tabpanel 계약에 맞췄습니다. 금액·합성 표시·권한·저장 기대값은 낮추지 않았습니다.

기존 Main AppShell·PlatformTabs의 TypeScript 구현과 공개 props는 수정하지 않았습니다. Enterprise의 문맥·저장·계산·권한 기능을 공통 틀에 연결했습니다. Main의 NavRail을 Enterprise 메뉴로 그대로 대체한 것은 아닙니다.

## 보존한 기반

Main 고정 계산을 Enterprise 원장에 연결하는 legacy bridge, 과거 결과 replay, migration, 고정 근거, 서버·브라우저 저장 계약은 유지합니다. 이 경로는 사용 중인 호환 기능입니다. ScreenDialog의 native dialog 보완은 명시적인 호환 경계이며, 폼 입력을 지원하지 않는 ConfirmDialog로 무조건 교체하지 않았습니다.

기존 시연·서버 화면은 현재 기능과 저장 여정이 있습니다. 새 의사결정 화면으로 기능·URL·저장·권한을 옮긴 뒤 참조가 없어진 코드를 제거합니다. 후속 신규 UI도 AppShell·PageHeader·PlatformTabs·SideDrawer·차트 renderer와 view-model을 먼저 검토합니다. [정리 계획](../../../plans/PLAN_enterprise-main-reuse.md)에 적용 기준을 기록했습니다.

## 검증

| 검증 | 결과 | 근거 이름 |
| --- | --- | --- |
| 변경 전 회귀 | 6개 파일·42개 시험 PASS | main-reuse-baseline-1 |
| 새 반례 | 접근성·두 화면 초점 7개 FAIL 재현 | main-reuse-red-1 |
| 첫 수정 확인 | 새 반례 7개 PASS | main-reuse-green-1 |
| 최종 관련 회귀 | 58개 파일·297개 시험 PASS | main-reuse-regression-final |
| 전체 타입 | PASS | main-reuse-type-final-2 |
| 변경 파일 lint와 추가 서버 호출부 | PASS | main-reuse-lint-1, main-reuse-lint-final |
| 변경 코드 서식 | PASS | main-reuse-format-final |
| 계층 규칙 | PASS, 1,806개 모듈·9,660개 의존 | main-reuse-arch-final |
| 브라우저 컴포넌트 확인 | 업무·투자·Main 틀, 키보드·모바일·단일 main·가로 넘침 확인 | verification.json의 browser 항목 |

원본 실행 로그와 guard receipt는 `../resume-20261010/native/main-reuse-*.log`, `*-start.json`, `*-result.json`에 남아 있습니다. 요약·해시·현재 소스 근거는 [verification.json](verification.json)에 있습니다. 중간 실패를 최종 통과로 덮어쓰지 않습니다.

브라우저 확인은 실제 변경 컴포넌트를 esbuild로 묶은 로컬 harness입니다. Next Link만 단순 링크로 대체해 라우터 이동·prefetch를 실행하지 않았습니다. 고객 API·Next SSR·전체 저장 여정을 검증한 결과가 아닙니다. Pretendard와 실제 CSS를 사용했고, 데스크톱에서 main 1개·가로 넘침 없음, 좁은 화면에서 탭 이동과 메뉴 Escape 닫기를 확인했습니다. viewport 요청은 390px이고 도구가 반환한 실제 innerWidth는 368px였으므로 실측값을 별도로 기록했습니다.

초기 Vite 검토 서버는 dependency 준비 중 브라우저가 시간 초과되어 종료했고, 제한한 정적 컴포넌트 bundle로 검토했습니다. 검토 harness의 잘못된 DTO 참조도 수정했습니다. 이 준비 오류를 제품 오류나 실제 Next 검증으로 기록하지 않습니다. 마지막 렌더·조작 구간에는 새 JavaScript 오류가 없었습니다.

## 남은 범위와 보존 상태

전체 Next 프로덕션 빌드·전체 Next 브라우저 E2E·전체 coverage는 이번 UI 정리에서 다시 실행하지 않았습니다. 이전 커버리지 미달·P06·11개 화면과 180개 기준의 최신 전체 검증은 계속 남아 있습니다. 변경된 E2E 선택자에 대한 실제 Next 실행은 후속 전체 검증에 포함합니다.

시험 저장 상한 8GiB와 최소 여유 16GiB를 유지했습니다. 사용자 서버 3192/PID 14192, 3193/PID 70116은 계속 실행 중임을 확인했습니다. 새 3194 검토 서버와 Agent가 만든 브라우저 탭만 종료했습니다. 기존 raw 증거·캐시·output·보존 스냅숏은 삭제하지 않았습니다.
