# 기존 90개 수용기준의 시험 소스 대조

대상은 기존 `A10/T12/P8/G16/V14/C10/U6/UX14`의 90개 기준입니다. 원본 기준은 `docs/plans/enterprise-ai-economics/acceptance-task-map.csv`이며, 결과는 같은 폴더의 `DWI-42-first90-semantic-source-audit-20261012.csv`에 한 기준당 한 행으로 기록했습니다. EE90개와 공통 계획·원장은 수정하지 않았습니다.

이번 작업은 소스 읽기 대조입니다. 전체 candidate, coverage, HTTP, 브라우저 시험을 새로 실행하거나 기준을 PASS로 바꾸지 않았습니다. 90개 행의 `current_run_state`는 모두 `not_run`입니다. 각 행에는 실제 assertion 위치와 발췌, 검증하는 의미, 오라클 위치·종류, 해당 시험이 다루지 않는 범위, 읽은 소스의 SHA-256을 기록했습니다. `fact()`로 남기는 브라우저 자료는 JSON 파일 생성만 확인하지 않고, 그 안의 `expect.soft(pass).toBe(true)`와 전달한 조건을 함께 연결했습니다.

`direct`는 해당 행에 적은 핵심 명제를 실제 assertion에서 확인했다는 의미입니다. `partial`은 확인한 명제보다 전체 수용기준이 넓다는 의미입니다. 현재 분류는 direct 59개와 partial 31개입니다. 이 개수는 완료율이나 실행 결과가 아닙니다. 시험 소스의 직접 assertion 부족을 제품 미구현으로 단정하지 않으며, 최종 실행과 기존 증거를 대사한 뒤 다음 작업을 결정해야 합니다.

숫자 오라클은 제품 계산 함수를 기대값으로 다시 호출하는 방식과 구분했습니다. `numeric-oracles.ts`의 정수·유리수 식, `acceptance-variable-cost.test.ts`의 별도 BigInt 비용 식, 지원료 200개 정수 표본은 독립 산술로 기록했습니다. 구형 문서의 고정 golden은 고정 문서·해시 오라클로 기록했습니다. C03의 서버·브라우저 문서 비교는 같은 엔진의 두 호출 경로를 비교하는 parity이며, 독립 산술이나 실제 브라우저 실행을 대신하지 않습니다.

최근 코드로 해소한 과거 Notes는 미구현 목록으로 재사용하지 않았습니다. G04의 원시 p99 필드는 현재 parser와 같은 행 판정에 남아 있으며, 실제 TCA 공개 tail 소비 시험도 연결했습니다. 공개 GPU의 정상 회사 설정·고정 FX·native TCA 소비는 SQL19의 별도 담당 증거를 연결했습니다. 이 담당 양수를 전체 UX09의 실제 Next 여정 완료로 확대하지 않았습니다.

남은 대사 범위는 CSV의 `remaining_verification_scope`에 기록했습니다. 대표적으로 A01의 네 출처 상태 화면, T02의 API 포함 GPU·전력 전체 HTTP 반례, P06의 공급 평가 갱신 이후 승인 금액, V10의 네 가치 종류 전체 조합, U05/U06의 실제 A4 PDF 내용·금액 대사, UX10의 서버 역할이 연결된 비민감 계획 양수 경로를 기존 자료와 더 대조해야 합니다. UI 계측은 기존 synthetic-server 조립과 최신 D01~D04 Next 조립을 구분했습니다. U04는 CSS zoom 2의 계측이며 브라우저 toolbar 200%와 같다고 기록하지 않았습니다.

재생성 스크립트는 `output/enterprise-decision-implementation-20261010/first90-semantic-audit-20261012.py`입니다. 이 스크립트는 선언한 위치의 시험 소스와 원본 90개 기준을 읽고 CSV만 만듭니다. 제품 소스·DB·기존 원문·수용기준 상태를 변경하지 않습니다. 원본 기준의 개수·ID 집합과 실제 assertion 또는 wrapper의 존재를 검사한 뒤 출력합니다.
