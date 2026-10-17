# UI UX 화면별 정렬과 배치 개선계획

작성일은 2026-10-15입니다. 최신 통합 코드의 실제 화면과 독립 검토를 바탕으로 **확인한 개선점 16개(P1 4개·P2 11개·P3 1개), 구현 작업 12개, 수용 기준 48개**를 정리했습니다. 제품 개선은 미착수이며 모든 작업과 수용 기준의 상태는 planned입니다.

실제 구현 대상은 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`이며 HEAD는 `ca176a641ec14bd0edee45ea78e32f881e7f7d38`입니다. 기존 미커밋을 포함한 화면이 기준입니다. Desktop 원본에 최신 제품 코드를 복사하지 않았습니다. 보고서·사진·측정값은 `C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015`에 있습니다.

## 1. 판단과 우선순위

공통 브랜드·색 체계는 유지할 수 있습니다. 먼저 홈의 잘못된 탭과 고정 행동 문맥을 정리한 뒤, 작업표 폭과 반복 근거를 수정해야 합니다. 그다음 입력 행·버튼 간격·모바일 상단을 공통 규칙으로 맞춥니다. 비용 원값·고정 문서·권한·합성 표시를 단순화 과정에서 바꾸지 않습니다.

P0는 확인하지 못했습니다. P1은 중요한 혼란이나 읽기 장애, P2는 우회할 수 있는 사용 부담, P3은 마감 조정을 뜻합니다. 소스에서만 확인한 위험 2개는 16개 확정 개선점에 합산하지 않았습니다.

## 2. 확인 범위와 한계

- 브라우저에서 내부 구성을 확인한 논리 화면은 31개입니다. Main10개·Enterprise 핵심 5개·서버 투자 편집 1개·분석 3개·기존 시연 11개·개인정보 안내 1개입니다.
- 부모 검토는 1920×1080과 390×844, 독립 A/B는 주요 Enterprise 화면의 1440×1000을 사용했습니다. Main9개 화면은 빈 입력과 명시적 예시를 각각 확인했습니다.
- 실제 페이지 경로 클래스 51개의 원장을 만들었습니다. 관리 진입 6개는 인증 미설정 404이고, 나머지 16개 저장 상세·공유·보조 경로는 원장/소스 범위만 확인했습니다. 내부 화면을 전수 검증했다고 판정하지 않습니다.
- 추가 1024·768·320px 검사는 시작 전 개발 서버가 6144MiB heap 한도로 종료되어 미실행입니다. 밝은 테마를 중심으로 봤으며 실제 200% 확대·물리 터치·전체 키보드·스크린리더·다크·인쇄 출력은 이번 검토에서 확인하지 않았습니다.
- 현재 캡처의 문서 전체 가로 넘침은 확인되지 않았습니다. 내부 표 스크롤과 화면 밖에 잠시 숨은 열은 문서 넘침과 구분했습니다.
- 독립 A의 읽기 흐름 점수는 21/36입니다. 오류 복구는 실행하지 않아 n/a이며 제품 전체나 접근성 인증 점수가 아닙니다. 이전 26/40 등 다른 범위의 점수와 직접 비교하지 않습니다.

## 3. 화면별 점검

| 화면 | 확인 상태 | 관찰과 계획 | 연결 |
|---|---|---|---|
| M01 의사결정 요약 | 빈 입력·예시 | 시작 행동은 분명합니다. 모바일 제목 y322와 시작 버튼 y778을 개선합니다. | L08 |
| M02 업무·조건 | 빈 입력·예시 | 계산 조건의 표 구조는 유지합니다. 상태별 제목 28/32px와 입력 외부 여백을 맞춥니다. | L08, L16 |
| M03 모델 성능 비교 | 빈 수요·예시 | 숫자 왼쪽 정렬·내부 가로 탐색·목록 끝의 다음 행동을 개선합니다. | L08, L10, L11 |
| M04 GPU 하드웨어 비교 | 미선택·예시 | 예시의 그래프·운영점 구성은 유지합니다. 초안 선택 필드와 모바일 도달 위치를 맞춥니다. | L08, L09, L11 |
| M05 업무별 배포 방식 조합 | 빈 입력·예시 | 선택 합계는 모바일에서 먼저 보입니다. 조합 표까지 긴 이동과 정상 빈 초안의 오류색을 개선합니다. | L08, L11, L12 |
| M06 사용량별 전환 지점 | 빈 입력·예시 | 그래프와 조건의 연결은 확인했습니다. 공통 모바일 상단과 빈 상태를 개선합니다. | L08, L12 |
| M07 비용 절감 실험 | 빈 입력·예시 | 실험 설정과 결과가 대응합니다. 공통 빈 상태와 모바일 위계를 개선합니다. | L08, L12 |
| M08 모델·가격 목록 | 목록·선택 상세 | 목록·선택 상세의 두 열은 안정적입니다. 모바일 필터·상단 정보와 긴 목록의 이동을 정리합니다. | L08, L11 |
| M09 임원 요약 | 빈 입력·예시 | A4 보고서 폭은 목적에 맞습니다. 빈 상태에서도 제목과 준비 행동을 유지합니다. | L08, L12 |
| M10 비용 검토 보고서 | 빈 입력·예시 | 보고서의 단위·표 구조를 보존합니다. 빈 상태의 제목과 복구 안내를 개선합니다. | L08, L12 |
| D01 결정할 일 | 합성 서버 목록 | 7열 표 압축·빈 관리 패널·무관한 탭·헤더 고정 버튼이 우선 개선 대상입니다. | L01, L02, L04, L05, L08 |
| D02 공급망 안건 검토 | 고정 공급망 평가 | 판단 가능 범위를 이미 요약합니다. 헤더 상태·고정 행동·0px 버튼 간격을 정리합니다. | L04, L05, L07, L08 |
| D03 결정 검토 | 고정 평가·현재 선택 | 반복 근거가 대안·비용·조건 열을 압축합니다. 표시 요약과 정확한 근거 상세를 나눕니다. | L03, L05, L08 |
| D04 실행·성과 확인 | 고정 선택·관측 | 상태 요약보다 긴 고정 예상/관측 표가 먼저 보입니다. 현재 단계와 다음 확인을 올립니다. | L05, L08, L14 |
| X01 저장 투자 조합 결정 | 고정 평가·비교 미선택 | 평가 선택기의 입력 행이 약 82px 어긋납니다. 긴 이름·기간·구분자 표시를 정리합니다. | L05, L06, L08 |
| SP 서버 투자 조합 편집 | 합성 서버 저장 개정 | 이름 기반 평가 선택기가 이미 있습니다. 과거 직접ID 입력 문제를 미해결로 다시 세지 않습니다. 긴 편집 폼은 행동 그룹 기준을 적용합니다. | L05 |
| AN1 모델 성능 | 공개 참고 분석 | Main과 같은 비교표의 숫자·열 탐색 개선을 함께 적용합니다. | L10, L11 |
| AN2 GPU 추론 | 참고 수요·운영점 | 조건→결론→차트/근거가 대응합니다. 긴 근거 목록의 다음 행동과 공통 정렬을 확인합니다. | L11 |
| AN3 공급 가격 | 공개 목록·선택 상세 | 목록과 선택 상세는 정렬돼 있습니다. 긴 목록과 모바일 필터 탐색을 함께 개선합니다. | L11 |
| S01 전사 현황 | 초기 실증 투자 묶음 | 선택 목록·우측 상세가 대응합니다. 모바일 헤더와 공통 외부 기준선을 정리합니다. | L05, L08 |
| S02 업무 상세 | 업무 정의·요구 조건 | 업무 정의와 요구 조건의 구분, 표의 정렬을 유지합니다. 별도 중대 배치 결함은 확인하지 않았습니다. | L05 |
| S03 안건 비교 | 기준안·실증 대안 | 두 대안 제목과 패널의 시작 높이가 같습니다. 같은 범위 조건과 미확인 표시를 유지합니다. | L05 |
| S04 비용·경제성 | 직접 현금·가상 일정 | 금액 오른쪽 정렬과 현금/전체 TCA 구분을 유지합니다. 두 패널은 같은 높이에서 시작합니다. | L05 |
| S05 업무 운영 | 공수·수요·재투입 | 3열 입력과 공수/예상 결과의 두 패널은 정돈돼 있습니다. 공통 필드·행동 규칙으로 회귀 확인합니다. | L05 |
| S06 공유 자원 | 공유 기반·배부 | 개요와 비용·배부를 나눕니다. 내부 표 스크롤을 문서 전체 넘침으로 오판하지 않습니다. | L05 |
| S07 계약·현금·약정 | 가상 지급·전환 조건 | 타임라인과 계약 조건의 역할이 분명합니다. 입력·미확인·계약 체결 전 표시를 보존합니다. | L05 |
| S08 AI 투자 배분 검토 | 제약·선택 조합 | 제약 패널과 후보 표가 대응합니다. 현재/비교 조합 및 저장 행동의 의미를 공통 규칙으로 유지합니다. | L05 |
| S09 고정 검토·선택 | 브라우저 검토안 | 고정 조합·선택 이유·근거를 유지합니다. 서버 승인과 브라우저 저장 구분을 지우지 않도록 검토합니다. | L05 |
| S10 실적·정정·후속 | 자료 없음·입력 | 조회 완료 뒤 실적 표와 입력을 확인했습니다. 폼 행동 너비와 공통 헤더를 검증합니다. | L05, L15 |
| S11 상품 제공 조건 | 예시 조건·실매출 없음 | 경고가 긴 입력 폼 높이로 늘어납니다. 매출 보조 버튼의 1555px 전체 폭도 줄입니다. | L05, L08, L13, L15 |
| G01 프로젝트 목록 | 인증 미설정 404 | 현재 환경에서는 내부 UI 미검증입니다. 격리 합성 인증에서 목록/상세/예산/실적을 다시 확인합니다. | T12 |
| G02 계정 | 인증 미설정 404 | 내부 UI 미검증입니다. 계정·조직 선택과 복구 행동의 위치를 확인할 항목으로 남깁니다. | T12 |
| G03 조직 설정 | 인증 미설정 404 | 내부 UI 미검증입니다. 구성원·초대·역할 표와 위험 행동의 분리를 확인해야 합니다. | T12 |
| G04 감사 기록 | 인증 미설정 404 | 내부 UI 미검증입니다. 필터·긴 식별자·내보내기·페이지 이동을 확인해야 합니다. | T12 |
| G05 자료 발행 | 인증 미설정 404 | 내부 UI 미검증입니다. 발행 상태·검토/발행 행동·긴 자료표를 확인해야 합니다. | T12 |
| G06 플랫폼 설정 | 인증 미설정 404 | 내부 UI 미검증입니다. 역할/설정 표와 저장·위험 행동의 위치를 확인해야 합니다. | T12 |
| G07 개인정보 처리 안내 | 읽기 화면 | 문서 너비와 구역 구분을 확인했습니다. 법률 내용의 적정성 평가는 이번 배치 검토에 포함하지 않습니다. | T11 |

## 4. 확인한 개선점

### L01 P1 검토 홈 탭이 현재 안건 문맥과 맞지 않습니다.

**근거:** D01에 없는 섹션의 해시와 별도 예시 포트폴리오를 가리키는 공통 탭이 표시됩니다.

**영향:** 현재 작업의 단계로 오해하거나 다른 검토로 이동할 수 있습니다.

**수정안:** D01에는 홈 전용 탐색을 명시하고, 모든 탭의 대상과 현재 조직·안건 문맥을 검사합니다.

**완료 기준:** 홈의 모든 탭이 실제 요소 또는 같은 문맥의 유효 경로를 가리킵니다.

소스: `src/presentation/enterprise/enterprise-shell.tsx:234` · `src/presentation/enterprise/decision-home-screen.tsx`

캡처: [a-D01.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D01.png>)

### L02 P1 빈 관리 패널이 작업표를 압축합니다.

**근거:** 1440px 화면에서 선택 전 관리 패널이 우측 약 1/3을 차지합니다. 7열 표의 상태와 담당 문구가 음절 단위로 줄바꿈됩니다.

**영향:** 3개 작업을 비교하기도 어렵고 목록에서 필요한 행동을 늦게 찾습니다.

**수정안:** 선택 전에는 목록을 전체 폭으로 표시하고, 선택 후 상세 패널이나 행 상세를 엽니다. 열별 최소 폭을 정합니다.

**완료 기준:** 1440px에서 선택 전 목록이 가용 본문 폭의 95% 이상을 사용하며 주요 상태 문구가 음절 단위로 분리되지 않습니다.

소스: `src/presentation/enterprise/decision-home-screen.tsx:139` · `src/presentation/enterprise/screens.module.css:7`

캡처: [a-D01.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D01.png>)

### L03 P1 반복 근거가 비교표의 열 균형을 무너뜨립니다.

**근거:** 한 대안 행에서 동일한 접근·범위 확인 설명이 약 10회 반복됩니다. 근거 열이 넓어지고 대안·비용·조건 열이 압축됩니다.

**영향:** 비교해야 할 대안과 상태보다 같은 경고 문장을 먼저 읽게 됩니다.

**수정안:** 표시 사유를 종류별로 묶어 건수와 함께 요약하고, 원래 대상별 사유는 상세에서 모두 제공합니다.

**완료 기준:** 요약 행의 같은 설명은 1회만 표시하고 원래 사유·대상·값은 상세에서 전부 확인할 수 있습니다.

소스: `src/presentation/enterprise/decision-review-screen.tsx:269` · `src/presentation/enterprise/decision-review-screen.tsx:310`

캡처: [a-D03.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D03.png>)

### L04 P1 헤더의 고정 버튼과 기준 표시가 본문 상태와 맞지 않습니다.

**근거:** D01에도 강조된 기본 고정 버튼이 표시됩니다. 공급망 D02에서는 고정 문서·본문 명령과 헤더의 기준 미확인·고정 표시가 함께 보여 책임이 모호합니다.

**영향:** 현재 문서가 이미 고정됐는지와 버튼이 새 기록을 만드는지 판단하기 어렵습니다.

**수정안:** 화면별 명령을 명시적으로 주입하고 고정 결과에서는 확정된 비용 기준·통화를 읽기 전용으로 표시합니다. 주 행동은 1개만 강조합니다.

**완료 기준:** D01에 안건 고정 기본 CTA가 없고 D02 헤더·본문의 고정 상태, 통화, 비용 기준이 일치합니다.

소스: `src/presentation/enterprise/enterprise-shell.tsx:450` · `src/presentation/enterprise/enterprise-shell.tsx:517` · `src/app/enterprise/decision-supply-chain-comparison.tsx:263`

캡처: [a-D01.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D01.png>) · [a-D02.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D02.png>)

### L05 P2 제목·탭·본문의 왼쪽 기준선이 다릅니다.

**근거:** 1440px D01의 제목은 x264, 본문은 x276으로 12px 차이가 납니다. 헤더 24px·탭 25px·본문 토큰 여백이 각각 적용됩니다.

**영향:** 같은 화면의 요소가 조금씩 어긋나고 전체 구성이 덜 정돈돼 보입니다.

**수정안:** 헤더·탭·본문의 외부 여백을 같은 토큰으로 맞추고 탭 내부 클릭 여백을 분리합니다.

**완료 기준:** 같은 외부 기준선에 놓인 제목·탭 영역·본문 경계의 x좌표 차이가 2 CSS px 이내입니다.

소스: `src/presentation/enterprise/enterprise-shell.module.css:175` · `src/presentation/enterprise/enterprise-shell.module.css:302` · `src/presentation/components/app-shell.module.css:44` · `src/presentation/styles/tokens.css:104`

캡처: [a-D01.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D01.png>) · [S01-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/S01-1920-fold.png>)

### L06 P2 평가 선택창이 약 82px 어긋납니다.

**근거:** 1440px에서 첫 선택창 y570.234, 비교 선택창 y652.625, 다시 조회 버튼 y661.422입니다. 선택 설명 길이와 align-items:end가 원인입니다.

**영향:** 기준 평가·비교 평가·조회가 한 묶음으로 보이지 않고 긴 이름 구분도 어렵습니다.

**수정안:** 라벨·입력·설명 행을 나누고 버튼을 입력 행에 정렬합니다. 접힌 선택창에 이름·개정·짧은 구분자를 유지합니다.

**완료 기준:** 설명 길이와 비교 선택 여부에 관계없이 두 입력과 조회 버튼의 상단 차이가 2px 이내입니다.

소스: `src/presentation/enterprise/decision-portfolio-screen.module.css:1` · `src/presentation/enterprise/decision-portfolio-screen.tsx:387`

캡처: [a-X01.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-X01.png>)

### L07 P2 서로 다른 행동 버튼의 간격이 0px입니다.

**근거:** 1440px D02에서 비교 실행 버튼의 right455.984375와 다음 근거 탐색 버튼의 left455.984375가 같습니다.

**영향:** 서로 다른 행동이 하나의 분할 버튼처럼 보입니다.

**수정안:** 공통 행동 컨테이너에 8~12px 간격을 적용하고 비교 실행과 보조 탐색의 강조를 구분합니다.

**완료 기준:** 독립 버튼 사이 간격은 8~12px이며, 같은 그룹 안의 버튼 높이와 기준선이 일치합니다.

소스: `src/app/enterprise/decision-supply-chain-workspace.tsx:394` · `src/presentation/enterprise/screens.module.css:71`

캡처: [a-D02.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D02.png>)

### L08 P2 모바일 상단 정보가 핵심 작업을 밀어냅니다.

**근거:** 390×844에서 Main 빈 홈 제목 y322·시작 버튼 y778, 예시 조합 제목 y517·조합 표의 첫 조작 영역 y1980입니다. S01은 헤더가 약 438px까지 이어집니다.

**영향:** 화면을 열어도 작업보다 메뉴·안내·비활성 기준부터 오래 읽어야 합니다.

**수정안:** 모바일 메뉴·도움말·기준 상세를 접고, 현재 문맥 요약과 핵심 행동을 먼저 제공합니다. 내보내기는 이름 있는 더보기 메뉴로 정리합니다.

**완료 기준:** 대표 모바일 화면의 본문 제목이 첫 320px 이내에 보이고, 핵심 작업/다음 행동을 첫 화면에서 식별할 수 있습니다.

소스: `src/presentation/components/nav-rail.module.css` · `src/presentation/components/context-bar.module.css` · `src/presentation/enterprise/enterprise-shell.module.css:358`

캡처: [M01-390-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/M01-390-fold.png>) · [E05-390-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E05-390-fold.png>) · [S01-390-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/S01-390-fold.png>)

### L09 P2 GPU 초안 선택 필드가 다른 입력과 맞지 않습니다.

**근거:** 입력 전 GPU 화면의 업무·모델 선택은 브라우저 기본 크기로 붙어 있습니다. 예시가 있는 GPU 화면은 스타일이 적용된 필드 묶음을 사용합니다.

**영향:** 같은 기능의 입력 상태가 서로 다른 제품처럼 보이며 라벨과 입력의 대응도 약합니다.

**수정안:** DraftHardwarePage에도 공통 라벨·입력·설명 행과 반응형 필드 간격을 적용합니다.

**완료 기준:** 초안·예시 상태의 필드 높이·테두리·라벨 간격이 같고 모바일 선택 영역은 높이 44px 이상입니다.

소스: `src/app/hardware/hardware-page.tsx:110` · `src/presentation/components/hardware-comparison-screen.module.css`

캡처: [M04-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/M04-1920-fold.png>) · [E04-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E04-1920-fold.png>)

### L10 P2 모델 비교표의 숫자 정렬과 열 탐색이 약합니다.

**근거:** 성능·단가 셀에 text-align:left가 공통 적용됩니다. 1920px에서도 표 너비 1654px가 프레임 1591px보다 넓고 행동 열 설명 일부는 스크롤 뒤에 있습니다.

**영향:** 자릿수가 다른 비용을 비교하기 어렵고 모델과 선택 행동을 동시에 보기 어렵습니다.

**수정안:** 단위가 같은 숫자는 오른쪽 정렬하고 등폭 숫자를 유지합니다. 모델명과 핵심 행동의 고정 열 또는 명시적 열 선택을 검토합니다.

**완료 기준:** 같은 단위의 숫자 오른쪽 끝이 1px 이내로 맞고, 가로 이동 중 대상 모델과 적용 행동을 식별할 수 있습니다.

소스: `src/presentation/components/model-performance-screen.module.css:193` · `src/presentation/components/model-performance-screen.module.css:235`

캡처: [M03-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/M03-1920-fold.png>) · [E03-1920-full.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E03-1920-full.png>)

### L11 P2 긴 목록의 다음 행동이 화면 끝에만 있습니다.

**근거:** 예시 모델 화면의 다음 단계는 y4694, GPU 화면은 y2546입니다. 모바일 조합은 합계 뒤에 표가 길게 이어집니다.

**영향:** 선택을 마친 사용자가 다음 행동을 찾으려 긴 목록을 다시 이동합니다.

**수정안:** 선택 요약 가까이에 문맥을 유지하는 다음 행동을 배치합니다. 긴 표에는 제목·열 탐색 안내와 현재 선택을 유지합니다.

**완료 기준:** 선택을 마친 위치에서 목록 끝까지 이동하지 않고 다음 단계에 도달할 수 있으며 기존 하단 이동도 유지됩니다.

소스: `src/presentation/components/nav-rail.tsx:251` · `src/presentation/components/model-performance-screen.tsx` · `src/app/models/models-page.tsx`

캡처: [E03-1920-full.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E03-1920-full.png>) · [E04-1920-full.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E04-1920-full.png>) · [E05-390-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E05-390-fold.png>)

### L12 P2 정상적인 빈 초안이 오류처럼 보이고 보고서 제목이 사라집니다.

**근거:** 입력 전 안내에 빨간 테두리 alert가 재사용됩니다. 임원 요약·보고서의 빈 상태에는 본문 h1/h2가 없고 같은 준비 안내만 보입니다.

**영향:** 첫 방문자가 실패로 오해하고 현재 어느 화면인지 알기 어렵습니다.

**수정안:** 빈 초안·조회 실패·잘못된 입력을 다른 상태로 표시합니다. 보고서 제목과 필요한 입력·다음 행동을 빈 상태에서도 유지합니다.

**완료 기준:** 빈 상태에도 현재 페이지 제목이 1개 보이며 실제 실패가 없는 빈 초안에는 오류 색을 사용하지 않습니다.

소스: `src/presentation/components/scenario-gate.tsx:28` · `src/presentation/components/scenario-gate.module.css:1` · `src/app/report/report-page.tsx`

캡처: [M05-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/M05-1920-fold.png>) · [M09-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/M09-1920-fold.png>)

### L13 P2 짧은 경고가 입력 폼 높이만큼 늘어납니다.

**근거:** 상품 화면의 3열 grid에서 짧은 경고 패널이 긴 입력 폼의 높이로 늘어나 큰 노란 면을 만듭니다.

**영향:** 조건 입력·결과보다 경고 면적이 시선을 차지하고 좌우 균형이 무너집니다.

**수정안:** 이 경고의 align-self:start 또는 해당 grid의 align-items:start를 적용하고 결과 요약 가까이 배치합니다.

**완료 기준:** 경고 높이가 실제 문장과 패딩으로 결정되고 폼 높이를 바꿔도 빈 경고 면적이 늘어나지 않습니다.

소스: `src/presentation/enterprise/product-screen.tsx:67` · `src/presentation/enterprise/product-screen.tsx:189` · `src/presentation/enterprise/screens.module.css:36`

캡처: [S11R-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/S11R-1920-fold.png>)

### L14 P2 실행 상태와 다음 확인이 상세 근거 뒤에 있습니다.

**근거:** 현재 선택·적용 증거·비교 가능 상태보다 긴 미확인 비교표가 먼저 표시됩니다.

**영향:** 후속 확인 사용자가 현재 단계와 필요한 자료를 늦게 찾습니다.

**수정안:** 선택·적용·비교·승인 상태와 다음 행동을 상단 요약으로 올리고 원값·제약 표는 아래에서 유지합니다.

**완료 기준:** 390×844 첫 화면에서 현재 적용 상태·비교 제한·다음 확인을 읽을 수 있고 미확인을 성공이나 0으로 바꾸지 않습니다.

소스: `src/presentation/enterprise/decision-followup-screen.tsx:386`

캡처: [a-D04.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/a-D04.png>)

### L15 P2 폼의 보조 버튼까지 전체 폭으로 늘어납니다.

**근거:** 상품 매출 패널의 예시 불러오기·미리보기·취소가 데스크톱에서 각각 약 1555px 폭으로 늘어납니다. 입력용 grid의 기본 stretch가 행동에도 적용됩니다.

**영향:** 보조 동작의 강조가 커지고 저장·미리보기·취소의 책임을 비교하기 어렵습니다.

**수정안:** 필드와 행동 행을 분리하고 데스크톱은 내용 너비, 모바일은 필요한 주 행동만 전체 폭으로 표시합니다.

**완료 기준:** 데스크톱 보조 버튼이 폼의 전체 폭을 차지하지 않고 주·보조·취소가 한 행동 묶음으로 정렬됩니다.

소스: `src/presentation/enterprise/product-revenue-panel.tsx` · `src/presentation/enterprise/enterprise-editor.module.css:1` · `src/presentation/enterprise/screen-primitives.tsx:85`

캡처: [S11R-1920-full.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/S11R-1920-full.png>)

### L16 P3 같은 페이지의 제목 크기가 상태에 따라 바뀝니다.

**근거:** 업무·조건 제목은 빈 초안에서 28px, 예시 입력 상태에서 32px입니다. 같은 페이지의 제목·상단 여백 구현이 다릅니다.

**영향:** 상태 전환 때 페이지 틀이 불필요하게 달라집니다.

**수정안:** 동일 PageHeader와 제목 토큰을 사용하고 상태별 본문만 교체합니다.

**완료 기준:** 초안·예시·저장 입력에서 같은 페이지 제목의 글꼴 크기·행간·외부 여백이 같습니다.

소스: `src/app/workloads/workloads-page.tsx` · `src/presentation/components/page-header.module.css:11`

캡처: [M02-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/M02-1920-fold.png>) · [E02-1920-fold.png](<C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/captures/E02-1920-fold.png>)

## 5. 공통 배치 기준

| 항목 | 개선 목표 |
|---|---|
| 외부 정렬 | 제목·탭 영역·본문의 기준선 차이 2px 이내입니다. 카드 내부 제목은 카드 패딩만큼 들여씁니다. |
| 입력 행 | 라벨·입력·도움말을 분리하고 설명 길이가 입력의 y좌표를 바꾸지 않게 합니다. |
| 행동 그룹 | 독립 버튼 간격 8~12px, 모바일 8px 이상입니다. 필터·행 열기·변경 저장의 역할을 다른 강조로 표시합니다. |
| 주 행동 | 현재 과업의 주 행동 1개만 강하게 표시합니다. 고정 문서의 상태와 새 기록 생성 행동을 구분합니다. |
| 표 | 이름/원문은 왼쪽, 같은 단위의 숫자는 오른쪽·등폭 숫자로 표시합니다. 단위와 미확인 값을 보존합니다. |
| 모바일 | 대표 본문 제목을 첫 320px 안에 두고 상세 문맥은 펼쳐 읽게 합니다. 무조건 고정 하단 버튼을 추가하지 않습니다. |
| 경고 | 실제 조건을 보존하면서 반복 표시를 묶고, 경고 면적은 내용 높이로 정합니다. |
| 인쇄 | A4 보고서 폭과 인쇄용 구조를 유지합니다. 일반 화면의 넓은 여백을 채우려고 보고서를 늘리지 않습니다. |

44px는 이 계획의 모바일 조작 설계 목표입니다. WCAG 2.2 AA의 2.5.8은 24×24 CSS px 또는 정해진 예외/간격을 다루므로 44px 미만이라는 이유만으로 AA 위반이라고 판정하지 않습니다. 320 CSS px에서의 문서 재배치와 내부 표의 양방향 탐색 예외도 구분합니다. 실제 키보드 초점이 가려지는지는 별도 동작으로 확인해야 합니다.

- [W3C 2.5.8 Target Size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [W3C 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)
- [W3C 2.4.11 Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)

## 6. 실행 순서와 작업 카드

단계 0은 이번 근거 고정입니다. 단계 1(T01~T02)은 이동 문맥·헤더, 단계 2(T03~T05)는 표·선택기·행동 그룹, 단계 3(T06~T11)은 모바일·빈 상태·개별 화면 마감, 단계 4(T12)는 미검증 화면과 회귀입니다. 앞 단계의 수용 기준과 근거를 확인한 뒤 다음 단계로 진행합니다. 크기 표시는 상대적인 변경 범위이며 일정 확약이 아닙니다.

### T01 현재 화면에 맞는 탭과 이동 문맥

- 단계: 1 / 상태: planned / 변경 범위: 작음
- 연결 문제: L01 / 선행: 근거 고정
- 대상: `src/presentation/enterprise/enterprise-shell.tsx` · `src/presentation/enterprise/decision-home-screen.tsx`

D01에 홈 전용 탐색을 명시하고 기본 예시 탭이 다른 업무에 적용되지 않게 합니다.

- [ ] **ULA-001** D01의 해시 대상이 모두 존재하거나 탭이 표시되지 않습니다.
- [ ] **ULA-002** 조직·안건·평가 문맥을 이동 전후 유지합니다.
- [ ] **ULA-003** 현재 메뉴 표시와 실제 경로가 일치합니다.
- [ ] **ULA-004** 기존 S08 탭·공유 URL·뒤로가기 동작을 보존합니다.

### T02 헤더 기준선과 주 행동 계약

- 단계: 1 / 상태: planned / 변경 범위: 중간
- 연결 문제: L04, L05 / 선행: T01
- 대상: `src/presentation/enterprise/enterprise-shell.tsx` · `src/presentation/enterprise/enterprise-shell.module.css` · `src/presentation/components/app-shell.module.css` · `src/app/enterprise/decision-supply-chain-comparison.tsx`

제목·탭·본문 외부 여백을 통일하고 고정 결과의 기준·통화와 주 행동을 화면 문맥에 맞게 표시합니다.

- [ ] **ULA-005** 1440·1920px에서 제목·탭 외곽·본문 기준선의 차이가 2px 이내입니다.
- [ ] **ULA-006** D01에는 안건 고정 기본 CTA가 없으며 실제 업무 행동만 강조합니다.
- [ ] **ULA-007** 공급망 D02의 헤더·본문 고정 상태·통화·비용 기준이 일치합니다.
- [ ] **ULA-008** 비활성·로딩·완료 상태에서도 주 행동은 1개이며 사유·기록 생성 의미가 보입니다.

### T03 작업 목록과 상세의 공간 배분

- 단계: 2 / 상태: planned / 변경 범위: 중간
- 연결 문제: L02 / 선행: T02
- 대상: `src/presentation/enterprise/decision-home-screen.tsx` · `src/presentation/enterprise/screens.module.css`

선택 전 목록을 확장하고 선택 후 상세를 열어 빈 관리 패널이 기본 공간을 차지하지 않게 합니다.

- [ ] **ULA-009** 1440px 선택 전 작업표가 가용 본문 폭의 95% 이상을 사용합니다.
- [ ] **ULA-010** 확인 필요·영향 미확인·미지정 상태가 음절 단위로 줄바꿈되지 않습니다.
- [ ] **ULA-011** 3개 작업의 이름과 열기 행동을 한 화면에서 비교합니다.
- [ ] **ULA-012** 선택·닫기·필터·페이지 이동 뒤의 초점과 작업 상태를 보존합니다.

### T04 결정 검토표의 사유 요약과 열 폭

- 단계: 2 / 상태: planned / 변경 범위: 작음
- 연결 문제: L03 / 선행: T02
- 대상: `src/presentation/enterprise/decision-review-screen.tsx` · `src/presentation/enterprise/supply-chain-display-labels.ts` · `src/presentation/enterprise/screens.module.css`

같은 표시 사유를 묶고 상세에 원래 항목을 제공하며 대안·비용·조건에 최소 폭을 정합니다.

- [ ] **ULA-013** 같은 설명 문장이 요약 행에서 1회만 표시됩니다.
- [ ] **ULA-014** 1440px에서 대안명은 160px·비용/조건 열은각 140px 이상이거나 명시적 내부 가로 탐색을 제공합니다.
- [ ] **ULA-015** 펼친 상세의 사유·대상 수·원값은 수정 전 고정 문서와 같습니다.
- [ ] **ULA-016** 알 수 없음·부분 비용·공동 충족·승인 상태를 합치거나 재계산하지 않습니다.

### T05 평가 선택 행과 행동 그룹 정렬

- 단계: 2 / 상태: planned / 변경 범위: 작음
- 연결 문제: L06, L07 / 선행: T02
- 대상: `src/presentation/enterprise/decision-portfolio-screen.tsx` · `src/presentation/enterprise/decision-portfolio-screen.module.css` · `src/app/enterprise/decision-supply-chain-workspace.tsx` · `src/presentation/enterprise/decision-commercial-screen.tsx`

선택기의 라벨·입력·도움말 행을 나누고 독립 행동을 공통 간격으로 묶습니다.

- [ ] **ULA-017** X01 두 선택창과 조회 버튼의 입력 행 상단 차이가 2px 이내입니다.
- [ ] **ULA-018** 짧은/긴 설명·미선택·서로 다른 평가 선택에서 정렬이 유지됩니다.
- [ ] **ULA-019** 독립 버튼 사이 간격이 8~12px이고 한 그룹의 높이가 같습니다.
- [ ] **ULA-020** 긴 평가를 접힌 이름과 개정으로 구분하고 전체 기간·지문·ID는 상세에서 정확히 확인합니다.

### T06 모바일 상단과 GPU 초안 입력

- 단계: 3 / 상태: planned / 변경 범위: 중간
- 연결 문제: L08, L09 / 선행: T02
- 대상: `src/presentation/components/nav-rail.module.css` · `src/presentation/components/context-bar.module.css` · `src/presentation/enterprise/enterprise-shell.module.css` · `src/app/hardware/hardware-page.tsx`

모바일 문맥은 요약하고 도움말·상세·내보내기를 펼쳐 접근하게 하며 초안 입력에 공통 필드 스타일을 적용합니다.

- [ ] **ULA-021** 390×844에서 Main 홈·조합·S01·D02의 본문 제목이 첫 320px 안에 보입니다.
- [ ] **ULA-022** 핵심 작업 또는 다음 행동을 첫 화면에서 식별하며 상세 기준·합성 표시를 계속 열 수 있습니다.
- [ ] **ULA-023** 모바일 버튼·선택의 내부 설계 목표 44px와 버튼 간격 8px 이상을 충족합니다.
- [ ] **ULA-024** 320px에서 문서 전체 가로 넘침이 없고 GPU 초안·예시 필드의 라벨·높이·간격이 같습니다.

### T07 숫자 표와 긴 목록의 다음 행동

- 단계: 3 / 상태: planned / 변경 범위: 중간
- 연결 문제: L10, L11 / 선행: T02
- 대상: `src/presentation/components/model-performance-screen.tsx` · `src/presentation/components/model-performance-screen.module.css` · `src/presentation/components/hardware-comparison-screen.tsx` · `src/presentation/components/nav-rail.tsx`

숫자와 단위를 정렬하고 모델·적용 행동의 문맥을 유지하며 선택 요약 가까이에 다음 행동을 제공합니다.

- [ ] **ULA-025** 단위가 같은 숫자의 오른쪽 끝이 1px 이내로 맞고 등폭 숫자를 사용합니다.
- [ ] **ULA-026** 표를 가로 이동해도 대상 모델과 적용 행동을 식별할 수 있습니다.
- [ ] **ULA-027** 선택 후 목록 끝까지 이동하지 않고 다음 단계에 접근합니다.
- [ ] **ULA-028** 34개/검색 0개/긴 이름/미확인 가격/큰 금액에서 숨은 값이나 금액 변화가 없습니다.

### T08 빈 초안과 보고서 제목

- 단계: 3 / 상태: planned / 변경 범위: 작음
- 연결 문제: L12 / 선행: T02
- 대상: `src/presentation/components/scenario-gate.tsx` · `src/presentation/components/scenario-gate.module.css` · `src/app/report/report-page.tsx` · `src/app/report/brief/page.tsx`

정상 빈 초안과 오류를 구분하고 입력 전 보고서에도 현재 제목과 준비 행동을 제공합니다.

- [ ] **ULA-029** 빈 초안·예시·불러오기 실패에서 현재 페이지 제목이 정확히 1개 보입니다.
- [ ] **ULA-030** 정상 빈 초안은 오류 색이나 오류 역할로 표시하지 않습니다.
- [ ] **ULA-031** 필요한 입력과 이동 행동이 안내 바로 옆에 있습니다.
- [ ] **ULA-032** 잘못된 공유 주소·실제 조회 실패의 오류 및 복구 동작은 유지합니다.

### T09 상품 경고와 폼 행동의 높이

- 단계: 3 / 상태: planned / 변경 범위: 작음
- 연결 문제: L13, L15 / 선행: T05
- 대상: `src/presentation/enterprise/product-screen.tsx` · `src/presentation/enterprise/product-revenue-panel.tsx` · `src/presentation/enterprise/enterprise-editor.module.css` · `src/presentation/enterprise/screens.module.css`

경고의 높이를 내용으로 정하고 폼 필드·사유·행동 행을 분리합니다.

- [ ] **ULA-033** S11 경고는 긴 폼의 높이를 따라 늘어나지 않습니다.
- [ ] **ULA-034** 1920px에서 예시 불러오기·미리보기·취소는 내용 너비이며 같은 행동 묶음으로 정렬됩니다.
- [ ] **ULA-035** 모바일 전체 폭은 필요한 주 행동에만 적용하고 사유는 해당 행동 가까이에 둡니다.
- [ ] **ULA-036** 입력·미리보기·취소·기록 조회 뒤에도 경고와 버튼 정렬이 유지되고 자료를 지우지 않습니다.

### T10 실행 후 확인의 첫 요약

- 단계: 3 / 상태: planned / 변경 범위: 작음
- 연결 문제: L14 / 선행: T02, T04
- 대상: `src/presentation/enterprise/decision-followup-screen.tsx` · `src/presentation/enterprise/supply-chain-followup-comparison.tsx`

현재 선택·적용·비교·승인 상태와 다음 확인을 원문 비교표보다 먼저 표시합니다.

- [ ] **ULA-037** 390×844 첫 화면에서 현재 적용 상태·비교 제한·다음 확인을 읽을 수 있습니다.
- [ ] **ULA-038** 상단 요약은 기존 서버 DTO의 상태를 그대로 사용합니다.
- [ ] **ULA-039** 고정 예상·실제 관측·인과 효과·실현 현금을 구분합니다.
- [ ] **ULA-040** 동일 범위 비교 표와 원래 근거의 이동 경로가 유지됩니다.

### T11 화면별 마감과 시각 일관성

- 단계: 3 / 상태: planned / 변경 범위: 작음
- 연결 문제: L16 / 선행: T03, T04, T05, T06, T07, T08, T09, T10
- 대상: `src/app/workloads/workloads-page.tsx` · `src/presentation/components/page-header.module.css` · `src/presentation/enterprise/screens.module.css` · `src/presentation/components/platform/platform-projects.module.css`

같은 화면의 제목 체계를 맞추고 개별 결함이 없던 S02~S07·S09도 공통 변경 뒤 다시 확인합니다.

- [ ] **ULA-041** 업무·조건의 초안·예시·저장 상태에서 제목 크기·행간·외부 여백이 같습니다.
- [ ] **ULA-042** S02·S03·S04·S05·S06·S07·S09의 기존 표·단위·관련 행동 정렬을 보존합니다.
- [ ] **ULA-043** 인쇄 보고서의 A4 폭을 임의로 화면 전체 폭으로 늘리지 않습니다.
- [ ] **ULA-044** 같은 역할의 버튼과 필드가 화면 사이에서 같은 크기·강조 규칙을 사용합니다.

### T12 미검증 화면과 최종 회귀

- 단계: 4 / 상태: planned / 변경 범위: 중간
- 연결 문제: 전체 검증 / 선행: T11
- 대상: `test/e2e/uiux` · `test/e2e/platform` · `scripts/capture-screens.mjs` · `docs/plans/uiux-diagnostic-improvements`

합성 인증이 가능한 격리 환경에서 관리 화면을 재현하고 화면·상태·접근성·저장 회귀를 확인합니다.

- [ ] **ULA-045** 현재 404인 프로젝트·계정·조직·감사·자료발행·플랫폼 내부를 합성 인증으로 재현하고 캡처합니다.
- [ ] **ULA-046** 1440/1920·1024·768·390·320px와 밝은/어두운 테마·실제 200% 확대에서 같은 기준을 확인합니다.
- [ ] **ULA-047** 키보드·펼침/닫기 초점·도움말·선택기와 고정/승인/저장 권한·금액 회귀를 확인합니다.
- [ ] **ULA-048** 프로젝트가 요구한 품질 명령·증거·남은 실패를 기록하고 전체 UI 완료와 운영 반영을 따로 판정합니다.

## 7. 검증과 완료 판정

정렬만 바꾸는 국소 CSS에는 구현을 그대로 복사한 단위 테스트를 추가하지 않습니다. 탭 대상·헤더 상태·사유 묶음·선택기 등 동작 계약이 바뀌는 항목은 프로젝트의 RED→GREEN→REFACTOR 절차로 반례를 보존합니다. CSS 결과는 실제 브라우저 좌표와 캡처로 확인합니다. 저장·선택·고정·승인 경로에 영향을 주면 기존 합성 SQL/HTTP/브라우저 회귀도 수행합니다.

필수 화면 행렬은 1920×1080·1440×900·1024×768·768×1024·390×844·320×844입니다. 공통 셸은 전 화면에 적용하고, 밀집 표·긴 이름·0건·미확인 다수·비활성·조회 실패·편집/고정/비교 상태를 추가합니다. 밝은/어두운 테마와 실제 200% 확대는 대표 과업을 확인합니다. 표 내부 스크롤·메뉴·대화상자의 초점 이동과 닫은 뒤 복귀도 확인합니다.

전체 수정이 모이면 프로젝트가 정한 typecheck·lint·format:check·lint:arch·db:check·test:coverage·test:e2e·test:e2e:platform·check:static·build·audit --prod 결과를 기록합니다. 기존 실패와 새 실패, 실제 모델/외부 연동 여부를 구분합니다. 현재 문서 작업에서는 이 제품 품질 명령을 실행하지 않았습니다.

T12의 미검증 화면이 남으면 전 화면 UI/UX 완료로 표시하지 않습니다. 로컬 수용 기준 완료, 사용자 확인, 운영 반영은 각각 기록합니다. 현재 계획은 운영·고객 연결·push·태그·권한 확대를 승인하지 않습니다.

## 8. 기존 계획과 연결

10월 13일 계획의 78개 기준은 그대로 보존합니다. 평가 이름 선택기·S화면 메뉴·모바일 근거 창 수정은 현재 존재하므로 미구현 작업으로 다시 세지 않았습니다. U01은 이번 X01 입력 행 정렬(T05), U02는 Main/공통 헤더의 모바일 공간(T06), U04의 표시 요약은 D04 상단 상태(T10)의 추가 개선으로 연결합니다. 이번 48개 기준은 새 배치 개선의 기준이며 이전 69/78 상태를 덮어쓰지 않습니다.

## 9. 정적 위험과 미검증 경로

- **R01 저장형 상품 계획 X02의 거래 선택 버튼 묶음:** 형제 ScreenAction에 공통 gap 컨테이너가 없습니다. 해당 저장 계획의 실제 거래 선택 상태는 이번에 열지 못했으므로 실제 겹침으로 확정하지 않습니다. T05/T12에서 재현합니다. (`src/presentation/enterprise/decision-commercial-screen.tsx:309`)
- **R02 선택한 D01 작업 편집 폼의 저장 버튼 stretch:** grid 안의 직접 버튼이 전체 폭으로 늘어날 수 있습니다. 작업을 선택한 편집 상태의 실제 너비는 미측정입니다. T03/T09에서 확인합니다. (`src/presentation/enterprise/decision-home-screen.tsx:341`)

| 페이지 경로 | 확인 범위 | 화면 |
|---|---|---|
| `/account` | 진입 제한·내부 미검증 | G02 |
| `/calculations/[runId]/report` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/catalog` | 브라우저 확인 | M08 |
| `/comparisons/[comparisonId]` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/crossover` | 브라우저 확인 | M06 |
| `/enterprise/[organizationId]/analysis` | 브라우저 확인 | AN1/AN2/AN3 |
| `/enterprise/[organizationId]/commercial-contracts/[contractId]` | 브라우저 확인 | S07 |
| `/enterprise/[organizationId]/commercial-plans/[planRevisionId]` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/enterprise/[organizationId]/decision-cases/[caseId]/economics` | 브라우저 확인 | S04 |
| `/enterprise/[organizationId]/decision-cases/[caseId]/follow-up` | 브라우저 확인 | D04 |
| `/enterprise/[organizationId]/decision-cases/[caseId]` | 브라우저 확인 | S03 |
| `/enterprise/[organizationId]/decision-cases/[caseId]/review` | 브라우저 확인 | D03 |
| `/enterprise/[organizationId]/decision-cases/[caseId]/workspace` | 브라우저 확인 | D02 |
| `/enterprise/[organizationId]/decision-home` | 브라우저 확인 | D01 |
| `/enterprise/[organizationId]` | 브라우저 확인 | S01 |
| `/enterprise/[organizationId]/portfolios/[portfolioId]/decision` | 브라우저 확인 | X01 |
| `/enterprise/[organizationId]/portfolios/[portfolioId]` | 브라우저 확인 | S08 |
| `/enterprise/[organizationId]/portfolios/[portfolioId]/review` | 브라우저 확인 | S09 |
| `/enterprise/[organizationId]/resources/[resourceId]` | 브라우저 확인 | S06 |
| `/enterprise/[organizationId]/services/[serviceId]/actuals` | 브라우저 확인 | S10 |
| `/enterprise/[organizationId]/services/[serviceId]/commercial` | 브라우저 확인 | S11 |
| `/enterprise/[organizationId]/services/[serviceId]/operations` | 브라우저 확인 | S05 |
| `/enterprise/[organizationId]/services/[serviceId]` | 브라우저 확인 | S02 |
| `/enterprise/synthetic-server` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/enterprise/synthetic-server/prepare-customer-review` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/enterprise/synthetic-server/review-output` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/enterprise/synthetic-server/review-share` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/enterprise/synthetic-server/screens/[screenId]` | 브라우저 확인 | SP |
| `/experiments` | 브라우저 확인 | M07 |
| `/hardware` | 브라우저 확인 | M04 |
| `/mix` | 브라우저 확인 | M05 |
| `/models` | 브라우저 확인 | M03 |
| `/` | 브라우저 확인 | M01 |
| `/privacy` | 브라우저 확인 | G07 |
| `/projects/[projectId]/actuals` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/projects/[projectId]/budget` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/projects/[projectId]/comparisons` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/projects/[projectId]` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/projects/[projectId]/scenarios/[scenarioId]` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/projects` | 진입 제한·내부 미검증 | G01 |
| `/report/brief` | 브라우저 확인 | M09 |
| `/report` | 브라우저 확인 | M10 |
| `/settings/audit` | 진입 제한·내부 미검증 | G04 |
| `/settings/data/change-sets/[changeSetId]` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/settings/data` | 진입 제한·내부 미검증 | G05 |
| `/settings/data/pipeline` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/settings/organization` | 진입 제한·내부 미검증 | G03 |
| `/settings/platform` | 진입 제한·내부 미검증 | G06 |
| `/shared` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/sign-in` | 경로 원장·소스 범위만 확인 | T12 후속 |
| `/workloads` | 브라우저 확인 | M02 |

