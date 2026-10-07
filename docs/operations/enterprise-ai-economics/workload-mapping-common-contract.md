# 업무 매핑 공통 계약 준비

기준 `c0408e7`, Windows 로컬 구현입니다. leaf의 실제 scenario UUID·head·inputHash·원본 JSON hash 대사와 분할 정책 저장은 전담 worktree에서 진행합니다. 이 변경은 공통 사전만 준비하며 기능 완료를 의미하지 않습니다.

- capability `workload_mappings`, 서버 환경 `ENTERPRISE_WORKLOAD_MAPPING_WRITES_ENABLED`는 정확히 `true`일 때만 활성화됩니다. 기본값은 false입니다.
- `enterprise.project_workload_registered`: target `project_workload`; details `projectId/projectWorkloadId/scenarioRevisionId/revisionId/dataMode`.
- `enterprise.workload_binding_revised`, `enterprise.workload_split_policy_revised`: target `workload_binding`, `workload_split_policy`; 위 details와 양의 `generation`.
- 세 action 모두 before 개정은 선택/null, after UUID는 필수입니다. 원문·수량·금액과 public 모드는 허용하지 않습니다. 동일 tx 감사 연결은 leaf callback과 공통 UoW 조립에서 검증합니다.
- 기존 project_workload_mappings를 재해석하지 않고 proof table을 추가하는 별도 WorkloadMappingUnitOfWork를 사용합니다. numbered 0034는 이 작업에 예약했습니다. 공통 EnterpriseReadPorts 확대는 하지 않습니다.

## 검증

신규 계약 시험의 초기 RED는 4/4 실패였습니다. 구현 후 기존 전체 감사 사전 시험에서 누락된 관측·운영·서비스·TC 14개 action과 신규 매핑 3개 action을 발견했습니다. production 사전에서 expected를 복사하지 않고 명시적인 계획 계약을 인수표에 추가했습니다. 전체 key equality 및 before/after 요구를 유지했습니다.

`pnpm exec vitest run test/unit/application/platform/workload-mapping-audit-contract.test.ts test/unit/application/platform/operating-audit-contract.test.ts test/unit/application/platform/enterprise-audit-extensions.test.ts test/unit/application/enterprise/capabilities.test.ts test/unit/domain/platform/audit/audit-action.test.ts`: 5파일 47시험 PASS, exit0. 실행 시각 2026-10-07 23:09:10 KST(14:09:10 UTC), 387ms.

`pnpm typecheck`: PASS. 변경 6개 TS의 ESLint `--max-warnings 0`: PASS. `pnpm lint:arch`: PASS(1427 modules/7095 dependencies). 고객 자료·운영 DB·외부 발송은 사용하지 않았습니다. workload mapping HTTP/DB/브라우저 및 전체 수용 기준은 이 계약 준비 단계의 UNRUN입니다.
