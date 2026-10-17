# 분석 센터 디자인 체계 확인

2026-10-12 현행 코드와 저장된 화면을 대조했습니다. 이번 화면은 승인된 ACP 세계 안의 확장입니다. 새 시각 세계·구성안·토큰 체계를 만들지 않습니다. `DESIGN.md`, `src/presentation/DESIGN.md`, `PRODUCT.md`, `.impeccable/design.json`은 수정하지 않았습니다.

## 확인한 근거

- 방향: `src/presentation/DESIGN.md`, `src/presentation/PRODUCT.md`, `src/presentation/.impeccable/surfaces/public-analysis-screen.md`, 저장소 `DESIGN.md`의 현재 적용 기준입니다.
- 실제 값: `src/presentation/styles/tokens.css`, `src/presentation/enterprise/public-analysis.module.css`, 기존 모델 성능·공급 가격 CSS와 컴포넌트입니다.
- 연결: `src/app/enterprise/public-analysis-client.tsx`, `public-analysis-services.ts`, `[organizationId]/analysis/page.tsx`, `src/presentation/enterprise/enterprise-shell.tsx`입니다.
- 저장 화면: `src/presentation/.impeccable/review/acp-analysis-final/desktop.png`, `mobile.png`을 직접 확인했습니다. GPU·공급 가격·전체 모바일 캡처는 존재를 확인했으며 이 문서 검토에서 다시 보지는 않았습니다.

## 재사용한 체계

| 항목 | 확인 결과 |
| --- | --- |
| 색 | 바탕 `#f5f6f4`, 흰 판 `#ffffff`, 본문 `#111713`, 보조 본문 `#36463b`, 구분선 `#dce1dc`, 강조 `#046a38`을 기존 CSS 변수로 사용합니다. |
| 글자 | 로컬 Pretendard 계열을 계승합니다. 기본 본문은 16px이며 기존 12·14·18·22·28·32px 단계가 토큰에 있습니다. 금액·수량은 표 숫자를 사용합니다. |
| 형태·간격 | 기존 작은 모서리 5px·카드 8px, 페이지 여백 36px·격자 간격 20px과 좁은 화면의 축소를 계승합니다. 출처 선택의 6px 모서리는 화면의 국소 값이며 새 공통 토큰으로 승격하지 않습니다. |
| 셸·화면 | EnterpriseShell 안에 Main의 ModelPerformanceScreen, HardwareComparisonScreen, CatalogScreen을 직접 사용합니다. 새 모델·GPU·가격 비교 화면을 중복 제작하지 않습니다. |
| 행동·정보 | 모델 성능·GPU 추론·공급 가격 탭을 중심에 둡니다. 출처와 참고 수요 가정은 상세로 확인하며 상태를 색만으로 설명하지 않는 기존 규칙을 유지합니다. |

저장된 데스크톱·모바일 화면에서 흰 메뉴, 녹색 선택 표시, 기존 그래프와 입력 패널의 사용을 확인했습니다. 공개 출처 선택과 참고 가정 펼침은 코드상 최소 높이 44px와 초점 표시를 제공합니다. 모델 상태는 출처와 URL을 함께 확인하여 이전 출처의 늦은 콜백이 현재 상태를 덮어쓰지 않도록 합니다. 공개 서비스는 허용한 공개 조회 경로와 공개 scope를 검사합니다. Artificial Analysis 공개 발행 자료가 없으면 그 상태를 설명하며 내부 무료 자료를 공개 자료로 대체하지 않습니다. 이 문서의 소스 확인은 전체 권한 검증을 대신하지 않습니다.

## 보존할 기록과 기존 차이

현행 토큰 원본과 승인된 방향 문서를 그대로 보존합니다. 화면 브리프·현재 검증 캡처·이번 확인 기록을 유지하면 이 확장의 근거를 추적할 수 있습니다. 공통 DESIGN 또는 sidecar 갱신은 이번 작업에 필요하지 않습니다.

저장소 `.impeccable/design.json`은 기존 제목과 `bg.canonical = #f2f4f7` 등 ACP 이전 메타데이터를 담고 있습니다. 저장소 DESIGN 본문에는 이전 Main의 파랑·남색 규칙이 보존되어 있지만, 상단 현재 적용 기준이 이를 과거 기록으로 명시합니다. 따라서 이 과거 값을 새 화면의 규칙으로 채택하거나 요청 없이 일괄 수정하지 않습니다. 새 화면 제목의 22px·650과 출처 선택의 6px 모서리도 국소 구현값이며 새로운 공통 글자·모서리 단계로 기록하지 않습니다.

브라우저 재실행, detector, 서버 실행, 빌드, 접근성 자동 검사는 수행하지 않았습니다. 저장 캡처와 소스 대조의 결과이며 운영 배포·고객 사용성 검증을 의미하지 않습니다.
