---
version: 1
slug: "enterprise-portfolios"
primary_target: "src/app/enterprise/[organizationId]/portfolios/[portfolioId]/page.tsx"
related_targets: ["src/presentation/enterprise/portfolio-screen.tsx", "src/app/enterprise/[organizationId]/portfolios/[portfolioId]/portfolio-client.tsx"]
---

# 전사 투자 배분 검토

사용자가 전사 투자·예산 배분을 대표 과업으로 선택했고, S08·S09를 본 뒤 추천안 유지를 선택했습니다. 최종 S08은 `docs/design/enterprise-ai-economics/uiux-design/screens/desktop/S08.png`입니다. 사용자 지시에 따라 기존 Next.js 제품에 구현합니다. 기존 설계 폴더의 독립 시안용 경로와 제품 경로를 구분합니다. 원래 방향 선택을 반복하지 않습니다.

## Direction contract

THESIS: 제약 조건에서 원인 후보를 찾아 투자 조합을 조정합니다. 제약·후보·저장 조합·근거를 같은 검토 흐름에 놓습니다.

OWN-WORLD: 기존 남색 탐색, 파랑 선택, 회청 바탕, 흰 본문과 Pretendard를 유지합니다. 정렬된 금액·시간, 표·체크박스·탭을 쓰고 초과와 미확인을 문구로 표시합니다.

STORY: 같은 기간의 조합·예산·인력을 확인하고 후보와 근거를 검토합니다. 미리보기 후 고정 검토를 만들며 선택과 투자 승인은 별도 행동입니다.

FIRST VIEWPORT: 1536×1024에서 왼쪽 약218px 탐색, 상단 약86px 제목·문맥·고정 행동, 약48px 탭입니다. 본문은 왼쪽 약280px 제약 목록과 넓은 후보·비교 영역, 아래 근거 미리보기입니다.

FORM: 선택한 constraints-first 구성입니다. 구조 후보 목록3, seed d0b689eb, 방향 선택 질문98900232를 기존 기록으로 보존합니다. B+C+S는 합성 1,100만원·150시간, A+C+S는 합성 1,000만원·130시간이며 둘 다 품질 확인이 필요합니다.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## 구현 경계

이 계약은 제품 화면의 구조와 시각 기준입니다. 공개 참고·고객 가정·합성·관측, 편집·미리보기·고정·선택·승인을 구분합니다. 고객의 실제 비용이나 실현 효과를 생성하지 않습니다. 운영 반영은 현재 로컬 구현과 별도입니다. 구성 검토 receipt는 도구를 통해 사용자가 작성하며 대신 생성하지 않습니다.