## 10. 실행 근거와 정리

### 독립 A의 읽기 흐름 평가

| 원칙 | 점수 | 판단 |
|---|---:|---|
| 시스템 상태 표시 | 2 | 헤더와 고정 결과의 상태가 충돌합니다. |
| 현실 언어와 일치 | 3 | 비용·현금·성과는 구분하나 학습 부담이 있습니다. |
| 사용자 통제 | 2 | 근거 상세는 있으나 홈 탭의 문맥이 맞지 않습니다. |
| 일관성 | 2 | 필터·재조회·저장·행 열기의 위계가 약합니다. |
| 오류 예방 | 3 | 미확인과 0을 구분하고 비활성 사유를 제공합니다. |
| 기억보다 인식 | 2 | 반복 사유와 긴 선택값이 비교를 방해합니다. |
| 효율 | 2 | 좁은 표와 긴 기본 폼이 반복 작업을 늦춥니다. |
| 미적·간결한 구성 | 2 | 빈 공간과 반복 표가 균형을 해칩니다. |
| 오류 파악·복구 | n/a | 의도적인 오류·제출 경로를 실행하지 않았습니다. |
| 도움말 | 3 | 공통 안내와 문맥 설명이 있으나 전체 동작은 미검증입니다. |

합계는 21/36입니다. 유지할 점은 고정·선택·승인의 구분, 미확인과 0의 구분, D02 모바일의 라벨 있는 비교입니다. 반복 검토 담당자는 압축된 표에서, 첫 사용자는 잘못된 탭/강조에서, 순차 읽기 사용자는 반복 근거에서 부담을 겪습니다. 차분한 첫인상 뒤 반복 경고에서 피로가 커지므로 상태와 다음 행동을 먼저 보여줘야 합니다.


