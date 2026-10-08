# R1 · EE-FLOW-02 기준안 준비도 leaf

신규 assessDecisionReadiness는 기준안이 없는 초안을 undetermined / BASELINE_MISSING으로 반환한다. nextInput은 후보가 있으면 기준안 선택을, 없으면 기준안 대안 추가를 안내한다. draftDisposition=preserve와 fixedEvaluation.status=blocked를 함께 반환하며 첫 후보나 새 기준안으로 자동 대체하지 않는다.

R3 구현 커밋 9913c7d54c03f7c7ca2be2af86fe7fd90fa19d5b와 증거 바이트 보존 교정 044948e3028a77644419faefb0f7dd12595a9416 뒤에 독립 구현했다. 전용 worktree는 enterprise-tail-latency이며 정상 기본 Git 실행을 확인했다. 보안 예외·전역 safe.directory를 추가하지 않았다.

## 소유 파일과 검증

- 신규 도메인: src/domain/enterprise/decision-readiness.ts
- 합성 fixture: test/support/enterprise-decision-readiness.ts
- 전용 시험: test/unit/domain/enterprise/decision-readiness.test.ts
- 기존 순수 평가와의 소비 계약 시험: test/unit/domain/enterprise/decision-readiness-fixed-contract.test.ts
- 자세한 타입·호출 경계: [consumer-contract.md](consumer-contract.md)
- 기준별 상태: [criterion-evidence.json](criterion-evidence.json)
- 원시 RED/GREEN·회귀·품질 로그: evidence 디렉터리

RED 31개 실패 후 신규 시험 31개가 통과했다. 기존 안건·평가·선택 시험과 R3 회귀를 포함한 별도 75개가 통과했다. 75개 중 R3 신규 시험 60개는 앞서 통과한 시험과 중복이다. 타입 검사, 소유 TypeScript ESLint(경고 0), 형식 검사, 아키텍처 검사, 로컬 Graft map을 보존한다. 원시 근거는 보고 디렉터리의 .gitattributes로 줄바꿈 변환 없이 보존한다.

## 실제로 검증한 경계

같은 기존 합성 안건 fixture를 사용하는 실제 도메인 validator는 nullable 기준안의 draft를 허용한다. 신규 leaf는 그 draft를 바꾸지 않고 누락 안내와 고정 차단을 반환한다. 기존 evaluator는 여전히 누락 기준안 고정을 거부한다. 명시적인 기준안 선택 뒤에는 실제 evaluator의 inputManifest가 선택한 고정 개정을 유지한다.

새 초안의 기준안 누락·후보 순서 변경·반복 조회가 이전 고정 평가의 직렬화 결과를 변경하지 않았다. 이것은 합성 자료의 순수 도메인 계약 시험이다. DB 저장·HTTP 응답·브라우저 저장 완료의 증거로 확대하지 않는다.

## 완료 범위와 남은 연결

독립 R1 leaf는 PASS이고 EE-FLOW-02 전체는 PARTIAL이다. 기존 API/DTO/SQL/prepare는 수정하지 않았다. 원래 baselineKey=missing HTTP 반례의 generic 422는 이번 leaf 구현만으로 해결되지 않는다. 통합 담당이 nullable draft 입력과 key→같은 안건 UUID 참조 대사, readiness 응답, 고정 전 차단, UI nextInput 표시를 연결해야 한다.

baseline_ready는 기준안 참조의 준비도만 뜻한다. 전체 평가의 입력 완전성·대안 수·조직/서비스 권한·불변 개정·근거 권리·감사·멱등·동일 tx 검증은 기존 공통 경계를 계속 거쳐야 한다. 고객 데이터·운영 DB·외부 수집·push·배포를 실행하지 않았다. R3·기존 V3/V4 보고와 공식 진행 기록을 보존했다.
