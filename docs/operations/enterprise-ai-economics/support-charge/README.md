# T09 지원료 leaf 구현과 국소 검증

4100210013e64103328e4c6eef8b3bf8d2f8f419에서 codex/windows-enterprise-support-charge branch와 전용 enterprise-support-charge worktree를 만들었습니다. 통합 checkout에서 시험이나 source 쓰기를 하지 않았습니다. 의존성은 기존 pnpm lock의 offline/frozen-lockfile 설치로 준비했습니다.

원문 T09는 지원료 적용 모수·구간의 독립 계산과 자기 참조 거부입니다. graduated와 volume, 정액/단일 요율, 명시 모수, 기본료/최소액·상한, money 단위·기간·통화·조직/mode, 실제0/unknown/not_applicable, 순환·누락 의존을 구현했습니다. 별도 정책 reader는 strict v1이며 추가 필드를 버리지 않습니다.

[production 소비 계약](production-contract.md)은 신규 API·구간 경계·기존 maintenance_support/maintenance 원장 소비·권한/고정 개정·manifest/transaction 연결과 미확정 계약을 명시합니다.

## 실제 증거

- RED: 모듈이 없는 상태에서 owning Vitest 실행이 exit1로 실패했습니다. import 실패를 산술 실패로 기록하지 않습니다.
- GREEN: 신규 domain33 + policy reader13 = owning46시험 PASS입니다. 200개 fast-check 표본은 native시험1개이며 별도로 시험 수에 합산하지 않습니다.
- 관련 회귀: recurring-cost, Decimal, 원장, 구형 Input1~6의 이관/정규화, 고정 계산·승인 금액, engine/result reader, 실제 격리 PGlite 서버 계산 golden을 포함해 전체9파일172시험 PASS/0FAIL/0SKIP입니다. owning46 + 기존126이며 중복 합산하지 않았습니다.
- 새 leaf는 기존 recurring-cost/cost-line/Decimal/Money/공통 engine/schema/UoW/HTTP/UI를 수정하지 않습니다. 기존 회귀 fixture의 canonical expected 금액·hash를 그대로 사용했습니다.
- 명령·UTC 시작/종료·exit·native 결과·source hash는 evidence/와 verification.json을 확인합니다.

자료는 현실적인 합성 업무 정책입니다. 계산·strict reader·회귀는 실제 로컬 코드 실행이며 DB golden은 실제 격리 PGlite입니다. 공개 공급자 지원 계약을 수집했다고 주장하지 않습니다. 실제 고객·계약 체결·지급·실현 효과 자료를 사용하지 않았습니다.

## 수용 상태

[기준별 증거](criterion-evidence.csv)의 T09 leaf oracle는 PASS이며 production 연결은 UNRUN입니다. 원래 제품 수용 기준 T09 전체 상태를 승격하지 않았고 공식180행 CSV는 변경하지 않았습니다.

생성한 leaf source2개, 전용 test2개, 합성 fixture1개와 이 전용 보고만 커밋합니다. Production 연결 계약 승인·typed 저장 wrapper·공통 manifest/UoW/HTTP/UI는 통합 담당에 남습니다. 실제 고객 CUSTOMER-01~05, 운영DB, 실제 인증, 외부 호출/발송, push/merge/deploy는 범위 밖이며 미실행입니다.

전체 coverage/build/운영 E2E를 이 worktree에서 다시 실행하지 않습니다. 통합 담당의 고정 전체coverage와 중복 실행하지 않았습니다.