검토 방식은 dual-agent(A:/root/visual_review_a, B:/root/layout_evidence_b)와 부모의 화면별 확인입니다. A는 B의 결과를 보기 전에 평가를 완료했습니다. 최신 Next16.3.8·React19.3.0, 합성 actor·격리 PGlite·실제 Next 화면을 사용했습니다. 고객 시스템·운영 DB·실제 Clerk 연결을 검증한 것이 아닙니다.

CLI detector는 Enterprise0건, 공통 components의 Arial advisory1건은 숫자용 대체 서체라 이번 정렬 결함에서 제외했습니다. 브라우저 detector3개 대표 화면의 hatch advisory도 미확인 상태 표현이므로 제외했습니다. detector0건을 시각 품질 통과로 읽지 않았습니다. 사용자에게 신뢰할 수 있는 overlay가 표시됐다고 주장하지 않습니다.

서버 run은 `d54886c4-4822-4133-913b-eaaff01cc4b3`이며 PID253684·포트 3201이었습니다. 주요 캡처 뒤 heap OOM으로 exit134가 발생했고 정상 DB close는 미확인입니다. 추가 matrix는 연결 전에 중단됐습니다. `tsconfig.json`·`next-env.d.ts`는 원래 해시로 복원됐습니다(확인:True). 시작 시 고정한 소유 소스 185개 중 바뀐 파일은 0개입니다.

독립 B의 detector 서버 8400은 정상 종료됐고 전용 브라우저 context도 정리됐습니다. 현재 앱 서버 listener는 없습니다. 기존 자료·캐시를 삭제하지 않았고 제품 코드·계산·DB schema·운영 설정·commit/push를 변경하지 않았습니다.

실제 사용자 과업의 제출·승인·저장, 다크·인쇄·접근성 전 범위는 이 검토의 통과 근거가 아닙니다. 코드·기능 시험·운영 완료와 화면 진단을 구분합니다.

근거 파일: `C:/Users/aquap/Desktop/AI Cost Dashboard/docs/reviews/uiux-layout-20261015/report.html`, `issues.json`, `tasks.json`, `screens.json`, `measurements*.json`, `source-baseline.json`, `route-inventory.json`, `assessment-a.md`, `assessment-b.md`, `matrix-status.json`입니다.

Questions skipped: 사용자가 전체 화면의 엄격한 점검과 개선계획을 요청했고, 구현 범위 선택은 이번 요청에 포함하지 않았습니다. 우선순위는 실제 사용자 영향으로 정했으며 구현 요청 없이 제품을 수정하지 않았습니다.
