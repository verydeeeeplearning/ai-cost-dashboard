---
version: 1
slug: "app-index-html"
primary_target: "app/index.html"
related_targets: ["app/src/App.jsx","app/src/styles.css"]
---

# 전사 투자 배분 검토

- Scope: UI/UX 설계용 독립 시안의 대표 화면과 11개 화면 연결, operate.
- Audience and task: 예산·사업 책임자가 투자 조합을 선택하고 예산·인력·공통 기반 조건과 안건 근거를 확인합니다.
- Confirmed: 전사 투자·예산 배분 중심, UX-BRIEF 구성, constraints-first 선택. 예시 자료는 합성입니다. 실제 승인·계약·운영 연결은 범위 밖입니다.
- Approved comp: .impeccable/mocks/decision/constraints-first.png (1536×1024). 나머지 두 후보도 같은 화면 범위로 시각화해 선택 받았으므로 별도 comp 후보 라운드를 반복하지 않습니다.

## Direction contract

THESIS: 제약 조건에서 원인 후보를 찾아 투자 조합을 조정합니다. 요약 숫자만 나열하는 배치를 피하고 조건 선택과 후보 표를 직접 연결합니다.

OWN-WORLD: 기존 남색 탐색·파랑 선택·회청 바탕·흰 본문, Pretendard와 정렬된 숫자를 유지합니다. 익숙한 표·체크박스·탭·버튼을 사용하고 초과는 주황 문구로 표시합니다.

STORY: 사용자는 같은 기간의 조합과 예산·인력 제약을 읽고, 원인 후보와 근거를 확인해 조합을 바꾼 뒤 고정 검토를 남깁니다.

FIRST VIEWPORT: 1536×1024에서 왼쪽 약218px 남색 탐색, 상단 약86px 제목·문맥·고정 행동, 아래 약48px 탭입니다. 본문은 왼쪽 약280px 제약 목록과 넓은 후보·조합 표, 그 아래 근거 미리보기입니다. 선택한 제약과 관련 후보 행이 함께 강조됩니다.

FORM: 제약을 먼저 확인하는 구성, 구조 후보 목록3, surface seed d0b689eb. 사용자 선택 질문98900232. 현재 조합 B+C+S는 합성11백만원/150시간, 저장 대안 A+C+S는10백만원/130시간입니다.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Open and implementation consequences

- 생성 이미지의 잘못된 날짜·가상 이름·모호한 수량 표지는 확정 fixture·상태와 일치시키는 정정 대상입니다. 공간 구성과 비교 기준을 임의 교체하지 않습니다.
- 실제 가격·고객 자료·승인 결과를 만들지 않으며 상태 예시와 동작 시안임을 유지합니다.
- 시안은 독립 React 환경이며 운영 Next.js 코드·라우트·DB를 변경하지 않습니다.
