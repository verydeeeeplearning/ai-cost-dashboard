# 최적화 설계 구현 계획 안내

[마스터 계획](../PLAN_token-supply-chain-optimization.md)을 먼저 읽습니다. 현재 4단계·24개 TSC-I 작업과 64개 TSC-A 기준은 모두 planned입니다. 실제 구현·시험 실행·빌드·고객/DB·운영 완료 기록이 아닙니다.

- [백엔드 변경 지도](01-backend-change-map.md): 기존/신규 계약·저장/버전·네 HTTP·제안 wrapper와 회귀입니다.
- [UI 변경 지도](02-ui-change-map.md): Main 콜백·현재 경로·회사 전달·비교·근거·상태·조건별 표현입니다.
- [데이터·계산·검증 지도](03-data-calculation-validation-map.md): 선택 원천의 typed 소비·최소 집계·16개 수치 oracle·정확한 저장 guard입니다.
- [24개 작업 카드](04-task-cards.md): RED→GREEN→REFACTOR·입력/소비자·수정 파일·종료 증거입니다.
- [계획 검토](05-plan-review.md)와 [문서 검증](plan-validation-20261013.json): 준비 조건과 범위/ID·소스 연결의 문서 대사입니다.
- [실행 원장](implementation-ledger.json)과 [64개 주 책임](acceptance-task-map.csv): 작업 상태·의존·산출물·기준별 최종 대사 책임입니다.

BC·UI·DCV 표는 같은24개 작업에 연결할 근거 묶음입니다. 별도 추가 작업이나 필수 제품 기능으로 더하지 않습니다. 실제 현재 worktree·버전/물리 제약·누락/권리·guard 조건을 확인한 뒤 구현합니다. 범용 DAG·곡선 solver·튜닝·scheduler·신규 optimizer·ValidationPlan과 실제 고객 연결은 현재 범위가 아닙니다.

## 후속 로컬 구현

2026-10-13 사용자 지시로 구현을 시작했습니다. [구현 결정](06-implementation-decisions.md)과 [현재 진행](07-implementation-progress.md)을 함께 확인합니다. 문서 검증 JSON은 계획 작성 당시의 기록이며, 현재 소스·시험 완료 증거는 실행 원장과 고유 실행 로그를 따릅니다.
