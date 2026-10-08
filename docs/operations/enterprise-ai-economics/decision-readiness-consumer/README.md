# R1 기준안 없는 초안의 실제 서버 소비

기반341d173. nullable baselineKey와 실제 draft 저장/read/list readiness를 연결했다. 불투명한 미해결 별칭은 누락 초안으로 보존하고 외부 UUID를 같은 상태로 숨기지 않는다. 후보0개에는 null을 명시하며 후보0/1개도 초안을 저장한다. 최소2후보와 명시적 기준안이 있어야 평가를 고정한다.

고정 비교 요청의 공통409 VALIDATION_REQUIRED는 details.readiness의 BASELINE_MISSING/nextInput/draftDisposition:preserve를 반환한다. 기준안만 있고 비교 후보가 없는 경우 ALTERNATIVES_INCOMPLETE와 add_comparison_alternative를 반환한다. 평가는 저장하지 않고 초안 입력을 자동 대체하지 않는다. 명시적 선택을 revise로 저장한 뒤 새 preview 지문으로 freeze한다. 과거 초안 SQL payload::text는 전후 완전히 같다. fixed-flow.json에 실제 저장 응답·고정 평가 manifest/fingerprint·전후 payload를 보존했다.

실제 정식 migration과 production EnterpriseUoW/typed repositories/HTTP factory/등록 감사·멱등을 실행했다. 인증 fixture, 합성 demo 및 명시 synthetic_fixture를 붙인 customer-mode 계약만 검증했다. 실제 고객·Clerk·Next TCP·브라우저 사용자 여정·독립PG session은 미실행이다. readonly readiness는 전체 평가나 권한 충족을 뜻하지 않는다. 기존 positive DecisionPreviewDto를 변경하지 않았다. UI 담당의 server-decision-panel은 미수정이며 화면 표시/기준 선택 소비가 남는다.

native RED3fail/1pass와 후보0/1 작성 RED1fail/4pass를 보존했다. 최종6files52tests PASS; typecheck/scoped ESLint warnings0/Prettier/architecture PASS. 기존 잔여 계약 시험은 draft201와 fixed evaluation target201, 과거 평가 bytes·GET signal0을 검사한다. 원래 V4 RED 보고서는 그대로 보존했다.

EE-FLOW-02 원래 oracle의 서버 상태·다음 입력·자동 기준 미삽입 및 고정 자료 보존은 PASS. 화면 표시와 전체 사용자 흐름의 판정은 남으므로 전역61PASS/119PARTIAL을 시험 수로 올리지 않는다. 지원료/청구·R3 원시/T08 DB/화면·수명주기·최신 whole gate는 계속 진행 중이다.
