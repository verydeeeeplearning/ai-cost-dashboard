# Enterprise 분석 센터 Assessment B

2026-10-12 독립 탐지·브라우저 평가입니다. Assessment A의 결과를 읽지 않았습니다. 부모 Agent가 `A finished: run B`를 전달한 뒤 탐지와 화면 검사를 시작했습니다. 이 문서는 디자인 점수나 기능 완료 판정이 아닙니다.

## 대상과 검사 시점

- 원본 대상: `src/app/enterprise/public-analysis-client.tsx`
- target slug: `src-app-enterprise-public-analysis-client-tsx`
- 실행 worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`
- Git HEAD: `da07be2565d19bea2e664dc490027da6d66bf75f`. 실제 검사 버전은 미커밋 파일 해시를 함께 확인합니다.
- 탐지 시작: 2026-10-12 19:45:00 +09:00. 종료 뒤 브라우저 검사와 최종 해시 확인을 19:49:15 +09:00까지 수행했습니다.
- [검사 전 해시](assessment-b-source-before.json), [검사 후 해시](assessment-b-source-after.json)에 각 파일의 SHA-256을 남겼습니다. public client·model·catalog TSX는 검사 중 바뀌지 않았습니다. hardware TSX는 검사 중 바뀌었습니다. 이 파일의 탐지 결과는 검사 전 해시에만 적용됩니다.
- `.impeccable/critique/ignore.md`는 없었습니다. 기존 DESIGN.md와 탐지 설정은 CLI 기본 동작으로 적용했습니다.

## 기계 탐지

원본 Impeccable 4.5.0의 `impeccable.cmd detect --json`을 다음 TSX 파일 4개에 한 번 실행했습니다. CLI help가 여러 대상을 받는 문법을 지원함을 확인했습니다. 전체 트리나 CSS만 따로 검사하지 않았습니다.

| 대상 | 발견 수 | 규칙 | 위치 |
| --- | ---: | --- | --- |
| src/app/enterprise/public-analysis-client.tsx | 0 | 없음 | 없음 |
| src/presentation/components/model-performance-screen.tsx | 0 | 없음 | 없음 |
| src/presentation/components/hardware-comparison-screen.tsx | 0 | 없음 | 없음 |
| src/presentation/components/catalog-screen.tsx | 0 | 없음 | 없음 |
| 합계 | 0 | 없음 | 없음 |

종료 코드는 0입니다. [원본 탐지 JSON](assessment-b-detection.json)은 `[]`입니다. 탐지가 보고한 항목이 없어 오탐으로 제외한 항목도 없습니다. 이 결과는 TSX 정규식 검사이며, 링크된 CSS·실제 배치·접근성·자료의 사실성을 검증한 결과가 아닙니다. CSS·그래프 관련 관찰은 아래 수동 증거로 구분합니다. 최종 탐지를 다시 실행하지 않았습니다.

## 브라우저 증거

새 IAB 탭 1을 만들어 `http://localhost:3204/enterprise/demo/analysis?tab=models`에서 시작했습니다. 기존 사용자 탭과 부모의 탭 23을 사용하지 않았습니다. 모델 성능 → GPU 추론 → 공급 가격의 실제 링크로 이동했습니다. 세 화면을 1440×1000과 390×844에서 확인하고 `innerWidth`·`innerHeight`로 크기 적용을 확인했습니다. 각 화면에서 스크린샷을 직접 보았고, DOM은 제목·표 크기·누르기 영역 등 필요한 부분만 읽었습니다. 공급 가격의 전체 DOM snapshot은 만들지 않았습니다.

| 화면·조건 | 확인한 값 | 관찰 |
| --- | --- | --- |
| 모델 성능 1440px | 문서 scrollWidth 1425px | 그래프와 34개 후보 표가 표시됩니다. 표 등급의 `Flagship`가 좁은 셀에서 여러 줄로 끊깁니다. |
| 모델 성능 390px | 문서 scrollWidth 375px; 표 1470.625px; 표 부모 343px, overflow-x auto | 페이지 전체는 가로로 넘치지 않습니다. 큰 표는 자체 가로 스크롤로 읽을 수 있습니다. |
| 모델 성능 390px | 보기 전환 label 28px; radio 24px | `그래프`·`표`의 누르기 영역 높이가 프로젝트의 모바일 44px 기준보다 작습니다. |
| 모델 성능 390px | 그래프 SVG 343×422px | GPT-5.5와 Claude Opus 4.8, Gemini 3.1 Pro와 Gemini 3.5 Flash 이름이 겹쳐 보입니다. 표로 이름·값을 확인하는 우회 경로는 있습니다. |
| 모델 그래프 의미 구조 | 조부모 DIV role=img, aria-label=`모델별 혼합 단가와 성능 지표 산점도` | SVG 자체의 role·label이 비어 있다는 사실만으로 접근성 누락으로 판정하지 않습니다. 그래프 요약과 표도 있습니다. |
| GPU 1440px·390px | 각각 문서 scrollWidth 1425px·375px | 그래프·선택 조건·운영점·측정 하드웨어 값이 표시됩니다. 측정 없는 A100은 별도 추정 대안으로 설명됩니다. |
| 공급 가격 1440px·390px | 각각 문서 scrollWidth 1425px·375px | 목록·선택 모델 상세·단가 기록 일치 여부가 표시됩니다. 모바일 내부 표 너비 447.297px는 페이지 넘침과 구분합니다. |

