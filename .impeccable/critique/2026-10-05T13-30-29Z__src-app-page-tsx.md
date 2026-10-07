---
target: decision summary (src/app/page.tsx)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
target_identity: "file:C:\\Users\\aquap\\Desktop\\AI Cost Dashboard\\src\\app\\page.tsx"
target_fingerprint: "sha256:210cd48281bee85f4fdb789951ab5021fc014489ec1c8c024819835ba3631e08"
target_path: "C:\\Users\\aquap\\Desktop\\AI Cost Dashboard\\src\\app\\page.tsx"
timestamp: 2026-10-05T13-30-29Z
slug: src-app-page-tsx
---
Method: dual-agent (A: design review sub-agent · B: detector/browser sub-agent)

# 의사결정 요약 화면 critique 2차 (수정 라운드 1 이후)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | 기준 안내, '추천 조합 기준 · 미확정' 표지, '아직 저장하지 않았다' 문구가 상태를 알린다. 반면 표시 기준을 사용자가 요청하지 않았는데 추천 조합으로 시작한다. |
| 2 | Match System / Real World | 2 | 주어 3개(선택·추천·기준안)와 금액 3개가 한 화면에 있고, 가정 표에 엑셀 셀 주소가 노출된다. |
| 3 | User Control and Freedom | 3 | 되돌리기와 즉시 기준 전환이 있다. 기준 전환 상태는 주소에 남지 않는다. |
| 4 | Consistency and Standards | 2 | 같은 이름 '추천 조합으로 바꾸기' 버튼 2개가 다른 시각 무게를 쓰고, 절감 기회의 '적용'도 같은 변경이다. 표시 전환과 시나리오 변경이 같은 모양 버튼이다. |
| 5 | Error Prevention | 2 | 발표 보기의 '승인 대상'이 미확정 추천 조합이고, 승인 기준 금액은 보조 문장 1줄에만 있다. 발표 보기에 실행 ID가 없다. |
| 6 | Recognition Rather Than Recall | 3 | 차트·표·근거 이름에 주어가 있다. 추천 조합 패널은 선택 조합 기준 차이를 쓴다. |
| 7 | Flexibility and Efficiency | 2 | 기준 전환까지 Tab 26번, 단축키와 기준 고정 주소가 없다. |
| 8 | Aesthetic and Minimalist Design | 2 | 결론 위 안내층이 두껍고, 같은 변경이 3곳에 있으며, 초록 '$12.4M 절감'이 필요 예산과 경쟁한다. |
| 9 | Error Recovery | 3 | 계산 실패 시 이전 결과 안내와 기본 시나리오 재시작을 제공한다. |
| 10 | Help and Documentation | 3 | 화면 설명, 용어 칩, 금액별 근거가 있다. 화면 설명 문구가 기본 표시 변경을 반영하지 않았다. |
| **Total** | | **25/40** | **Acceptable** |

## Design Specificity Verdict

LLM 평가: 결론 패널, 비교 조건 점검, 결론이 달라지는 조건, 가정 범위 막대, 미산정 빗금, 금액별 근거는 이 제품에 맞춘 설계다. 반면 가장 많이 읽히는 5칸 핵심 지표 띠는 범용 구성이다.

자동 탐지: 지정 마크업 8개 파일의 CLI 결과는 0건이다. 폴더 실행에서 side-tab 1건(`decision-summary-screen.module.css`의 기준 안내 왼쪽 3px 강조선, 실제 해당), DESIGN.md 단계 밖 값 권고 8건(발표 보기 글자 크기 clamp, 범위 막대 둥글기 2px, 판단 보류)이 있다. 브라우저 탐지의 repeating-stripes-gradient 4건과 text-occlusion 6건은 1차와 같은 오탐이고, 390px flat-type-hierarchy 1건(h1 22px, h2 24px)은 실제 측정값이다. 390px 문맥 막대의 CSV 내보내기는 가로 스크롤 영역 안에서 63px 넘친다(기존 배치 E2E가 고정한 설계).

## What's Working

