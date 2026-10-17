# 전체 품질 시험 대역의 계약 보완

부모가 실제 RED `run-84c4c5df-694a-48b4-aa83-1b1782254856/final-quality-fixture-red.log`에서 확인한 검토 view4실패·공급망 proof2실패·검토 work-items1실패에 한정한 시험 수리입니다. 원문은 부모가 `quality-fixture-before.json`과 해시 이름 `.fixture-before`에 보존했습니다. 제품·엔진·pin·보호 archive를 변경하지 않았고 담당자는 시험·빌드·서버를 실행하지 않았습니다.

## 변경 파일과 논리

1. `test/unit/application/enterprise/decision-review-view.test.ts`: manage-decision-review 모듈의 전체 mock을 importOriginal 부분 mock으로 바꿨습니다. 실제 readDecisionReviewEvaluation export를 유지하고 ManageDecisionReview.list만 기존 대역으로 격리합니다. 실제 helper가 기존 EnterpriseDecisions 대역에 목적·문맥을 전달합니다. helper를 무조건 성공하는 새 mock으로 대체하지 않았습니다.
2. `test/unit/infrastructure/db/supply-chain-fixed-proof-snapshot.test.ts`: 더 이상 호출되지 않는 getAlternativeRevision 대역을 실제 validateSupplyChain이 호출하는 listAlternativeRevisions spy로 맞췄습니다. fixture의 정확한 scope와 고정 caseRevisionId를 매 호출에서 확인하고, canonical 입력과 같은 makeAlternative(6)/makeAlternative(8)의 도메인 대안 둘을 반환합니다. 실제 parser·대안 DTO canonical 비교·proof 캐시는 제품 경로에서 그대로 실행됩니다.
3. `test/unit/application/enterprise/review-work-items.test.ts`: workflow 평가 대역에 document.format/version의 최소 식별 필드를 추가했습니다. 문서가 없는 대역의 property 접근 오류를 해결하는 변경이며 제품의 namespace 판정이나 권리 검사를 바꾸지 않았습니다.

원래 금액·권리·지문·만료 시각, 같은 RO의 동시1회 캐시·반환 분리·새 snapshot 재검사·쓰기 저장소의 반복 검사·실패 proof 재시도·변조 원문 거절, 권한·안건 불일치의 assertions는 삭제하거나 완화하지 않았습니다. scope가 다른 요청에도 같은 대안을 무조건 반환하는 대역을 만들지 않았습니다.

공통 보호 회귀가 실제 통과했는지는 부모의 GREEN 실행으로 확인해야 합니다. 시험 파일 수정만으로 전체 coverage·품질·최종 수용 완료를 선언하지 않습니다.
