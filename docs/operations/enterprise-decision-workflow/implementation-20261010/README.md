# 의사결정 구현 실행 기록

2026-10-10 사용자가 [48개 작업 계획](../../../plans/PLAN_enterprise-decision-workflow-implementation.md)에 따른 구현을 지시했습니다. 통합 worktree와 `codex/windows-enterprise-integration`에서 진행합니다. 목표는 전체 계획의 구현·검증이며 아래 국소 완료를 전체 완료로 해석하지 않습니다.

## DWI-01 기준선

[baseline.json](DWI-01/baseline.json)에 시작 commit `5c539215`, Main `512834de`, 기존55/180 원장·호환 파일 hash, 기존 미추적 경로147개, 저장 측정을 기록했습니다. 제품 코드의 미커밋 변경은 없었습니다. 사용자 서버3192 PID14192,3193 PID70116의 listen 상태를 확인했으며 조작하지 않았습니다.

| 책임 | 처리 |
| --- | --- |
| AppShell·PlatformTabs·Main 토큰 | 이미 재사용 완료. 새 view의 소비자로 연결하며 다시 만들지 않습니다. |
| CostValue·Decimal·평가 엔진·현재 접근 | 재사용하고 공통 view 계약과 파생값의 현재 접근을 추가합니다. |
| preview/freeze/record·UoW | 기존 URL·기대 revision·멱등·감사를 유지합니다. |
| legacy replay·고정 reader·migration | 보존합니다. 신규 view를 이유로 삭제하지 않습니다. |
| 화면별 fixture/mapper·CRUD 진입 | DWI-40까지 대체/호환 여부를 확인하고 제거를 판단합니다. |
| 실제 고객 연결 | 보류합니다. 동일 포트의 합성 feed로 제품 기능을 구현합니다. |

당시 저장량은7,619,860,345바이트이고 사용자 증가320MiB와 국소 검증32MiB를 예약해8GiB 이내였습니다. 디스크 여유는201,827,618,816바이트입니다. 전체 빌드 예약은 별도로 확인해야 합니다. 실행기는 기존 보존 경로 목록을 계승하고 이번 `native/` 결과 경로를 추가합니다. 기존 자료 삭제나 상한 변경은 없습니다.

Main 재사용의297개 회귀·컴포넌트 harness와 이전 전체 시험/빌드의 범위는 기존 보고 그대로 유지합니다. 전체 coverage·P06·11화면/180기준·실제 PG 동시성·복원·성능은 아직 미완료입니다.

## 실행 상태

- DWI-01: 기준선과 호환 책임 확인을 마쳤습니다. 원본 원장/참조 파일·이전 증거 존재와 저장 상한을 검증했습니다.
- DWI-02: [공통 화면 계약](DWI-02-contract.md)과20개 신규 시험을 구현했습니다. 기존14개 포함34개, 전체 타입·변경 lint/format·계층 검사를 통과했습니다. [증거](DWI-02/result.json)
- DWI-03: [현재 권한 투영](DWI-03-contract.md)과21개 신규 시험을 구현했습니다. 요청 후 이용권 만료도 현재 Clock으로 차단합니다. 전체104개 시험과 타입·변경 lint/format·계층 검사를 통과했습니다. [증거](DWI-03/result.json)
- DWI-04: [typed 저장과 UoW](DWI-04-contract.md)를 구현했습니다. 신규18개 포함71개 시험, 타입·변경 lint/format·DB 정합성·계층 검사를 통과했습니다.0055는 격리 PGlite에만 적용했습니다. [증거](DWI-04/result.json)
- DWI-05: [최소 연동 계약](DWI-05-contract.md)을 구현·검증했습니다. 물리 연결 단위의 추정 공수·공개 대체 입력·필수 고객 사실과 연결 보류를 구분합니다. [증거](DWI-05/result.json)
- DWI-06: [합성 원천 생성기](DWI-06-contract.md)를 구현했습니다. 3개 업무와9개 자료군, 통합/품질 분리, 지연/정정·부분 적용/롤백·고정 공개 참조를 검증했습니다. 원천 SQL 저장은 DWI-07에서 추가 검증했으며 화면·CSV 검증은 남아 있으므로 implemented_local입니다. [초기 증거](DWI-06/result.json)
- DWI-05/06 범위의 최종 검사: 신규27개+기존41개=68개, 타입·변경 lint/format·계층 검사 통과. 고객 endpoint 호출0회입니다.
- DWI-07: [원천 수집·재전송 저장](DWI-07-contract.md)을 구현했습니다. 불변 사실·receipt·checkpoint·audit의 원자성, 재전송/지연/정정 도착·합성 시계 진행과 현재 권한을 실제 격리 SQL에서 확인했습니다. 수집 SQL24개를 포함한8개 파일·74개 시험과 타입·변경 lint/format·계층·DB 정합성 검사를 통과했습니다. [증거](DWI-07/result.json)
- DWI-08: [원천 정정 사슬](DWI-08-lineage.md)의 판정·현재 개정 조회를 구현했습니다. 같은 키의 연결 없는 개정·분기·순환·취소·미도착·조회 한도·현재 권한을 확인했습니다. 새15개를 포함한56개 시험, 타입·변경 lint/format·계층·DB 정합성을 확인합니다. 영향 안건·신호와 새 원천을 사용하는 평가/승인 연결이 남아 in_progress입니다. [증거](DWI-08/result.json)
- DWI-09: [원천 업무 매핑·배부](DWI-09-contract.md)를 구현했습니다. 동일 외부 키의 자동 정책 재사용, Decimal 배부·미배부 보존, 현재/고정 조회, 명령 멱등·감사 rollback·SQL 보호를 확인했습니다. 새21개를 포함한8개 파일·75개 회귀, 타입·변경 lint/format·계층·DB 정합성이 통과했습니다. 기존 고정 TCA의 비용 배부 함수는 보존했습니다. [증거](DWI-09/result.json)
- 다음 작업: DWI-10 자동 갱신과 DWI-11~15 공개 자료·추정 계약을 연결하고 DWI-16의 평가 입력을 준비합니다. DWI-08의 영향 안건·신호는 이 고정 참조로 연결합니다. 전체48개 중 verified_local 7개, implemented_local 1개, in_progress 1개, planned 39개입니다. 원천 저장·조회·배부는 경제 원장의 확정 금액·화면·CSV 완료와 구분하며 전체 목표를 유지합니다.

제품 전체·고객 연결·운영 반영 완료는 아직 아닙니다. 실제 제품 시험 결과는 `native/`의 각 실행 기록과 작업별 결과에 추가합니다.
