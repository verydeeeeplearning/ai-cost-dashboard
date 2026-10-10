# 구현계획 실행 단위 상세화 기록

2026-10-10 사용자의 상세 구현계획 요청에 따라 [계획 본문](../../../plans/PLAN_enterprise-decision-workflow-implementation.md), [개발 착수 순서](../../../plans/enterprise-decision-workflow/07-development-sequence-and-handoff.md)를 갱신하고 [실행 단위와 검증 인계](../../../plans/enterprise-decision-workflow/08-execution-units-and-verification.md)를 추가했습니다. 기존 설계·48개 작업·원장 상태를 유지하고, 작업별 제출물과 후속 소비자의 검증 책임을 상세화한 문서 작업입니다.

## 보완한 내용

- 현재 HEAD `e218b6ee`와 DWI-09 stage 변경을 구분하고, 이전 DWI-07 미커밋 초안을 현재 상태로 오해하지 않도록 착수 안내를 갱신했습니다.
- 자동 갱신, 공개 자료·국내 전력·임금·FX·추정, 고정 평가, G01~G05와 첫 D02 연결의 개발 순서·실패 조건을 구체화했습니다.
- D01·D03·D04·X01·X02의 실제 저장/조회와 인수 조건을 작업별로 연결했습니다.
- Main 공통 코드 재사용과 Enterprise 중복 제거를 후보군별 대체·호환·회귀·복원 기준으로 나눴습니다.
- [검증 인계 원장](../../../plans/enterprise-decision-workflow/delivery-handoffs.csv) 14건을 추가했습니다. 생산 계약이 준비된 시점과 소비 화면·CSV·PG 경합을 검증하는 시점을 구분합니다.

## 검증 방법과 결과

이번 실행의 [문서 검사 결과](validation.json)와 [보존 기준](preservation-before.json)을 확인합니다. 실행 명령은 통합 저장소에서 다음과 같습니다.

```powershell
python -X utf8 docs/operations/enterprise-decision-workflow/plan-execution-detail-20261010/validate_plan.py
```

검사기는 기존 계획 검증 로직을 재사용하되 결과는 이번 폴더에만 저장합니다. 과거 계획·제품 시험 로그를 덮어쓰지 않습니다. 계획 본문·부속 문서의 링크, 48개 작업·DBE40·기존55/180 연결, 작업 의존 관계와 최종 선행 연결, 14개 인계의 생산자·소비자·검증 책임을 확인합니다. 제품·시험·migration·기존 CSV와 기존 stage 변경은 작업 전후 hash로 비교합니다.

검사 결과는 PASS입니다. 본문과 부속 문서 9개, 로컬 링크 229개, 기존 파일 80개, 작업 카드 48개와 14개 검증 인계를 확인했습니다. 의존 관계의 순환과 최종 작업의 선행 누락은 없습니다. 보존 대상 3,138개 파일의 hash, 기존 stage diff hash와 HEAD가 작업 전후 동일합니다. 인계 상태는 기존 국소 증거 1건과 후속 검증 대기 13건이며 제품 완료로 승격하지 않았습니다.

독해 검토에서는 개발자가 다음 변경의 입력·출력·파일·실패 조건·제출 증거를 찾을 수 있는지 확인했습니다. 의미 보존 검토에서는 최소 자동 연동을 수동 운영으로 바꾸지 않았는지, 공개 추정과 고객 사실·부분 비용과 전체 비용·선택과 승인/실행/성과를 구분했는지 대조했습니다.

## 범위

제품 시험·DB 적용·브라우저·전체 빌드는 실행하지 않습니다. 문서 검사 통과를 제품 완료로 기록하지 않습니다. 기존 7개 verified_local·1개 implemented_local·1개 in_progress·39개 planned 상태와 DWI-09 stage 변경을 유지하며 이번 문서 작업에서 제품 commit·push·운영 변경을 수행하지 않습니다. 실제 고객 연결 보류와 저장 상한·사용자 시연 서버 보존 조건도 유지합니다.
