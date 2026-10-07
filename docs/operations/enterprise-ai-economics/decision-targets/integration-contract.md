# E03-2 대상 저장 leaf 계약

기준선: 9db75a8bf5fc7d9106ec1f44404f73b02ac2be61. worktree: C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-decision-targets. branch: codex/windows-enterprise-decision-targets.

## 통합 API

- port: src/application/enterprise/ports/decision-target-reader.ts — DecisionTargetReader.readRevision(scope: EnterpriseScope, target: DecisionTarget): Promise<FixedDecisionTargetRevision | null>.
- adapter: src/infrastructure/db/repositories/decision-target-reader.ts — new DrizzleDecisionTargetReader(database: PlatformDatabase).
- 결과: type(service/resource/contract/portfolio)와 해당 domain revision을 가지는 union. service → BusinessServiceRevision, resource → ResourcePoolRevision, contract → CommercialContractRevision, portfolio → PortfolioRevision.
- 제안 read/write port 이름: decisionTargets: DecisionTargetReader. createEnterpriseReadPorts(db) 및 createEnterpriseTransactionalPorts(db)에 같은 db/tx를 전달합니다. 내부에서 새 transaction 또는 최신 head 조회를 만들지 않습니다.
- 기존 저장소 생성자: new DrizzleDecisionCaseRepository(database, inWriteTransaction = false). 기존 case/alternative 저장·조회 메서드는 그대로 사용합니다. 별도 HTTP factory는 없습니다.
- scope/entity/fixed revision 불일치는 null, 저장 손상·순환은 INTEGRITY_VIOLATION. 읽기 권한·현재 권리를 판단하지 않으므로 통합 current-access reader가 서비스별 scope와 현재 권한의 교집합을 검사해야 합니다.

## 저장·등록

leaf schema: src/infrastructure/db/schema/enterprise-decision-targets.ts. export는 decisionCaseExternalTargets, decisionComponentExternalTargets입니다. unnumbered SQL: decision-targets.sql. 통합 담당이 0034 이후 예약한 0035 및 schema index / snapshot / journal에 등록합니다. 공통 UoW/current-access/composition, numbered SQL, 공식 원장은 수정하지 않았습니다.

resource는 enterprise_resource_pool_revisions, contract는 enterprise_commercial_contract_revisions, portfolio는 enterprise_portfolio_revisions를 참조합니다. 세 복합 FK는 모두 (organization_id,data_mode,target_id,해당 revision_id) → (organization_id,data_mode,entity_id,id)입니다.

새 테이블은 enterprise_decision_case_external_targets 및 enterprise_decision_component_external_targets입니다. column: organization_id, data_mode, owner FK, target_type, target_id, resource_revision_id, contract_revision_id, portfolio_revision_id. type에 대응하는 revision FK 하나만 non-null입니다. case PK는 (case_revision_id,target_type,target_id), component PK는 (alternative_revision_id,component_id)입니다. PK/CK/FK/index 이름은 실제 SQL과 leaf schema 대사 시험으로 확인했습니다.

service JSON/schemaVersion/hash 및 기존 service junction/component 컬럼을 유지합니다. 외부 링크 migration이 없는 구형 DB에서는 service를 읽고 쓸 수 있고, 외부 대상 저장은 UNSUPPORTED_SCHEMA_VERSION입니다. migration이 있으면 외부 대상의 missing/wrong-scope/wrong-entity 고정 참조는 NOT_FOUND입니다.

안건·대안 기간을 포함하는 고정 대상 기간과 같은 timezone/currency를 요구합니다. 환율·기간 환산 또는 조건이 다른 참고 비교 정책을 추가하지 않습니다. SQL은 부모 payload 대응·안건에 속한 component target·누락 링크·불변성을 검사합니다. portfolio choice의 고정 case/alternative/evaluation, typed target·pool/usage/dependency 링크와 해시를 검사하며 재귀 순환 및 최대 깊이64/방문1000을 제한합니다. 경제성 재계산·현재 권한은 이 HTTP-free target reader의 책임으로 확장하지 않았습니다.

## 남은 통합

0035 실제 migration/공통 schema 등록, builder에 decisionTargets 포트 추가, 현재 권한/참조 dispatcher projection 연결, 현재 API·UI의 service 외 target 작성 명령 및 조회 권한 통합을 통합 담당이 수행합니다. FX adapter 및 0036 이후 SQL은 통합 담당 소유입니다.