브라우저의 error 로그는 검사 종료 시 0건이었습니다. 화면 이미지의 외형 관찰과 로그를 기능 E2E 통과로 해석하지 않습니다.

## 수동 발견과 최소 수정 방향

| 우선순위 | Before | After | 이유·위치 |
| --- | --- | --- | --- |
| P2 | 데스크톱 모델 표의 등급 단어가 여러 줄로 끊깁니다. | 등급 셀에 단어를 보존할 최소 너비나 nowrap을 적용합니다. | `model-performance-screen.tsx:655`의 일반 td와 `model-performance-screen.module.css:179`의 공통 셀 규칙을 확인합니다. 숫자·행 머리에는 nowrap이 있지만 등급에는 없습니다. |
| P2 | 모바일 보기 전환 label의 높이가 28px입니다. | 모바일 label의 높이를 44px 이상으로 둡니다. | `model-performance-screen.module.css:76`입니다. 24px radio를 키우는 것보다 label의 실제 누르기 영역을 넓히면 충분합니다. |
| P2 | 390px 모델 그래프에서 이름이 겹칩니다. | 좁은 화면의 이름 수를 줄이거나 계열 전체를 함께 고려해 겹침을 처리합니다. | `model-scatter-chart-option.ts:79`에 계열별 hideOverlap이 이미 있습니다. 이를 누락했다고 기록하지 않습니다. :93의 파레토·선택 모델 이름 표시를 모바일 조건과 함께 확인합니다. |
| P2, 검사 중 변경 | 공개 GPU 화면이 ‘조합에 적용’이 현재 입력을 바꾼다고 안내하지만 실제 적용 버튼은 0개였습니다. | 공개 분석 모드의 설명을 제공하는 행동과 맞춥니다. | 검사 당시 public client는 onApply를 전달하지 않았습니다. 이 관찰 뒤 hardware TSX 해시가 바뀌었으므로 현재도 남은 결함이라고 단정하지 않습니다. 부모의 최신 구현 확인 대상입니다. |

작은 보조 링크도 모델의 `사용 허가 조건`과 공급 가격의 `전환 지점 화면에서 비교`에서 높이 16px로 관찰했습니다. 본문 링크라 WCAG 실패로 단정하지 않았으며, 프로젝트의 모바일 목표와는 차이가 있습니다.

## 생략·실패·정리

CUA의 Playwright evaluate는 문서에 **read-only**로 명시되어 있습니다. document.title 변경·script 삽입의 mutable API가 없으므로 overlay injection을 실행하지 않았습니다. 사용자에게 보이는 신뢰할 수 있는 Impeccable overlay는 없습니다. `[Human]` 표시·visibility 변경·live-server 실행·console detector도 수행하지 않았습니다. 대신 CLI JSON, 실제 스크린샷 관찰과 DOM 측정값을 사용했습니다.

새 서버를 만들지 않았습니다. 부모가 제공한 3204 서버를 중지하거나 바꾸지 않았습니다. 제 탭 1은 닫았고 viewport override는 reset했습니다. 소스를 수정하지 않았고 임시 생성 파일을 남기지 않았습니다. 이 평가의 JSON·해시·문서 파일은 요청한 보존 증거입니다.

초기 Git HEAD 조회는 저장소 소유자 차이로 거부됐습니다. 전역 safe.directory를 변경하지 않고 해당 조회에만 `git -c safe.directory=...`를 적용하여 HEAD를 기록했습니다.

자료의 실제 공개 출처와 가격 정확성, 키보드 전체 흐름, 실제 모바일 기기, 200% 확대, 다크 테마, 오류·빈 상태, 쓰기·승인·권한 E2E는 확인하지 않았습니다. 검사 중 파일 변경이 있으므로 이 문서를 최신 코드 전체의 최종 통과 증거로 사용하지 않습니다.
