# 고객 시연용 다중 사례 계획 자료

작성일: 2026-10-16. 구현 진행 중입니다. [최신 구현 기록](../../operations/customer-presentation-scenarios/implementation-20261016/README.md)을 확인합니다. [상위 구현 계획](../PLAN_customer-presentation-scenarios.md)부터 읽습니다.

| 파일 | 내용 |
|---|---|
| [01 기존 구현](01-baseline-and-architecture.md) | 실제 코드·연결 간극·제안 파일·실행 경계 |
| [02 사례 목록](02-case-catalog.md) | 10개 유형·60개 사례의 구체 입력·기대 결과 |
| [03 데이터와 저장](03-data-and-seeding.md) | 12개 업무·기간·seed·정정·독립 산식 |
| [04 화면과 탐색](04-screens-and-navigation.md) | 목록·메뉴·경로·상태·문구·출력 |
| [05 작업 카드](05-task-cards.md) | 7단계·28개 작업·84개 수용 기준 |
| [06 검증과 인수](06-verification-and-delivery.md) | 60개 개별 확인·12개 조작 여정·복원·품질 |
| [사례 JSON](case-catalog.json) / [CSV](case-catalog.csv) | 사례별 구조화 원장 |
| [작업 JSON](task-ledger.json) / [수용 CSV](acceptance.csv) | 의존 관계·수용 기준·상태 |
| [계획 검사](plan-validation.json) | 문서 구조·경로·숫자 검사 결과. 제품 시험 결과가 아님 |

최신 사용자 결정에 따라 고객용 화면에는 시연·합성·mock 표시를 별도로 넣지 않습니다. 내부 mode·근거·권리·개정은 유지합니다. 실제 고객 연결·외부 배포·제품 전체 완료는 이번 계획의 완료를 뜻하지 않습니다.