1. 1920 첫 화면 안에 결론, 조건, 핵심 지표 5칸이 모두 들어오고, 근거 구역은 굵은 윗선으로 무게가 구분된다.
2. 0, 미산정, 미확인을 빗금, 경고 기호, 체크와 '통과 5개'로 구분한다.
3. 추천 조합을 적용하면 '아직 저장하지 않았다', 바꾸기 전 금액, 되돌리기, 실행 ID 변경을 함께 알린다.

## Priority Issues

### [P1] 화면의 기본 숫자가 승인 기준과 다르다
- Why it matters: 승인자가 회의에서 $1.53M을 기억하고 보고서·승인에서 $1.74M을 보면 신뢰가 떨어진다. 발표 보기는 미확정 추천 조합을 '승인 대상'으로 나열한다.
- Fix: 기본 표시를 선택 조합으로 하고 추천 조합은 비교 영역 1개로 제시한다. 추천 기준을 유지하면, 필요 예산 칸과 발표 보기에 승인 기준 금액을 같은 크기로 병기하고, 발표 보기 제목을 '추천 조합(미확정)'으로 바꾸고 실행 ID를 표시한다.
- Suggested command: /impeccable clarify

### [P1] 같은 변경을 실행하는 버튼이 3개이고, 표시 전환과 시나리오 변경이 같은 모양이다
- Why it matters: 보기만 바꿨는지 안을 바꿨는지 문구를 읽어야 구분할 수 있고, 같은 접근 이름 버튼 2개는 화면 낭독기에서 구분되지 않는다.
- Fix: 시나리오 변경은 추천 조합 패널의 버튼 1개로 줄이고, 도구 줄에는 '표시 기준: 추천 조합 | 선택 조합' 분할 버튼만 둔다.
- Suggested command: /impeccable distill

### [P2] 필요 예산의 10.7배 가정 범위가 13px 보조 문구로만 표시된다
- Fix: 범위를 금액 바로 아래 16px 이상으로 올리고, 조건 패널에 '예산이 달라지는 조건'을 추가하고, 가정 표의 셀 주소는 근거 서랍으로 옮긴다.
- Suggested command: /impeccable layout

### [P2] 기준안 대비 절감액이 필요 예산과 경쟁하고 문구 규칙과 다르다
- Fix: 차이 칸은 기본 글자색과 '예상 비용 차이' 표기로 바꾸고 초록은 작은 기호에만 쓴다.
- Suggested command: /impeccable quieter

### [P2] 결론 앞의 안내층이 두꺼워 모바일에서 결론과 예산이 늦게 나온다
- Fix: 모바일 예시 안내는 1줄 표지와 조건 입력 링크만 남기고 용어 칩을 펼침 영역으로 옮긴다. 문맥 막대 요약은 기존 배치 시험과 함께 다시 정한다.
- Suggested command: /impeccable adapt

## Persona Red Flags

**Alex (Power User)**: 기준 전환 상태를 공유할 수 없고, 같은 변경이 3곳에 있어 어느 버튼을 쓸지 확인해야 한다.

**Sam (Accessibility)**: 같은 접근 이름 버튼 2개, role="status" 안의 버튼, 13px 본문 문장 72개.

**예산 승인자 (PRODUCT.md)**: 발표 보기에서 승인 기준 금액이 보조 문장에만 있고 실행 ID가 없다. 확정에 필요한 행동(담당, 자료)이 표시되지 않는다.

## Minor Observations

- '조건부 결론' 표지가 검토 보기(주황)와 발표 보기(회색)에서 다르다.
- 화면 설명 문구가 '선택 조합의 결론'을 보여 준다고 쓴다.
- 결론이 달라지는 조건(GPU 처리량)의 비용 영향이 가정 차트에서 $0이다.
- 추천 조합 적용 뒤 기준 안내 줄이 사라지며 아래 영역이 약 10px 이동한다.
- 통과 항목 5개가 13px 한 줄에 나열되어 수를 세기 어렵다.

## Questions to Consider

1. 승인이 항상 선택 조합 기준이라면, 요약 화면은 왜 아무도 선택하지 않은 조합으로 시작하는가?
2. 'Closed API 전면 사용' 기준안은 판단을 돕는가, 결론을 미리 정하는가?
3. 가정 범위가 10배를 넘는다면, 필요 예산을 숫자 1개로 가장 크게 표시하는 방식이 정직한가?
